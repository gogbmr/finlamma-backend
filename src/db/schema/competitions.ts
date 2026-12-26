import { bigint, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { idAndTimestamps, type LocalizedText } from "./_helpers";
import { badges } from "./badges";
import { staffMembers } from "./staff";
import { instruments } from "./trading";
import { orderSideEnum } from "./orders";
import { users } from "./users";

export const competitionStatusEnum = pgEnum("competition_status", ["draft", "published"]);

// arena-contests Phase 1: distinguishes the original isolated-sandbox
// competitions (virtual_capital_paise, competition_entries.cash_paise/
// qty_held/avg_price_paise, competition_trades - all untouched, still fully
// working) from the new model measured on the learner's own real Trade-tab
// orders. Every pre-existing row backfills to 'sandbox' via this column's
// own DEFAULT (no manual UPDATE needed) - the legacy /arena/competitions/
// current* endpoints only ever read 'sandbox' rows; the new /arena/
// competitions* endpoints only ever read 'trade_tab' rows. A single
// `competitions` table stays the one list admins manage, rather than two
// parallel tables.
export const competitionModelEnum = pgEnum("competition_model", ["sandbox", "trade_tab"]);

// Admin-selectable ranking criterion for a 'trade_tab' contest - NULL for
// every 'sandbox' row (which always ranked by ROI against the fixed virtual
// capital, hardcoded, never admin-chosen). See src/server/competitions/
// service.ts for the exact formulas and tie-break ladder.
export const competitionCriterionEnum = pgEnum("competition_criterion", [
  "roi_pct",
  "win_rate_pct",
  "total_realized_profit",
]);

// Phase 6 Checkpoint 7 (FEATURE_MAP AR-14..18, docs/ARCHITECTURE.md D57/D58/
// D59). `virtual_capital_paise` (renamed from an original, misleading
// `virtual_capital_vm` before any code existed - D57) is NOT V Money: it
// exists only to seed `competition_entries.cash_paise`, and nothing in this
// domain ever writes a vmoney_ledger row except the prize at settlement
// (`competition_prizes`, below). `prizes`/`rules` are admin-authored jsonb,
// same "content the founder writes, code just renders" shape as
// mentors/worlds - `prizes` is an array of {rankFrom, rankTo, vmAmount,
// badgeId} bands (D58's reduced defaults: 5000/2000/500 VM), `rules` is a
// single trilingual text blob for the rules panel (AR-18's "static rules
// text, admin-editable per competition"). `settledAt` is the OUTER
// idempotency gate for the whole competition (claimed atomically via
// `UPDATE ... WHERE settled_at IS NULL RETURNING *`, same lock-then-check
// idiom D30/D49 already establish) - `competition_prizes`' own per-entrant
// unique index is the INNER gate, so a competition can never be swept twice
// and no single entrant can ever be paid twice, even under a race.
export const competitions = pgTable(
  "competitions",
  {
    ...idAndTimestamps(),
    name: jsonb("name").$type<LocalizedText>().notNull(),
    instrumentId: uuid("instrument_id")
      .notNull()
      .references(() => instruments.id, { onDelete: "restrict" }),
    virtualCapitalPaise: bigint("virtual_capital_paise", { mode: "number" }).notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    windowEnd: timestamp("window_end", { withTimezone: true }).notNull(),
    // arena-contests: xpAmount is additive and optional (a 'sandbox' row's
    // existing jsonb, with no xpAmount key at all, is still perfectly valid -
    // every reader treats a missing key as 0) - this widens the TS/Zod shape
    // only, never a column-level migration (jsonb has no schema of its own).
    prizes: jsonb("prizes")
      .$type<
        Array<{
          rankFrom: number;
          rankTo: number;
          vmAmount: number;
          xpAmount?: number;
          badgeId: string | null;
        }>
      >()
      .notNull(),
    rules: jsonb("rules").$type<LocalizedText>().notNull(),
    status: competitionStatusEnum("status").default("draft").notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    publishedBy: uuid("published_by").references(() => staffMembers.id, { onDelete: "set null" }),
    settledAt: timestamp("settled_at", { withTimezone: true }),
    // arena-contests Phase 1 - see competitionModelEnum's own comment above.
    model: competitionModelEnum("model").default("sandbox").notNull(),
    // Every field below is NULL for a 'sandbox' row (meaningless there - the
    // sandbox model's rules are hardcoded, never admin-chosen) and REQUIRED
    // by application-layer validation (not a DB constraint - same "business
    // rule lives in the service layer" convention cheers' sender!=receiver
    // check already follows) for any 'trade_tab' row. Deliberately NOT
    // backfilled from settings_kv for existing rows - there's nothing to
    // backfill, since no 'trade_tab' contest existed before this migration.
    criterion: competitionCriterionEnum("criterion"),
    entryWindowPct: integer("entry_window_pct"),
    minQualifyingTrades: integer("min_qualifying_trades"),
    // Owner decision (arena-contests Phase 3 amendment): an entry also needs
    // total FIFO buy cost of its qualifying lots >= this, in whole VM, or it
    // doesn't qualify regardless of trade count - closes the "many tiny
    // trades just to clear minQualifyingTrades" gap that count alone leaves
    // open.
    minInvestedVm: integer("min_invested_vm"),
    // Captured ONCE at settlement (a 'trade_tab' contest only) - the actual
    // NSE closing price used to value every qualifying entrant's still-held
    // lots for ranking (never touching real holdings). Stays NULL until
    // settled; frozen forever after, so re-viewing an ended contest's
    // leaderboard/profile never needs to re-fetch or re-derive "the" closing
    // price again.
    settlementClosingPricePaise: bigint("settlement_closing_price_paise", { mode: "number" }),
    // contest-images (founder decision, 2026-12-26): the app's contest-card
    // image, admin-uploaded - same nullable-until-uploaded S3-object-key +
    // signed-URL pattern as worlds.backgroundImageKey. Null for every
    // 'sandbox' row (that model has no card and no admin upload path for
    // this column at all) and for a 'trade_tab' row until staff upload one -
    // a NEW contest can't publish without it (src/server/competitions/
    // service.ts's publishCompetition), but an already-published contest
    // with no image keeps working (the check only ever runs at the
    // draft-to-published transition, never retroactively).
    imageKey: text("image_key"),
  },
  (t) => [index("competitions_status_idx").on(t.status), index("competitions_window_end_idx").on(t.windowEnd)],
).enableRLS();

// One row per (competition, user) - `cashPaise`/`qtyHeld`/`avgPricePaise`
// are this entry's ENTIRE isolated position, updated in the same
// transaction as each `competition_trades` fill (identical weighted-average
// shape to `holdings`, D41/D43) - never touching the real `holdings` table
// or `vmoney_ledger` at all (D57). `enteredAt` is what D59's entry-window
// cutoff (`settings_kv.competition_entry_window_pct`) is checked against at
// entry time, not re-validated later.
export const competitionEntries = pgTable(
  "competition_entries",
  {
    ...idAndTimestamps(),
    competitionId: uuid("competition_id")
      .notNull()
      .references(() => competitions.id, { onDelete: "restrict" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    enteredAt: timestamp("entered_at", { withTimezone: true }).defaultNow().notNull(),
    cashPaise: bigint("cash_paise", { mode: "number" }).notNull(),
    qtyHeld: integer("qty_held").notNull().default(0),
    avgPricePaise: bigint("avg_price_paise", { mode: "number" }).notNull().default(0),
    // arena-contests: the canonical join instant for a 'trade_tab' contest -
    // a qualifying order must be PLACED (orders.createdAt) at or after this.
    // Nullable, deliberately NOT backfilled from enteredAt for existing
    // ('sandbox') rows - no 'trade_tab' code path ever reads joinedAt on a
    // 'sandbox' row (every new query filters to model='trade_tab' first),
    // so there's nothing to backfill, only a column that would sit unused
    // either way. A 'trade_tab' join sets this going forward.
    joinedAt: timestamp("joined_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("competition_entries_competition_user_idx").on(t.competitionId, t.userId),
    index("competition_entries_user_id_idx").on(t.userId),
  ],
).enableRLS();

// Append-only fill log for one entry - mirrors `orders`' shape (D41) but
// against the entry's own isolated cash/position, never the real
// `vmoney_ledger`/`holdings`. MARKET-only (no `type`/`limitPricePaise`
// columns at all) - AR-18's rules never describe a LIMIT-order concept for
// the competition, and single-stock/whole-share-only market fills are all
// the prototype ever specifies. `idempotencyKey` is scoped to the entry
// (not the user directly) since the entry IS the user's one relationship to
// this competition - same (owner, key) uniqueness shape as `orders`'
// (userId, idempotencyKey).
export const competitionTrades = pgTable(
  "competition_trades",
  {
    ...idAndTimestamps(),
    entryId: uuid("entry_id")
      .notNull()
      .references(() => competitionEntries.id, { onDelete: "cascade" }),
    side: orderSideEnum("side").notNull(),
    qty: integer("qty").notNull(),
    fillPricePaise: bigint("fill_price_paise", { mode: "number" }).notNull(),
    // SELL fills only (D43-style) - qty * (fillPricePaise - avgPricePaise
    // immediately before this sale).
    realizedPnlPaise: bigint("realized_pnl_paise", { mode: "number" }),
    idempotencyKey: text("idempotency_key").notNull(),
    filledAt: timestamp("filled_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("competition_trades_entry_idempotency_idx").on(t.entryId, t.idempotencyKey),
    index("competition_trades_entry_id_idx").on(t.entryId),
  ],
).enableRLS();

// The idempotency + audit record for the whole prize payout - one row per
// (competition, user), same D26/D55 insert-and-treat-conflict-as-done shape
// every other money-moving settlement in this codebase uses.
// `endingValuePaise` (cashPaise + qtyHeld*finalPricePaise at settlement) is
// the exact source of truth; `roiPctBasisPoints` (ROI% x 100, e.g. 823 =
// 8.23%) is a rounded value stored purely for cheap display/history, never
// re-derived from anything else. `vmAwarded` is the actual amount credited
// (from the matching `competitions.prizes` band) - `badgeId` null for a
// rank with no badge attached (D58: only 1st and 4th-10th carry one).
export const competitionPrizes = pgTable(
  "competition_prizes",
  {
    ...idAndTimestamps(),
    competitionId: uuid("competition_id")
      .notNull()
      .references(() => competitions.id, { onDelete: "restrict" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    rank: integer("rank").notNull(),
    // arena-contests Phase 2: nullable as of this migration, widened from
    // NOT NULL - a 'trade_tab' prize has no single sandbox-shaped "ending
    // balance" to report (no isolated cash/qty position exists for that
    // model at all), so this stays null for every contest prize row.
    // 'sandbox' rows are unaffected and keep populating it exactly as
    // before.
    endingValuePaise: bigint("ending_value_paise", { mode: "number" }),
    // arena-contests Phase 2: nullable as of this migration, widened from
    // NOT NULL - for a 'trade_tab' prize, populated ONLY when that
    // contest's own criterion is 'roi_pct' (reusing this field rather than
    // duplicating the number into criterionValueScaled too); null for the
    // other two criteria, where criterionValueScaled below holds the value
    // instead. 'sandbox' rows are unaffected and keep populating it exactly
    // as before.
    roiPctBasisPoints: integer("roi_pct_basis_points"),
    vmAwarded: integer("vm_awarded").notNull(),
    badgeId: uuid("badge_id").references(() => badges.id, { onDelete: "restrict" }),
    // arena-contests: the XP side of a 'trade_tab' prize band - null for
    // every 'sandbox' row (that model never paid XP at all).
    xpAwarded: integer("xp_awarded"),
    // arena-contests: the actual ranking-metric value this rank was decided
    // by, self-describingly scaled per the contest's own criterion (ROI bps,
    // win-rate bps x100, or realized profit in paise) - null for 'sandbox'
    // rows and for any 'trade_tab' row ranked by roi_pct (roiPctBasisPoints
    // above already covers that case; this column exists so a settled
    // win_rate_pct/total_realized_profit contest's record is still
    // self-describing without re-deriving anything from competitions.prizes
    // or re-replaying orders).
    criterionValueScaled: bigint("criterion_value_scaled", { mode: "number" }),
  },
  (t) => [
    uniqueIndex("competition_prizes_competition_user_idx").on(t.competitionId, t.userId),
    // badge-conditions: the contest_top_n_finishes metric counts this
    // user's prize rows at or above a configurable rank cutoff.
    index("competition_prizes_user_rank_idx").on(t.userId, t.rank),
  ],
).enableRLS();

// arena-contests Phase 1: the one-shot settlement record for a 'trade_tab'
// contest's FULL ranked list (not just the top 10 who got paid -
// competition_prizes already covers that) - same "never overwritten once
// written" shape as Arena's own weekly leaderboard_snapshots
// (src/db/schema/arena.ts), just one-shot per contest instead of recurring
// per week (a contest settles exactly once, ever - the outer
// competitions.settled_at gate already guarantees that). An ACTIVE or
// UPCOMING contest's leaderboard is always computed live (a fresh FIFO
// replay against current orders, marked at a live cached quote) and never
// reads this table at all; only an ENDED contest's leaderboard/row-expansion
// reads from here, so it never needs to re-replay every entrant's orders
// forever, and stays consistent with whatever settlementClosingPricePaise
// was actually captured.
export const contestLeaderboardSnapshots = pgTable(
  "contest_leaderboard_snapshots",
  {
    ...idAndTimestamps(),
    competitionId: uuid("competition_id")
      .notNull()
      .references(() => competitions.id, { onDelete: "cascade" }),
    rankings: jsonb("rankings")
      .$type<
        Array<{
          userId: string;
          rank: number;
          criterionValueScaled: number;
          tradesCount: number;
          avgBuyPricePaise: number | null;
          bestTradePct: number | null;
          winRatePct: number | null;
          avgHoldHours: number | null;
        }>
      >()
      .notNull(),
  },
  (t) => [uniqueIndex("contest_leaderboard_snapshots_competition_idx").on(t.competitionId)],
).enableRLS();
