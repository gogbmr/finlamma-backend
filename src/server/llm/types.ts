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

export type LlmToolCallResult = {
  toolName: string;
  input: unknown;
  usage: LlmUsage;
};

export type LlmChatMessage = { role: "user" | "assistant"; content: string };

export type LlmUsage = { promptTokens: number; completionTokens: number };

export type LlmStreamResult = { aborted: boolean; text: string; usage: LlmUsage };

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
