import { beforeEach, describe, expect, it, vi } from "vitest";

const mockEnv = vi.hoisted(() => ({
  GROQ_API_KEY: "groq_test_key" as string | undefined,
  GROQ_MODEL_CHAT: "groq-chat-model" as string | undefined,
  ANTHROPIC_API_KEY: undefined as string | undefined,
  ANTHROPIC_MODEL_SMART: undefined as string | undefined,
}));
vi.mock("@/lib/env", () => ({ env: mockEnv }));

const mockStreamGroqChatReply = vi.fn();
vi.mock("@/server/llm/groq-client", () => ({
  callGroqToolChoice: vi.fn(),
  streamGroqChatReply: (opts: unknown) => mockStreamGroqChatReply(opts),
}));
vi.mock("@/server/llm/anthropic-client", () => ({
  callAnthropicToolChoice: vi.fn(),
  streamAnthropicChatReply: vi.fn(),
}));

import { findAllDoubtZoneAdvicePhrases, streamDoubtZoneReply } from "./reply";

// A minimal fake matching streamGroqChatReply's real contract (src/server/
// llm/groq-client.ts): replays `chunks`, calling opts.onDelta with each
// cumulative snapshot, and stops/resolves (never throws) the moment
// onDelta returns { abort: true } - exactly how the real SSE loop reacts
// to the mid-stream advice-language circuit breaker in reply.ts.
function fakeGroqStream(chunks: string[]) {
  return async (opts: { onDelta: (accumulated: string) => { abort: boolean } }) => {
    let acc = "";
    for (const chunk of chunks) {
      acc += chunk;
      const decision = opts.onDelta(acc);
      if (decision.abort) return { aborted: true, text: acc, usage: { promptTokens: 20, completionTokens: 15 } };
    }
    return { aborted: false, text: acc, usage: { promptTokens: 20, completionTokens: 15 } };
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockEnv.GROQ_API_KEY = "groq_test_key";
  mockEnv.GROQ_MODEL_CHAT = "groq-chat-model";
  mockEnv.ANTHROPIC_API_KEY = undefined;
  mockEnv.ANTHROPIC_MODEL_SMART = undefined;
});

describe("findAllDoubtZoneAdvicePhrases", () => {
  it("matches the shared advice-language list", () => {
    expect(findAllDoubtZoneAdvicePhrases("This is a sure shot winner")).toContain("sure shot");
  });

  it("matches doubt-zone-specific conversational advice phrasing", () => {
    expect(findAllDoubtZoneAdvicePhrases("You should buy this stock now")).toContain("you should buy");
  });

  it("returns empty for ordinary educational text", () => {
    expect(findAllDoubtZoneAdvicePhrases("A stock represents partial ownership of a company.")).toEqual([]);
  });
});

describe("streamDoubtZoneReply", () => {
  it("throws SERVICE_UNAVAILABLE when no provider is configured at all", async () => {
    mockEnv.GROQ_API_KEY = undefined;

    await expect(streamDoubtZoneReply({ systemPrompt: "s", messages: [] }, () => {})).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
    });
    expect(mockStreamGroqChatReply).not.toHaveBeenCalled();
  });

  it("streams accumulated deltas and resolves ok for clean text", async () => {
    mockStreamGroqChatReply.mockImplementationOnce(fakeGroqStream(["A stock ", "is a share ", "of a company."]));
    const deltas: string[] = [];

    const result = await streamDoubtZoneReply({ systemPrompt: "s", messages: [] }, (snapshot) =>
      deltas.push(snapshot),
    );

    expect(result).toEqual({ kind: "ok", text: "A stock is a share of a company." });
    expect(deltas).toEqual(["A stock ", "A stock is a share ", "A stock is a share of a company."]);
  });

  // doubt-zone-reply-tuning: same truncation lesson as news drafting -
  // "low" reasoning_effort and a lowered output cap (short answers never
  // need 1024) on the one call that produces the learner-visible reply.
  it("caps output tokens for short replies and sets reasoningEffort: low", async () => {
    mockStreamGroqChatReply.mockImplementationOnce(fakeGroqStream(["A short reply."]));

    await streamDoubtZoneReply({ systemPrompt: "s", messages: [] }, () => {});

    expect(mockStreamGroqChatReply).toHaveBeenCalledWith(
      expect.objectContaining({ maxTokens: 400, reasoningEffort: "low" }),
    );
  });

  // The user's explicit requirement: the Groq chat path MUST keep the
  // mid-stream advice-phrase abort - same behavior as reply.ts's own
  // onDelta circuit breaker now feeds into provider.ts's streamLlmChatReply
  // (src/server/doubt-zone/reply.ts, the onDelta callback passed to
  // streamLlmChatReply), which either client (groq-client.ts's SSE loop or
  // anthropic-client.ts's stream.abort()) honors identically.
  it("cuts the stream and reports matched phrases when advice-like language appears, never forwarding it", async () => {
    mockStreamGroqChatReply.mockImplementationOnce(fakeGroqStream(["Great question! ", "You should buy this stock today."]));
    const deltas: string[] = [];

    const result = await streamDoubtZoneReply({ systemPrompt: "s", messages: [] }, (snapshot) =>
      deltas.push(snapshot),
    );

    expect(result.kind).toBe("cut_for_advice_language");
    if (result.kind === "cut_for_advice_language") {
      expect(result.matchedPhrases).toContain("you should buy");
    }
    expect(deltas.some((d) => d.toLowerCase().includes("you should buy"))).toBe(false);
  });

  it("stops calling onDelta the instant advice-like language is detected, never forwarding even the triggering chunk", async () => {
    mockStreamGroqChatReply.mockImplementationOnce(fakeGroqStream(["Safe part. ", "You should buy now.", " more text that must never stream"]));
    const deltas: string[] = [];

    await streamDoubtZoneReply({ systemPrompt: "s", messages: [] }, (snapshot) => deltas.push(snapshot));

    expect(deltas).toEqual(["Safe part. "]);
  });

  it("throws SERVICE_UNAVAILABLE (never a raw crash) on a real stream failure", async () => {
    mockStreamGroqChatReply.mockRejectedValueOnce(new Error("network error"));

    await expect(streamDoubtZoneReply({ systemPrompt: "s", messages: [] }, () => {})).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
    });
  });

  describe("provider switch", () => {
    it("uses the Anthropic client instead when GROQ_API_KEY is unset but ANTHROPIC_API_KEY is set", async () => {
      mockEnv.GROQ_API_KEY = undefined;
      mockEnv.ANTHROPIC_API_KEY = "ant_test_key";
      mockEnv.ANTHROPIC_MODEL_SMART = "claude-sonnet-test";
      const anthropicModule = await import("@/server/llm/anthropic-client");
      vi.mocked(anthropicModule.streamAnthropicChatReply).mockResolvedValueOnce({
        aborted: false,
        text: "hi there",
        usage: { promptTokens: 1, completionTokens: 1 },
        finishReason: "end_turn",
      });

      const result = await streamDoubtZoneReply({ systemPrompt: "s", messages: [] }, () => {});

      expect(result).toEqual({ kind: "ok", text: "hi there" });
      expect(mockStreamGroqChatReply).not.toHaveBeenCalled();
      expect(anthropicModule.streamAnthropicChatReply).toHaveBeenCalledWith(
        expect.objectContaining({ model: "claude-sonnet-test" }),
      );
    });
  });
});
