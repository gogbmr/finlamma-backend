import { index, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { idAndTimestamps, type LocalizedText } from "./_helpers";
import { staffMembers } from "./staff";
import { users } from "./users";

export const badgeStatusEnum = pgEnum("badge_status", ["draft", "published"]);
// Display taxonomy only (PR-17's filter chips) - separate from `criteria.type`
// (what math actually unlocks it, src/server/badges/evaluators.ts). A
// "trading"/"news" badge can exist here for display grouping before Phase
// 4/5 ship a matching evaluator - it just can never actually unlock until
// one exists to evaluate it.
export const badgeCategoryEnum = pgEnum("badge_category", ["learning", "streak", "trading", "news"]);

// Admin-editable, unbounded content type - same D25 shape as
// mentors/worlds. `criteria` is jsonb with NO single fixed shape any more
// (badge-conditions) - a pre-existing row is still the old
// `{ type, threshold }` shape (src/server/badges/schemas.ts's old
// BadgeCriteria), a new one is `{ kind: "conditions", conditions: [...] }`
// or `{ kind: "external" }`. Both shapes are live in production at once
// (the data migration that rewrites old rows into the new shape runs
// separately, after this column/code deploys - see
// src/server/badges/migrate-criteria.ts), so this column is typed `unknown`
// here and every reader goes through
// src/server/badges/schemas.ts's `normalizeBadgeCriteria`, never a raw
// cast. `vmReward` is bounds-checked at the schema layer
// (MAX_BADGE_VM_REWARD) the same way reward_rules' amounts already are.
// `iconKey` is a free-text identifier the app maps to a bundled icon asset,
// not an uploaded image - v1 doesn't need per-badge custom art.
export const badges = pgTable(
  "badges",
  {
    ...idAndTimestamps(),
    name: jsonb("name").$type<LocalizedText>().notNull(),
    description: jsonb("description").$type<LocalizedText>().notNull(),
    category: badgeCategoryEnum("category").notNull(),
    criteria: jsonb("criteria").$type<unknown>().notNull(),
    vmReward: integer("vm_reward").notNull(),
    iconKey: text("icon_key"),
    // App asks batch, item A10, additive: a real staff-uploaded icon image
    // (S3 object key), same pattern as mentors.artKey - null until
    // uploaded. `iconKey` above is unchanged and stays what it always was
    // (a bundled-icon-set identifier); this is a second, independent field
    // for actual custom art, exposed as `iconUrl` (a signed download URL).
    iconImageKey: text("icon_image_key"),
    status: badgeStatusEnum("status").default("draft").notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    publishedBy: uuid("published_by").references(() => staffMembers.id, {
      onDelete: "set null",
    }),
    // badge-conditions: optional grouping so the app can show "Bronze/
    // Silver/Gold"-style tiers and a "next tier" - purely display data, no
    // server-side logic reads these (the app groups/sorts the badge list it
    // already gets back). Both null for every badge with no series.
    seriesKey: text("series_key"),
    tierOrder: integer("tier_order"),
  },
  (t) => [index("badges_status_idx").on(t.status)],
).enableRLS();

// One row per (user, badge), written once, ever - evaluateBadgesForUser
// (src/server/badges/service.ts) relies on the unique index below for
// idempotency (same insert-and-treat-conflict-as-done pattern as
// xp_events/vmoney_ledger/certificates, D26): re-running criteria
// evaluation for a user who already has a badge is always a silent no-op,
// never a second award.
export const userBadges = pgTable(
  "user_badges",
  {
    ...idAndTimestamps(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    badgeId: uuid("badge_id")
      .notNull()
      .references(() => badges.id, { onDelete: "restrict" }),
  },
  (t) => [uniqueIndex("user_badges_user_badge_idx").on(t.userId, t.badgeId)],
).enableRLS();
