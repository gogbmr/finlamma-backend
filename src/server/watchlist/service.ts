import { db } from "@/db/client";
import { logActivity } from "@/lib/activity-log";
import { AppError } from "@/lib/errors";
import type { requestMeta } from "@/lib/http";
import { checkRateLimit, WATCHLIST_WRITE_RATE_LIMIT } from "@/lib/redis";
import { TRADING_DISCLAIMER, TRADING_DISCLAIMER_LOCALIZED } from "@/server/market/schemas";
import { enrichInstrumentsWithQuotes } from "@/server/market/service";
import {
  getInstrumentBySymbol,
  listInstrumentsBySymbols,
} from "@/server/trading/repo";
import { DEFAULT_WATCHLIST_SYMBOLS, MAX_WATCHLIST_ITEMS } from "./schemas";
import {
  countWatchlistItemsForUser,
  deleteWatchlistItem,
  findWatchlistItem,
  hasBeenSeeded,
  insertWatchlistItemIfAbsent,
  listWatchlistInstrumentsForUser,
  markSeeded,
  type DbOrTx,
} from "./repo";

// watchlist-update: one-time default seed, INSIDE a transaction so the 10
// inserts and the watchlist_seed_state marker commit atomically - a crash
// partway through must never leave "some defaults inserted, but not
// marked seeded" (which would re-seed on the next GET and risk
// duplicates) or the reverse (marked seeded with nothing actually
// inserted). Sequential inserts (not a Promise.all - rule 15/instinct
// against unbounded fan-out applies regardless of count here), in the
// constant's own order, so listWatchlistInstrumentsForUser's createdAt
// ordering matches DEFAULT_WATCHLIST_SYMBOLS's order.
async function seedDefaultWatchlist(userId: string, txDb: DbOrTx): Promise<void> {
  const defaults = await listInstrumentsBySymbols(DEFAULT_WATCHLIST_SYMBOLS, txDb);
  const bySymbol = new Map(defaults.map((i) => [i.symbol, i]));

  for (const symbol of DEFAULT_WATCHLIST_SYMBOLS) {
    const instrument = bySymbol.get(symbol);
    // Defensive only - docs/ROADMAP.md confirms all 10 exist and are
    // active; a future catalog change deactivating one must never crash
    // the seed, just quietly seed with fewer than 10.
    if (!instrument || !instrument.active) continue;
    await insertWatchlistItemIfAbsent(userId, instrument.id, txDb);
  }
  await markSeeded(userId, txDb);
}

export async function getMyWatchlist(userId: string) {
  let instrumentRows = await listWatchlistInstrumentsForUser(userId);

  if (instrumentRows.length === 0 && !(await hasBeenSeeded(userId))) {
    await db.transaction(async (tx) => {
      await seedDefaultWatchlist(userId, tx);
    });
    instrumentRows = await listWatchlistInstrumentsForUser(userId);
  }

  return {
    data: await enrichInstrumentsWithQuotes(instrumentRows),
    disclaimer: TRADING_DISCLAIMER,
    disclaimerLocalized: TRADING_DISCLAIMER_LOCALIZED,
  };
}

type RequestMeta = ReturnType<typeof requestMeta>;

export async function addToWatchlist(userId: string, symbol: string, meta: RequestMeta) {
  const { allowed } = await checkRateLimit(userId, WATCHLIST_WRITE_RATE_LIMIT, true);
  if (!allowed) {
    throw new AppError("RATE_LIMITED", "Too many watchlist changes - slow down and try again shortly");
  }

  const instrument = await getInstrumentBySymbol(symbol);
  if (!instrument || !instrument.active) {
    throw new AppError("NOT_FOUND", "No instrument with this symbol");
  }

  const existing = await findWatchlistItem(userId, instrument.id);
  let alreadyPresent = Boolean(existing);

  if (!existing) {
    const count = await countWatchlistItemsForUser(userId);
    if (count >= MAX_WATCHLIST_ITEMS) {
      throw new AppError("WATCHLIST_LIMIT_REACHED", `You can only watch up to ${MAX_WATCHLIST_ITEMS} instruments - remove one first`);
    }
    // onConflictDoNothing covers the race where a concurrent request added
    // the same symbol between the check above and this insert - null just
    // means "already present now", same as the existing-row case.
    const inserted = await insertWatchlistItemIfAbsent(userId, instrument.id);
    alreadyPresent = !inserted;

    if (inserted) {
      await logActivity({
        actorType: "user",
        actorId: userId,
        action: "watchlist.item_added",
        targetType: "instrument",
        targetId: instrument.id,
        metadata: { symbol: instrument.symbol },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
    }
  }

  const instrumentRows = await listWatchlistInstrumentsForUser(userId);
  return {
    items: await enrichInstrumentsWithQuotes(instrumentRows),
    alreadyPresent,
    disclaimer: TRADING_DISCLAIMER,
    disclaimerLocalized: TRADING_DISCLAIMER_LOCALIZED,
  };
}

export async function removeFromWatchlist(userId: string, symbol: string, meta: RequestMeta) {
  const { allowed } = await checkRateLimit(userId, WATCHLIST_WRITE_RATE_LIMIT, true);
  if (!allowed) {
    throw new AppError("RATE_LIMITED", "Too many watchlist changes - slow down and try again shortly");
  }

  // An unknown symbol (never a real instrument) has nothing to delete -
  // same idempotent "success" as removing a symbol that's a real
  // instrument but just isn't in this user's list right now.
  const instrument = await getInstrumentBySymbol(symbol);
  if (instrument) {
    const existing = await findWatchlistItem(userId, instrument.id);
    await deleteWatchlistItem(userId, instrument.id);
    if (existing) {
      await logActivity({
        actorType: "user",
        actorId: userId,
        action: "watchlist.item_removed",
        targetType: "instrument",
        targetId: instrument.id,
        metadata: { symbol: instrument.symbol },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
    }
  }

  const instrumentRows = await listWatchlistInstrumentsForUser(userId);
  return {
    items: await enrichInstrumentsWithQuotes(instrumentRows),
    disclaimer: TRADING_DISCLAIMER,
    disclaimerLocalized: TRADING_DISCLAIMER_LOCALIZED,
  };
}
