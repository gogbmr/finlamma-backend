import { sql } from "drizzle-orm";
import { boolean, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { idAndTimestamps, type LocalizedText } from "./_helpers";
import { newsStories } from "./news";
import { staffMembers } from "./staff";
import { users } from "./users";

// "Home popups" (never "cheer" - that name is taken by Arena's user-to-user
// cheers) celebrate a user's own milestones on the Home screen, plus one
// admin-less daily news popup. Every metric a rule can key off; most are
// plain cumulative counts ("current value >= rule.value"), a few are
// event-level checks evaluated at the triggering moment instead
// (booked_profit_one_sale, return_after_break_days - see
// src/server/home-popups/evaluators.ts, built separately from
// src/server/badges/evaluators.ts on purpose: popups need event-level and
// gap-day checks badges never do, so sharing one enum/engine would blur two
// different features). daily_goal_completed/daily_goal_percent read the
// EXISTING daily-goals current/target (src/server/daily-goals) - there is no
// separate "percent" column anywhere; the percent is computed, never stored.
export const homePopupMetricEnum = pgEnum("home_popup_metric", [
  "streak_days_current",
  "return_after_break_days",
  "lessons_completed",
  "chapters_cleared",
  "worlds_cleared",
  "perfect_quizzes",
  "news_stories_read",
  "pulse_checks_done",
  "perfect_pulse_checks",
  "vmoney_earned_total",
  "xp_total",
  "badge_earned_count",
  "contest_joined",
  "contest_top_n_finish",
  "trades_filled",
  "sip_plans_created",
  "booked_profit_total",
  "booked_profit_one_sale",
  "daily_goal_completed",
  "daily_goal_percent",
]);

export const homePopupStatusEnum = pgEnum("home_popup_status", ["draft", "published", "off"]);
export const homePopupPositionEnum = pgEnum("home_popup_position", ["top", "bottom"]);
// Fixed deep-link vocabulary (nothing like this existed anywhere in the
// codebase before - notifications.data is a loose untyped jsonb payload).
// "none" = text-only popup, no button.
export const homePopupScreenEnum = pgEnum("home_popup_screen", [
  "home",
  "lessons",
  "world_map",
  "quiz",
  "trade",
  "portfolio",
  "badges",
  "arena_contests",
  "pulse_check",
  "news_feed",
  "settings",
  "none",
]);
export const homePopupInstanceKindEnum = pgEnum("home_popup_instance_kind", ["milestone", "news"]);

// One admin-authored rule. `value`/`metricParam` meaning depends on
// `metric`: for every metric except contest_top_n_finish, `value` alone is
// the threshold ("the user's current count for this metric >= value").
// contest_top_n_finish needs two numbers at once - the rank threshold N and
// how many times it must be reached - so for that metric only, `metricParam`
// holds N and `value` holds the required occurrence count. `repeatable` +
// `minDaysBetweenRepeats` are expected true only for return_after_break_days,
// daily_goal_completed and daily_goal_percent (validated at the service
// layer when a rule is saved/published, same as every other cross-field
// publish check in this codebase, e.g. validateBadgeForPublish - never
// enforced here with a CHECK, to keep this migration purely additive).
// Profit metrics (booked_profit_total/booked_profit_one_sale) are likewise
// validated at the service layer to require a positive `value` and a
// `buttonDestination` of "portfolio" or "none" - never a DB constraint,
// same reasoning.
export const homePopupRules = pgTable(
  "home_popup_rules",
  {
    ...idAndTimestamps(),
    metric: homePopupMetricEnum("metric").notNull(),
    value: integer("value").notNull(),
    metricParam: integer("metric_param"),
    repeatable: boolean("repeatable").notNull().default(false),
    minDaysBetweenRepeats: integer("min_days_between_repeats"),
    position: homePopupPositionEnum("position").notNull().default("bottom"),
    title: jsonb("title").$type<LocalizedText>().notNull(),
    text: jsonb("text").$type<LocalizedText>().notNull(),
    buttonLabel: jsonb("button_label").$type<LocalizedText>(),
    pictureKey: text("picture_key"),
    buttonDestination: homePopupScreenEnum("button_destination"),
    priority: integer("priority").notNull().default(0),
    startDate: timestamp("start_date", { withTimezone: true }),
    endDate: timestamp("end_date", { withTimezone: true }),
    status: homePopupStatusEnum("status").default("draft").notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    publishedBy: uuid("published_by").references(() => staffMembers.id, { onDelete: "set null" }),
  },
  (t) => [
    index("home_popup_rules_status_idx").on(t.status),
    index("home_popup_rules_status_metric_idx").on(t.status, t.metric),
  ],
).enableRLS();

// Typed popup values so the app can render its own currency symbol and
// plural rules, instead of a pre-formatted string. `amount.unit` mirrors
// whatever unit the source ledger/column already used (vmoney_ledger and
// orders.realized_pnl_paise are both paise) - never converted, so a reader
// doesn't have to guess which fields got divided by 100 and which didn't.
export type HomePopupParams = {
  count?: number;
  amount?: { value: number; unit: "paise" | "whole" };
  badgeName?: LocalizedText;
  badgePictureKey?: string;
};

// One row per delivered-or-pending popup for a user.
//
// `occurrenceKey` is "once" for a non-repeatable rule, or an IST calendar
// date string ("YYYY-MM-DD") for a repeatable rule or a news item - this
// (not just (userId, ruleId)) is what the unique indexes below key on, so a
// repeating rule or the daily news item can get a fresh row every eligible
// day while a one-time rule still gets exactly one row, ever, per user.
// `ruleId` is null for a `kind: "news"` row (the day's top story is
// system-picked, not admin-authored) - that's why milestone rows and news
// rows get two separate partial unique indexes below rather than one index
// across all rows: Postgres treats every NULL as distinct by default, so an
// index that included NULL ruleId values could never actually block a
// second news row on the same day.
//
// `title`/`text`/`buttonLabel`/`pictureKey`/`buttonDestination`/`position`/
// `priority` are a snapshot taken at creation time (from the rule, or from
// the day's top story for news) - a later edit to the rule's wording never
// changes a popup already queued or shown to a user.
//
// `skippedAt`: set once, at publish time, for every user who already met the
// rule's condition the instant it was published - so nobody is shown an old
// milestone as if it just happened. `shownAt`/`tappedAt`/`closedAt` are each
// set exactly once (first write wins), which is what makes the shown/tapped/
// closed event endpoint safe to call twice. `newsStoryId` lets a tapped news
// popup deep-link straight to that story, not just the news list.
export const homePopupInstances = pgTable(
  "home_popup_instances",
  {
    ...idAndTimestamps(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    ruleId: uuid("rule_id").references(() => homePopupRules.id, { onDelete: "restrict" }),
    kind: homePopupInstanceKindEnum("kind").notNull(),
    occurrenceKey: text("occurrence_key").notNull(),
    comboGroupId: uuid("combo_group_id"),
    title: jsonb("title").$type<LocalizedText>().notNull(),
    text: jsonb("text").$type<LocalizedText>().notNull(),
    buttonLabel: jsonb("button_label").$type<LocalizedText>(),
    pictureKey: text("picture_key"),
    buttonDestination: homePopupScreenEnum("button_destination"),
    position: homePopupPositionEnum("position").notNull(),
    priority: integer("priority").notNull(),
    params: jsonb("params").$type<HomePopupParams>(),
    newsStoryId: uuid("news_story_id").references(() => newsStories.id, { onDelete: "set null" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    shownAt: timestamp("shown_at", { withTimezone: true }),
    tappedAt: timestamp("tapped_at", { withTimezone: true }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    skippedAt: timestamp("skipped_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("home_popup_instances_rule_occurrence_idx")
      .on(t.userId, t.ruleId, t.occurrenceKey)
      .where(sql`${t.kind} = 'milestone'`),
    uniqueIndex("home_popup_instances_news_occurrence_idx")
      .on(t.userId, t.occurrenceKey)
      .where(sql`${t.kind} = 'news'`),
    // "Waiting" rows a GET needs to consider: not shown, not skipped (expiry
    // is checked at query time against the current instant, which can't be
    // baked into a partial index predicate).
    index("home_popup_instances_user_waiting_idx")
      .on(t.userId, t.priority, t.createdAt)
      .where(sql`${t.shownAt} is null and ${t.skippedAt} is null`),
    // Recently-shown rows, for the throttle checks (today's IST count,
    // minutes since last delivery, "3 closed in a row").
    index("home_popup_instances_user_shown_idx")
      .on(t.userId, t.shownAt)
      .where(sql`${t.shownAt} is not null`),
  ],
).enableRLS();
