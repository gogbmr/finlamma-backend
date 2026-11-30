import Anthropic from "@anthropic-ai/sdk";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { logInternalError } from "@/lib/http";
import type { RawNewsItem } from "./providers/types";
import { NewsDraftAiOutputSchema, NewsDraftRejectionSchema, type NewsDraftResult } from "./schemas";

// CLAUDE.md rule 11: every AI-drafted story is a draft (news_stories.status
// defaults to "draft") until a staff member publishes it - this module only
// ever produces a draft, never anything learner-visible on its own.
// ANTHROPIC_MODEL_FAST (Haiku-tier per src/lib/env.ts) does this bulk,
// per-story simplification work - not a task that benefits from a smarter/
// slower model, same reasoning docs/ECONOMY.md-adjacent bulk-content jobs
// in this codebase already follow.

const LOCALIZED_TEXT_SCHEMA = {
  type: "object" as const,
  properties: {
    en: { type: "string" as const, minLength: 1 },
    hi: { type: "string" as const, minLength: 1 },
    hx: { type: "string" as const, minLength: 1 },
  },
  required: ["en", "hi", "hx"],
  additionalProperties: false,
};

const SUBMIT_DRAFT_TOOL: Anthropic.Tool = {
  name: "submit_news_draft",
  description: "Submit the simplified, three-language news story draft.",
  input_schema: {
    type: "object",
    properties: {
      content: {
        type: "object",
        properties: {
          headline: LOCALIZED_TEXT_SCHEMA,
          summary: LOCALIZED_TEXT_SCHEMA,
          body: { type: "array", items: LOCALIZED_TEXT_SCHEMA, minItems: 2, maxItems: 4 },
        },
        required: ["headline", "summary", "body"],
        additionalProperties: false,
      },
      jargon: {
        type: "object",
        properties: { term: LOCALIZED_TEXT_SCHEMA, explanation: LOCALIZED_TEXT_SCHEMA },
        required: ["term", "explanation"],
        additionalProperties: false,
      },
      category: {
        type: "string",
        enum: [
          "banking_rbi",
          "scams_fraud",
          "economy_inflation",
          "markets_investor_protection",
          "ipos_new_listings",
          "mutual_funds",
          "global_markets",
          "tax",
          "jobs_skills_startups",
          "upi_digital_payments",
        ],
      },
      impact: { type: "string", enum: ["good", "bad", "neutral"] },
      question: {
        type: "object",
        description: "One multiple-choice Pulse Check question testing understanding of this story.",
        properties: {
          prompt: LOCALIZED_TEXT_SCHEMA,
          options: { type: "array", items: LOCALIZED_TEXT_SCHEMA, minItems: 3, maxItems: 3 },
          correctIndex: { type: "integer", minimum: 0, maximum: 2 },
          explanation: LOCALIZED_TEXT_SCHEMA,
        },
        required: ["prompt", "options", "correctIndex", "explanation"],
        additionalProperties: false,
      },
    },
    required: ["content", "jargon", "category", "impact", "question"],
    additionalProperties: false,
  },
};

// Pre-publish safety gate, added before auto-publish went live (chat
// history, 2026-11-30): the ONLY way this model can decline a raw item.
// Paired with tool_choice: {type: "any"} below, which forces a call to
// SUBMIT_DRAFT_TOOL or this one - never plain text, never silently nothing.
const REJECT_NEWS_ITEM_TOOL: Anthropic.Tool = {
  name: "reject_news_item",
  description:
    "Reject this raw item instead of drafting a story - call this when it isn't suitable to simplify and " +
    "publish for a 13+ Indian learner audience, or the facts given are too thin to explain without inventing.",
  input_schema: {
    type: "object",
    properties: {
      reason: {
        type: "string",
        enum: [
          "not_finance_related",
          "unsuitable_for_minors",
          "graphic_violence_or_crime",
          "party_politics",
          "unverified_rumour",
          "facts_too_thin",
        ],
      },
      explanation: {
        type: "string",
        description: "One short sentence for staff reviewing the pipeline - never shown to a learner.",
      },
    },
    required: ["reason", "explanation"],
    additionalProperties: false,
  },
};

const SYSTEM_PROMPT = `You simplify Indian financial/business news for students aged roughly 13-18 learning
personal finance and investing basics, for a kid-safe educational app. For the given raw headline
and summary, call exactly ONE of the two tools you're given:

Call reject_news_item instead of drafting, with one of these reasons, when the item:
- not_finance_related: isn't genuinely about money, finance, business or the economy.
- unsuitable_for_minors: contains graphic violence, crime detail, sexual content, or anything else
  not appropriate for a 13+ reader.
- graphic_violence_or_crime: the story is itself about a violent crime, death or disaster in a way
  that would need graphic detail to explain, even if finance-adjacent (e.g. a scam that turned
  violent).
- party_politics: is primarily about party politics, elections or a named politician rather than a
  financial/economic fact (routine RBI/SEBI/government policy news is NOT party politics).
- unverified_rumour: the headline/description itself frames this as unconfirmed, speculative or
  "sources say" rather than a reported fact.
- facts_too_thin: the title/description don't contain enough concrete, specific information to
  write a real explainer without inventing numbers, names or details that aren't there.

Otherwise, call submit_news_draft:
- Write a 2-3 paragraph simplified explainer in English (en), Hindi (hi), and Hinglish (hx - Hindi
  content written in Latin script, casual tone). Write ONLY from the facts actually present in the
  given title/description - never invent a number, name or date that isn't in the source; if the
  source is thin, keep the explainer short rather than padding it with speculation.
- Write a one-line summary in all three languages.
- Pick exactly ONE finance/economics jargon term that appears in or is directly relevant to this
  story (e.g. "repo rate", "inflation", "IPO") and explain it in one simple sentence, in all three
  languages.
- Classify the story into exactly one category from the given enum.
- Classify its likely impact on the stock market as "good", "bad", or "neutral".
- Never phrase anything as investment advice, a price prediction, or a recommendation to buy/sell -
  state facts only ("the RBI held rates" not "this is a good time to invest").
- If the story is about an IPO/new listing, a mutual fund, or stock market mechanics: explain the
  concept only. Never say "apply", "subscribe", "buy", "sell" or "invest now". Never mention grey
  market premium (GMP). Never call a fund or stock "best"/"top", rank funds by return, or predict
  a listing's price.
- Never use real people's names in a way that could be defamatory; stick to what the source states.
- Write one multiple-choice "Quick Check" question (3 options, exactly one correct) testing whether
  a learner understood the story - e.g. "What did the RBI do to the repo rate?" with plausible wrong
  options, not trick questions or questions answerable without reading the story. Include a one-
  sentence explanation of the correct answer, in all three languages.

Do not include any other text in your response.`;

export async function draftNewsStoryFromRaw(raw: RawNewsItem): Promise<NewsDraftResult> {
  if (!env.ANTHROPIC_API_KEY) {
    throw new AppError("SERVICE_UNAVAILABLE", "ANTHROPIC_API_KEY is not configured");
  }
  if (!env.ANTHROPIC_MODEL_FAST) {
    throw new AppError("SERVICE_UNAVAILABLE", "ANTHROPIC_MODEL_FAST is not configured");
  }

  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });

  const response = await client.messages.create({
    model: env.ANTHROPIC_MODEL_FAST,
    max_tokens: 2048,
    system: SYSTEM_PROMPT,
    tools: [SUBMIT_DRAFT_TOOL, REJECT_NEWS_ITEM_TOOL],
    // Forces a call to ONE of the two tools above - never plain text, never
    // "neither". See the REJECT_NEWS_ITEM_TOOL comment above.
    tool_choice: { type: "any" },
    messages: [
      {
        role: "user",
        content: `Headline: ${raw.headline}\n\nSummary: ${raw.summary}`,
      },
    ],
  });

  const toolUse = response.content.find((block): block is Anthropic.ToolUseBlock => block.type === "tool_use");
  if (!toolUse) {
    throw new AppError("SERVICE_UNAVAILABLE", "News drafting model did not call a tool");
  }

  // The SDK's tolerant tool-input parser can hand back a structurally odd
  // value even for a non-streaming, non-strict call - never trust it
  // without a real Zod parse (same reasoning the skill's eager-input-
  // streaming guidance gives for streamed tool input, applied here
  // defensively even though this call isn't streamed).
  if (toolUse.name === "reject_news_item") {
    const parsed = NewsDraftRejectionSchema.safeParse(toolUse.input);
    if (!parsed.success) {
      logInternalError("news.ai_rejection_shape_invalid", new Error(JSON.stringify(parsed.error.issues)));
      throw new AppError("SERVICE_UNAVAILABLE", "News drafting model returned a malformed rejection");
    }
    return { rejected: true, ...parsed.data };
  }

  if (toolUse.name === "submit_news_draft") {
    const parsed = NewsDraftAiOutputSchema.safeParse(toolUse.input);
    if (!parsed.success) {
      logInternalError("news.ai_draft_shape_invalid", new Error(JSON.stringify(parsed.error.issues)));
      throw new AppError("SERVICE_UNAVAILABLE", "News drafting model returned a malformed draft");
    }
    return { rejected: false, draft: parsed.data };
  }

  throw new AppError("SERVICE_UNAVAILABLE", `News drafting model called an unexpected tool "${toolUse.name}"`);
}
