import { z } from "zod";
import {
  homePopupInstanceKindEnum,
  homePopupMetricEnum,
  homePopupPositionEnum,
  homePopupScreenEnum,
  homePopupStatusEnum,
} from "@/db/schema";
import { registry } from "@/lib/openapi";
import { LocalizedTextSchema } from "@/server/shared/schemas";

// "Home popups" - never "cheer", which already means Arena's user-to-user
// cheers in this codebase. Mirrors badges' schema-layer pattern throughout:
// a fixed, code-defined metric enum (one evaluator per metric, see
// evaluators.ts), plain Zod for the admin (Server Action) side, OpenAPI-
// registered schemas only for the two learner-facing /api/v1 endpoints.
export const HomePopupMetricEnum = z.enum(homePopupMetricEnum.enumValues);
export type HomePopupMetric = z.infer<typeof HomePopupMetricEnum>;

export const HomePopupPositionEnum = z.enum(homePopupPositionEnum.enumValues);
export type HomePopupPosition = z.infer<typeof HomePopupPositionEnum>;

export const HomePopupScreenEnum = z.enum(homePopupScreenEnum.enumValues);
export type HomePopupScreen = z.infer<typeof HomePopupScreenEnum>;

export const HomePopupStatusEnum = z.enum(homePopupStatusEnum.enumValues);
export type HomePopupStatus = z.infer<typeof HomePopupStatusEnum>;

export const HomePopupInstanceKindEnum = z.enum(homePopupInstanceKindEnum.enumValues);
export type HomePopupInstanceKind = z.infer<typeof HomePopupInstanceKindEnum>;

// Only return_after_break_days, daily_goal_completed and daily_goal_percent
// may repeat for the same user (founder's explicit correction) - every other
// metric shows at most once per user, ever. contest_top_n_finish is the only
// metric that needs a second number (the rank N) alongside `value` (how many
// times that rank must be reached) - see home_popups.ts's schema comment.
// booked_profit_total/booked_profit_one_sale are profit-only popups: never
// shown for a loss, and their button may only ever point at the portfolio
// (or nowhere) - never anywhere else.
const REPEATABLE_METRICS = new Set<HomePopupMetric>([
  "return_after_break_days",
  "daily_goal_completed",
  "daily_goal_percent",
]);
export const PROFIT_METRICS = new Set<HomePopupMetric>(["booked_profit_total", "booked_profit_one_sale"]);
export function isRepeatableMetric(metric: HomePopupMetric): boolean {
  return REPEATABLE_METRICS.has(metric);
}

const HomePopupRuleDraftBaseSchema = z.object({
  metric: HomePopupMetricEnum,
  value: z.number().int().positive(),
  metricParam: z.number().int().positive().nullable().optional(),
  repeatable: z.boolean().default(false),
  minDaysBetweenRepeats: z.number().int().positive().nullable().optional(),
  position: HomePopupPositionEnum.default("bottom"),
  title: LocalizedTextSchema,
  text: LocalizedTextSchema,
  buttonLabel: LocalizedTextSchema.nullable().optional(),
  pictureKey: z.string().nullable().optional(),
  buttonDestination: HomePopupScreenEnum.nullable().optional(),
  priority: z.number().int().default(0),
  startDate: z.coerce.date().nullable().optional(),
  endDate: z.coerce.date().nullable().optional(),
});
type HomePopupRuleDraftInput = z.infer<typeof HomePopupRuleDraftBaseSchema>;

// Each check is its own named predicate (same convention as badges.ts's
// vmRewardMustBeZero) so it can be applied identically to both Create and
// Update below, rather than duplicating a whole refine chain.
function metricParamRequiredForTopN(input: HomePopupRuleDraftInput): boolean {
  return input.metric !== "contest_top_n_finish" || typeof input.metricParam === "number";
}
function repeatableOnlyForRepeatableMetrics(input: HomePopupRuleDraftInput): boolean {
  return !input.repeatable || isRepeatableMetric(input.metric);
}
function minDaysRequiredWhenRepeatable(input: HomePopupRuleDraftInput): boolean {
  return !input.repeatable || typeof input.minDaysBetweenRepeats === "number";
}
function profitButtonMustStayOnPortfolio(input: HomePopupRuleDraftInput): boolean {
  if (!PROFIT_METRICS.has(input.metric)) return true;
  return input.buttonDestination == null || input.buttonDestination === "portfolio" || input.buttonDestination === "none";
}
function dateWindowMustBeOrdered(input: HomePopupRuleDraftInput): boolean {
  if (!input.startDate || !input.endDate) return true;
  return input.startDate < input.endDate;
}

function withRuleCrossFieldChecks<T extends z.ZodType<HomePopupRuleDraftInput>>(schema: T) {
  return schema
    .refine(metricParamRequiredForTopN, {
      message: "metricParam (the rank N) is required for contest_top_n_finish",
      path: ["metricParam"],
    })
    .refine(repeatableOnlyForRepeatableMetrics, {
      message: "Only return_after_break_days, daily_goal_completed and daily_goal_percent may repeat",
      path: ["repeatable"],
    })
    .refine(minDaysRequiredWhenRepeatable, {
      message: "minDaysBetweenRepeats is required for a repeatable rule",
      path: ["minDaysBetweenRepeats"],
    })
    .refine(profitButtonMustStayOnPortfolio, {
      message: "A profit rule's button may only point at portfolio (or have none)",
      path: ["buttonDestination"],
    })
    .refine(dateWindowMustBeOrdered, {
      message: "startDate must be before endDate",
      path: ["endDate"],
    });
}

export const CreateHomePopupRuleDraftSchema = withRuleCrossFieldChecks(HomePopupRuleDraftBaseSchema);
export type CreateHomePopupRuleDraftInput = z.infer<typeof CreateHomePopupRuleDraftSchema>;

export const UpdateHomePopupRuleDraftSchema = withRuleCrossFieldChecks(
  HomePopupRuleDraftBaseSchema.extend({ id: z.uuid() }),
);
export type UpdateHomePopupRuleDraftInput = z.infer<typeof UpdateHomePopupRuleDraftSchema>;

export const HomePopupRuleIdSchema = z.object({ id: z.uuid() });
export type HomePopupRuleIdInput = z.infer<typeof HomePopupRuleIdSchema>;

// Admin-editable limits, stored as one settings_kv row (same pattern as
// News's default-image settings) - not OpenAPI-registered, admin-only.
export const HomePopupLimitsSchema = z.object({
  maxPerAppOpen: z.number().int().positive().default(1),
  maxPerDayIst: z.number().int().positive().default(3),
  minMinutesBetween: z.number().int().nonnegative().default(30),
  pendingExpiryDays: z.number().int().positive().default(7),
  closedStreakThreshold: z.number().int().positive().default(3),
  closedStreakThrottleDays: z.number().int().positive().default(7),
});
export type HomePopupLimits = z.infer<typeof HomePopupLimitsSchema>;
export const DEFAULT_HOME_POPUP_LIMITS: HomePopupLimits = {
  maxPerAppOpen: 1,
  maxPerDayIst: 3,
  minMinutesBetween: 30,
  pendingExpiryDays: 7,
  closedStreakThreshold: 3,
  closedStreakThrottleDays: 7,
};
export const HOME_POPUP_LIMITS_SETTINGS_KEY = "home_popup_limits";

// --- Learner-facing /api/v1 (OpenAPI-registered) ---

export const HomePopupAmountSchema = z.object({
  value: z.number().int().openapi({ example: 100000, description: "In the unit named below, never converted." }),
  unit: z.enum(["paise", "whole"]).openapi({ example: "paise" }),
});

// Typed, not a pre-formatted string, so the app draws its own currency
// symbol and plural rules (founder's explicit requirement) - badgePictureUrl
// is a short-lived signed URL (resolved at read time), never the raw S3 key.
export const HomePopupParamsSchema = z
  .object({
    count: z.number().int().optional().openapi({ example: 10 }),
    amount: HomePopupAmountSchema.optional(),
    badgeName: LocalizedTextSchema.optional(),
    badgePictureUrl: z.url().optional(),
  })
  .nullable();

export const HomePopupCombinedItemSchema = registry.register(
  "HomePopupCombinedItem",
  z.object({
    title: LocalizedTextSchema,
    text: LocalizedTextSchema,
    params: HomePopupParamsSchema,
    pictureUrl: z.url().nullable(),
  }),
);

export const HomePopupViewSchema = registry.register(
  "HomePopup",
  z.object({
    id: z.string().openapi({
      description:
        "Opaque token - pass back exactly as received to POST /me/home-popup/event. Not " +
        "necessarily a UUID (a combined popup or the daily news popup encode extra state here).",
      example: "eyJraW5kIjoiaW5zdGFuY2UiLCJpZCI6Ii4uLiJ9",
    }),
    kind: HomePopupInstanceKindEnum,
    position: HomePopupPositionEnum,
    title: LocalizedTextSchema,
    text: LocalizedTextSchema,
    buttonLabel: LocalizedTextSchema.nullable(),
    pictureUrl: z.url().nullable(),
    buttonDestination: HomePopupScreenEnum.nullable(),
    newsStoryId: z.uuid().nullable().openapi({
      description: "Set only for a news popup - deep-link straight to this story, not the news list.",
    }),
    params: HomePopupParamsSchema,
    items: z.array(HomePopupCombinedItemSchema).nullable().openapi({
      description:
        "Set only for a combined popup (several milestones waiting at once), in priority order - " +
        "each item's own title/text/params/pictureUrl, so {{count}}/{{amount}}/{{badgeName}} resolve " +
        "against that item's own params, never the combined popup's own params (which only ever " +
        "holds the total count). At most 30 items - if more than 30 are waiting, only the 30 " +
        "highest-priority ones are sent, and the combined popup's own params.count reflects that " +
        "same sent count, never the true total; whatever didn't fit stays waiting and appears in a " +
        "later popup. null for a single milestone or a news popup.",
    }),
  }),
);

export const HomePopupResponseSchema = registry.register(
  "HomePopupResponse",
  z.object({ data: HomePopupViewSchema.nullable() }),
);

export const HomePopupEventTypeEnum = z.enum(["shown", "tapped", "closed"]);

export const RecordHomePopupEventSchema = registry.register(
  "RecordHomePopupEventRequest",
  z.object({
    id: z.string().min(1).openapi({ description: "The `id` field from GET /me/home-popup." }),
    type: HomePopupEventTypeEnum,
  }),
);

export const RecordHomePopupEventResponseSchema = registry.register(
  "RecordHomePopupEventResponse",
  z.object({ data: z.object({ ok: z.literal(true) }) }),
);
