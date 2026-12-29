import { daysBetweenIstDates, istDateString } from "@/lib/ist-date";
import { countJoinedContestsForUser, countTopNFinishesForUser } from "@/server/competitions/repo";
import { getMyDailyGoals } from "@/server/daily-goals/service";
import { sumVmoneyEarnedSince, sumXpTotal } from "@/server/economy/repo";
import { listSipPlansForUser } from "@/server/fund-orders/sip-repo";
import { countClearedChaptersForUser, countCompletedLessonsForUser } from "@/server/lesson-progress/repo";
import { countNewsReadsForUser } from "@/server/news/repo";
import { countFilledOrdersForUser } from "@/server/orders/repo";
import { maxSingleSaleProfitPaise, sumRealizedPnlPaise } from "@/server/portfolio/repo";
import { countNonPracticePulseCheckCompletionsForUser, countPerfectPulseCheckCompletionsForUser } from "@/server/pulse-check/repo";
import { countPerfectQuizAttemptsForUser, getWorldClearTimestampsForUser } from "@/server/quiz-attempts/repo";
import { getLessonFlowScoringSettings } from "@/server/settings/service";
import { getStreak } from "@/server/streaks/repo";
import { getStreakStats } from "@/server/streaks/service";
import type { HomePopupMetric } from "./schemas";

const EPOCH = new Date(0);

// A just-filled order, carried through from the trigger call site - lets
// booked_profit_one_sale compare the EXACT sale that just happened instead
// of re-querying (the real-time path), while still falling back to a real
// query (maxSingleSaleProfitPaise) for the daily backstop sweep, which has
// no specific order to point to. A badge the user just earned is handled
// entirely separately (service.ts's syncBadgeEarnedPopupsForUser) - "which
// badge" varies per occurrence in a way no single "current value" can
// express, so badge_earned_count deliberately has no entry in the map
// below; it's never looked up through it.
export type HomePopupTriggerContext = {
  filledOrder?: { side: "buy" | "sell"; realizedPnlPaise: number | null };
};

export type HomePopupEvalContext = {
  at: Date;
  trigger?: HomePopupTriggerContext;
};

// Every metric but badge_earned_count returns "this user's current value
// for this metric, right now" - home popups have no notion of a time
// window (unlike badges' day/week/month/last_n_days - every metric here is
// either a lifetime cumulative total/count or a point-in-time snapshot,
// per the founder's metric list), so this is deliberately simpler than
// src/server/badges/evaluators.ts's BADGE_METRIC_EVALUATORS.
export const HOME_POPUP_METRIC_EVALUATORS: Record<
  Exclude<HomePopupMetric, "badge_earned_count">,
  (userId: string, ctx: HomePopupEvalContext) => Promise<number>
> = {
  streak_days_current: async (userId) => (await getStreakStats(userId)).learning.current,

  // The gap, in IST calendar days, since this user's last learning
  // activity - checked live at GET /me/home-popup time (app open), NEVER
  // from the lesson-completion trigger (that would always be too late:
  // the very act of completing a lesson erases the gap). No streak row yet
  // means no activity ever recorded, so there's no "break" to return from.
  return_after_break_days: async (userId, ctx) => {
    const streak = await getStreak(userId, "learning");
    if (!streak) return 0;
    return Math.max(daysBetweenIstDates(streak.lastActiveDateIst, istDateString(ctx.at)), 0);
  },

  lessons_completed: async (userId) => countCompletedLessonsForUser(userId),
  chapters_cleared: async (userId) => countClearedChaptersForUser(userId),

  worlds_cleared: async (userId) => {
    const { bossQuizPassMarkPct } = await getLessonFlowScoringSettings();
    const timestamps = await getWorldClearTimestampsForUser(userId, bossQuizPassMarkPct);
    return timestamps.length;
  },

  perfect_quizzes: async (userId) => countPerfectQuizAttemptsForUser(userId),
  news_stories_read: async (userId) => countNewsReadsForUser(userId),
  pulse_checks_done: async (userId) => countNonPracticePulseCheckCompletionsForUser(userId),
  perfect_pulse_checks: async (userId) => countPerfectPulseCheckCompletionsForUser(userId),

  // Earned, never balance (CLAUDE.md rule 2) - sums every positive ledger
  // entry ever, by passing the epoch as `since`.
  vmoney_earned_total: async (userId) => sumVmoneyEarnedSince(userId, EPOCH),
  xp_total: async (userId) => sumXpTotal(userId),

  contest_joined: async (userId) => countJoinedContestsForUser(userId),
  // condition.metricParam carries the rank N (contest_top_n_finish needs
  // two numbers - see home_popups.ts's schema comment) - resolved by the
  // caller (service.ts), not read from `condition` here, since this map's
  // signature has no `condition` parameter the way badges' does.
  contest_top_n_finish: async () => 0, // overridden by service.ts, which passes metricParam explicitly - see evaluateMetric below

  trades_filled: async (userId) => countFilledOrdersForUser(userId),
  sip_plans_created: async (userId) => (await listSipPlansForUser(userId)).length,

  // Stocks only for now (founder's explicit call) - funds' realised P&L has
  // no sum function yet.
  booked_profit_total: async (userId) => Math.max(await sumRealizedPnlPaise(userId), 0),

  // Never off a loss (founder's explicit rule): the real-time trigger
  // passes the exact sale that just happened; the daily backstop sweep
  // falls back to this user's best sale ever, already clamped to >= 0.
  booked_profit_one_sale: async (userId, ctx) => {
    const filled = ctx.trigger?.filledOrder;
    if (filled && filled.side === "sell" && filled.realizedPnlPaise != null) {
      return Math.max(filled.realizedPnlPaise, 0);
    }
    return maxSingleSaleProfitPaise(userId);
  },

  // "Completed" means ALL active goals, not just one (founder's explicit
  // rule) - zero active goals is vacuously not "completed" (there's nothing
  // to celebrate finishing).
  daily_goal_completed: async (userId, ctx) => {
    const goals = await getMyDailyGoals(userId, ctx.at);
    return goals.length > 0 && goals.every((g) => g.completed) ? 1 : 0;
  },

  // No single goal, no single "percent" column (CLAUDE.md: never build a
  // percent that doesn't exist) - this is the AVERAGE of each active goal's
  // own current/target, each capped at 100 first, computed fresh every
  // time, never stored. Returns 0 once every goal is already fully
  // completed (founder's explicit rule: an "almost done" popup must
  // disappear the moment the goal is actually done, not keep reporting
  // 100% as if it were still a near-miss) - service.ts's
  // ensureRepeatableCandidates treats this the same as any other
  // no-longer-true condition and suppresses an already-queued, not-yet-shown
  // instance for it.
  daily_goal_percent: async (userId, ctx) => {
    const goals = await getMyDailyGoals(userId, ctx.at);
    if (goals.length === 0 || goals.every((g) => g.completed)) return 0;
    const pcts = goals.map((g) => Math.min(Math.round((g.current / g.target) * 100), 100));
    return Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length);
  },
};

// The one place that actually resolves a rule's metric to "this user's
// current value" - contest_top_n_finish is special-cased here (not in the
// map above) because it needs `metricParam` (the rank N), which the map's
// uniform signature has no slot for.
export async function evaluateHomePopupMetric(
  userId: string,
  metric: Exclude<HomePopupMetric, "badge_earned_count">,
  metricParam: number | null,
  ctx: HomePopupEvalContext,
): Promise<number> {
  if (metric === "contest_top_n_finish") {
    return countTopNFinishesForUser(userId, metricParam ?? 1);
  }
  return HOME_POPUP_METRIC_EVALUATORS[metric](userId, ctx);
}
