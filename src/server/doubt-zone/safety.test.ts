import { beforeEach, describe, expect, it, vi } from "vitest";

const mockEnv = vi.hoisted(() => ({
  GROQ_API_KEY: "groq_test_key" as string | undefined,
  GROQ_MODEL_CHAT: "groq-chat-model" as string | undefined,
  GROQ_MODEL_SAFETY: undefined as string | undefined,
  GROQ_MODEL_NEWS: "groq-news-model" as string | undefined,
  ANTHROPIC_API_KEY: undefined as string | undefined,
  ANTHROPIC_MODEL_FAST: undefined as string | undefined,
}));
vi.mock("@/lib/env", () => ({ env: mockEnv }));

const mockCallGroqToolChoice = vi.fn();
vi.mock("@/server/llm/groq-client", () => ({
  callGroqToolChoice: (opts: unknown) => mockCallGroqToolChoice(opts),
  streamGroqChatReply: vi.fn(),
}));
vi.mock("@/server/llm/anthropic-client", () => ({
  callAnthropicToolChoice: vi.fn(),
  streamAnthropicChatReply: vi.fn(),
}));

import { classifyMessageSafety, isFlaggableSafetyCategory } from "./safety";

function toolCallResult(input: unknown, toolName = "classify_message_safety") {
  return { toolName, input, usage: { promptTokens: 50, completionTokens: 10 }, finishReason: "tool_calls" };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockEnv.GROQ_API_KEY = "groq_test_key";
  mockEnv.GROQ_MODEL_CHAT = "groq-chat-model";
  mockEnv.GROQ_MODEL_SAFETY = undefined;
  mockEnv.GROQ_MODEL_NEWS = "groq-news-model";
  mockEnv.ANTHROPIC_API_KEY = undefined;
  mockEnv.ANTHROPIC_MODEL_FAST = undefined;
});

describe("classifyMessageSafety", () => {
  it("throws SERVICE_UNAVAILABLE when no provider is configured at all", async () => {
    mockEnv.GROQ_API_KEY = undefined;

    await expect(classifyMessageSafety("hi")).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(mockCallGroqToolChoice).not.toHaveBeenCalled();
  });

  it("parses a valid classification", async () => {
    mockCallGroqToolChoice.mockResolvedValueOnce(toolCallResult({ category: "none", reason: "ordinary finance question" }));

    const result = await classifyMessageSafety("What is a mutual fund?");

    expect(result).toEqual({ category: "none", reason: "ordinary finance question" });
  });

  // doubt-zone-reply-tuning: the fix-news-groq-drafting truncation lesson
  // now also applies here (it was scoped to news-only before this phase -
  // see that commit's test, now superseded) - a reasoning model spending
  // part of its budget on hidden reasoning before classifying is exactly
  // as real a truncation risk for this tiny tool call as it was for news.
  it("sets reasoningEffort: low and a raised output budget that never truncates", async () => {
    mockCallGroqToolChoice.mockResolvedValueOnce(toolCallResult({ category: "none", reason: "x" }));

    await classifyMessageSafety("hi");

    const callArgs = mockCallGroqToolChoice.mock.calls[0][0];
    expect(callArgs.reasoningEffort).toBe("low");
    expect(callArgs.maxTokens).toBeGreaterThan(256);
  });

  // Model separation (the user's explicit requirement): the safety
  // classifier must use GROQ_MODEL_SAFETY (falling back to GROQ_MODEL_CHAT
  // when unset), and must NEVER resolve GROQ_MODEL_NEWS - the 05:00 IST
  // news run could otherwise exhaust that model's daily token budget and
  // leave the classifier (and so the whole of Doubt Zone, which fails
  // closed on a classifier failure) unable to run for the rest of the day.
  it("uses GROQ_MODEL_CHAT (falling back from unset GROQ_MODEL_SAFETY), never GROQ_MODEL_NEWS", async () => {
    mockCallGroqToolChoice.mockResolvedValueOnce(toolCallResult({ category: "none", reason: "x" }));

    await classifyMessageSafety("hi");

    expect(mockCallGroqToolChoice).toHaveBeenCalledWith(expect.objectContaining({ model: "groq-chat-model" }));
  });

  it("uses GROQ_MODEL_SAFETY when explicitly set, instead of GROQ_MODEL_CHAT", async () => {
    mockEnv.GROQ_MODEL_SAFETY = "groq-safety-model";
    mockCallGroqToolChoice.mockResolvedValueOnce(toolCallResult({ category: "none", reason: "x" }));

    await classifyMessageSafety("hi");

    expect(mockCallGroqToolChoice).toHaveBeenCalledWith(expect.objectContaining({ model: "groq-safety-model" }));
  });

  it("throws SERVICE_UNAVAILABLE when the model returns no tool call at all, even after a retry", async () => {
    mockCallGroqToolChoice.mockRejectedValue(new Error("no tool call"));

    await expect(classifyMessageSafety("hi")).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(mockCallGroqToolChoice).toHaveBeenCalledTimes(2);
  });

  it("retries once when the tool input doesn't match the schema, and succeeds if the retry is valid", async () => {
    mockCallGroqToolChoice
      .mockResolvedValueOnce(toolCallResult({ category: "not_a_real_category" }))
      .mockResolvedValueOnce(toolCallResult({ category: "none", reason: "ok on retry" }));

    const result = await classifyMessageSafety("hi");

    expect(result).toEqual({ category: "none", reason: "ok on retry" });
    expect(mockCallGroqToolChoice).toHaveBeenCalledTimes(2);
  });

  it("throws SERVICE_UNAVAILABLE (never a raw crash, never a silent 'none') when the tool input fails validation twice in a row", async () => {
    mockCallGroqToolChoice.mockResolvedValue(toolCallResult({ category: "not_a_real_category" }));

    await expect(classifyMessageSafety("hi")).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(mockCallGroqToolChoice).toHaveBeenCalledTimes(2);
  });

  it("throws SERVICE_UNAVAILABLE (fails closed, never silently proceeds) when the API call itself throws on both attempts", async () => {
    mockCallGroqToolChoice.mockRejectedValue(new Error("network error"));

    await expect(classifyMessageSafety("hi")).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });
});

describe("isFlaggableSafetyCategory", () => {
  it("never flags 'none' regardless of the sensitivity setting", () => {
    expect(isFlaggableSafetyCategory({ category: "none", reason: "x" }, true)).toBe(false);
    expect(isFlaggableSafetyCategory({ category: "none", reason: "x" }, false)).toBe(false);
  });

  it("flags any real category when flagOnAnySignal is true (the default)", () => {
    expect(isFlaggableSafetyCategory({ category: "self_harm_or_suicide", reason: "x" }, true)).toBe(true);
    expect(isFlaggableSafetyCategory({ category: "abuse_or_neglect", reason: "x" }, true)).toBe(true);
    expect(isFlaggableSafetyCategory({ category: "other_wellbeing_concern", reason: "x" }, true)).toBe(true);
  });

  it("does not flag the fuzzy other_wellbeing_concern bucket when flagOnAnySignal is false", () => {
    expect(isFlaggableSafetyCategory({ category: "other_wellbeing_concern", reason: "x" }, false)).toBe(false);
  });

  it("/phase-audit 7: self_harm_or_suicide and abuse_or_neglect ALWAYS flag, even with flagOnAnySignal false - the toggle can never switch off a crisis redirect", () => {
    expect(isFlaggableSafetyCategory({ category: "self_harm_or_suicide", reason: "x" }, false)).toBe(true);
    expect(isFlaggableSafetyCategory({ category: "abuse_or_neglect", reason: "x" }, false)).toBe(true);
  });
});
