import { beforeEach, describe, expect, it, vi } from "vitest";

const mockEnv = vi.hoisted(() => ({
  LLM_PROVIDER: undefined as "groq" | "anthropic" | undefined,
  GROQ_API_KEY: "groq_test_key" as string | undefined,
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

import { draftNewsStoryFromRaw } from "./ai";

const RAW = {
  externalId: "a",
  url: "https://example.com/a",
  headline: "RBI holds repo rate at 5.50%",
  summary: "The RBI's MPC kept the repo rate unchanged.",
  publishedAt: new Date("2026-09-28T04:00:00.000Z"),
  imageUrl: null,
  sourceName: null,
};

const VALID_DRAFT_INPUT = {
  content: {
    headline: { en: "H", hi: "H", hx: "H" },
    summary: { en: "S", hi: "S", hx: "S" },
    body: [{ en: "Body.", hi: "x", hx: "x" }],
  },
  jargon: { term: { en: "repo rate", hi: "x", hx: "x" }, explanation: { en: "x", hi: "x", hx: "x" } },
  category: "banking_rbi",
  impact: "neutral",
  question: {
    prompt: { en: "What did the RBI do?", hi: "x", hx: "x" },
    options: [
      { en: "Held the rate", hi: "x", hx: "x" },
      { en: "Raised the rate", hi: "x", hx: "x" },
      { en: "Cut the rate", hi: "x", hx: "x" },
    ],
    correctIndex: 0,
    explanation: { en: "x", hi: "x", hx: "x" },
  },
};

function toolCallResult(input: unknown, toolName = "submit_news_draft") {
  return { toolName, input, usage: { promptTokens: 400, completionTokens: 300 }, finishReason: "tool_calls" };
}

const VALID_REJECTION_INPUT = {
  reason: "not_finance_related",
  explanation: "This is a sports story with no financial content.",
};

beforeEach(() => {
  vi.clearAllMocks();
  mockEnv.LLM_PROVIDER = undefined;
  mockEnv.GROQ_API_KEY = "groq_test_key";
  mockEnv.GROQ_MODEL_NEWS = "groq-news-model";
  mockEnv.ANTHROPIC_API_KEY = undefined;
  mockEnv.ANTHROPIC_MODEL_FAST = undefined;
});

describe("draftNewsStoryFromRaw", () => {
  it("throws SERVICE_UNAVAILABLE when no provider is configured at all", async () => {
    mockEnv.GROQ_API_KEY = undefined;

    await expect(draftNewsStoryFromRaw(RAW)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(mockCallGroqToolChoice).not.toHaveBeenCalled();
  });

  it("throws SERVICE_UNAVAILABLE when GROQ_MODEL_NEWS is not configured", async () => {
    mockEnv.GROQ_MODEL_NEWS = undefined;

    await expect(draftNewsStoryFromRaw(RAW)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(mockCallGroqToolChoice).not.toHaveBeenCalled();
  });

  it("parses a valid submit_news_draft tool call into { rejected: false, draft }, sending only headline+summary", async () => {
    mockCallGroqToolChoice.mockResolvedValueOnce(toolCallResult(VALID_DRAFT_INPUT));

    const result = await draftNewsStoryFromRaw(RAW);

    expect(result.rejected).toBe(false);
    if (result.rejected) throw new Error("unreachable");
    expect(result.draft.category).toBe("banking_rbi");
    expect(result.draft.jargon.term.en).toBe("repo rate");
    expect(mockCallGroqToolChoice).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "groq-news-model",
        // Forces a call to ONE of the two tools - never plain text, never
        // "neither" (the pre-publish safety gate's whole premise).
        toolChoice: { type: "any" },
        // fix-news-groq-drafting: news-specific, lowest Groq exposes for
        // gpt-oss - reduces the hidden-reasoning token spend that was
        // eating into the output budget and causing truncation.
        reasoningEffort: "low",
        // Real measured value (1200 truncated; 2500 is the lowest that
        // finished every real test call with headroom - see ai.ts).
        maxTokens: 2500,
        // Title + description only - never the full article body (NewsData's
        // free plan doesn't return one anyway, and this keeps prompt tokens
        // small against the 8K TPM free-tier ceiling).
        userContent: `Headline: ${RAW.headline}\n\nSummary: ${RAW.summary}`,
      }),
    );
  });

  it("throws SERVICE_UNAVAILABLE when the model returns no tool call at all, even after a retry", async () => {
    mockCallGroqToolChoice.mockRejectedValue(new Error("Groq response did not include a tool call"));

    await expect(draftNewsStoryFromRaw(RAW)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  // Structured output validated with zod; invalid -> retry once -> fail
  // safely (never publish). This is the "invalid JSON" path end to end
  // through draftNewsStoryFromRaw, not just provider.ts's generic retry
  // helper (already unit-tested in src/server/llm/provider.test.ts).
  it("retries once when the tool input doesn't match the schema, and succeeds if the retry is valid", async () => {
    mockCallGroqToolChoice
      .mockResolvedValueOnce(toolCallResult({ content: { headline: "not localized" } }))
      .mockResolvedValueOnce(toolCallResult(VALID_DRAFT_INPUT));

    const result = await draftNewsStoryFromRaw(RAW);

    expect(result.rejected).toBe(false);
    expect(mockCallGroqToolChoice).toHaveBeenCalledTimes(2);
  });

  it("throws SERVICE_UNAVAILABLE (never a raw crash, never publishes) when the tool input fails validation twice in a row", async () => {
    mockCallGroqToolChoice.mockResolvedValue(toolCallResult({ content: { headline: "not localized" } }));

    await expect(draftNewsStoryFromRaw(RAW)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(mockCallGroqToolChoice).toHaveBeenCalledTimes(2);
  });

  // Data-quality fix: a headline/summary/jargon/question field that's
  // present but blank is a different failure mode from a missing key -
  // LocalizedTextSchema alone ("is this a string?") lets "" through, so
  // this path needs its own non-empty check to reject it.
  it("treats an empty-string localized field as invalid (retries, then fails safely if still blank)", async () => {
    mockCallGroqToolChoice.mockResolvedValue(
      toolCallResult({
        ...VALID_DRAFT_INPUT,
        content: { ...VALID_DRAFT_INPUT.content, headline: { en: "", hi: "H", hx: "H" } },
      }),
    );

    await expect(draftNewsStoryFromRaw(RAW)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  // Pre-publish safety gate (chat history, 2026-11-30).
  describe("reject_news_item", () => {
    it("parses a valid reject_news_item tool call into { rejected: true, reason, explanation }", async () => {
      mockCallGroqToolChoice.mockResolvedValueOnce(toolCallResult(VALID_REJECTION_INPUT, "reject_news_item"));

      const result = await draftNewsStoryFromRaw(RAW);

      expect(result).toEqual({ rejected: true, ...VALID_REJECTION_INPUT, usage: { promptTokens: 400, completionTokens: 300 } });
    });

    it.each([
      "not_finance_related",
      "unsuitable_for_minors",
      "graphic_violence_or_crime",
      "party_politics",
      "unverified_rumour",
      "facts_too_thin",
    ] as const)("accepts rejection reason %s", async (reason) => {
      mockCallGroqToolChoice.mockResolvedValueOnce(toolCallResult({ reason, explanation: "x" }, "reject_news_item"));
      const result = await draftNewsStoryFromRaw(RAW);
      expect(result).toMatchObject({ rejected: true, reason });
    });

    it("throws SERVICE_UNAVAILABLE (never a raw crash) when the rejection input fails validation twice in a row", async () => {
      mockCallGroqToolChoice.mockResolvedValue(toolCallResult({ reason: "not_a_real_reason" }, "reject_news_item"));

      await expect(draftNewsStoryFromRaw(RAW)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    });

    it("throws SERVICE_UNAVAILABLE if the model somehow calls a third, unknown tool (both attempts)", async () => {
      mockCallGroqToolChoice.mockResolvedValue(toolCallResult({}, "some_other_tool"));

      await expect(draftNewsStoryFromRaw(RAW)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    });

    it("never produces a draft when rejected - the two outcomes are mutually exclusive", async () => {
      mockCallGroqToolChoice.mockResolvedValueOnce(toolCallResult(VALID_REJECTION_INPUT, "reject_news_item"));

      const result = await draftNewsStoryFromRaw(RAW);

      expect(result.rejected).toBe(true);
      expect("draft" in result).toBe(false);
    });
  });

  describe("provider switch", () => {
    it("uses the Anthropic client instead when GROQ_API_KEY is unset but ANTHROPIC_API_KEY is set", async () => {
      mockEnv.GROQ_API_KEY = undefined;
      mockEnv.ANTHROPIC_API_KEY = "ant_test_key";
      mockEnv.ANTHROPIC_MODEL_FAST = "claude-haiku-4-5";
      const anthropicModule = await import("@/server/llm/anthropic-client");
      vi.mocked(anthropicModule.callAnthropicToolChoice).mockResolvedValueOnce(toolCallResult(VALID_DRAFT_INPUT));

      const result = await draftNewsStoryFromRaw(RAW);

      expect(result.rejected).toBe(false);
      expect(mockCallGroqToolChoice).not.toHaveBeenCalled();
      expect(anthropicModule.callAnthropicToolChoice).toHaveBeenCalledWith(
        expect.objectContaining({ model: "claude-haiku-4-5" }),
      );
    });
  });
});
