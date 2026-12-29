import { and, asc, count, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { encodeCursor } from "@/lib/http";
import {
  activityLogs,
  competitionEntries,
  competitionPrizes,
  competitions,
  competitionTrades,
  contestLeaderboardSnapshots,
  orders,
} from "@/db/schema";
import type { DbOrTx } from "@/server/economy/repo";
import { isMarketOpen } from "@/server/market/hours";
import { getRelayPrice } from "@/server/trading/relay-price";
import { getOrCreateMarketControls, listMarketHolidays } from "@/server/trading/repo";

// Same staleness window as the real order book (src/server/orders/repo.ts) -
// a live trade must reject a stale price; this file's own settlement path
// (below) deliberately does NOT apply this constant, since a one-time
// end-of-competition valuation isn't a live trade (see getRelayPrice usage
// in settlement functions further down).
const PRICE_STALE_MS = 60_000;

export type CompetitionRow = typeof competitions.$inferSelect;
export type CompetitionEntryRow = typeof competitionEntries.$inferSelect;
export type CompetitionTradeRow = typeof competitionTrades.$inferSelect;

// --- Public / learner-facing reads ---

// The one competition a learner can currently see/enter - published, and
// `now` inside [windowStart, windowEnd). Once windowEnd passes it simply
// stops being "current" (even if not yet settled) - the app shows "no
// active competition" until the next one is published, same as
// report-card's "null until the first Monday" pattern.
export async function getCurrentCompetition(now: Date = new Date()): Promise<CompetitionRow | null> {
  const [row] = await db
    .select()
    .from(competitions)
    .where(and(eq(competitions.status, "published"), lte(competitions.windowStart, now), gt(competitions.windowEnd, now)))
    .limit(1);
  return row ?? null;
}

export async function getCompetitionById(id: string): Promise<CompetitionRow | null> {
  const [row] = await db.select().from(competitions).where(eq(competitions.id, id)).limit(1);
  return row ?? null;
}

export async function getEntry(competitionId: string, userId: string): Promise<CompetitionEntryRow | null> {
  const [row] = await db
    .select()
    .from(competitionEntries)
    .where(and(eq(competitionEntries.competitionId, competitionId), eq(competitionEntries.userId, userId)))
    .limit(1);
  return row ?? null;
}

export async function listEntriesForCompetition(competitionId: string, txDb: DbOrTx = db): Promise<CompetitionEntryRow[]> {
  return txDb.select().from(competitionEntries).where(eq(competitionEntries.competitionId, competitionId));
}

// One insert-and-conflict-as-done, D26-style - a learner can never hold two
// entries in the same competition (competition_entries' own unique index is
// the actual guarantee). `cashPaise` starts at the competition's own
// `virtualCapitalPaise` - never V Money, never a vmoney_ledger row
// (docs/ARCHITECTURE.md D57).
export async function insertEntryIfNew(
  competitionId: string,
  userId: string,
  cashPaise: number,
): Promise<CompetitionEntryRow | null> {
  const [row] = await db
    .insert(competitionEntries)
    .values({ competitionId, userId, cashPaise })
    .onConflictDoNothing({ target: [competitionEntries.competitionId, competitionEntries.userId] })
    .returning();
  return row ?? null;
}

export async function countTradesForEntry(entryId: string, txDb: DbOrTx = db): Promise<number> {
  const [row] = await txDb.select({ n: count() }).from(competitionTrades).where(eq(competitionTrades.entryId, entryId));
  return row?.n ?? 0;
}

// Bulk version for settlement - one query for every entry's trade count
// rather than one query per entrant.
export async function countTradesForEntries(entryIds: string[], txDb: DbOrTx = db): Promise<Map<string, number>> {
  if (entryIds.length === 0) return new Map();
  const rows = await txDb
    .select({ entryId: competitionTrades.entryId, n: count() })
    .from(competitionTrades)
    .where(inArray(competitionTrades.entryId, entryIds))
    .groupBy(competitionTrades.entryId);
  return new Map(rows.map((r) => [r.entryId, r.n]));
}

// arena-update Phase 1 item 1: every trade for a set of entries, oldest
// first per entry (the order the FIFO replay in
// src/server/competitions/service.ts's computeTradeStatsForEntry needs) -
// one query for however many rows the leaderboard is about to render (top
// 50 + the caller's own row), never a round trip per entry. Read-only,
// touches no money path.
export async function listTradesForEntries(entryIds: string[], txDb: DbOrTx = db): Promise<CompetitionTradeRow[]> {
  if (entryIds.length === 0) return [];
  return txDb
    .select()
    .from(competitionTrades)
    .where(inArray(competitionTrades.entryId, entryIds))
    .orderBy(asc(competitionTrades.filledAt));
}

export async function getCompetitionTradeByIdempotencyKeyTx(
  txDb: DbOrTx,
  entryId: string,
  idempotencyKey: string,
): Promise<CompetitionTradeRow | null> {
  const [row] = await txDb
    .select()
    .from(competitionTrades)
    .where(and(eq(competitionTrades.entryId, entryId), eq(competitionTrades.idempotencyKey, idempotencyKey)))
    .limit(1);
  return row ?? null;
}

export type CompetitionTradeListCursor = { filledAt: string; id: string };

// App asks batch, item A11 - same semantics as src/server/orders/repo.ts's
// listOrdersForUserPage: scoped to one entry (the caller's own, resolved by
// the service before this is ever called - never another learner's),
// cursor-paginated newest-first on (filledAt, id), with an optional
// idempotencyKey filter for resolving an "outcome unknown" trade attempt.
export async function listCompetitionTradesForEntryPage(
  entryId: string,
  opts: { limit: number; cursor: CompetitionTradeListCursor | null; idempotencyKey?: string },
): Promise<{ data: CompetitionTradeRow[]; nextCursor: string | null }> {
  const conditions = [eq(competitionTrades.entryId, entryId)];
  if (opts.idempotencyKey) conditions.push(eq(competitionTrades.idempotencyKey, opts.idempotencyKey));
  if (opts.cursor) {
    const cursorFilledAt = new Date(opts.cursor.filledAt);
    conditions.push(
      or(
        lt(competitionTrades.filledAt, cursorFilledAt),
        and(eq(competitionTrades.filledAt, cursorFilledAt), lt(competitionTrades.id, opts.cursor.id)),
      )!,
    );
  }

  const rows = await db
    .select()
    .from(competitionTrades)
    .where(and(...conditions))
    .orderBy(desc(competitionTrades.filledAt), desc(competitionTrades.id))
    .limit(opts.limit + 1);

  const hasMore = rows.length > opts.limit;
  const page = hasMore ? rows.slice(0, opts.limit) : rows;
  const last = page[page.length - 1];
  const nextCursor =
    hasMore && last
      ? encodeCursor({ filledAt: last.filledAt.toISOString(), id: last.id } satisfies CompetitionTradeListCursor)
      : null;

  return { data: page, nextCursor };
}

export type CompetitionTradeInput = { side: "buy" | "sell"; qty: number };

export type PlaceCompetitionTradeResult =
  | { status: "replayed"; trade: CompetitionTradeRow }
  | { status: "idempotency_conflict" }
  | { status: "market_halted" }
  | { status: "symbol_halted" }
  | { status: "market_paused" }
  | { status: "market_closed" }
  | { status: "max_trades_reached" }
  | { status: "price_unavailable" }
  | { status: "price_stale" }
  | { status: "insufficient_cash"; cashPaise: number; requiredPaise: number }
  | { status: "insufficient_holdings"; heldQty: number; requestedQty: number }
  | { status: "filled"; trade: CompetitionTradeRow; entry: CompetitionEntryRow };

// MARKET-only, single fixed instrument per competition (AR-18 never
// describes a LIMIT concept here) - mirrors placeOrderTx's shape
// (src/server/orders/repo.ts, D41) almost exactly: lock the owning row
// first, idempotency-key check first, same halt/pause/holiday/staleness
// checks against the SAME relay price a real order would use (never a
// separate, looser price path for the sandbox). The one addition is the
// max-trades check (D59), evaluated inside the same lock so a burst of
// concurrent requests can never place more than `maxTrades` fills.
// Everything here updates `competition_entries`/`competition_trades` only -
// never `vmoney_ledger`, never `holdings` (docs/ARCHITECTURE.md D57).
export async function placeCompetitionTradeTx(
  entryId: string,
  instrument: { symbol: string; exchange: string; halted: boolean },
  input: CompetitionTradeInput,
  idempotencyKey: string,
  maxTrades: number,
  now: Date = new Date(),
): Promise<PlaceCompetitionTradeResult> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select id from ${competitionEntries} where id = ${entryId} for update`);
    const [entry] = await tx.select().from(competitionEntries).where(eq(competitionEntries.id, entryId)).limit(1);

    const existing = await getCompetitionTradeByIdempotencyKeyTx(tx, entryId, idempotencyKey);
    if (existing) {
      const matches = existing.side === input.side && existing.qty === input.qty;
      return matches ? { status: "replayed", trade: existing } : { status: "idempotency_conflict" };
    }

    const controls = await getOrCreateMarketControls(tx);
    if (controls.globalHalt) return { status: "market_halted" };
    if (instrument.halted) return { status: "symbol_halted" };
    if (controls.feedMode === "paused") return { status: "market_paused" };

    const marketHolidays = await listMarketHolidays(tx);
    const holidayDates = new Set(marketHolidays.map((h) => h.date));
    if (!isMarketOpen(now, holidayDates)) return { status: "market_closed" };

    const tradeCount = await countTradesForEntry(entryId, tx);
    if (tradeCount >= maxTrades) return { status: "max_trades_reached" };

    const price = await getRelayPrice(instrument.symbol, instrument.exchange);
    if (!price) return { status: "price_unavailable" };
    if (now.getTime() - price.ts > PRICE_STALE_MS) return { status: "price_stale" };

    const fillPricePaise = price.pricePaise;
    const valuePaise = input.qty * fillPricePaise;

    let realizedPnlPaise: number | null = null;
    let newCashPaise: number;
    let newQtyHeld: number;
    let newAvgPricePaise: number;

    if (input.side === "buy") {
      if (entry.cashPaise < valuePaise) {
        return { status: "insufficient_cash", cashPaise: entry.cashPaise, requiredPaise: valuePaise };
      }
      newQtyHeld = entry.qtyHeld + input.qty;
      newAvgPricePaise = Math.round((entry.qtyHeld * entry.avgPricePaise + valuePaise) / newQtyHeld);
      newCashPaise = entry.cashPaise - valuePaise;
    } else {
      if (entry.qtyHeld < input.qty) {
        return { status: "insufficient_holdings", heldQty: entry.qtyHeld, requestedQty: input.qty };
      }
      realizedPnlPaise = input.qty * (fillPricePaise - entry.avgPricePaise);
      newQtyHeld = entry.qtyHeld - input.qty;
      newAvgPricePaise = newQtyHeld === 0 ? 0 : entry.avgPricePaise;
      newCashPaise = entry.cashPaise + valuePaise;
    }

    const [trade] = await tx
      .insert(competitionTrades)
      .values({ entryId, side: input.side, qty: input.qty, fillPricePaise, realizedPnlPaise, idempotencyKey, filledAt: now })
      .returning();

    const [updatedEntry] = await tx
      .update(competitionEntries)
      .set({ cashPaise: newCashPaise, qtyHeld: newQtyHeld, avgPricePaise: newAvgPricePaise })
      .where(eq(competitionEntries.id, entryId))
      .returning();

    return { status: "filled", trade, entry: updatedEntry! };
  });
}

// --- Settlement (daily sweep) ---

export async function listPublishedCompetitionsPastWindowEnd(now: Date = new Date()): Promise<CompetitionRow[]> {
  return db
    .select()
    .from(competitions)
    .where(and(eq(competitions.status, "published"), lt(competitions.windowEnd, now), isNull(competitions.settledAt)));
}

// The OUTER idempotency gate (docs/ARCHITECTURE.md D57 comment on the
// schema), split into lock-then-check (the same idiom D30/D49 already
// establish elsewhere) rather than a single optimistic claim - fixing a
// real bug: the old single-UPDATE claim set settledAt before checking a
// live relay price was even available, so a missing price left the
// competition permanently "settled" with nobody ever paid, contradicting
// settleOneCompetition's own "retries on tomorrow's sweep" comment (there
// was no path that ever unset settledAt again). Locks the competition row
// for the rest of the caller's transaction; the caller must check
// `settledAt` on the returned row itself (a concurrent run, or one that
// already finished, can have already settled it) BEFORE deciding whether
// settlement can proceed, and must only call markCompetitionSettled below
// once it has confirmed (inside the same transaction) that it actually can.
export async function lockCompetitionForSettlement(tx: DbOrTx, competitionId: string): Promise<CompetitionRow | null> {
  const [row] = await tx.select().from(competitions).where(eq(competitions.id, competitionId)).for("update");
  return row ?? null;
}

// Only ever called after the caller has locked the row above AND confirmed
// settlement can actually proceed (i.e. a live relay price was found) -
// never called speculatively before that check. Still guarded by
// `settledAt IS NULL` as a second, cheap safety net even though the lock
// above already makes a concurrent double-claim impossible - same
// belt-and-braces posture as every other idempotent write in this codebase.
export async function markCompetitionSettled(tx: DbOrTx, competitionId: string, now: Date): Promise<CompetitionRow | null> {
  const [row] = await tx
    .update(competitions)
    .set({ settledAt: now })
    .where(and(eq(competitions.id, competitionId), isNull(competitions.settledAt)))
    .returning();
  return row ?? null;
}

// The INNER idempotency gate, per entrant - same D26/D55 shape as every
// other settlement in this codebase. endingValuePaise/roiPctBasisPoints are
// optional (arena-contests Phase 2 widened both to nullable) - the
// 'sandbox' model always supplies them; a 'trade_tab' row supplies
// roiPctBasisPoints only when criterion === 'roi_pct', xpAwarded/
// criterionValueScaled only for 'trade_tab' rows, never for 'sandbox'.
export async function insertCompetitionPrizeIfNew(
  txDb: DbOrTx,
  input: {
    competitionId: string;
    userId: string;
    rank: number;
    endingValuePaise?: number | null;
    roiPctBasisPoints?: number | null;
    vmAwarded: number;
    badgeId: string | null;
    xpAwarded?: number | null;
    criterionValueScaled?: number | null;
  },
) {
  const [row] = await txDb
    .insert(competitionPrizes)
    .values(input)
    .onConflictDoNothing({ target: [competitionPrizes.competitionId, competitionPrizes.userId] })
    .returning();
  return row ?? null;
}

export async function getPrizeForUser(competitionId: string, userId: string) {
  const [row] = await db
    .select()
    .from(competitionPrizes)
    .where(and(eq(competitionPrizes.competitionId, competitionId), eq(competitionPrizes.userId, userId)))
    .limit(1);
  return row ?? null;
}

// --- Admin CRUD (plain Zod-validated Server Action inputs, D16) ---

export async function listCompetitionsForAdmin(): Promise<CompetitionRow[]> {
  return db.select().from(competitions).orderBy(competitions.windowStart);
}

export type CompetitionDraftInput = {
  name: { en: string; hi: string; hx: string };
  instrumentId: string;
  virtualCapitalPaise: number;
  windowStart: Date;
  windowEnd: Date;
  prizes: Array<{ rankFrom: number; rankTo: number; vmAmount: number; xpAmount?: number; badgeId: string | null }>;
  rules: { en: string; hi: string; hx: string };
  // arena-contests Phase 1: all optional so the existing 'sandbox' admin
  // create/update flow (which never sets any of these) keeps working
  // unchanged - a 'trade_tab' contest's service-layer validation requires
  // model/criterion/entryWindowPct/minQualifyingTrades/minInvestedVm
  // together, but this repo layer just passes through whatever it's given,
  // same as it always has.
  model?: "sandbox" | "trade_tab";
  criterion?: "roi_pct" | "win_rate_pct" | "total_realized_profit" | null;
  entryWindowPct?: number | null;
  minQualifyingTrades?: number | null;
  minInvestedVm?: number | null;
};

export async function insertDraftCompetition(input: CompetitionDraftInput): Promise<CompetitionRow> {
  const [row] = await db.insert(competitions).values(input).returning();
  return row!;
}

export async function updateDraftCompetition(id: string, input: CompetitionDraftInput): Promise<CompetitionRow | null> {
  const [row] = await db
    .update(competitions)
    .set(input)
    .where(and(eq(competitions.id, id), eq(competitions.status, "draft")))
    .returning();
  return row ?? null;
}

// arena-update Phase 2 item 11: a published competition whose window hasn't
// actually started yet (published early, nothing's at stake) can still have
// every field edited - same as a draft. Once `now >= windowStart`, this
// WHERE clause stops matching and the caller falls through to
// updateCompetitionRulesOnly below instead.
export async function updatePublishedCompetitionBeforeStart(
  id: string,
  input: CompetitionDraftInput,
  now: Date,
): Promise<CompetitionRow | null> {
  const [row] = await db
    .update(competitions)
    .set(input)
    .where(and(eq(competitions.id, id), eq(competitions.status, "published"), gt(competitions.windowStart, now)))
    .returning();
  return row ?? null;
}

// The two fields that stay editable forever, on any competition, at any
// time - instrument/capital/window/prizes are what need to stay fixed once
// real entries/trades exist against them (D57/D59); name and rules text
// are pure display copy that never affects money or the entries already in
// play.
export async function updateCompetitionNameAndRules(
  id: string,
  input: Pick<CompetitionDraftInput, "name" | "rules">,
): Promise<CompetitionRow | null> {
  const [row] = await db.update(competitions).set(input).where(eq(competitions.id, id)).returning();
  return row ?? null;
}

// contest-images: mirrors worlds/repo.ts's setWorldBackgroundImageKey -
// accepts `null` so removeContestImage (service.ts) can clear it without a
// separate SQL shape. Unscoped by model/status (same as updateCompetitionNameAndRules
// above) - the service layer is what restricts this to 'trade_tab' rows;
// a 'sandbox' row technically has the column too (one shared table) but no
// code path ever calls this for one.
export async function setContestImageKey(id: string, imageKey: string | null): Promise<CompetitionRow | null> {
  const [row] = await db.update(competitions).set({ imageKey }).where(eq(competitions.id, id)).returning();
  return row ?? null;
}

export async function publishCompetitionRow(id: string, staffId: string): Promise<CompetitionRow | null> {
  const [row] = await db
    .update(competitions)
    .set({ status: "published", publishedAt: new Date(), publishedBy: staffId })
    .where(and(eq(competitions.id, id), eq(competitions.status, "draft")))
    .returning();
  return row ?? null;
}

// --- Contests ('trade_tab' model) - arena-contests Phase 1 ---

// Every published 'trade_tab' row - the service layer buckets these into
// active/upcoming/ended against `now` (status alone can't tell them apart,
// since "ended" is a window/settlement fact, not a separate status value -
// same "status is draft/published only" convention the sandbox model
// already uses).
// arena-contests Phase 2: the settlement sweep's "find work" query - same
// shape as listPublishedCompetitionsPastWindowEnd above, scoped to
// model='trade_tab'. The service layer applies one more readiness check on
// top (the effective last trading day's market close must have passed -
// see service.ts's isContestSettlementReady) before actually settling a row
// this returns.
export async function listPublishedContestsPastWindowEnd(now: Date = new Date()): Promise<CompetitionRow[]> {
  return db
    .select()
    .from(competitions)
    .where(
      and(
        eq(competitions.model, "trade_tab"),
        eq(competitions.status, "published"),
        lt(competitions.windowEnd, now),
        isNull(competitions.settledAt),
      ),
    );
}

export async function listPublishedContests(): Promise<CompetitionRow[]> {
  return db
    .select()
    .from(competitions)
    .where(and(eq(competitions.model, "trade_tab"), eq(competitions.status, "published")))
    .orderBy(desc(competitions.windowEnd));
}

// Public detail/leaderboard/me/join all resolve a contest through this one
// function - null for a draft row (never publicly visible) or a 'sandbox'
// row (the legacy /arena/competitions/current* family owns those).
export async function getPublishedContestById(id: string): Promise<CompetitionRow | null> {
  const [row] = await db
    .select()
    .from(competitions)
    .where(and(eq(competitions.id, id), eq(competitions.model, "trade_tab"), eq(competitions.status, "published")))
    .limit(1);
  return row ?? null;
}

export async function countEntriesForCompetition(competitionId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(competitionEntries)
    .where(eq(competitionEntries.competitionId, competitionId));
  return row?.n ?? 0;
}

// arena-contests Phase 1: a 'trade_tab' join - free, no cash/ledger write at
// all (owner decision: "joining is FREE"). cashPaise/qtyHeld/avgPricePaise
// are the 'sandbox' model's isolated-position columns (unused here, so an
// explicit 0 - qtyHeld/avgPricePaise already default to 0, cashPaise has no
// default and must be stated). Same insert-and-treat-conflict-as-done shape
// as insertEntryIfNew above (D26).
// home-popups "contest_joined" metric.
export async function countJoinedContestsForUser(userId: string, since?: Date): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(competitionEntries)
    .where(
      and(
        eq(competitionEntries.userId, userId),
        isNotNull(competitionEntries.joinedAt),
        since ? gte(competitionEntries.joinedAt, since) : undefined,
      ),
    );
  return row?.n ?? 0;
}

export async function insertContestEntryIfNew(
  competitionId: string,
  userId: string,
  joinedAt: Date,
): Promise<CompetitionEntryRow | null> {
  const [row] = await db
    .insert(competitionEntries)
    .values({ competitionId, userId, joinedAt, cashPaise: 0, qtyHeld: 0, avgPricePaise: 0 })
    .onConflictDoNothing({ target: [competitionEntries.competitionId, competitionEntries.userId] })
    .returning();
  return row ?? null;
}

// Drizzle types fillPricePaise/filledAt as nullable (true for an 'open'
// order in general), even though the `status: "filled"` filter below
// guarantees both are actually set on every row this returns - the FIFO
// replay this feeds (computeContestEntryMetrics, service.ts) still checks
// defensively rather than asserting past the type.
export type QualifyingOrderRow = {
  id: string;
  side: "buy" | "sell";
  qty: number;
  fillPricePaise: number | null;
  filledAt: Date | null;
};

// arena-contests Phase 1, amendment (a): a qualifying order must be PLACED
// (orders.createdAt) at or after the entry's own joinedAt, AND FILLED
// (orders.filledAt) inside [windowStart, windowEnd) - a pre-join order that
// happens to fill after joining does NOT count (both conditions required,
// not just one). Only ever 'filled' orders - an 'open'/'cancelled' order
// never moved real money or real qty, so it can never be a qualifying trade
// either. Ordered oldest-first for the FIFO replay in
// src/server/competitions/service.ts's computeContestEntryMetrics.
export async function listQualifyingOrdersForEntry(
  userId: string,
  instrumentId: string,
  joinedAt: Date,
  windowStart: Date,
  windowEnd: Date,
): Promise<QualifyingOrderRow[]> {
  return db
    .select({
      id: orders.id,
      side: orders.side,
      qty: orders.qty,
      fillPricePaise: orders.fillPricePaise,
      filledAt: orders.filledAt,
    })
    .from(orders)
    .where(
      and(
        eq(orders.userId, userId),
        eq(orders.instrumentId, instrumentId),
        eq(orders.status, "filled"),
        gte(orders.createdAt, joinedAt),
        gte(orders.filledAt, windowStart),
        lt(orders.filledAt, windowEnd),
      ),
    )
    .orderBy(asc(orders.filledAt), asc(orders.id));
}

export type ContestLeaderboardSnapshotRanking = {
  userId: string;
  rank: number;
  criterionValueScaled: number;
  tradesCount: number;
  avgBuyPricePaise: number | null;
  bestTradePct: number | null;
  winRatePct: number | null;
  avgHoldHours: number | null;
};

// The one-shot settlement record for an ENDED contest's full ranked list -
// never overwritten once written (same "the finished record is permanent"
// shape as Arena's own leaderboard_snapshots).
export async function insertContestLeaderboardSnapshotIfNew(
  competitionId: string,
  rankings: ContestLeaderboardSnapshotRanking[],
  txDb: DbOrTx = db,
): Promise<void> {
  await txDb
    .insert(contestLeaderboardSnapshots)
    .values({ competitionId, rankings })
    .onConflictDoNothing({ target: contestLeaderboardSnapshots.competitionId });
}

export async function getContestLeaderboardSnapshot(
  competitionId: string,
): Promise<{ rankings: ContestLeaderboardSnapshotRanking[] } | null> {
  const [row] = await db
    .select({ rankings: contestLeaderboardSnapshots.rankings })
    .from(contestLeaderboardSnapshots)
    .where(eq(contestLeaderboardSnapshots.competitionId, competitionId))
    .limit(1);
  return row ?? null;
}

// arena-contests Phase 2 (manual force-settle): locks and claims a contest
// for settlement with a staff-supplied closing price, same outer-gate shape
// as markCompetitionSettled, plus recording the price used.
export async function markContestSettledWithClosingPrice(
  tx: DbOrTx,
  competitionId: string,
  settlementClosingPricePaise: number,
  now: Date,
): Promise<CompetitionRow | null> {
  const [row] = await tx
    .update(competitions)
    .set({ settledAt: now, settlementClosingPricePaise })
    .where(and(eq(competitions.id, competitionId), isNull(competitions.settledAt)))
    .returning();
  return row ?? null;
}

// profile-contests: GET /me/arena/contests - every 'trade_tab' contest the
// caller has actually JOINED (joinedAt set), newest-joined first. Scoped to
// published trade_tab rows only - the join's own FK guarantees the entry's
// competition still exists, and the model/status filters keep a legacy
// 'sandbox' entry (which never sets joinedAt anyway, so isNotNull already
// excludes it) or a since-unpublished row out, same as every other contest
// read in this file. Same limit+1/cursor-on-(joinedAt,id) idiom as
// listCompetitionTradesForEntryPage above.
export type JoinedContestCursor = { joinedAt: string; entryId: string };

export async function listJoinedContestsForUserPage(
  userId: string,
  opts: { limit: number; cursor: JoinedContestCursor | null },
): Promise<{ data: Array<{ competition: CompetitionRow; entry: CompetitionEntryRow }>; nextCursor: string | null }> {
  const conditions = [
    eq(competitionEntries.userId, userId),
    eq(competitions.model, "trade_tab"),
    eq(competitions.status, "published"),
    isNotNull(competitionEntries.joinedAt),
  ];
  if (opts.cursor) {
    const cursorJoinedAt = new Date(opts.cursor.joinedAt);
    conditions.push(
      or(
        lt(competitionEntries.joinedAt, cursorJoinedAt),
        and(eq(competitionEntries.joinedAt, cursorJoinedAt), lt(competitionEntries.id, opts.cursor.entryId)),
      )!,
    );
  }

  const rows = await db
    .select({ competition: competitions, entry: competitionEntries })
    .from(competitionEntries)
    .innerJoin(competitions, eq(competitions.id, competitionEntries.competitionId))
    .where(and(...conditions))
    .orderBy(desc(competitionEntries.joinedAt), desc(competitionEntries.id))
    .limit(opts.limit + 1);

  const hasMore = rows.length > opts.limit;
  const page = hasMore ? rows.slice(0, opts.limit) : rows;
  const last = page[page.length - 1];
  const nextCursor =
    hasMore && last?.entry.joinedAt
      ? encodeCursor({ joinedAt: last.entry.joinedAt.toISOString(), entryId: last.entry.id } satisfies JoinedContestCursor)
      : null;

  return { data: page, nextCursor };
}

// arena-contests Phase 2 fix: the admin Contests page's "why is this still
// unsettled" badge - reads the most recent "contests.settlement_skipped"
// activity_logs row for this contest (written by
// service.ts's logContestSettlementSkipped), rather than re-deriving a
// guessed reason at render time. No new column/table - activity_logs
// already has everything this needs.
export async function getLatestContestSettlementSkipReason(
  competitionId: string,
): Promise<{ reason: string; createdAt: Date } | null> {
  const [row] = await db
    .select({ metadata: activityLogs.metadata, createdAt: activityLogs.createdAt })
    .from(activityLogs)
    .where(
      and(
        eq(activityLogs.targetType, "competitions"),
        eq(activityLogs.targetId, competitionId),
        eq(activityLogs.action, "contests.settlement_skipped"),
      ),
    )
    .orderBy(desc(activityLogs.createdAt))
    .limit(1);
  if (!row) return null;
  const reason = typeof row.metadata?.reason === "string" ? row.metadata.reason : "unknown";
  return { reason, createdAt: row.createdAt };
}

// badge-conditions: is rank 1..n fully covered, with no gap, by this
// competition's own prize bands? 'sandbox' settlement only ever writes a
// competition_prizes row for a rank that falls inside one of these bands
// (settleOneCompetition's `claimed.prizes.find(...)` - a ranked-but-
// unbanded entrant gets no row at all), so a rank outside every band is
// indistinguishable from "didn't place" there. Only when the bands
// themselves prove every rank up to n got a row can countTopNFinishesForUser
// below trust competition_prizes as a complete ranking for that cutoff.
function prizeBandsCoverRankOneToN(prizes: Array<{ rankFrom: number; rankTo: number }>, n: number): boolean {
  const sorted = [...prizes].sort((a, b) => a.rankFrom - b.rankFrom);
  let covered = 0;
  for (const band of sorted) {
    if (band.rankFrom > covered + 1) break; // a gap - everything past here is unprovable
    covered = Math.max(covered, band.rankTo);
    if (covered >= n) return true;
  }
  return false;
}

// badge-conditions: the contest_top_n_finishes metric - how many settled
// competitions this user finished at rank <= n in, windowed by settledAt.
// 'trade_tab' contests always know the true rank (contestLeaderboardSnapshots
// holds every entrant, not just the paid ones); 'sandbox' contests only
// count toward this when their own prize bands prove every rank 1..n was
// recorded (see prizeBandsCoverRankOneToN above) - otherwise that
// competition is silently excluded rather than risking an unproven finish.
export async function countTopNFinishesForUser(userId: string, n: number, since?: Date): Promise<number> {
  const settledFilter = since
    ? and(isNotNull(competitions.settledAt), gte(competitions.settledAt, since))
    : isNotNull(competitions.settledAt);

  const tradeTabRows = await db
    .select({ rankings: contestLeaderboardSnapshots.rankings })
    .from(contestLeaderboardSnapshots)
    .innerJoin(competitions, eq(competitions.id, contestLeaderboardSnapshots.competitionId))
    .where(and(eq(competitions.model, "trade_tab"), settledFilter));
  const tradeTabCount = tradeTabRows.filter((row) =>
    row.rankings.some((r) => r.userId === userId && r.rank <= n),
  ).length;

  const sandboxCompetitions = await db
    .select({ id: competitions.id, prizes: competitions.prizes })
    .from(competitions)
    .where(and(eq(competitions.model, "sandbox"), settledFilter));
  const eligibleSandboxIds = sandboxCompetitions
    .filter((c) => prizeBandsCoverRankOneToN(c.prizes, n))
    .map((c) => c.id);
  if (eligibleSandboxIds.length === 0) return tradeTabCount;

  const [sandboxRow] = await db
    .select({ n: count() })
    .from(competitionPrizes)
    .where(
      and(
        eq(competitionPrizes.userId, userId),
        lte(competitionPrizes.rank, n),
        inArray(competitionPrizes.competitionId, eligibleSandboxIds),
      ),
    );
  return tradeTabCount + (sandboxRow?.n ?? 0);
}
