import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { instruments, watchlistItems, watchlistSeedState } from "@/db/schema";

// Same structural shape every repo file in this codebase independently
// declares (docs/ARCHITECTURE.md D60) - any function called from inside an
// open db.transaction must accept a DbOrTx and the call site must pass tx.
export type DbOrTx = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

// Oldest-first (insertion order, per the product's "no reorder endpoint"
// scope) - joined to instruments and filtered to currently-active ones
// only, same "only active instruments visible" rule as GET /trade/
// instruments. A row whose instrument was later deactivated simply stops
// appearing here (never deleted) - it reappears automatically if the
// instrument is reactivated.
export async function listWatchlistInstrumentsForUser(userId: string, txDb: DbOrTx = db) {
  const rows = await txDb
    .select({ instrument: instruments })
    .from(watchlistItems)
    .innerJoin(instruments, eq(watchlistItems.instrumentId, instruments.id))
    .where(and(eq(watchlistItems.userId, userId), eq(instruments.active, true)))
    .orderBy(asc(watchlistItems.createdAt));
  return rows.map((r) => r.instrument);
}

// Every stored row for this user, regardless of the instrument's current
// active status - what MAX_WATCHLIST_ITEMS counts against, so deactivating/
// reactivating an instrument can never be used to dodge the cap.
export async function countWatchlistItemsForUser(userId: string, txDb: DbOrTx = db): Promise<number> {
  const rows = await txDb.select({ id: watchlistItems.id }).from(watchlistItems).where(eq(watchlistItems.userId, userId));
  return rows.length;
}

export async function findWatchlistItem(userId: string, instrumentId: string, txDb: DbOrTx = db) {
  const [row] = await txDb
    .select()
    .from(watchlistItems)
    .where(and(eq(watchlistItems.userId, userId), eq(watchlistItems.instrumentId, instrumentId)))
    .limit(1);
  return row ?? null;
}

// Returns the inserted row, or null if it already existed (the caller's
// idempotent-add contract) - same onConflictDoNothing + returning idiom as
// insertUserBadgeIfAbsent (src/server/badges/repo.ts).
export async function insertWatchlistItemIfAbsent(userId: string, instrumentId: string, txDb: DbOrTx = db) {
  const [row] = await txDb
    .insert(watchlistItems)
    .values({ userId, instrumentId })
    .onConflictDoNothing({ target: [watchlistItems.userId, watchlistItems.instrumentId] })
    .returning();
  return row ?? null;
}

// Real delete, never soft - watchlistSeedState (not this table) is what
// remembers "already seeded". Idempotent by construction: deleting a
// row that doesn't exist affects 0 rows, never an error.
export async function deleteWatchlistItem(userId: string, instrumentId: string, txDb: DbOrTx = db): Promise<void> {
  await txDb.delete(watchlistItems).where(and(eq(watchlistItems.userId, userId), eq(watchlistItems.instrumentId, instrumentId)));
}

export async function hasBeenSeeded(userId: string, txDb: DbOrTx = db): Promise<boolean> {
  const [row] = await txDb.select().from(watchlistSeedState).where(eq(watchlistSeedState.userId, userId)).limit(1);
  return row !== undefined;
}

export async function markSeeded(userId: string, txDb: DbOrTx = db): Promise<void> {
  await txDb.insert(watchlistSeedState).values({ userId }).onConflictDoNothing({ target: watchlistSeedState.userId });
}
