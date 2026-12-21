import { describe, expect, it, vi } from "vitest";

const mockCountCompletedLessonsForUser = vi.fn();
const mockListLessonCompletionTimestampsForUser = vi.fn();
vi.mock("@/server/lesson-progress/repo", () => ({
  countCompletedLessonsForUser: (userId: unknown) => mockCountCompletedLessonsForUser(userId),
  listLessonCompletionTimestampsForUser: (userId: unknown, since: unknown) =>
    mockListLessonCompletionTimestampsForUser(userId, since),
}));

const mockGetQuizAccuracyTotalsForUser = vi.fn();
const mockGetQuizAccuracyTotalsForUserSince = vi.fn();
const mockCountCompletedQuizAttemptsForUser = vi.fn();
const mockGetWorldClearTimestampsForUser = vi.fn();
vi.mock("@/server/quiz-attempts/repo", () => ({
  getQuizAccuracyTotalsForUser: (userId: unknown) => mockGetQuizAccuracyTotalsForUser(userId),
  getQuizAccuracyTotalsForUserSince: (userId: unknown, since: unknown) =>
    mockGetQuizAccuracyTotalsForUserSince(userId, since),
  countCompletedQuizAttemptsForUser: (userId: unknown, since: unknown) =>
    mockCountCompletedQuizAttemptsForUser(userId, since),
  getWorldClearTimestampsForUser: (userId: unknown, passMarkPct: unknown, since: unknown) =>
    mockGetWorldClearTimestampsForUser(userId, passMarkPct, since),
}));

const mockGetStreakStats = vi.fn();
vi.mock("@/server/streaks/service", () => ({
  getStreakStats: (userId: unknown) => mockGetStreakStats(userId),
}));

const mockGetLessonFlowScoringSettings = vi.fn();
vi.mock("@/server/settings/service", () => ({
  getLessonFlowScoringSettings: () => mockGetLessonFlowScoringSettings(),
}));

const mockSumXpTotal = vi.fn();
const mockSumXpSince = vi.fn();
vi.mock("@/server/economy/repo", () => ({
  sumXpTotal: (userId: unknown) => mockSumXpTotal(userId),
  sumXpSince: (userId: unknown, since: unknown) => mockSumXpSince(userId, since),
}));

const mockCountCheersReceivedSince = vi.fn();
const mockCountCheersSentSince = vi.fn();
vi.mock("@/server/arena/repo", () => ({
  countCheersReceivedSince: (userId: unknown, since: unknown) => mockCountCheersReceivedSince(userId, since),
  countCheersSentSince: (userId: unknown, since: unknown) => mockCountCheersSentSince(userId, since),
}));

const mockCountFilledOrdersForUser = vi.fn();
vi.mock("@/server/orders/repo", () => ({
  countFilledOrdersForUser: (userId: unknown, since: unknown) => mockCountFilledOrdersForUser(userId, since),
}));

const mockCountNonPracticePulseCheckCompletionsForUser = vi.fn();
vi.mock("@/server/pulse-check/repo", () => ({
  countNonPracticePulseCheckCompletionsForUser: (userId: unknown, since: unknown) =>
    mockCountNonPracticePulseCheckCompletionsForUser(userId, since),
}));

const mockCountTopNFinishesForUser = vi.fn();
vi.mock("@/server/competitions/repo", () => ({
  countTopNFinishesForUser: (userId: unknown, n: unknown, since: unknown) =>
    mockCountTopNFinishesForUser(userId, n, since),
}));

const mockSumSessionSecondsForUserSince = vi.fn();
vi.mock("@/server/session-time/repo", () => ({
  sumSessionSecondsForUserSince: (userId: unknown, sinceDateIst: unknown) =>
    mockSumSessionSecondsForUserSince(userId, sinceDateIst),
}));

import { istDateStartUtc, istMonthStartUtc, istWeekStartUtc } from "@/lib/ist-date";
import { BADGE_METRIC_EVALUATORS, evaluateConditions, resolveWindowSince } from "./evaluators";
import type { BadgeCondition } from "./schemas";

const USER_ID = "user_1";
const NOW = new Date("2026-03-18T10:00:00Z"); // a Wednesday IST

function condition(overrides: Partial<BadgeCondition> & Pick<BadgeCondition, "metric">): BadgeCondition {
  return { window: "all_time", comparison: ">=", value: 1, ...overrides };
}

describe("resolveWindowSince", () => {
  it("returns null for all_time - no lower bound", () => {
    expect(resolveWindowSince("all_time", undefined, NOW)).toBeNull();
  });

  it("returns IST midnight for day", () => {
    expect(resolveWindowSince("day", undefined, NOW)).toEqual(istDateStartUtc(NOW));
  });

  it("returns the IST Monday start for week", () => {
    expect(resolveWindowSince("week", undefined, NOW)).toEqual(istWeekStartUtc(NOW));
  });

  it("returns the IST calendar month start for month", () => {
    expect(resolveWindowSince("month", undefined, NOW)).toEqual(istMonthStartUtc(NOW));
  });

  it("counts today as day 1 of last_n_days", () => {
    const since = resolveWindowSince("last_n_days", 7, NOW);
    expect(since).toEqual(new Date(istDateStartUtc(NOW).getTime() - 6 * 24 * 60 * 60 * 1000));
  });
});

describe("lessons_completed evaluator", () => {
  it("returns the lifetime completed-lesson count for all_time", async () => {
    mockCountCompletedLessonsForUser.mockResolvedValueOnce(12);
    expect(await BADGE_METRIC_EVALUATORS.lessons_completed(USER_ID, null, condition({ metric: "lessons_completed" }))).toBe(
      12,
    );
  });

  it("counts windowed completions via the timestamp list for a non-all_time window", async () => {
    mockListLessonCompletionTimestampsForUser.mockResolvedValueOnce([new Date(), new Date()]);
    const since = new Date("2026-03-16T00:00:00Z");
    expect(
      await BADGE_METRIC_EVALUATORS.lessons_completed(USER_ID, since, condition({ metric: "lessons_completed" })),
    ).toBe(2);
    expect(mockListLessonCompletionTimestampsForUser).toHaveBeenCalledWith(USER_ID, since);
  });
});

describe("streak_days_longest / streak_days_current evaluators", () => {
  it("reports longest and current independently", async () => {
    mockGetStreakStats.mockResolvedValue({
      learning: { current: 2, longest: 20, freezesLeft: 1 },
      pulseCheck: { current: 0, longest: 0, freezesLeft: 2 },
    });

    expect(
      await BADGE_METRIC_EVALUATORS.streak_days_longest(USER_ID, null, condition({ metric: "streak_days_longest" })),
    ).toBe(20);
    expect(
      await BADGE_METRIC_EVALUATORS.streak_days_current(USER_ID, null, condition({ metric: "streak_days_current" })),
    ).toBe(2);
  });
});

describe("quiz_accuracy_pct evaluator", () => {
  it("computes a rounded percentage for all_time", async () => {
    mockGetQuizAccuracyTotalsForUser.mockResolvedValueOnce({ correct: 2, total: 3 });
    expect(
      await BADGE_METRIC_EVALUATORS.quiz_accuracy_pct(USER_ID, null, condition({ metric: "quiz_accuracy_pct" })),
    ).toBe(67);
  });

  it("returns 0 before any graded question is answered", async () => {
    mockGetQuizAccuracyTotalsForUser.mockResolvedValueOnce({ correct: 0, total: 0 });
    expect(
      await BADGE_METRIC_EVALUATORS.quiz_accuracy_pct(USER_ID, null, condition({ metric: "quiz_accuracy_pct" })),
    ).toBe(0);
  });

  it("uses the windowed totals query when a window is set", async () => {
    mockGetQuizAccuracyTotalsForUserSince.mockResolvedValueOnce({ correct: 1, total: 4 });
    const since = new Date("2026-03-16T00:00:00Z");
    expect(
      await BADGE_METRIC_EVALUATORS.quiz_accuracy_pct(
        USER_ID,
        since,
        condition({ metric: "quiz_accuracy_pct", window: "week" }),
      ),
    ).toBe(25);
  });
});

describe("contest_top_n_finishes evaluator", () => {
  it("passes the condition's params.n rank cutoff through", async () => {
    mockCountTopNFinishesForUser.mockResolvedValueOnce(3);
    const since = new Date("2026-03-01T00:00:00Z");
    const result = await BADGE_METRIC_EVALUATORS.contest_top_n_finishes(
      USER_ID,
      since,
      condition({ metric: "contest_top_n_finishes", params: { n: 10 } }),
    );
    expect(result).toBe(3);
    expect(mockCountTopNFinishesForUser).toHaveBeenCalledWith(USER_ID, 10, since);
  });
});

describe("active_days evaluator", () => {
  it("counts distinct IST calendar days, not raw completion rows", async () => {
    mockListLessonCompletionTimestampsForUser.mockResolvedValueOnce([
      new Date("2026-03-10T05:00:00Z"),
      new Date("2026-03-10T15:00:00Z"), // same IST day as above
      new Date("2026-03-11T05:00:00Z"),
    ]);
    expect(await BADGE_METRIC_EVALUATORS.active_days(USER_ID, null, condition({ metric: "active_days" }))).toBe(2);
  });
});

describe("time_in_app_minutes evaluator", () => {
  it("converts summed seconds to whole minutes", async () => {
    mockSumSessionSecondsForUserSince.mockResolvedValueOnce(150);
    expect(
      await BADGE_METRIC_EVALUATORS.time_in_app_minutes(USER_ID, null, condition({ metric: "time_in_app_minutes" })),
    ).toBe(2);
  });
});

describe("evaluateConditions", () => {
  it("passes only when every condition passes (AND)", async () => {
    mockCountCompletedLessonsForUser.mockResolvedValueOnce(5);
    mockGetQuizAccuracyTotalsForUser.mockResolvedValueOnce({ correct: 9, total: 10 });

    const { passed, conditions } = await evaluateConditions(
      USER_ID,
      [condition({ metric: "lessons_completed", value: 5 }), condition({ metric: "quiz_accuracy_pct", value: 80 })],
      NOW,
    );

    expect(passed).toBe(true);
    expect(conditions).toHaveLength(2);
  });

  it("fails overall when any single condition falls short", async () => {
    mockCountCompletedLessonsForUser.mockResolvedValueOnce(4);
    mockGetQuizAccuracyTotalsForUser.mockResolvedValueOnce({ correct: 9, total: 10 });

    const { passed } = await evaluateConditions(
      USER_ID,
      [condition({ metric: "lessons_completed", value: 5 }), condition({ metric: "quiz_accuracy_pct", value: 80 })],
      NOW,
    );

    expect(passed).toBe(false);
  });
});
