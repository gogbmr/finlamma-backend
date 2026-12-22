import { z } from "zod";
import { MAX_REWARD_AMOUNT } from "@/server/economy/schemas";
import { registry } from "@/lib/openapi";
import { LocalizedTextSchema } from "@/server/shared/schemas";

export const BadgeCategoryEnum = z.enum(["learning", "streak", "trading", "news"]);

// badge-conditions: the fixed, code-defined set of metrics an evaluator
// exists for (src/server/badges/evaluators.ts) - staff pick an existing
// metric and a value; a genuinely new metric needs a new evaluator (a code
// change). `streak_days_longest`/`streak_days_current` are the only metrics
// restricted to the all_time window (see BadgeWindowEnum below) - a streak
// length is a point-in-time counter, not a count of events in a date range.
export const BadgeMetricEnum = z.enum([
  "lessons_completed",
  "worlds_cleared",
  "streak_days_longest",
  "streak_days_current",
  "quiz_accuracy_pct",
  "quizzes_taken",
  "xp_total",
  "cheers_received",
  "cheers_sent",
  "trades_filled",
  "pulse_checks_completed",
  "contest_top_n_finishes",
  "active_days",
  "time_in_app_minutes",
]);
export type BadgeMetric = z.infer<typeof BadgeMetricEnum>;

// week = IST Monday-Sunday (same as Arena's istWeekStartUtc), month = IST
// calendar month - both reset at the start of the CURRENT period only, no
// backfill of a period already in progress when the condition is added.
export const BadgeWindowEnum = z.enum(["all_time", "day", "week", "month", "last_n_days"]);
export type BadgeWindow = z.infer<typeof BadgeWindowEnum>;

const ALL_TIME_ONLY_METRICS = new Set<BadgeMetric>(["streak_days_longest", "streak_days_current"]);

export const BadgeConditionSchema = z
  .object({
    metric: BadgeMetricEnum,
    window: BadgeWindowEnum,
    // Required iff window === "last_n_days" - the trailing day count,
    // counting today as day 1 (same "today counts" convention every other
    // window already uses).
    windowDays: z.number().int().positive().max(365).optional(),
    comparison: z.literal(">="),
    value: z.number().int().positive(),
    // Metric-specific extra knob. Only contest_top_n_finishes uses it today
    // (the rank cutoff that defines a "finish") - a second parameterized
    // metric can add its own key here later without a shape change.
    params: z.object({ n: z.number().int().positive().optional() }).optional(),
  })
  .refine((c) => c.window !== "last_n_days" || typeof c.windowDays === "number", {
    message: "windowDays is required when window is last_n_days",
    path: ["windowDays"],
  })
  .refine((c) => !ALL_TIME_ONLY_METRICS.has(c.metric) || c.window === "all_time", {
    message: "streak_days_longest/streak_days_current only support the all_time window",
    path: ["window"],
  })
  .refine((c) => c.metric !== "contest_top_n_finishes" || typeof c.params?.n === "number", {
    message: "params.n (the rank cutoff) is required for contest_top_n_finishes",
    path: ["params", "n"],
  });
export type BadgeCondition = z.infer<typeof BadgeConditionSchema>;

// badge-conditions: a badge unlocks once ALL of its conditions pass (AND,
// never OR) - src/server/badges/evaluators.ts's evaluateBadgeCriteria.
// "external" (docs/ARCHITECTURE.md D55) is unchanged - never auto-evaluated,
// only awarded by external code calling insertUserBadgeIfAbsent directly
// (the Arena league crest, Competition prizes - see
// externalBadgeMustBeCriteriaExternal below for the Competition side of
// that rule).
export const BadgeConditionsCriteriaSchema = z.object({
  kind: z.literal("conditions"),
  conditions: z.array(BadgeConditionSchema).min(1),
});
export const BadgeExternalCriteriaSchema = z.object({ kind: z.literal("external") });
export const BadgeCriteriaSchema = z.discriminatedUnion("kind", [
  BadgeConditionsCriteriaSchema,
  BadgeExternalCriteriaSchema,
]);
export type BadgeCriteria = z.infer<typeof BadgeCriteriaSchema>;

// --- Backward compatibility with every badge written before
// badge-conditions ---
//
// Shared DB, single deploy: the schema/code ship together, but existing
// `badges.criteria` rows keep the old {type, threshold} shape until a
// one-off script (src/server/badges/migrate-criteria.ts) rewrites them,
// AFTER this deploy is live (the founder runs that separately - never part
// of this migration). Both shapes are simultaneously live in production in
// the meantime, so every reader of a badge's criteria goes through
// normalizeBadgeCriteria below, never a raw cast.
const LegacyBadgeCriteriaTypeEnum = z.enum(["lessons_completed", "streak_days", "quiz_accuracy_pct", "external"]);
const LegacyBadgeCriteriaSchema = z.object({
  type: LegacyBadgeCriteriaTypeEnum,
  threshold: z.number().int().positive(),
});
export type LegacyBadgeCriteria = z.infer<typeof LegacyBadgeCriteriaSchema>;

// The old "streak_days" type always meant the lifetime-longest streak (see
// the pre-badge-conditions evaluators.ts) - migrated to the new, more
// explicit streak_days_longest metric, never streak_days_current, so a
// migrated badge's behavior is identical to what it awarded before.
const LEGACY_TYPE_TO_METRIC: Record<Exclude<z.infer<typeof LegacyBadgeCriteriaTypeEnum>, "external">, BadgeMetric> = {
  lessons_completed: "lessons_completed",
  streak_days: "streak_days_longest",
  quiz_accuracy_pct: "quiz_accuracy_pct",
};

// Reads either shape `badges.criteria` can hold right now. Never throws on
// a row this codebase itself ever wrote; throws (a real bug, not a user
// error) on anything else.
export function normalizeBadgeCriteria(raw: unknown): BadgeCriteria {
  const asNew = BadgeCriteriaSchema.safeParse(raw);
  if (asNew.success) return asNew.data;

  const legacy = LegacyBadgeCriteriaSchema.parse(raw);
  if (legacy.type === "external") return { kind: "external" };
  return {
    kind: "conditions",
    conditions: [
      {
        metric: LEGACY_TYPE_TO_METRIC[legacy.type],
        window: "all_time",
        comparison: ">=",
        value: legacy.threshold,
      },
    ],
  };
}

// Badges pay VM on unlock (confirmed against docs/FEATURE_MAP.md PR-19 -
// "Picked-badge detail card: description, progress, VM reward" - and Profile
// gap #5, "badge VM rewards/thresholds are admin-editable") - not purely
// honorific. Same bound as reward_rules' per-activity amounts
// (MAX_REWARD_AMOUNT, src/server/economy/schemas.ts) - a badge reward is the
// same order of magnitude as a single lesson's reward, not a separate scale.
export const MAX_BADGE_VM_REWARD = MAX_REWARD_AMOUNT;

// badge-conditions: the per-condition progress breakdown, additive
// alongside the existing target/progress pair - empty for an "external"
// badge (nothing is ever computed toward it).
export const BadgeConditionProgressSchema = registry.register(
  "BadgeConditionProgress",
  z.object({
    metric: BadgeMetricEnum.openapi({ example: "lessons_completed" }),
    window: BadgeWindowEnum.openapi({ example: "all_time" }),
    windowDays: z.number().int().positive().nullable().openapi({
      example: null,
      description: "Set only when window is last_n_days.",
    }),
    value: z.number().int().positive().openapi({ example: 10, description: "The threshold this condition needs." }),
    current: z.number().int().nonnegative().openapi({ example: 7, description: "This learner's current value." }),
  }),
);

export const BadgeSchema = registry.register(
  "Badge",
  z.object({
    id: z.uuid(),
    name: LocalizedTextSchema,
    description: LocalizedTextSchema,
    category: BadgeCategoryEnum,
    vmReward: z.number().int().nonnegative().openapi({ example: 100 }),
    iconKey: z.string().nullable(),
    // App asks batch, item A10: a staff-uploaded icon image, same pattern
    // as mentors' artUrl - a signed download URL, null until uploaded.
    // Additive, independent of iconKey above (unchanged).
    iconUrl: z.url().nullable().openapi({
      description: "Short-lived signed URL to a staff-uploaded icon image, or null if none uploaded yet.",
    }),
    target: z.number().int().positive().openapi({
      example: 10,
      description:
        "Single-condition badges: that condition's threshold. Multi-condition badges: the threshold of " +
        "whichever condition is currently furthest from done (see progress below) - so target/progress stay " +
        "backward-compatible for existing single-condition badges and \"progress >= target\" always matches unlocked.",
    }),
    progress: z.number().int().nonnegative().openapi({
      example: 7,
      description: "This learner's current value for the same condition `target` reports.",
    }),
    unlocked: z.boolean(),
    unlockedAt: z.string().datetime().nullable(),
    // badge-conditions, additive:
    conditions: z.array(BadgeConditionProgressSchema).openapi({
      description: "Every condition's own progress - empty for an external badge.",
    }),
    seriesKey: z.string().nullable().openapi({
      example: "trading_streak",
      description: "Groups badges into a tier series (Bronze/Silver/Gold); null for a standalone badge.",
    }),
    tierOrder: z.number().int().nullable().openapi({
      example: 1,
      description: "Sort order within seriesKey (lower = earlier tier); null for a standalone badge.",
    }),
  }),
);

export const BadgeListResponseSchema = registry.register(
  "BadgeListResponse",
  z.object({ data: z.array(BadgeSchema) }),
);

// --- Staff (admin) - plain Zod, not OpenAPI-registered (admin mutations are
// Server Actions per docs/ARCHITECTURE.md D16) ---

const BadgeDraftBaseSchema = z.object({
  name: LocalizedTextSchema,
  description: LocalizedTextSchema,
  category: BadgeCategoryEnum,
  criteria: BadgeCriteriaSchema,
  vmReward: z.number().int().nonnegative().max(MAX_BADGE_VM_REWARD),
  iconKey: z.string().nullable().optional(),
  // badge-conditions: optional tier-series grouping, see badges.ts's schema
  // comment. tierOrder with no seriesKey (or vice versa) is nonsensical but
  // harmless to store - the app only groups by seriesKey when it's set, so
  // a stray tierOrder with no series is simply never read.
  seriesKey: z.string().nullable().optional(),
  tierOrder: z.number().int().nullable().optional(),
});

// Two independent reasons a badge's own vmReward must be 0:
// - "external" badges are awarded directly by other code's own settlement
//   logic calling insertUserBadgeIfAbsent (the Arena crest, Competition
//   prizes) - never through this badge's own vmReward path.
// - "time_in_app_minutes" badges (founder's explicit call, badge-conditions
//   plan) - time spent in the app is a low-trust, client-reported signal
//   (src/db/schema/session_time.ts's own comment on that trust tier), never
//   something this app pays real reward currency for.
// A nonzero vmReward on either would display/pay a VM figure the badge
// either never actually pays or shouldn't be paying - forced to 0 at the
// schema level rather than left to an admin-form note (the "external" half
// of this rule is an existing Phase 6 audit finding, 2026-09-29).
function vmRewardMustBeZero(input: { criteria: BadgeCriteria; vmReward: number }): boolean {
  if (input.criteria.kind === "external") return input.vmReward === 0;
  const usesTimeInApp = input.criteria.conditions.some((c) => c.metric === "time_in_app_minutes");
  return !usesTimeInApp || input.vmReward === 0;
}
const VM_REWARD_MUST_BE_ZERO_MESSAGE =
  "External badges and time-in-app badges are never paid through this vmReward - it must be 0";

export const CreateBadgeDraftSchema = BadgeDraftBaseSchema.refine(vmRewardMustBeZero, {
  message: VM_REWARD_MUST_BE_ZERO_MESSAGE,
  path: ["vmReward"],
});
export type CreateBadgeDraftInput = z.infer<typeof CreateBadgeDraftSchema>;

export const UpdateBadgeDraftSchema = BadgeDraftBaseSchema.extend({ id: z.string().uuid() }).refine(
  vmRewardMustBeZero,
  { message: VM_REWARD_MUST_BE_ZERO_MESSAGE, path: ["vmReward"] },
);
export type UpdateBadgeDraftInput = z.infer<typeof UpdateBadgeDraftSchema>;

export const BadgeIdSchema = z.object({ id: z.string().uuid() });
export type BadgeIdInput = z.infer<typeof BadgeIdSchema>;
