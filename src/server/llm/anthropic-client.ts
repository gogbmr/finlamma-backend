// Thin wrapper over @anthropic-ai/sdk exposing the exact same
// provider-neutral shape groq-client.ts does, so provider.ts can delegate
// to either one transparently. The existing Anthropic call sites' actual
// behavior (tool_choice: "any" forcing a tool call, streaming with a
// mid-stream abort) is unchanged - this just gives it the shared interface.
import Anthropic from "@anthropic-ai/sdk";
import {
  LlmRateLimitedError,
  type LlmChatMessage,
  type LlmReasoningEffort,
  type LlmStreamResult,
  type LlmToolCallResult,
  type LlmToolChoice,
  type LlmToolDef,
  type LlmUsage,
} from "./types";

function toAnthropicTools(tools: LlmToolDef[]): Anthropic.Tool[] {
  return tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters as Anthropic.Tool["input_schema"] }));
}

function toAnthropicToolChoice(choice: LlmToolChoice): Anthropic.MessageCreateParams["tool_choice"] {
  return choice.type === "any" ? { type: "any" } : { type: "tool", name: choice.name };
}

function usageFrom(usage: { input_tokens: number; output_tokens: number }): LlmUsage {
  return { promptTokens: usage.input_tokens, completionTokens: usage.output_tokens };
}

function isRateLimitError(err: unknown): boolean {
  return err instanceof Anthropic.APIError && err.status === 429;
}

export async function callAnthropicToolChoice(opts: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  userContent: string;
  tools: LlmToolDef[];
  toolChoice: LlmToolChoice;
  maxTokens: number;
  // Groq-only (gpt-oss reasoning_effort) - no Anthropic equivalent, so
  // this is accepted (for a shared call-site signature) and ignored.
  reasoningEffort?: LlmReasoningEffort;
}): Promise<LlmToolCallResult> {
  const client = new Anthropic({ apiKey: opts.apiKey });

  let response: Anthropic.Message;
  try {
    response = await client.messages.create({
      model: opts.model,
      max_tokens: opts.maxTokens,
      system: opts.systemPrompt,
      tools: toAnthropicTools(opts.tools),
      tool_choice: toAnthropicToolChoice(opts.toolChoice),
      messages: [{ role: "user", content: opts.userContent }],
    });
  } catch (err) {
    if (isRateLimitError(err)) throw new LlmRateLimitedError();
    throw err;
  }

  const toolUse = response.content.find((block): block is Anthropic.ToolUseBlock => block.type === "tool_use");
  if (!toolUse) throw new Error(`Anthropic response did not include a tool call (stop_reason=${response.stop_reason})`);

  // stop_reason "max_tokens" is Anthropic's own equivalent of Groq's
  // finish_reason "length" - the same truncation signature, surfaced the
  // same way regardless of provider.
  return { toolName: toolUse.name, input: toolUse.input, usage: usageFrom(response.usage), finishReason: response.stop_reason };
}

export async function streamAnthropicChatReply(opts: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  messages: LlmChatMessage[];
  maxTokens: number;
  // Groq-only (gpt-oss reasoning_effort) - no Anthropic equivalent, so
  // this is accepted (for a shared call-site signature) and ignored.
  reasoningEffort?: LlmReasoningEffort;
  onDelta: (accumulatedText: string) => { abort: boolean };
}): Promise<LlmStreamResult> {
  const client = new Anthropic({ apiKey: opts.apiKey });
  const stream = client.messages.stream({
    model: opts.model,
    max_tokens: opts.maxTokens,
    system: opts.systemPrompt,
    messages: opts.messages,
  });

  let lastSnapshot = "";
  let aborted = false;

  stream.on("text", (_delta, snapshot) => {
    lastSnapshot = snapshot;
    if (aborted) return;
    const decision = opts.onDelta(snapshot);
    if (decision.abort) {
      aborted = true;
      stream.abort();
    }
  });

  let usage: LlmUsage = { promptTokens: 0, completionTokens: 0 };
  let finishReason: string | null = null;
  try {
    const finalMessage = await stream.finalMessage();
    usage = usageFrom(finalMessage.usage);
    finishReason = finalMessage.stop_reason;
  } catch (err) {
    if (!aborted) {
      if (isRateLimitError(err)) throw new LlmRateLimitedError();
      throw err;
    }
    // A deliberate stream.abort() from the circuit breaker rejects
    // finalMessage() the same way a real error would - expected, not a
    // failure to surface. Usage isn't available for an aborted stream;
    // zeroed usage here is an acceptable undercount, since the caller
    // never bills on it today. Same for finishReason - stays null, since
    // an abort was our own choice, never Anthropic's "max_tokens".
  }

  return { aborted, text: lastSnapshot, usage, finishReason };
}
