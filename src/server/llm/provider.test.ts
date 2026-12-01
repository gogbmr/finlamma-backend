import { beforeEach, describe, expect, it, vi } from "vitest";

const mockEnv = vi.hoisted(() => ({
  LLM_PROVIDER: undefined as "groq" | "anthropic" | undefined,
  GROQ_API_KEY: undefined as string | undefined,
  GROQ_MODEL_NEWS: undefined as string | undefined,
  GROQ_MODEL_CHAT: undefined as string | undefined,
  GROQ_MODEL_SAFETY: undefined as string | undefined,
  ANTHROPIC_API_KEY: undefined as string | undefined,
  ANTHROPIC_MODEL_FAST: undefined as string | undefined,
  ANTHROPIC_MODEL_SMART: undefined as string | undefined,
}));
vi.mock("@/lib/env", () => ({ env: mockEnv }));

const mockCallGroqToolChoice = vi.fn();
const mockStreamGroqChatReply = vi.fn();
vi.mock("./groq-client", () => ({
  callGroqToolChoice: (opts: unknown) => mockCallGroqToolChoice(opts),
  streamGroqChatReply: (opts: unknown) => mockStreamGroqChatReply(opts),
}));

const mockCallAnthropicToolChoice = vi.fn();
const mockStreamAnthropicChatReply = vi.fn();
vi.mock("./anthropic-client", () => ({
  callAnthropicToolChoice: (opts: unknown) => mockCallAnthropicToolChoice(opts),
  streamAnthropicChatReply: (opts: unknown) => mockStreamAnthropicChatReply(opts),
}));

const { callLlmToolChoice, callLlmToolChoiceWithRetry, getLlmProviderKind, streamLlmChatReply } = await import(
  "./provider"
);
const { LlmRateLimitedError } = await import("./types");

function resetEnv() {
  mockEnv.LLM_PROVIDER = undefined;
  mockEnv.GROQ_API_KEY = undefined;
  mockEnv.GROQ_MODEL_NEWS = undefined;
  mockEnv.GROQ_MODEL_CHAT = undefined;
  mockEnv.GROQ_MODEL_SAFETY = undefined;
  mockEnv.ANTHROPIC_API_KEY = undefined;
  mockEnv.ANTHROPIC_MODEL_FAST = undefined;
  mockEnv.ANTHROPIC_MODEL_SMART = undefined;
}

const CALL_OPTS = {
  systemPrompt: "sys",
  userContent: "user",
  tools: [{ name: "t", description: "d", parameters: {} }],
  toolChoice: { type: "any" as const },
  maxTokens: 100,
};

beforeEach(() => {
  vi.clearAllMocks();
  resetEnv();
});

describe("getLlmProviderKind", () => {
  it("defaults to groq when GROQ_API_KEY is set and LLM_PROVIDER is unset", () => {
    mockEnv.GROQ_API_KEY = "gk";
    expect(getLlmProviderKind()).toBe("groq");
  });

  it("defaults to anthropic when GROQ_API_KEY is unset and LLM_PROVIDER is unset", () => {
    expect(getLlmProviderKind()).toBe("anthropic");
  });

  it("LLM_PROVIDER always wins over the GROQ_API_KEY-presence inference", () => {
    mockEnv.GROQ_API_KEY = "gk";
    mockEnv.LLM_PROVIDER = "anthropic";
    expect(getLlmProviderKind()).toBe("anthropic");
  });
});

describe("callLlmToolChoice - provider switch", () => {
  it("calls the Groq client with GROQ_MODEL_NEWS for kind 'news' when Groq is selected", async () => {
    mockEnv.GROQ_API_KEY = "gk";
    mockEnv.GROQ_MODEL_NEWS = "groq-news-model";
    mockCallGroqToolChoice.mockResolvedValueOnce({ toolName: "t", input: {}, usage: { promptTokens: 1, completionTokens: 1 } });

    await callLlmToolChoice("news", CALL_OPTS);

    expect(mockCallGroqToolChoice).toHaveBeenCalledWith(expect.objectContaining({ apiKey: "gk", model: "groq-news-model" }));
    expect(mockCallAnthropicToolChoice).not.toHaveBeenCalled();
  });

  it("calls the Anthropic client with ANTHROPIC_MODEL_FAST for kind 'news' when Groq is not configured", async () => {
    mockEnv.ANTHROPIC_API_KEY = "ak";
    mockEnv.ANTHROPIC_MODEL_FAST = "claude-fast";
    mockCallAnthropicToolChoice.mockResolvedValueOnce({ toolName: "t", input: {}, usage: { promptTokens: 1, completionTokens: 1 } });

    await callLlmToolChoice("news", CALL_OPTS);

    expect(mockCallAnthropicToolChoice).toHaveBeenCalledWith(expect.objectContaining({ apiKey: "ak", model: "claude-fast" }));
    expect(mockCallGroqToolChoice).not.toHaveBeenCalled();
  });

  it("resolves GROQ_MODEL_SAFETY for kind 'safety', falling back to GROQ_MODEL_CHAT when unset", async () => {
    mockEnv.GROQ_API_KEY = "gk";
    mockEnv.GROQ_MODEL_CHAT = "groq-chat-model";
    mockEnv.GROQ_MODEL_SAFETY = undefined;
    mockCallGroqToolChoice.mockResolvedValueOnce({ toolName: "t", input: {}, usage: { promptTokens: 1, completionTokens: 1 } });

    await callLlmToolChoice("safety", CALL_OPTS);

    expect(mockCallGroqToolChoice).toHaveBeenCalledWith(expect.objectContaining({ model: "groq-chat-model" }));
  });

  // The user's explicit requirement: the safety classifier must never
  // share a model (and so a daily token budget) with news drafting.
  it("never resolves GROQ_MODEL_NEWS for kind 'safety', even when GROQ_MODEL_SAFETY is unset", async () => {
    mockEnv.GROQ_API_KEY = "gk";
    mockEnv.GROQ_MODEL_NEWS = "groq-news-model";
    mockEnv.GROQ_MODEL_CHAT = "groq-chat-model";
    mockCallGroqToolChoice.mockResolvedValueOnce({ toolName: "t", input: {}, usage: { promptTokens: 1, completionTokens: 1 } });

    await callLlmToolChoice("safety", CALL_OPTS);

    expect(mockCallGroqToolChoice).not.toHaveBeenCalledWith(expect.objectContaining({ model: "groq-news-model" }));
  });

  it("throws SERVICE_UNAVAILABLE when Groq is selected but GROQ_MODEL_NEWS is unset", async () => {
    mockEnv.GROQ_API_KEY = "gk";

    await expect(callLlmToolChoice("news", CALL_OPTS)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(mockCallGroqToolChoice).not.toHaveBeenCalled();
  });

  it("throws SERVICE_UNAVAILABLE when neither provider's API key is configured", async () => {
    await expect(callLlmToolChoice("news", CALL_OPTS)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });
});

describe("callLlmToolChoiceWithRetry - invalid JSON -> retry once -> fail safely", () => {
  beforeEach(() => {
    mockEnv.GROQ_API_KEY = "gk";
    mockEnv.GROQ_MODEL_NEWS = "groq-news-model";
  });

  it("returns the validated result on the first attempt when it's already valid", async () => {
    mockCallGroqToolChoice.mockResolvedValueOnce({ toolName: "t", input: { ok: true }, usage: { promptTokens: 5, completionTokens: 5 }, finishReason: "tool_calls" });

    const result = await callLlmToolChoiceWithRetry("news", CALL_OPTS, (r) => (r.input as { ok?: boolean }).ok ? "valid" : null);

    expect(result).toEqual({ ok: true, result: "valid", usage: { promptTokens: 5, completionTokens: 5 }, finishReason: "tool_calls" });
    expect(mockCallGroqToolChoice).toHaveBeenCalledTimes(1);
  });

  it("retries exactly once when the first attempt fails validation, and succeeds if the retry is valid", async () => {
    mockCallGroqToolChoice
      .mockResolvedValueOnce({ toolName: "t", input: { ok: false }, usage: { promptTokens: 1, completionTokens: 1 }, finishReason: "tool_calls" })
      .mockResolvedValueOnce({ toolName: "t", input: { ok: true }, usage: { promptTokens: 2, completionTokens: 2 }, finishReason: "tool_calls" });

    const result = await callLlmToolChoiceWithRetry("news", CALL_OPTS, (r) => (r.input as { ok?: boolean }).ok ? "valid" : null);

    expect(result).toEqual({ ok: true, result: "valid", usage: { promptTokens: 2, completionTokens: 2 }, finishReason: "tool_calls" });
    expect(mockCallGroqToolChoice).toHaveBeenCalledTimes(2);
  });

  it("fails safely ({ok: false}, never throws) when both the first attempt AND the retry fail validation", async () => {
    mockCallGroqToolChoice.mockResolvedValue({ toolName: "t", input: { ok: false }, usage: { promptTokens: 1, completionTokens: 1 }, finishReason: "tool_calls" });

    const result = await callLlmToolChoiceWithRetry("news", CALL_OPTS, (r) => (r.input as { ok?: boolean }).ok ? "valid" : null);

    expect(result.ok).toBe(false);
    expect(mockCallGroqToolChoice).toHaveBeenCalledTimes(2); // exactly one retry, never a loop
  });

  it("also retries once when the underlying call itself throws (e.g. no tool call at all) - not just a validation failure", async () => {
    mockCallGroqToolChoice
      .mockRejectedValueOnce(new Error("Groq response did not include a tool call"))
      .mockResolvedValueOnce({ toolName: "t", input: { ok: true }, usage: { promptTokens: 3, completionTokens: 3 }, finishReason: "tool_calls" });

    const result = await callLlmToolChoiceWithRetry("news", CALL_OPTS, (r) => (r.input as { ok?: boolean }).ok ? "valid" : null);

    expect(result).toEqual({ ok: true, result: "valid", usage: { promptTokens: 3, completionTokens: 3 }, finishReason: "tool_calls" });
    expect(mockCallGroqToolChoice).toHaveBeenCalledTimes(2);
  });

  it("fails safely ({ok: false}) with a real lastError when the underlying call throws on both attempts", async () => {
    mockCallGroqToolChoice.mockRejectedValue(new Error("Groq response did not include a tool call"));

    const result = await callLlmToolChoiceWithRetry("news", CALL_OPTS, () => "valid");

    expect(result).toEqual({ ok: false, lastError: "Groq response did not include a tool call" });
    expect(mockCallGroqToolChoice).toHaveBeenCalledTimes(2);
  });
});

describe("429 handling - never retried internally, never looped", () => {
  beforeEach(() => {
    mockEnv.GROQ_API_KEY = "gk";
    mockEnv.GROQ_MODEL_NEWS = "groq-news-model";
  });

  it("propagates LlmRateLimitedError straight through callLlmToolChoice with no internal retry", async () => {
    mockCallGroqToolChoice.mockRejectedValueOnce(new LlmRateLimitedError());

    await expect(callLlmToolChoice("news", CALL_OPTS)).rejects.toBeInstanceOf(LlmRateLimitedError);
    expect(mockCallGroqToolChoice).toHaveBeenCalledTimes(1);
  });

  it("a 429 on the first attempt propagates immediately through callLlmToolChoiceWithRetry too - never treated as 'retry once'", async () => {
    mockCallGroqToolChoice.mockRejectedValueOnce(new LlmRateLimitedError());

    await expect(callLlmToolChoiceWithRetry("news", CALL_OPTS, () => "valid")).rejects.toBeInstanceOf(LlmRateLimitedError);
    expect(mockCallGroqToolChoice).toHaveBeenCalledTimes(1);
  });
});

describe("streamLlmChatReply - always resolves the 'chat' kind", () => {
  it("delegates to the Groq streaming client with GROQ_MODEL_CHAT", async () => {
    mockEnv.GROQ_API_KEY = "gk";
    mockEnv.GROQ_MODEL_CHAT = "groq-chat-model";
    mockStreamGroqChatReply.mockResolvedValueOnce({ aborted: false, text: "hi", usage: { promptTokens: 1, completionTokens: 1 } });

    const onDelta = vi.fn(() => ({ abort: false }));
    const result = await streamLlmChatReply({ systemPrompt: "s", messages: [], maxTokens: 10, onDelta });

    expect(result.text).toBe("hi");
    expect(mockStreamGroqChatReply).toHaveBeenCalledWith(expect.objectContaining({ model: "groq-chat-model", onDelta }));
    expect(mockStreamAnthropicChatReply).not.toHaveBeenCalled();
  });
});
