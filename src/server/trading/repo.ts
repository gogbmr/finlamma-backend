import { and, asc, eq, gt, gte, inArray, or } from "drizzle-orm";
import { db } from "@/db/client";
import {
  competitions,
  feedModeEnum,
  holdings,
  instruments,
  marketHolidays,
  marketControls,
  MARKET_CONTROLS_SINGLETON_ID,
  orders,
  userTradingAccess,
  watchlistItems,
  type tradingAccessModeEnum,
} from "@/db/schema";
import type {
  CreateInstrumentInput,
  CreateMarketHolidayInput,
  UpdateInstrumentInput,
} from "./schemas";

export type FeedMode = (typeof feedModeEnum.enumValues)[number];

// Same shape as economy/repo.ts's DbOrTx - lets a handful of read functions
// below run either against the module-level `db` (the default, every
// existing caller) or a caller-supplied transaction handle. Needed by
// src/server/orders/repo.ts's placeOrderTx, which reads instrument/market-
// controls/holiday state INSIDE the same row-locked transaction that
// decides whether an order fills, so those reads can never be stale
// relative to the lock.
export type DbOrTx = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

// --- Instruments ---

export async function listAllInstruments() {
  return db.select().from(instruments).orderBy(asc(instruments.symbol));
}

export async function listActiveInstruments() {
  return db.select().from(instruments).where(eq(instruments.active, true)).orderBy(asc(instruments.symbol));
}

// stock-catalog: GET /trade/instruments (home Explore-mode list) now shows
// only the curated/featured set, never the full ~2000-symbol imported
// catalog - `GET /trade/instruments/search` is what surfaces the rest.
export async function listFeaturedActiveInstruments() {
  return db
    .select()
    .from(instruments)
    .where(and(eq(instruments.active, true), eq(instruments.featured, true)))
    .orderBy(asc(instruments.symbol));
}

// stock-catalog: the set of instrument ids worth a live price feed - union
// of every user's watchlist, every open holding, every open limit order,
// every published contest instrument whose window hasn't ended, and the
// curated/featured set. Backs listHotInstruments below (the dev-live price
// sweep's and the relay config's symbol list) - this is what keeps that
// list from growing to the full imported catalog's size as the catalog
// grows, per docs/ARCHITECTURE.md D40's relay-config contract and the
// dev-live sweep's own scaling limit. Five sequential queries (never a bare
// Promise.all - rule 15), since this runs on a cron/config path, not a
// per-request one, so there's no latency reason to parallelize it.
async function listHotInstrumentIds(): Promise<Set<string>> {
  const ids = new Set<string>();

  const watchlistRows = await db.selectDistinct({ instrumentId: watchlistItems.instrumentId }).from(watchlistItems);
  for (const row of watchlistRows) ids.add(row.instrumentId);

  const holdingRows = await db
    .selectDistinct({ instrumentId: holdings.instrumentId })
    .from(holdings)
    .where(gt(holdings.qty, 0));
  for (const row of holdingRows) ids.add(row.instrumentId);

  const orderRows = await db
    .selectDistinct({ instrumentId: orders.instrumentId })
    .from(orders)
    .where(eq(orders.status, "open"));
  for (const row of orderRows) ids.add(row.instrumentId);

  const contestRows = await db
    .selectDistinct({ instrumentId: competitions.instrumentId })
    .from(competitions)
    .where(and(eq(competitions.status, "published"), gte(competitions.windowEnd, new Date())));
  for (const row of contestRows) ids.add(row.instrumentId);

  return ids;
}

export async function listHotInstruments() {
  const hotIds = await listHotInstrumentIds();
  const hotIdsArray = [...hotIds];

  if (hotIdsArray.length === 0) {
    return listFeaturedActiveInstruments();
  }

  return db
    .select()
    .from(instruments)
    .where(
      and(eq(instruments.active, true), or(eq(instruments.featured, true), inArray(instruments.id, hotIdsArray))),
    )
    .orderBy(asc(instruments.symbol));
}

export async function getInstrumentById(id: string, txDb: DbOrTx = db) {
  const [row] = await txDb.select().from(instruments).where(eq(instruments.id, id)).limit(1);
  return row ?? null;
}

// watchlist-update: one query for the default-seed symbol list, instead of
// N separate getInstrumentBySymbol calls - rule 15 (never 3+ concurrent DB
// queries) applies just as much to "10 sequential-but-fannable" calls as
// to a bare Promise.all of them, and this is simply the right shape for
// "look up several known symbols at once" regardless.
export async function listInstrumentsBySymbols(symbols: readonly string[], txDb: DbOrTx = db) {
  return txDb.select().from(instruments).where(inArray(instruments.symbol, symbols as string[]));
}

// Ops console's User Trading Ledger (Checkpoint 9) - bounded by the number
// of DISTINCT instruments actually held across one page of users (at most
// the size of the whole catalog, ~12 today), never by user count.
export async function getInstrumentsByIds(ids: string[]) {
  if (ids.length === 0) return [];
  return db
    .select({ id: instruments.id, symbol: instruments.symbol, exchange: instruments.exchange })
    .from(instruments)
    .where(inArray(instruments.id, ids));
}

export async function getInstrumentBySymbol(symbol: string, txDb: DbOrTx = db) {
  const [row] = await txDb.select().from(instruments).where(eq(instruments.symbol, symbol)).limit(1);
  return row ?? null;
}

export async function insertInstrument(input: CreateInstrumentInput) {
  const [row] = await db.insert(instruments).values(input).returning();
  return row;
}

export async function updateInstrumentRow(input: UpdateInstrumentInput) {
  const { id, ...rest } = input;
  const [row] = await db.update(instruments).set(rest).where(eq(instruments.id, id)).returning();
  return row ?? null;
}

// Ops console only (Checkpoint 9, ops.edit permission) - separate from
// the catalog fields above (instrument.edit), since halting a symbol is a
// live trading-safety control, not catalog editing. Kept here now so the
// column has a real write path the moment Checkpoint 9 needs it, even
// though nothing calls it yet.
export async function setInstrumentHalted(id: string, halted: boolean) {
  const [row] = await db.update(instruments).set({ halted }).where(eq(instruments.id, id)).returning();
  return row ?? null;
}

// --- Market holidays ---

export async function listMarketHolidays(txDb: DbOrTx = db) {
  return txDb.select().from(marketHolidays).orderBy(asc(marketHolidays.date));
}

export async function insertMarketHoliday(input: CreateMarketHolidayInput) {
  const [row] = await db.insert(marketHolidays).values(input).returning();
  return row;
}

export async function deleteMarketHolidayRow(id: string) {
  const [row] = await db.delete(marketHolidays).where(eq(marketHolidays.id, id)).returning();
  return row ?? null;
}

// --- Market controls (singleton row, Ops console - Checkpoint 3/9) ---

// Self-healing: creates the singleton row with its column defaults (live
// feed, no halt) the first time anything reads it, rather than requiring a
// seed script to have run first - a fresh environment (a new preview
// database, a test DB) just works without an extra setup step.
export async function getOrCreateMarketControls(txDb: DbOrTx = db) {
  const [existing] = await txDb.select().from(marketControls).limit(1);
  if (existing) return existing;
  const [created] = await txDb
    .insert(marketControls)
    .values({ id: MARKET_CONTROLS_SINGLETON_ID })
    .onConflictDoNothing({ target: marketControls.id })
    .returning();
  if (created) return created;
  // Lost a race against a concurrent first-read - the other insert won, so
  // read what it wrote.
  const [row] = await txDb.select().from(marketControls).limit(1);
  return row!;
}

// Both write paths below are Checkpoint 9's dangerous Ops controls -
// ops.edit only (never instrument.edit), always called from
// src/server/trading/service.ts's functions that require a free-text
// reason and log the change, never called directly from a route/action.
export async function setGlobalHalt(halt: boolean) {
  const current = await getOrCreateMarketControls();
  const [row] = await db
    .update(marketControls)
    .set({ globalHalt: halt })
    .where(eq(marketControls.id, current.id))
    .returning();
  return row!;
}

export async function setFeedMode(mode: FeedMode) {
  const current = await getOrCreateMarketControls();
  const [row] = await db
    .update(marketControls)
    .set({ feedMode: mode })
    .where(eq(marketControls.id, current.id))
    .returning();
  return row!;
}

// --- Per-user trading access (trading-control-charts) ---

export type TradingAccessMode = (typeof tradingAccessModeEnum.enumValues)[number];

// null means "no row" - equivalent to mode "default" (see userTradingAccess's
// own schema comment) - the caller decides that fallback, this function
// just reports what's actually stored.
export async function getUserTradingAccess(userId: string, txDb: DbOrTx = db) {
  const [row] = await txDb.select().from(userTradingAccess).where(eq(userTradingAccess.userId, userId)).limit(1);
  return row ?? null;
}

// The ONLY write path for this table - src/server/trading/service.ts's
// setUserTradingAccess calls this after validating the reason requirement
// and (for force_disabled) cancelling orders/pausing SIPs. Upserts rather
// than insert-only: a user can move between modes repeatedly (e.g.
// force_disabled -> default -> force_enabled), and this table always holds
// the CURRENT mode, not a history (activity_logs is the history).
// setByStaffId is nullable ONLY for the one-off scripts/oneoff migration
// that moved settings_kv's old trading_unlock_override_user_ids list into
// this table with no acting staff member (a system migration, not a staff
// action) - every real call through setUserTradingAccess always has one.
export async function upsertUserTradingAccess(
  userId: string,
  mode: TradingAccessMode,
  reason: string | null,
  setByStaffId: string | null,
  txDb: DbOrTx = db,
) {
  const [row] = await txDb
    .insert(userTradingAccess)
    .values({ userId, mode, reason, setByStaffId })
    .onConflictDoUpdate({
      target: userTradingAccess.userId,
      set: { mode, reason, setByStaffId },
    })
    .returning();
  return row!;
}

// For the limit-order-matching and sip-execution jobs (trading-control-
// charts) - one query per job run, never per-order/per-plan (rule 15's
// spirit applies to job-level fan-out too, not just a literal Promise.all).
// A plain array, not a Set - both call sites wrap this in an Inngest
// step.run(), whose return value Inngest serializes to JSON for replay;
// JSON.stringify(new Set()) silently produces "{}" (a Set has no own
// enumerable properties), losing every id. Each call site builds its own
// Set from this array AFTER the step resolves.
export async function listForceDisabledUserIds(txDb: DbOrTx = db): Promise<string[]> {
  const rows = await txDb
    .select({ userId: userTradingAccess.userId })
    .from(userTradingAccess)
    .where(eq(userTradingAccess.mode, "force_disabled"));
  return rows.map((r) => r.userId);
}
