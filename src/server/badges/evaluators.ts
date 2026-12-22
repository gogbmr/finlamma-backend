import { DB_CONCURRENCY_LIMIT, runWithConcurrencyLimit } from "@/lib/concurrency-limit";
import { istDateStartUtc, istMonthStartUtc, istWeekStartUtc } from "@/lib/ist-date";
import { countTopNFinishesForUser } from "@/server/competitions/repo";
import { sumXpSince, sumXpTotal } from "@/server/economy/repo";
import { countCheersReceivedSince, countCheersSentSince } from "@/server/arena/repo";
import {
  countCompletedLessonsForUser,
  listLessonCompletionTimestampsForUser,
} from "@/server/lesson-progress/repo";
import { countFilledOrdersForUser } from "@/server/orders/repo";
import { countNonPracticePulseCheckCompletionsForUser } from "@/server/pulse-check/repo";
import {
  countCompletedQuizAttemptsForUser,
  getQuizAccuracyTotalsForUser,
  getQuizAccuracyTotalsForUserSince,
  getWorldClearTimestampsForUser,
} from "@/server/quiz-attempts/repo";
import { sumSessionSecondsForUserSince } from "@/server/session-time/repo";
import { getLessonFlowScoringSettings } from "@/server/settings/service";
import { getStreakStats } from "@/server/streaks/service";
import type { BadgeCondition, BadgeMetric, BadgeWindow } from "./schemas";

// badge-conditions: turns a condition's window into a `since` boundary -
// null means "no lower bound" (all_time). week/month both follow
// CLAUDE.md's "compute in Asia/Kolkata" rule and only ever report the
// CURRENT period (no backfill of a period already underway when a
// condition is added or evaluated) - week = IST Monday-Sunday, same as
// Arena's own istWeekStartUtc; month = IST calendar month.
export function resolveWindowSince(window: BadgeWindow, windowDays: number | undefined, now: Date): Date | null {
  switch (window) {
    case "all_time":
      return null;
    case "day":
      return istDateStartUtc(now);
    case "week":
      return istWeekStartUtc(now);
    case "month":
      return istMonthStartUtc(now);
    case "last_n_days": {
      // Trailing window counting today as day 1 - e.g. windowDays=7 covers
      // today and the 6 days before it.
      const days = windowDays ?? 1;
      return new Date(istDateStartUtc(now).getTime() - (days - 1) * 24 * 60 * 60 * 1000);
    }
  }
}

const EPOCH = new Date(0);

// One evaluator per metric - returns this user's current value for that
// metric, as of `since` (null = all_time). Every metric is listed here even
// when an evaluator is trivial, so BADGE_METRIC_EVALUATORS stays a total
// map (adding a metric to BadgeMetricEnum without adding its evaluator is a
// type error, not a silent runtime gap).
export const BADGE_METRIC_EVALUATORS: Record<
  BadgeMetric,
  (userId: string, since: Date | null, condition: BadgeCondition) => Promise<number>
> = {
  lessons_completed: async (userId, since) =>
    since === null
      ? countCompletedLessonsForUser(userId)
      : (await listLessonCompletionTimestampsForUser(userId, since)).length,

  worlds_cleared: async (userId, since) => {
    const { bossQuizPassMarkPct } = await getLessonFlowScoringSettings();
    const timestamps = await getWorldClearTimestampsForUser(userId, bossQuizPassMarkPct, since ?? undefined);
    return timestamps.length;
  },

  // all_time only (enforced by BadgeConditionSchema) - a streak length is a
  // snapshot, not a windowed count.
  streak_days_longest: async (userId) => {
    const stats = await getStreakStats(userId);
    return stats.learning.longest;
  },
  streak_days_current: async (userId) => {
    const stats = await getStreakStats(userId);
    return stats.learning.current;
  },

  quiz_accuracy_pct: async (userId, since) => {
    const { correct, total } =
      since === null
        ? await getQuizAccuracyTotalsForUser(userId)
        : await getQuizAccuracyTotalsForUserSince(userId, since);
    return total > 0 ? Math.round((correct / total) * 100) : 0;
  },

  quizzes_taken: async (userId, since) => countCompletedQuizAttemptsForUser(userId, since ?? undefined),

  xp_total: async (userId, since) => (since === null ? sumXpTotal(userId) : sumXpSince(userId, since)),

  cheers_received: async (userId, since) => countCheersReceivedSince(userId, since ?? EPOCH),
  cheers_sent: async (userId, since) => countCheersSentSince(userId, since ?? EPOCH),

  trades_filled: async (userId, since) => countFilledOrdersForUser(userId, since ?? undefined),

  pulse_checks_completed: async (userId, since) =>
    countNonPracticePulseCheckCompletionsForUser(userId, since ?? undefined),

  contest_top_n_finishes: async (userId, since, condition) =>
    countTopNFinishesForUser(userId, condition.params?.n ?? 1, since ?? undefined),

  // Distinct IST calendar days with >=1 completed lesson - reuses the same
  // timestamp list lessons_completed's windowed form does, just grouped by
  // IST day here instead of counted directly.
  active_days: async (userId, since) => {
    const timestamps = await listLessonCompletionTimestampsForUser(userId, since ?? EPOCH);
    const days = new Set(timestamps.map((d) => istDateStartUtc(d).toISOString()));
    return days.size;
  },

  time_in_app_minutes: async (userId, since) => {
    const sinceDateIst = since ? istDateStartUtc(since).toISOString().slice(0, 10) : undefined;
    const seconds = await sumSessionSecondsForUserSince(userId, sinceDateIst);
    return Math.floor(seconds / 60);
  },
};

export type ConditionProgress = {
  metric: BadgeMetric;
  window: BadgeWindow;
  windowDays: number | null;
  value: number;
  current: number;
  passed: boolean;
};

// Evaluates ONE condition for one user, as of `now`.
export async function evaluateCondition(
  userId: string,
  condition: BadgeCondition,
  now: Date = new Date(),
): Promise<ConditionProgress> {
  const since = resolveWindowSince(condition.window, condition.windowDays, now);
  const current = await BADGE_METRIC_EVALUATORS[condition.metric](userId, since, condition);
  return {
    metric: condition.metric,
    window: condition.window,
    windowDays: condition.windowDays ?? null,
    value: condition.value,
    current,
    passed: current >= condition.value,
  };
}

// Every condition must pass (AND) - the one place that decides "does this
// user qualify for a conditions-kind badge right now." Concurrency-limited
// (rule 15, D13/D72) rather than a bare Promise.all - a badge can carry an
// admin-defined number of conditions, each at least one DB-querying call.
export async function evaluateConditions(
  userId: string,
  conditions: BadgeCondition[],
  now: Date = new Date(),
): Promise<{ passed: boolean; conditions: ConditionProgress[] }> {
  const results = await runWithConcurrencyLimit(
    conditions.map((c) => () => evaluateCondition(userId, c, now)),
    DB_CONCURRENCY_LIMIT,
  );
  return { passed: results.every((r) => r.passed), conditions: results };
}
