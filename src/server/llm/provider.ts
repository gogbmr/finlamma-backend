// The one place that decides Groq vs Anthropic and which model/key a given
// call uses - every domain (news drafting, Doubt Zone chat, Doubt Zone
// safety classification) goes through this file, never constructs a
// provider client directly. Each "kind" resolves its OWN key+model pair
// deliberately: GROQ_MODEL_SAFETY defaults to GROQ_MODEL_CHAT (never to
// GROQ_MODEL_NEWS) so the Doubt Zone safety classifier - which must run
// correctly every time a learner messages, all day - never shares a
// free-tier daily token budget with the once-a-day news drafting run.
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { logInternalError } from "@/lib/http";
import { callAnthropicToolChoice, streamAnthropicChatReply } from "./anthropic-client";
import { callGroqToolChoice, streamGroqChatReply } from "./groq-client";
import {
  LlmRateLimitedError,
  type LlmChatMessage,
  type LlmProviderKind,
  type LlmReasoningEffort,
  type LlmStreamResult,
  type LlmToolCallResult,
  type LlmToolChoice,
  type LlmToolDef,
  type LlmUsage,
} from "./types";

export type { LlmProviderKind };

export type LlmCallKind = "news" | "chat" | "safety";

// Unset -> "groq" when GROQ_API_KEY is present (the new free default),
// else "anthropic" (so an existing Anthropic-only deployment keeps working
// unchanged with no env var added at all). LLM_PROVIDER, when set, always
// wins over this inference either way.
export function getLlmProviderKind(): LlmProviderKind {
  if (env.LLM_PROVIDER) return env.LLM_PROVIDER;
  return env.GROQ_API_KEY ? "groq" : "anthropic";
}

type ResolvedLlmConfig = { provider: LlmProviderKind; apiKey: string; model: string };

function resolveLlmConfig(kind: LlmCallKind): ResolvedLlmConfig {
  const provider = getLlmProviderKind();

  if (provider === "groq") {
    if (!env.GROQ_API_KEY) throw new AppError("SERVICE_UNAVAILABLE", "GROQ_API_KEY is not configured");
    const model = kind === "news" ? env.GROQ_MODEL_NEWS : kind === "chat" ? env.GROQ_MODEL_CHAT : env.GROQ_MODEL_SAFETY ?? env.GROQ_MODEL_CHAT;
    if (!model) {
      const varName = kind === "news" ? "GROQ_MODEL_NEWS" : "GROQ_MODEL_CHAT";
      throw new AppError("SERVICE_UNAVAILABLE", `${varName} is not configured`);
    }
    return { provider, apiKey: env.GROQ_API_KEY, model };
  }

  if (!env.ANTHROPIC_API_KEY) throw new AppError("SERVICE_UNAVAILABLE", "ANTHROPIC_API_KEY is not configured");
  // Anthropic path unchanged from before free-llm-groq: FAST for news and
  // the safety classifier, SMART for the actual chat reply.
  const model = kind === "chat" ? env.ANTHROPIC_MODEL_SMART : env.ANTHROPIC_MODEL_FAST;
  if (!model) {
    const varName = kind === "chat" ? "ANTHROPIC_MODEL_SMART" : "ANTHROPIC_MODEL_FAST";
    throw new AppError("SERVICE_UNAVAILABLE", `${varName} is not configured`);
  }
  return { provider, apiKey: env.ANTHROPIC_API_KEY, model };
}

export async function callLlmToolChoice(
  kind: LlmCallKind,
  opts: {
    systemPrompt: string;
    userContent: string;
    tools: LlmToolDef[];
    toolChoice: LlmToolChoice;
    maxTokens: number;
    reasoningEffort?: LlmReasoningEffort;
  },
): Promise<LlmToolCallResult> {
  const cfg = resolveLlmConfig(kind);
  const callOpts = { apiKey: cfg.apiKey, model: cfg.model, ...opts };
  return cfg.provider === "groq" ? callGroqToolChoice(callOpts) : callAnthropicToolChoice(callOpts);
}

export type LlmStructuredOutcome<T> =
  | { ok: true; result: T; usage: LlmUsage; finishReason: string | null }
  | { ok: false; lastError: string };

// Structured-output calls validated with zod: invalid -> retry once ->
// fail safely. `validate` returns null for "didn't match the expected
// shape" - the caller decides what "fail safely" means for its own domain
// (news: skip the item, never publish; the safety classifier: throw, which
// already fails closed per its own existing design). The retry covers BOTH
// failure modes - a response that came back but failed validation, and the
// call itself throwing (e.g. no tool call at all) - with one exception:
// LlmRateLimitedError (429) is never retried here, on either attempt, and
// always propagates immediately (news relies on Inngest's own step retry/
// backoff for that; Doubt Zone's existing catch-all failure path already
// produces its "try again" fallback regardless of cause). On total
// failure, `lastError` carries a short, secret-free summary (never the raw
// API key or request body) of the LAST attempt's problem, so a caller that
// wants to persist why (news_raw.last_draft_error, fix-news-groq-drafting)
// has something real to store instead of just "it failed".
export async function callLlmToolChoiceWithRetry<T>(
  kind: LlmCallKind,
  opts: {
    systemPrompt: string;
    userContent: string;
    tools: LlmToolDef[];
    toolChoice: LlmToolChoice;
    maxTokens: number;
    reasoningEffort?: LlmReasoningEffort;
  },
  validate: (result: LlmToolCallResult) => T | null,
): Promise<LlmStructuredOutcome<T>> {
  let lastError = "unknown error";
  for (let attempt = 1; attempt <= 2; attempt++) {
    let callResult: LlmToolCallResult;
    try {
      callResult = await callLlmToolChoice(kind, opts);
    } catch (err) {
      if (err instanceof LlmRateLimitedError) throw err;
      lastError = err instanceof Error ? err.message : String(err);
      if (attempt === 2) return { ok: false, lastError };
      logInternalError(`llm.${kind}_call_failed`, err instanceof Error ? err : new Error(String(err)));
      continue;
    }

    const valid = validate(callResult);
    if (valid !== null) return { ok: true, result: valid, usage: callResult.usage, finishReason: callResult.finishReason };
    lastError = `structured output failed validation (finish_reason=${callResult.finishReason})`;
    if (attempt === 2) return { ok: false, lastError };
    logInternalError(`llm.${kind}_structured_output_invalid`, new Error("first attempt failed validation - retrying once"));
  }
  return { ok: false, lastError };
}

// Doubt Zone's only streaming consumer - always resolves the "chat" kind
// (GROQ_MODEL_CHAT / ANTHROPIC_MODEL_SMART), since this is the one call
// that produces the learner-visible reply. onDelta's return value is the
// SAME mid-stream circuit breaker shape reply.ts's advice-language check
// already uses - { abort: true } stops the stream immediately, on either
// provider.
export async function streamLlmChatReply(opts: {
  systemPrompt: string;
  messages: LlmChatMessage[];
  maxTokens: number;
  reasoningEffort?: LlmReasoningEffort;
  onDelta: (accumulatedText: string) => { abort: boolean };
}): Promise<LlmStreamResult> {
  const cfg = resolveLlmConfig("chat");
  const callOpts = { apiKey: cfg.apiKey, model: cfg.model, ...opts };
  return cfg.provider === "groq" ? streamGroqChatReply(callOpts) : streamAnthropicChatReply(callOpts);
}
