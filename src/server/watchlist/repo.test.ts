// Integration test against an in-process PGlite database (src/test/db.ts),
// not a mock - proves the real unique constraint on (user_id, instrument_id)
// actually holds, and that watchlist_seed_state is genuinely a separate
// table from watchlist_items. Never touches the real Supabase database
// (see @/db/client's NODE_ENV=test guard).
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { createTestDb, type TestDb } from "@/test/db";

vi.mock("@/db/client", async () => ({ db: await createTestDb() }));

const {
  countWatchlistItemsForUser,
  deleteWatchlistItem,
  findWatchlistItem,
  hasBeenSeeded,
  insertWatchlistItemIfAbsent,
  listWatchlistInstrumentsForUser,
  markSeeded,
} = await import("./repo");
const { insertInstrument } = await import("@/server/trading/repo");
const { db } = (await import("@/db/client")) as unknown as { db: TestDb };
const { users } = await import("@/db/schema");
const { uniqueClerkUserId, uniqueEmail } = await import("@/test/fixtures");

afterAll(async () => {
  await db.$client.close();
});

function uniqueSymbol(label: string) {
  return `${label.toUpperCase()}${randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase()}`;
}

async function createUser() {
  const [row] = await db
    .insert(users)
    .values({ clerkUserId: uniqueClerkUserId("watchlist-repo"), clerkUpdatedAt: new Date(), email: uniqueEmail("watchlist-repo") })
    .returning();
  return row!;
}

async function createInstrument(overrides: Partial<Record<string, unknown>> = {}) {
  return insertInstrument({
    symbol: uniqueSymbol("WL"),
    exchange: "NSE",
    name: "Test Co Ltd",
    sector: "Testing",
    about: { en: "en", hi: "hi", hx: "hx" },
    tip: { en: "en", hi: "hi", hx: "hx" },
    tags: [],
    mcap: null,
    pe: null,
    lotSize: 1,
    active: true,
    ...overrides,
  });
}

describe("insertWatchlistItemIfAbsent / findWatchlistItem / listWatchlistInstrumentsForUser", () => {
  it("inserts a new item and returns the row", async () => {
    const user = await createUser();
    const instrument = await createInstrument();

    const inserted = await insertWatchlistItemIfAbsent(user.id, instrument.id);

    expect(inserted?.userId).toBe(user.id);
    expect(inserted?.instrumentId).toBe(instrument.id);
  });

  it("returns null (not a throw) for a duplicate (user, instrument) pair - the real unique constraint", async () => {
    const user = await createUser();
    const instrument = await createInstrument();
    await insertWatchlistItemIfAbsent(user.id, instrument.id);

    const second = await insertWatchlistItemIfAbsent(user.id, instrument.id);

    expect(second).toBeNull();
  });

  it("lists only active instruments, oldest-added first", async () => {
    const user = await createUser();
    const first = await createInstrument();
    const second = await createInstrument();
    const inactive = await createInstrument({ active: false });
    await insertWatchlistItemIfAbsent(user.id, first.id);
    await insertWatchlistItemIfAbsent(user.id, second.id);
    await insertWatchlistItemIfAbsent(user.id, inactive.id);

    const result = await listWatchlistInstrumentsForUser(user.id);

    expect(result.map((i) => i.id)).toEqual([first.id, second.id]);
  });

  it("findWatchlistItem returns null when the pair doesn't exist", async () => {
    const user = await createUser();
    const instrument = await createInstrument();
    expect(await findWatchlistItem(user.id, instrument.id)).toBeNull();
  });
});

describe("deleteWatchlistItem", () => {
  it("removes an existing item", async () => {
    const user = await createUser();
    const instrument = await createInstrument();
    await insertWatchlistItemIfAbsent(user.id, instrument.id);

    await deleteWatchlistItem(user.id, instrument.id);

    expect(await findWatchlistItem(user.id, instrument.id)).toBeNull();
  });

  it("is a no-op (never throws) for an item that was never present", async () => {
    const user = await createUser();
    const instrument = await createInstrument();

    await expect(deleteWatchlistItem(user.id, instrument.id)).resolves.not.toThrow();
  });
});

describe("countWatchlistItemsForUser", () => {
  it("counts every stored row, regardless of the instrument's current active status", async () => {
    const user = await createUser();
    const active = await createInstrument();
    const inactive = await createInstrument({ active: false });
    await insertWatchlistItemIfAbsent(user.id, active.id);
    await insertWatchlistItemIfAbsent(user.id, inactive.id);

    expect(await countWatchlistItemsForUser(user.id)).toBe(2);
  });

  it("is scoped to one user - never counts another user's items", async () => {
    const userA = await createUser();
    const userB = await createUser();
    const instrument = await createInstrument();
    await insertWatchlistItemIfAbsent(userA.id, instrument.id);

    expect(await countWatchlistItemsForUser(userB.id)).toBe(0);
  });
});

describe("hasBeenSeeded / markSeeded", () => {
  it("is false until markSeeded is called, then true - independent of watchlist_items", async () => {
    const user = await createUser();
    expect(await hasBeenSeeded(user.id)).toBe(false);

    await markSeeded(user.id);

    expect(await hasBeenSeeded(user.id)).toBe(true);
  });

  it("markSeeded is idempotent - calling it twice never throws", async () => {
    const user = await createUser();
    await markSeeded(user.id);

    await expect(markSeeded(user.id)).resolves.not.toThrow();
  });
});
