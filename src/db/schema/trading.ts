import {
  bigint,
  boolean,
  date,
  doublePrecision,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { idAndTimestamps, type LocalizedText } from "./_helpers";
import { staffMembers } from "./staff";
import { users } from "./users";

// Phase 4 (docs/ROADMAP.md) - started as 12 NSE large caps, admin-editable
// (PRODUCT_SPEC.md §4). `about`/`tip` are admin-curated static text
// (docs/FEATURE_MAP.md Gaps -> Trade #5/#8) - never pulled live from a data
// provider, and `tip` must stay purely educational (what the company does /
// a finance concept it illustrates), never phrased as a buy/sell signal -
// CLAUDE.md's "never investment advice" line. `mcap`/`pe` are the same:
// admin-curated display stats, not live-fetched - live OHLC/volume/LTP come
// from Twelve Data at request time (Checkpoint 2), never stored here.
// `mcap` is a rough display figure in whole rupees (not paise - market cap
// doesn't need paisa precision and isn't used in any transactional
// arithmetic); `pe` is a dimensionless ratio, so doublePrecision, same
// reasoning as vmoney_ledger.multiplierApplied being a non-money ratio.
//
// stock-catalog (2026-12-15): `about`/`tip`/`sector` made NULLABLE - the
// full NSE equity catalog (~2400 EQ-series symbols,
// scripts/import-nse-equities.ts) is imported with no staff-written copy,
// unlike the curated set below, AND with no sector at all (NSE's own
// public EQUITY_L.csv - SYMBOL/NAME OF COMPANY/SERIES/DATE OF
// LISTING/PAID UP VALUE/MARKET LOT/ISIN NUMBER/FACE VALUE - carries no
// sector/industry field; sector classification would need a second,
// separate data source this phase doesn't add). `featured` distinguishes
// the curated set (the original 12 + the NIFTY 50 expansion + any stock
// staff later hand-curate) from every auto-imported row - `GET
// /trade/instruments` (the home Explore-mode list) filters on `featured =
// true`, same as it always filtered on `active = true`; the new `GET
// /trade/instruments/search` is what surfaces the full catalog, including
// non-featured rows. `logoUrl` is nullable for the same reason as
// `about`/`tip` - not every imported stock has one (see import script's own
// comment for the hit-rate caveat); null means the app shows initials.
export const instruments = pgTable("instruments", {
  ...idAndTimestamps(),
  symbol: text("symbol").notNull().unique(),
  exchange: text("exchange").notNull().default("NSE"),
  name: text("name").notNull(),
  sector: text("sector"),
  about: jsonb("about").$type<LocalizedText>(),
  tip: jsonb("tip").$type<LocalizedText>(),
  tags: text("tags").array().notNull().default([]),
  mcap: bigint("mcap", { mode: "number" }),
  pe: doublePrecision("pe"),
  lotSize: integer("lot_size").notNull().default(1),
  active: boolean("active").default(true).notNull(),
  halted: boolean("halted").default(false).notNull(),
  featured: boolean("featured").default(false).notNull(),
  logoUrl: text("logo_url"),
}).enableRLS();

// NSE trading holidays (docs/DATA_MODEL.md) - admin-editable, drives the
// market-hours check in src/server/market (Checkpoint 3). One row per
// calendar date; `name` is just a display label ("Diwali Laxmi Pujan", ...).
export const marketHolidays = pgTable(
  "market_holidays",
  {
    ...idAndTimestamps(),
    date: date("date", { mode: "string" }).notNull(),
    name: text("name").notNull(),
  },
  (t) => [uniqueIndex("market_holidays_date_idx").on(t.date)],
).enableRLS();

export const feedModeEnum = pgEnum("feed_mode", ["live", "delayed_15m", "paused"]);

// A single global row (Ops console, docs/PRODUCT_SPEC.md's Ops console
// section) - `id` is always the fixed singleton value below, never a second
// row. Modeled as its own table rather than settings_kv because the Ops
// console reads/writes it as one structured record, not a generic key/value
// blob, and TR-46/TR-48 (docs/FEATURE_MAP.md) treat it as first-class admin
// state with its own audit trail. No per-symbol halt here - that's
// `instruments.halted` (TR-49).
export const MARKET_CONTROLS_SINGLETON_ID = "singleton";

export const marketControls = pgTable("market_controls", {
  id: text("id").primaryKey().default(MARKET_CONTROLS_SINGLETON_ID),
  feedMode: feedModeEnum("feed_mode").notNull().default("live"),
  globalHalt: boolean("global_halt").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
}).enableRLS();

// trading-control-charts (owner-approved): per-user trading-access override,
// replacing settings_kv's earlier trading_unlock_override_user_ids
// (watchlist-update) with a real, audited, two-directional control -
// "default" (the existing world-progress gate decides), "force_enabled"
// (bypasses world-progress only - requireFullAccess's DOB/consent/legal
// checks are NEVER bypassed by any mode), or "force_disabled" (locked
// regardless of progress; every write path and background job must skip
// these users). No row at all is equivalent to "default" - a row only
// exists once a staff member has explicitly set this user's mode at least
// once, same sparse-row convention as watchlist_seed_state
// (src/db/schema/watchlist.ts). `reason` is required at the service layer
// for force_enabled/force_disabled (not DB-enforced, since "default" has no
// reason) - every change is also written to activity_logs via
// src/server/trading/service.ts's setUserTradingAccess, which is the ONLY
// place this table is ever written.
export const tradingAccessModeEnum = pgEnum("trading_access_mode", [
  "default",
  "force_enabled",
  "force_disabled",
]);

export const userTradingAccess = pgTable("user_trading_access", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  mode: tradingAccessModeEnum("mode").notNull().default("default"),
  reason: text("reason"),
  // `set null` (not `cascade`/`restrict`) - the override's audit trail must
  // survive the acting staff member's own account being deactivated/removed
  // later; losing who set it would be worse than losing the row entirely.
  setByStaffId: uuid("set_by_staff_id").references(() => staffMembers.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
}).enableRLS();
