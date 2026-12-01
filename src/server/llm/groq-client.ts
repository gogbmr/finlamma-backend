// Low-level Groq client - no SDK, just fetch() against Groq's
// OpenAI-compatible REST API (console.groq.com/docs). Deliberately not the
// `openai` or `groq-sdk` package: free-llm-groq's explicit constraint is no
// new dependency, and this surface (tool calling + SSE streaming) is small
// enough to implement directly against the documented wire format.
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

const GROQ_BASE_URL = "https://api.groq.com/openai/v1/chat/completions";

function toGroqTools(tools: LlmToolDef[]) {
  return tools.map((t) => ({
    type: "function" as const,
    function: { name: t.name, description: t.description, parameters: t.parameters },
  }));
}

function toGroqToolChoice(choice: LlmToolChoice) {
  return choice.type === "any" ? "required" : { type: "function" as const, function: { name: choice.name } };
}

function usageFromResponse(usage: { prompt_tokens?: number; completion_tokens?: number } | undefined): LlmUsage {
  return { promptTokens: usage?.prompt_tokens ?? 0, completionTokens: usage?.completion_tokens ?? 0 };
}

// Surfaces Groq's own structured error body (e.g. {error: {message,
// code: "tool_use_failed", failed_generation}}) when present - this is
// what actually distinguishes "ran out of output tokens mid-generation"
// (fix-news-groq-drafting's root cause) from any other 400, both for a
// human reading logs and for news_raw.last_draft_error (item 6).
async function groqFetch(apiKey: string, body: Record<string, unknown>, signal?: AbortSignal): Promise<Response> {
  const response = await fetch(GROQ_BASE_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (response.status === 429) {
    throw new LlmRateLimitedError();
  }
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    const parsed = (() => {
      try {
        return JSON.parse(text) as { error?: { message?: string; code?: string } };
      } catch {
        return null;
      }
    })();
    const detail = parsed?.error ? `${parsed.error.code ?? "error"}: ${parsed.error.message ?? ""}` : text.slice(0, 500);
    throw new Error(`Groq API returned ${response.status}: ${detail}`.trim());
  }
  return response;
}

export async function callGroqToolChoice(opts: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  userContent: string;
  tools: LlmToolDef[];
  toolChoice: LlmToolChoice;
  maxTokens: number;
  // console.groq.com/docs/reasoning - openai/gpt-oss models only, defaults
  // to "medium" when omitted (Groq's own default, not ours).
  reasoningEffort?: LlmReasoningEffort;
}): Promise<LlmToolCallResult> {
  const response = await groqFetch(opts.apiKey, {
    model: opts.model,
    max_tokens: opts.maxTokens,
    messages: [
      { role: "system", content: opts.systemPrompt },
      { role: "user", content: opts.userContent },
    ],
    tools: toGroqTools(opts.tools),
    tool_choice: toGroqToolChoice(opts.toolChoice),
    ...(opts.reasoningEffort ? { reasoning_effort: opts.reasoningEffort } : {}),
  });

  const body = (await response.json()) as {
    choices?: Array<{
      finish_reason?: string;
      message?: { tool_calls?: Array<{ function?: { name?: string; arguments?: string } }> };
    }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const finishReason = body.choices?.[0]?.finish_reason ?? null;
  const toolCall = body.choices?.[0]?.message?.tool_calls?.[0];
  if (!toolCall?.function?.name) {
    throw new Error(`Groq response did not include a tool call (finish_reason=${finishReason})`);
  }

  let input: unknown;
  try {
    input = JSON.parse(toolCall.function.arguments ?? "{}");
  } catch {
    throw new Error(`Groq tool call arguments were not valid JSON (finish_reason=${finishReason})`);
  }

  return { toolName: toolCall.function.name, input, usage: usageFromResponse(body.usage), finishReason };
}

// SSE line iterator - Groq's streaming format is the same
// "data: <json>\n\n" ... "data: [DONE]\n\n" shape OpenAI's API uses.
async function* iterateSseLines(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newlineIndex: number;
      while ((newlineIndex = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, newlineIndex).trim();
        buffer = buffer.slice(newlineIndex + 1);
        if (line) yield line;
      }
    }
  } finally {
    reader.releaseLock();
  }
}

// Streams a free-text chat reply, calling onDelta with the accumulated text
// after every chunk - same shape as reply.ts's existing Anthropic-based
// streamDoubtZoneReply, so the caller's own mid-stream advice-language
// circuit breaker (onDelta returning { abort: true }) works identically
// regardless of provider. stream_options.include_usage asks Groq to emit a
// final usage-bearing chunk (OpenAI-compatible), so real token counts are
// available even in streaming mode.
export async function streamGroqChatReply(opts: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  messages: LlmChatMessage[];
  maxTokens: number;
  // console.groq.com/docs/reasoning - same news-drafting truncation lesson
  // applied to the chat reply (doubt-zone-reply-tuning): "medium" (Groq's
  // default when omitted) spends part of max_tokens on hidden reasoning
  // before the visible reply even starts.
  reasoningEffort?: LlmReasoningEffort;
  onDelta: (accumulatedText: string) => { abort: boolean };
}): Promise<LlmStreamResult> {
  const controller = new AbortController();
  const response = await groqFetch(
    opts.apiKey,
    {
      model: opts.model,
      max_tokens: opts.maxTokens,
      stream: true,
      stream_options: { include_usage: true },
      messages: [{ role: "system", content: opts.systemPrompt }, ...opts.messages],
      ...(opts.reasoningEffort ? { reasoning_effort: opts.reasoningEffort } : {}),
    },
    controller.signal,
  );
  if (!response.body) throw new Error("Groq streaming response had no body");

  let accumulated = "";
  let aborted = false;
  let usage: LlmUsage = { promptTokens: 0, completionTokens: 0 };
  let finishReason: string | null = null;

  for await (const line of iterateSseLines(response.body)) {
    if (!line.startsWith("data: ")) continue;
    const payload = line.slice("data: ".length);
    if (payload === "[DONE]") break;

    let chunk: {
      choices?: Array<{ delta?: { content?: string }; finish_reason?: string | null }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    try {
      chunk = JSON.parse(payload);
    } catch {
      continue; // a malformed keep-alive line - never fatal to the stream
    }

    if (chunk.usage) usage = usageFromResponse(chunk.usage);

    const choice = chunk.choices?.[0];
    if (choice?.finish_reason) finishReason = choice.finish_reason;

    const delta = choice?.delta?.content;
    if (!delta) continue;
    accumulated += delta;

    const decision = opts.onDelta(accumulated);
    if (decision.abort) {
      aborted = true;
      controller.abort();
      break;
    }
  }

  return { aborted, text: accumulated, usage, finishReason };
}
