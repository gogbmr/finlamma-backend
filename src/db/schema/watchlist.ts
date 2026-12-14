import { index, pgTable, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { idAndTimestamps } from "./_helpers";
import { instruments } from "./trading";
import { users } from "./users";

// watchlist-update (owner-approved 14 Dec 2026, reverses docs/FEATURE_MAP.md's
// earlier "no per-user watchlist for v1" decision - see that file's Trade +
// Ops console item 10): each user's own saved instrument list. One row per
// (user, instrument) pair - `created_at` IS the item's insertion-order
// position (GET returns oldest-first), so no separate order/position column
// is needed, matching the product's "insertion order, no reorder endpoint"
// scope. Real deletes on remove (never soft-deleted) - watchlistSeedState
// below is what remembers "has this user ever been seeded" independent of
// what's currently in this table.
export const watchlistItems = pgTable(
  "watchlist_items",
  {
    ...idAndTimestamps(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    instrumentId: uuid("instrument_id")
      .notNull()
      .references(() => instruments.id, { onDelete: "cascade" }),
  },
  (t) => [
    // Enforces "add is idempotent, no duplicates" at the DB level too, not
    // just in the service layer's own check-first logic.
    uniqueIndex("watchlist_items_user_instrument_idx").on(t.userId, t.instrumentId),
    index("watchlist_items_user_id_idx").on(t.userId),
  ],
).enableRLS();

// Deliberately its own tiny table, never a column on `users` (per the
// founder's explicit ask) - records only WHETHER the one-time default-10
// seeding has already happened for this user, independent of what
// watchlist_items currently holds. This is what makes "remove everything ->
// list stays empty, never re-seeds" possible: watchlist_items being empty
// is NOT the same question as "has this user ever been seeded", and only
// this table answers the second one.
export const watchlistSeedState = pgTable("watchlist_seed_state", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  seededAt: timestamp("seeded_at", { withTimezone: true }).defaultNow().notNull(),
}).enableRLS();
