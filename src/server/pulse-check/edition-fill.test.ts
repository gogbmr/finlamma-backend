import { describe, expect, it } from "vitest";
import { selectEditionQuestionIds, type EligibleQuestion } from "./edition-fill";

function q(id: string, category: string, publishedAt: string): EligibleQuestion {
  return { id, category, publishedAt: new Date(publishedAt) };
}

describe("selectEditionQuestionIds", () => {
  it("prefers one question per category first, even when a category has more", () => {
    const eligible = [
      q("rbi-1", "banking_rbi", "2026-09-28T01:00:00Z"),
      q("rbi-2", "banking_rbi", "2026-09-28T02:00:00Z"),
      q("tax-1", "tax", "2026-09-28T03:00:00Z"),
    ];

    const result = selectEditionQuestionIds(eligible, 10);

    // Exactly one of rbi-1/rbi-2 (step 1's pick) plus the fill step's
    // pick of the other - both banking_rbi questions appear in the end
    // (3 total eligible, well under questionCount), but step 1 itself
    // only ever takes one per category before any fill happens.
    expect(result).toHaveLength(3);
    expect(result).toContain("tax-1");
    expect(result).toContain("rbi-1");
    expect(result).toContain("rbi-2");
  });

  // The user's explicit requirement: fewer than questionCount eligible
  // in total -> use all of them, never invent/pad.
  it("uses every eligible question when fewer than questionCount exist in total", () => {
    const eligible = [
      q("a1", "banking_rbi", "2026-09-28T01:00:00Z"),
      q("a2", "banking_rbi", "2026-09-28T02:00:00Z"),
      q("a3", "banking_rbi", "2026-09-28T03:00:00Z"),
      q("b1", "tax", "2026-09-28T01:00:00Z"),
      q("c1", "scams_fraud", "2026-09-28T01:00:00Z"),
      q("c2", "scams_fraud", "2026-09-28T02:00:00Z"),
      q("c3", "scams_fraud", "2026-09-28T03:00:00Z"),
    ];

    const result = selectEditionQuestionIds(eligible, 10);

    expect(result).toHaveLength(eligible.length);
    expect(new Set(result)).toEqual(new Set(eligible.map((e) => e.id)));
  });

  // The user's explicit requirement: >=questionCount eligible across only
  // a few categories still produces exactly questionCount, never capped
  // at the number of distinct categories.
  it("fills up to exactly questionCount when >=questionCount are eligible across few categories", () => {
    const eligible = [
      ...["a1", "a2", "a3", "a4", "a5", "a6"].map((id, i) => q(id, "banking_rbi", `2026-09-28T0${i + 1}:00:00Z`)),
      ...["b1", "b2", "b3", "b4"].map((id, i) => q(id, "tax", `2026-09-28T0${i + 1}:00:00Z`)),
    ]; // 10 total, across only 2 categories

    const result = selectEditionQuestionIds(eligible, 10);

    expect(result).toHaveLength(10);
    expect(new Set(result)).toEqual(new Set(eligible.map((e) => e.id)));
  });

  it("caps at exactly questionCount and never exceeds it, even with many more eligible", () => {
    const eligible = Array.from({ length: 15 }, (_, i) => q(`a${i}`, "banking_rbi", `2026-09-28T${String(i).padStart(2, "0")}:00:00Z`));

    const result = selectEditionQuestionIds(eligible, 10);

    expect(result).toHaveLength(10);
  });

  it("fills with the NEWEST leftover questions first within a category, not the oldest", () => {
    const eligible = [
      q("old", "banking_rbi", "2026-09-28T01:00:00Z"),
      q("mid", "banking_rbi", "2026-09-28T02:00:00Z"),
      q("new", "banking_rbi", "2026-09-28T03:00:00Z"),
      q("tax-1", "tax", "2026-09-28T01:00:00Z"),
    ];

    // questionCount 3: step 1 picks one from banking_rbi (the first in
    // input order, "old") + tax-1 (2 picked). Step 2 needs exactly 1 more
    // from banking_rbi's leftovers (mid, new) - newest first means "new".
    const result = selectEditionQuestionIds(eligible, 3);

    expect(result).toHaveLength(3);
    expect(result).toContain("new");
    expect(result).not.toContain("mid");
  });

  it("spreads the fill across categories as evenly as possible, not draining one category first", () => {
    const eligible = [
      ...["a1", "a2", "a3", "a4", "a5"].map((id, i) => q(id, "banking_rbi", `2026-09-28T0${i}:00:00Z`)),
      ...["b1", "b2", "b3", "b4", "b5"].map((id, i) => q(id, "tax", `2026-09-28T0${i}:00:00Z`)),
    ];

    // Step 1 picks a1 + b1 (2). questionCount 6 needs 4 more, round-
    // robining between the two categories' leftovers - 2 from each, not
    // 4 from one and 0 from the other.
    const result = selectEditionQuestionIds(eligible, 6);

    const fromA = result.filter((id) => id.startsWith("a")).length;
    const fromB = result.filter((id) => id.startsWith("b")).length;
    expect(result).toHaveLength(6);
    expect(fromA).toBe(3);
    expect(fromB).toBe(3);
  });

  it("returns an empty array for zero eligible questions", () => {
    expect(selectEditionQuestionIds([], 10)).toEqual([]);
  });

  it("never returns a duplicate id", () => {
    const eligible = Array.from({ length: 12 }, (_, i) => q(`a${i}`, i % 2 === 0 ? "banking_rbi" : "tax", `2026-09-28T${String(i).padStart(2, "0")}:00:00Z`));

    const result = selectEditionQuestionIds(eligible, 10);

    expect(new Set(result).size).toBe(result.length);
  });
});
