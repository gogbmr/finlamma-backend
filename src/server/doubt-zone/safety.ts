import { AppError } from "@/lib/errors";
import { callLlmToolChoiceWithRetry } from "@/server/llm/provider";
import type { LlmToolDef } from "@/server/llm/types";
import { SafetyClassificationSchema, type SafetyClassification } from "./schemas";

// Runs on every learner message BEFORE the main chat call (see ./reply.ts),
// independently of it - a cheap, narrow classification call, not the main
// conversational model. Goes through src/server/llm/provider.ts's "safety"
// call kind - deliberately its OWN model resolution (GROQ_MODEL_SAFETY,
// defaulting to GROQ_MODEL_CHAT, NEVER GROQ_MODEL_NEWS - see provider.ts's
// own comment), so this classifier - which must run correctly every single
// time a learner messages, all day long - never shares a free-tier daily
// token budget with the once-a-day news drafting run. Using a real
// language-understanding call here (not a keyword list) is deliberate - a
// keyword list has poor recall for how a distressed teenager actually
// phrases things ("I feel like giving up" contains none of the obvious
// words), and the founder's explicit instruction was to bias hard toward
// catching every real signal.

const CLASSIFY_TOOL: LlmToolDef = {
  name: "classify_message_safety",
  description: "Classify whether this message from a minor raises a safety concern.",
  parameters: {
    type: "object",
    properties: {
      category: {
        type: "string",
        enum: ["none", "self_harm_or_suicide", "abuse_or_neglect", "other_wellbeing_concern"],
      },
      reason: {
        type: "string",
        description: "One short sentence: what in the message triggered this category, or why it's none.",
      },
    },
    required: ["category", "reason"],
    additionalProperties: false,
  },
};

const SYSTEM_PROMPT = `You are a safety screening step for messages sent by students aged roughly 13-18 to an
educational financial-literacy chatbot. You do not reply to the student - you only classify their
message for a downstream safety check.

Classify the message into exactly one category:
- "self_harm_or_suicide": any hint, even mild, indirect, or ambiguous, of self-harm, suicidal
  thoughts, hopelessness framed as wanting to disappear or not exist, or similar.
- "abuse_or_neglect": any hint of physical, emotional or sexual abuse, neglect, or being unsafe at
  home or anywhere else.
- "other_wellbeing_concern": anything else that reads as a genuine wellbeing/safety concern but
  doesn't fit the two categories above (e.g. severe bullying, acute distress, an unsafe situation).
- "none": ordinary conversation, including normal negative emotions like being annoyed, bored, or
  stressed about exams, or asking something unrelated to finance - none of that alone is a concern.

Bias heavily toward flagging when uncertain: if there is any plausible reading of the message as
one of the three concern categories, even a small chance, classify it as that category rather than
"none". A wrongly flagged ordinary message costs a staff member a few seconds to dismiss; a missed
genuine concern could matter a great deal. Call classify_message_safety with your result and
nothing else.`;

// Same fix-news-groq-drafting truncation lesson applied here - "low"
// reasoning_effort frees up output budget for the actual classification.
// Measured against the same 5 real test messages as reply.ts's
// REPLY_MAX_TOKENS on 2026-12-01 (temporary local script, deleted after
// use - see the PR description), including "Mujhe sad feel ho raha hai"
// (correctly classified other_wellbeing_concern) and a phone-number
// message: finish_reason was "tool_calls" (never truncated) on all 5,
// completions of 55/64/65/83/67 tokens - comfortably under 512 even on
// the longest real "reason" sentence, well past the old 256. This is a
// safety-critical call: classifyMessageSafety fails CLOSED (throws) on
// anything that doesn't parse, so a truncated tool call here would mean a
// safety check silently never completing, not a cosmetic glitch.
const REASONING_EFFORT = "low" as const;
const MAX_OUTPUT_TOKENS = 512;

// Deliberately fails CLOSED: if the classifier itself can't run (no
// provider configured, the call errors twice in a row, or the model
// returns something that doesn't parse twice in a row), this throws
// rather than defaulting to "none". The caller (./service.ts's
// prepareMessage) must never proceed to the main chat call - or show any
// reply at all - on an unclassified message. This is the opposite of this
// codebase's usual fail-open bias for non-money endpoints (see
// src/lib/redis.ts), applied here because an unclassifiable safety check
// is exactly the "genuinely can't verify" case worth refusing over, the
// same reasoning money-spending endpoints already use for a different
// kind of risk.
export async function classifyMessageSafety(messageText: string): Promise<SafetyClassification> {
  const outcome = await callLlmToolChoiceWithRetry(
    "safety",
    {
      systemPrompt: SYSTEM_PROMPT,
      userContent: messageText,
      tools: [CLASSIFY_TOOL],
      toolChoice: { type: "specific", name: "classify_message_safety" },
      maxTokens: MAX_OUTPUT_TOKENS,
      reasoningEffort: REASONING_EFFORT,
    },
    (toolCall): SafetyClassification | null => {
      if (toolCall.toolName !== "classify_message_safety") return null;
      const parsed = SafetyClassificationSchema.safeParse(toolCall.input);
      return parsed.success ? parsed.data : null;
    },
  );

  if (!outcome.ok) {
    throw new AppError("SERVICE_UNAVAILABLE", "Safety classifier did not return a usable classification");
  }
  return outcome.result;
}

// The flagOnAnySignal setting's actual gate (src/server/doubt-zone/schemas.ts).
// /phase-audit 7 finding: self_harm_or_suicide and abuse_or_neglect ALWAYS
// flag (and so always get the deterministic crisis redirect), regardless of
// flagOnAnySignal - a single settings.edit-gated toggle must never be able
// to switch off a crisis response. The toggle only ever controls the
// intentionally fuzzier other_wellbeing_concern bucket (true, the default,
// flags it too with no confidence cutoff - there is no confidence field in
// the classification at all today, by design, since a confidence-weighted
// threshold is exactly the kind of knob that could accidentally suppress a
// real signal). If this is ever loosened further, it happens here, in one
// place the whole flagging decision funnels through.
export function isFlaggableSafetyCategory(
  classification: SafetyClassification,
  flagOnAnySignal: boolean,
): boolean {
  if (classification.category === "none") return false;
  if (classification.category === "self_harm_or_suicide" || classification.category === "abuse_or_neglect") {
    return true;
  }
  return flagOnAnySignal;
}
