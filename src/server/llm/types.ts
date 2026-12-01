export type LlmProviderKind = "groq" | "anthropic";

// Shared, provider-neutral shapes for src/server/llm/provider.ts. Both
// Anthropic's `input_schema` and OpenAI/Groq's `function.parameters` are
// plain JSON Schema objects, so the SAME tool-parameter object a caller
// already built (e.g. news/ai.ts's SUBMIT_DRAFT_TOOL) works unmodified for
// either provider - only the request envelope around it differs per
// provider client.
export type LlmToolDef = {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
};

export type LlmToolChoice = { type: "any" } | { type: "specific"; name: string };

// Groq-only (console.groq.com/docs/reasoning): openai/gpt-oss models
// default to "medium" reasoning_effort, which spends some of max_tokens on
// hidden reasoning BEFORE the actual tool-call output - a real cause of
// news drafting's output truncation (fix-news-groq-drafting). Anthropic's
// client ignores this field entirely (Claude has no equivalent knob) -
// it's typed on the shared call options so provider.ts can thread it
// through for callers that need it (news), while callers that don't pass
// it (safety, chat) get Groq's own default behavior unchanged.
export type LlmReasoningEffort = "low" | "medium" | "high";

export type LlmToolCallResult = {
  toolName: string;
  input: unknown;
  usage: LlmUsage;
  // Groq/OpenAI-shape "stop"/"length"/"tool_calls"/etc - null for
  // Anthropic (no equivalent field). "length" is the direct signature of
  // the news-drafting truncation bug (fix-news-groq-drafting) - surfaced
  // so a caller can tell "ran out of output budget" apart from any other
  // failure in its own error/diagnostic logging.
  finishReason: string | null;
};

export type LlmChatMessage = { role: "user" | "assistant"; content: string };

export type LlmUsage = { promptTokens: number; completionTokens: number };

// finishReason: same Groq/OpenAI "stop"/"length"/etc shape as
// LlmToolCallResult's, null for Anthropic's stream only when the circuit
// breaker aborted it before a stop_reason was ever assigned (doubt-zone-
// reply-tuning - same truncation signature news drafting already uses
// this field for, "length" means the reply cap was hit mid-generation).
export type LlmStreamResult = { aborted: boolean; text: string; usage: LlmUsage; finishReason: string | null };

// Thrown by a provider client specifically for HTTP 429. Callers never
// retry on this internally (news relies on Inngest's own step retry/
// backoff; Doubt Zone's existing catch-all failure path already produces
// the "try again" fallback regardless of cause) - this type exists only so
// a caller COULD distinguish it later, not because either caller needs to
// today.
export class LlmRateLimitedError extends Error {
  constructor(message = "LLM provider rate limited (429)") {
    super(message);
    this.name = "LlmRateLimitedError";
  }
}
