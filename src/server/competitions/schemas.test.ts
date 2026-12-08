import { describe, expect, it } from "vitest";
import { ContestDraftInputSchema, ForceSettleContestInputSchema } from "./schemas";

const BASE_INPUT = {
  name: { en: "Cup", hi: "Cup", hx: "Cup" },
  instrumentId: "11111111-1111-4111-8111-111111111111",
  windowStart: "2026-10-01T00:00:00.000Z",
  windowEnd: "2026-10-31T00:00:00.000Z",
  criterion: "total_realized_profit" as const,
  entryWindowPct: 50,
  minQualifyingTrades: 3,
  minInvestedVm: 500,
  prizes: [{ rankFrom: 1, rankTo: 10, vmAmount: 500, xpAmount: 50, badgeId: null }],
  rules: { en: "r", hi: "r", hx: "r" },
};

describe("ContestDraftInputSchema", () => {
  it("accepts a valid single-band contest covering ranks 1-10", () => {
    const result = ContestDraftInputSchema.safeParse(BASE_INPUT);
    expect(result.success).toBe(true);
  });

  it("accepts multiple contiguous bands that together stop at rank 10", () => {
    const result = ContestDraftInputSchema.safeParse({
      ...BASE_INPUT,
      prizes: [
        { rankFrom: 1, rankTo: 1, vmAmount: 1000, xpAmount: 200, badgeId: null },
        { rankFrom: 2, rankTo: 10, vmAmount: 200, xpAmount: 20, badgeId: null },
      ],
    });
    expect(result.success).toBe(true);
  });

  it("rejects windowEnd before windowStart", () => {
    const result = ContestDraftInputSchema.safeParse({ ...BASE_INPUT, windowEnd: "2026-09-01T00:00:00.000Z" });
    expect(result.success).toBe(false);
  });

  it("rejects a window shorter than 1 day, with the contest-specific wording", () => {
    const result = ContestDraftInputSchema.safeParse({
      ...BASE_INPUT,
      windowStart: "2026-10-01T00:00:00.000Z",
      windowEnd: "2026-10-01T06:00:00.000Z",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe("The contest window must be at least 1 day long");
    }
  });

  it("rejects prize bands that don't start at rank 1", () => {
    const result = ContestDraftInputSchema.safeParse({
      ...BASE_INPUT,
      prizes: [{ rankFrom: 2, rankTo: 10, vmAmount: 100, badgeId: null }],
    });
    expect(result.success).toBe(false);
  });

  it("rejects prize bands with a gap", () => {
    const result = ContestDraftInputSchema.safeParse({
      ...BASE_INPUT,
      prizes: [
        { rankFrom: 1, rankTo: 2, vmAmount: 100, badgeId: null },
        { rankFrom: 4, rankTo: 10, vmAmount: 50, badgeId: null },
      ],
    });
    expect(result.success).toBe(false);
  });

  it("rejects a band extending past rank 10 - owner decision: contests cap at rank 10", () => {
    const result = ContestDraftInputSchema.safeParse({
      ...BASE_INPUT,
      prizes: [{ rankFrom: 1, rankTo: 11, vmAmount: 100, badgeId: null }],
    });
    expect(result.success).toBe(false);
  });

  it("rejects more than 10 prize bands even before the contiguity check runs", () => {
    const prizes = Array.from({ length: 11 }, (_, i) => ({ rankFrom: i + 1, rankTo: i + 1, vmAmount: 10, badgeId: null }));
    const result = ContestDraftInputSchema.safeParse({ ...BASE_INPUT, prizes });
    expect(result.success).toBe(false);
  });

  it("rejects entryWindowPct outside 1-100", () => {
    expect(ContestDraftInputSchema.safeParse({ ...BASE_INPUT, entryWindowPct: 0 }).success).toBe(false);
    expect(ContestDraftInputSchema.safeParse({ ...BASE_INPUT, entryWindowPct: 101 }).success).toBe(false);
  });

  it("has no virtualCapitalPaise field - contests never expose a sandbox balance to admins", () => {
    const parsed = ContestDraftInputSchema.parse(BASE_INPUT);
    expect(parsed).not.toHaveProperty("virtualCapitalPaise");
  });
});

describe("ForceSettleContestInputSchema", () => {
  it("accepts a positive integer price", () => {
    expect(ForceSettleContestInputSchema.safeParse({ settlementClosingPricePaise: 15_000 }).success).toBe(true);
  });

  it("rejects zero, negative or non-integer prices", () => {
    expect(ForceSettleContestInputSchema.safeParse({ settlementClosingPricePaise: 0 }).success).toBe(false);
    expect(ForceSettleContestInputSchema.safeParse({ settlementClosingPricePaise: -100 }).success).toBe(false);
    expect(ForceSettleContestInputSchema.safeParse({ settlementClosingPricePaise: 15_000.5 }).success).toBe(false);
  });
});
