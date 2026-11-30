import { beforeEach, describe, expect, it, vi } from "vitest";

const mockEnv = vi.hoisted(() => ({
  ANTHROPIC_API_KEY: "ant_test_key" as string | undefined,
  ANTHROPIC_MODEL_FAST: "claude-haiku-4-5" as string | undefined,
}));
vi.mock("@/lib/env", () => ({ env: mockEnv }));

const mockCreate = vi.fn();
vi.mock("@anthropic-ai/sdk", () => ({
  // A real class (not an arrow function) so `new Anthropic(...)` works under
  // the mock the same way it does against the real package.
  default: class {
    messages = { create: mockCreate };
  },
}));

import { draftNewsStoryFromRaw } from "./ai";

const RAW = {
  externalId: "a",
  url: "https://example.com/a",
  headline: "RBI holds repo rate at 5.50%",
  summary: "The RBI's MPC kept the repo rate unchanged.",
  publishedAt: new Date("2026-09-28T04:00:00.000Z"),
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

function toolUseResponse(input: unknown, name = "submit_news_draft") {
  return {
    content: [{ type: "tool_use", name, id: "tu_1", input }],
  };
}

const VALID_REJECTION_INPUT = {
  reason: "not_finance_related",
  explanation: "This is a sports story with no financial content.",
};

beforeEach(() => {
  vi.clearAllMocks();
  mockEnv.ANTHROPIC_API_KEY = "ant_test_key";
  mockEnv.ANTHROPIC_MODEL_FAST = "claude-haiku-4-5";
});

describe("draftNewsStoryFromRaw", () => {
  it("throws SERVICE_UNAVAILABLE when ANTHROPIC_API_KEY is not configured", async () => {
    mockEnv.ANTHROPIC_API_KEY = undefined;

    await expect(draftNewsStoryFromRaw(RAW)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("throws SERVICE_UNAVAILABLE when ANTHROPIC_MODEL_FAST is not configured", async () => {
    mockEnv.ANTHROPIC_MODEL_FAST = undefined;

    await expect(draftNewsStoryFromRaw(RAW)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("parses a valid submit_news_draft tool_use response into { rejected: false, draft }", async () => {
    mockCreate.mockResolvedValueOnce(toolUseResponse(VALID_DRAFT_INPUT));

    const result = await draftNewsStoryFromRaw(RAW);

    expect(result.rejected).toBe(false);
    if (result.rejected) throw new Error("unreachable");
    expect(result.draft.category).toBe("banking_rbi");
    expect(result.draft.jargon.term.en).toBe("repo rate");
    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "claude-haiku-4-5",
        // Forces a call to ONE of the two tools - never plain text, never
        // "neither" (the pre-publish safety gate's whole premise).
        tool_choice: { type: "any" },
      }),
    );
  });

  it("throws SERVICE_UNAVAILABLE when the model returns no tool_use block", async () => {
    mockCreate.mockResolvedValueOnce({ content: [{ type: "text", text: "I refuse." }] });

    await expect(draftNewsStoryFromRaw(RAW)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("throws SERVICE_UNAVAILABLE (never a raw crash) when the tool input doesn't match the schema", async () => {
    mockCreate.mockResolvedValueOnce(toolUseResponse({ content: { headline: "not localized" } }));

    await expect(draftNewsStoryFromRaw(RAW)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  // Data-quality fix: a headline/summary/jargon/question field that's
  // present but blank is a different failure mode from a missing key -
  // LocalizedTextSchema alone ("is this a string?") lets "" through, so
  // this path needs its own non-empty check to reject it.
  it("throws SERVICE_UNAVAILABLE when a localized field is an empty string", async () => {
    mockCreate.mockResolvedValueOnce(
      toolUseResponse({
        ...VALID_DRAFT_INPUT,
        content: { ...VALID_DRAFT_INPUT.content, headline: { en: "", hi: "H", hx: "H" } },
      }),
    );

    await expect(draftNewsStoryFromRaw(RAW)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  // Pre-publish safety gate (chat history, 2026-11-30).
  describe("reject_news_item", () => {
    it("parses a valid reject_news_item tool_use response into { rejected: true, reason, explanation }", async () => {
      mockCreate.mockResolvedValueOnce(toolUseResponse(VALID_REJECTION_INPUT, "reject_news_item"));

      const result = await draftNewsStoryFromRaw(RAW);

      expect(result).toEqual({ rejected: true, ...VALID_REJECTION_INPUT });
    });

    it.each([
      "not_finance_related",
      "unsuitable_for_minors",
      "graphic_violence_or_crime",
      "party_politics",
      "unverified_rumour",
      "facts_too_thin",
    ] as const)("accepts rejection reason %s", async (reason) => {
      mockCreate.mockResolvedValueOnce(
        toolUseResponse({ reason, explanation: "x" }, "reject_news_item"),
      );
      const result = await draftNewsStoryFromRaw(RAW);
      expect(result).toMatchObject({ rejected: true, reason });
    });

    it("throws SERVICE_UNAVAILABLE (never a raw crash) when the rejection input doesn't match the schema", async () => {
      mockCreate.mockResolvedValueOnce(toolUseResponse({ reason: "not_a_real_reason" }, "reject_news_item"));

      await expect(draftNewsStoryFromRaw(RAW)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    });

    it("throws SERVICE_UNAVAILABLE if the model somehow calls a third, unknown tool", async () => {
      mockCreate.mockResolvedValueOnce(toolUseResponse({}, "some_other_tool"));

      await expect(draftNewsStoryFromRaw(RAW)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    });

    it("never produces a draft when rejected - the two outcomes are mutually exclusive", async () => {
      mockCreate.mockResolvedValueOnce(toolUseResponse(VALID_REJECTION_INPUT, "reject_news_item"));

      const result = await draftNewsStoryFromRaw(RAW);

      expect(result.rejected).toBe(true);
      expect("draft" in result).toBe(false);
    });
  });
});
