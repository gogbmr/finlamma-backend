// Integration test against an in-process PGlite database (src/test/db.ts),
// not a mock - same pattern as src/server/orders/repo.test.ts. The single
// most important test in this file is "never writes to vmoney_ledger" below:
// docs/ARCHITECTURE.md D57 requires that placing/settling competition trades
// never creates real V Money except the one prize row at settlement, and
// this is the user's own explicit, direct instruction to verify it.
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  activityLogs,
  instruments,
  marketControls,
  orders,
  roles,
  staffMembers,
  users,
  vmoneyLedger,
  MARKET_CONTROLS_SINGLETON_ID,
} from "@/db/schema";
import { createTestDb, type TestDb } from "@/test/db";
import { uniqueClerkUserId } from "@/test/fixtures";

vi.mock("@/db/client", async () => ({ db: await createTestDb() }));

const mockGetRelayPrice = vi.fn();
vi.mock("@/server/trading/relay-price", () => ({
  getRelayPrice: (symbol: unknown, exchange: unknown) => mockGetRelayPrice(symbol, exchange),
}));

const {
  getCompetitionTradeByIdempotencyKeyTx,
  getEntry,
  insertCompetitionPrizeIfNew,
  insertDraftCompetition,
  insertEntryIfNew,
  listCompetitionTradesForEntryPage,
  listPublishedCompetitionsPastWindowEnd,
  listTradesForEntries,
  lockCompetitionForSettlement,
  markCompetitionSettled,
  placeCompetitionTradeTx,
  publishCompetitionRow,
  updateDraftCompetition,
  listPublishedContests,
  getPublishedContestById,
  countEntriesForCompetition,
  insertContestEntryIfNew,
  listQualifyingOrdersForEntry,
  insertContestLeaderboardSnapshotIfNew,
  getContestLeaderboardSnapshot,
  listPublishedContestsPastWindowEnd,
  markContestSettledWithClosingPrice,
  getLatestContestSettlementSkipReason,
  listJoinedContestsForUserPage,
  setContestImageKey,
} = await import("./repo");
const { db } = (await import("@/db/client")) as unknown as { db: TestDb };

afterAll(async () => {
  await db.$client.close();
});

beforeEach(async () => {
  mockGetRelayPrice.mockReset();
  await db
    .insert(marketControls)
    .values({ id: MARKET_CONTROLS_SINGLETON_ID, feedMode: "live", globalHalt: false })
    .onConflictDoUpdate({ target: marketControls.id, set: { feedMode: "live", globalHalt: false } });
});

afterEach(() => {
  vi.clearAllMocks();
});

async function makeUser() {
  const [user] = await db
    .insert(users)
    .values({
      clerkUserId: uniqueClerkUserId("competitions-repo-user"),
      clerkUpdatedAt: new Date(),
      firstName: "Meera",
      lastInitial: "K",
    })
    .returning();
  return user!;
}

async function makeStaffMember() {
  const [role] = await db
    .insert(roles)
    .values({ key: `test-role-${randomUUID()}`, name: "Test Role" })
    .returning();
  const [staff] = await db
    .insert(staffMembers)
    .values({ clerkUserId: uniqueClerkUserId("competitions-repo-staff"), roleId: role!.id })
    .returning();
  return staff!;
}

async function makeInstrument(overrides: Partial<Record<string, unknown>> = {}) {
  const symbol = `CMP${randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase()}`;
  const [row] = await db
    .insert(instruments)
    .values({
      symbol,
      exchange: "NSE",
      name: "Competition Test Co",
      sector: "Testing",
      about: { en: "a", hi: "a", hx: "a" },
      tip: { en: "t", hi: "t", hx: "t" },
      tags: [],
      lotSize: 1,
      active: true,
      halted: false,
      ...overrides,
    })
    .returning();
  return row!;
}

async function makeDraftCompetition(instrumentId: string, overrides: Partial<Record<string, unknown>> = {}) {
  return insertDraftCompetition({
    name: { en: "Test Cup", hi: "Test Cup", hx: "Test Cup" },
    instrumentId,
    virtualCapitalPaise: 10_000_000, // ₹1,00,000
    windowStart: new Date("2026-10-01T00:00:00.000Z"),
    windowEnd: new Date("2026-10-31T00:00:00.000Z"),
    prizes: [
      { rankFrom: 1, rankTo: 1, vmAmount: 5000, badgeId: null },
      { rankFrom: 2, rankTo: 3, vmAmount: 2000, badgeId: null },
      { rankFrom: 4, rankTo: 10, vmAmount: 500, badgeId: null },
    ],
    rules: { en: "r", hi: "r", hx: "r" },
    ...overrides,
  });
}

const MARKET_OPEN_NOW = new Date("2026-10-05T05:00:00.000Z"); // 10:30 IST, Monday

function freshIdempotencyKey() {
  return randomUUID();
}

async function ledgerRowsFor(userId: string) {
  return db.select().from(vmoneyLedger).where(eq(vmoneyLedger.userId, userId));
}

describe("insertEntryIfNew", () => {
  it("creates an entry with cash starting at the competition's virtual capital", async () => {
    const instrument = await makeInstrument();
    const competition = await makeDraftCompetition(instrument.id);
    const user = await makeUser();

    const entry = await insertEntryIfNew(competition.id, user.id, competition.virtualCapitalPaise);

    expect(entry).not.toBeNull();
    expect(entry!.cashPaise).toBe(10_000_000);
    expect(entry!.qtyHeld).toBe(0);
  });

  it("is idempotent: a second call for the same (competition, user) returns null", async () => {
    const instrument = await makeInstrument();
    const competition = await makeDraftCompetition(instrument.id);
    const user = await makeUser();

    const first = await insertEntryIfNew(competition.id, user.id, competition.virtualCapitalPaise);
    const second = await insertEntryIfNew(competition.id, user.id, competition.virtualCapitalPaise);

    expect(first).not.toBeNull();
    expect(second).toBeNull();
    const stillOne = await getEntry(competition.id, user.id);
    expect(stillOne!.id).toBe(first!.id);
  });
});

describe("placeCompetitionTradeTx", () => {
  async function setup() {
    const instrument = await makeInstrument();
    const competition = await makeDraftCompetition(instrument.id);
    const user = await makeUser();
    const entry = await insertEntryIfNew(competition.id, user.id, competition.virtualCapitalPaise);
    return { instrument, competition, user, entry: entry! };
  }

  it("fills a buy: debits cash, credits qtyHeld, sets avgPricePaise", async () => {
    const { instrument, entry } = await setup();
    mockGetRelayPrice.mockResolvedValue({ pricePaise: 10000, ts: MARKET_OPEN_NOW.getTime() });

    const result = await placeCompetitionTradeTx(
      entry.id,
      instrument,
      { side: "buy", qty: 5 },
      freshIdempotencyKey(),
      10,
      MARKET_OPEN_NOW,
    );

    expect(result.status).toBe("filled");
    if (result.status !== "filled") throw new Error("expected filled");
    expect(result.entry.cashPaise).toBe(entry.cashPaise - 5 * 10000);
    expect(result.entry.qtyHeld).toBe(5);
    expect(result.entry.avgPricePaise).toBe(10000);
  });

  it("fills a sell and computes realized P&L against the average buy price", async () => {
    const { instrument, entry } = await setup();
    mockGetRelayPrice.mockResolvedValue({ pricePaise: 10000, ts: MARKET_OPEN_NOW.getTime() });
    await placeCompetitionTradeTx(entry.id, instrument, { side: "buy", qty: 5 }, freshIdempotencyKey(), 10, MARKET_OPEN_NOW);

    mockGetRelayPrice.mockResolvedValue({ pricePaise: 12000, ts: MARKET_OPEN_NOW.getTime() });
    const result = await placeCompetitionTradeTx(
      entry.id,
      instrument,
      { side: "sell", qty: 5 },
      freshIdempotencyKey(),
      10,
      MARKET_OPEN_NOW,
    );

    expect(result.status).toBe("filled");
    if (result.status !== "filled") throw new Error("expected filled");
    expect(result.trade.realizedPnlPaise).toBe(5 * (12000 - 10000));
    expect(result.entry.qtyHeld).toBe(0);
  });

  it("replays the same result on a repeated Idempotency-Key with the same request", async () => {
    const { instrument, entry } = await setup();
    mockGetRelayPrice.mockResolvedValue({ pricePaise: 10000, ts: MARKET_OPEN_NOW.getTime() });
    const key = freshIdempotencyKey();

    const first = await placeCompetitionTradeTx(entry.id, instrument, { side: "buy", qty: 5 }, key, 10, MARKET_OPEN_NOW);
    const second = await placeCompetitionTradeTx(entry.id, instrument, { side: "buy", qty: 5 }, key, 10, MARKET_OPEN_NOW);

    expect(first.status).toBe("filled");
    expect(second.status).toBe("replayed");
    if (second.status !== "replayed" || first.status !== "filled") throw new Error("unexpected status");
    expect(second.trade.id).toBe(first.trade.id);
  });

  it("rejects a repeated Idempotency-Key used with a different request", async () => {
    const { instrument, entry } = await setup();
    mockGetRelayPrice.mockResolvedValue({ pricePaise: 10000, ts: MARKET_OPEN_NOW.getTime() });
    const key = freshIdempotencyKey();

    await placeCompetitionTradeTx(entry.id, instrument, { side: "buy", qty: 5 }, key, 10, MARKET_OPEN_NOW);
    const conflict = await placeCompetitionTradeTx(entry.id, instrument, { side: "buy", qty: 6 }, key, 10, MARKET_OPEN_NOW);

    expect(conflict.status).toBe("idempotency_conflict");
  });

  it("rejects a buy that exceeds available cash", async () => {
    const { instrument, entry } = await setup();
    mockGetRelayPrice.mockResolvedValue({ pricePaise: 10000, ts: MARKET_OPEN_NOW.getTime() });

    const result = await placeCompetitionTradeTx(
      entry.id,
      instrument,
      { side: "buy", qty: 100_000 },
      freshIdempotencyKey(),
      10,
      MARKET_OPEN_NOW,
    );

    expect(result.status).toBe("insufficient_cash");
  });

  it("rejects a sell that exceeds held quantity", async () => {
    const { instrument, entry } = await setup();
    mockGetRelayPrice.mockResolvedValue({ pricePaise: 10000, ts: MARKET_OPEN_NOW.getTime() });

    const result = await placeCompetitionTradeTx(
      entry.id,
      instrument,
      { side: "sell", qty: 1 },
      freshIdempotencyKey(),
      10,
      MARKET_OPEN_NOW,
    );

    expect(result.status).toBe("insufficient_holdings");
  });

  it("rejects a trade once the entry has reached the max-trades limit", async () => {
    const { instrument, entry } = await setup();
    mockGetRelayPrice.mockResolvedValue({ pricePaise: 10000, ts: MARKET_OPEN_NOW.getTime() });

    await placeCompetitionTradeTx(entry.id, instrument, { side: "buy", qty: 1 }, freshIdempotencyKey(), 1, MARKET_OPEN_NOW);
    const blocked = await placeCompetitionTradeTx(
      entry.id,
      instrument,
      { side: "buy", qty: 1 },
      freshIdempotencyKey(),
      1,
      MARKET_OPEN_NOW,
    );

    expect(blocked.status).toBe("max_trades_reached");
  });

  it("rejects a trade when the global halt is active", async () => {
    const { instrument, entry } = await setup();
    await db
      .insert(marketControls)
      .values({ id: MARKET_CONTROLS_SINGLETON_ID, feedMode: "live", globalHalt: true })
      .onConflictDoUpdate({ target: marketControls.id, set: { globalHalt: true } });
    mockGetRelayPrice.mockResolvedValue({ pricePaise: 10000, ts: MARKET_OPEN_NOW.getTime() });

    const result = await placeCompetitionTradeTx(
      entry.id,
      instrument,
      { side: "buy", qty: 1 },
      freshIdempotencyKey(),
      10,
      MARKET_OPEN_NOW,
    );

    expect(result.status).toBe("market_halted");
  });

  it("rejects a trade when no relay price is available", async () => {
    const { instrument, entry } = await setup();
    mockGetRelayPrice.mockResolvedValue(null);

    const result = await placeCompetitionTradeTx(
      entry.id,
      instrument,
      { side: "buy", qty: 1 },
      freshIdempotencyKey(),
      10,
      MARKET_OPEN_NOW,
    );

    expect(result.status).toBe("price_unavailable");
  });

  it("rejects a trade when the relay price is stale", async () => {
    const { instrument, entry } = await setup();
    mockGetRelayPrice.mockResolvedValue({ pricePaise: 10000, ts: MARKET_OPEN_NOW.getTime() - 120_000 });

    const result = await placeCompetitionTradeTx(
      entry.id,
      instrument,
      { side: "buy", qty: 1 },
      freshIdempotencyKey(),
      10,
      MARKET_OPEN_NOW,
    );

    expect(result.status).toBe("price_stale");
  });

  // The user's explicit, direct instruction tied to docs/ARCHITECTURE.md
  // D57: placing competition trades - buy, sell, a full round trip - must
  // NEVER insert a single row into vmoney_ledger for that user. Competition
  // cash is a non-convertible sandbox balance; the only VM ever created is
  // the prize at settlement (see settlement test below), never from trading
  // itself.
  it("never writes a vmoney_ledger row for the trading user, through a full buy/sell round trip", async () => {
    const { instrument, entry, user } = await setup();

    mockGetRelayPrice.mockResolvedValue({ pricePaise: 10000, ts: MARKET_OPEN_NOW.getTime() });
    await placeCompetitionTradeTx(entry.id, instrument, { side: "buy", qty: 5 }, freshIdempotencyKey(), 10, MARKET_OPEN_NOW);

    mockGetRelayPrice.mockResolvedValue({ pricePaise: 15000, ts: MARKET_OPEN_NOW.getTime() });
    await placeCompetitionTradeTx(entry.id, instrument, { side: "sell", qty: 5 }, freshIdempotencyKey(), 10, MARKET_OPEN_NOW);

    const ledgerRows = await ledgerRowsFor(user.id);
    expect(ledgerRows).toHaveLength(0);
  });
});

describe("settlement idempotency", () => {
  // Fix (fix-cron-bugs): the outer settlement gate used to be a single
  // optimistic claim (claimCompetitionForSettlement) that set settledAt
  // before a live price was even checked. It's now split into
  // lockCompetitionForSettlement (row lock, no write) + markCompetitionSettled
  // (the actual write, called only once the caller has confirmed settlement
  // can proceed) - these two tests prove both halves of that fix.
  it("lockCompetitionForSettlement + markCompetitionSettled settle once; a second attempt on an already-settled competition is a no-op", async () => {
    const instrument = await makeInstrument();
    const competition = await makeDraftCompetition(instrument.id);
    const staff = await makeStaffMember();
    await publishCompetitionRow(competition.id, staff.id);

    // tx as never: lockCompetitionForSettlement/markCompetitionSettled's
    // DbOrTx type is derived from the real (postgres-js) db singleton -
    // structurally identical at runtime to PGlite's tx, TypeScript just sees
    // two different driver type params. Test-only type reconciliation, same
    // as economy/repo.test.ts's sumVmoneyBalanceTx usage.
    const first = await db.transaction(async (tx) => {
      const locked = await lockCompetitionForSettlement(tx as never, competition.id);
      if (!locked || locked.settledAt) return null;
      return markCompetitionSettled(tx as never, competition.id, MARKET_OPEN_NOW);
    });
    const second = await db.transaction(async (tx) => {
      const locked = await lockCompetitionForSettlement(tx as never, competition.id);
      if (!locked || locked.settledAt) return null;
      return markCompetitionSettled(tx as never, competition.id, MARKET_OPEN_NOW);
    });

    expect(first).not.toBeNull();
    expect(second).toBeNull();
  });

  // The actual bug this fix closes: previously, a missing price left the
  // competition permanently settledAt-set with nobody paid. Now, if the
  // caller never calls markCompetitionSettled (simulating "no live price
  // was found"), the competition's settledAt stays NULL and it's still
  // picked up by the next sweep - proving the file's "retries on
  // tomorrow's sweep" comment is actually true.
  it("a competition the caller never marks settled (simulating a missing price) stays unsettled and still due", async () => {
    const instrument = await makeInstrument();
    const competition = await makeDraftCompetition(instrument.id, {
      windowEnd: new Date(MARKET_OPEN_NOW.getTime() - 1000),
    });
    const staff = await makeStaffMember();
    await publishCompetitionRow(competition.id, staff.id);

    await db.transaction(async (tx) => {
      const locked = await lockCompetitionForSettlement(tx as never, competition.id);
      expect(locked?.settledAt).toBeNull();
      // Deliberately never call markCompetitionSettled - this is the "no
      // live price available" branch settleOneCompetition takes.
    });

    const stillDue = await listPublishedCompetitionsPastWindowEnd(MARKET_OPEN_NOW);
    expect(stillDue.map((c) => c.id)).toContain(competition.id);
  });

  it("insertCompetitionPrizeIfNew pays a given (competition, user) at most once", async () => {
    const instrument = await makeInstrument();
    const competition = await makeDraftCompetition(instrument.id);
    const user = await makeUser();

    const prizeInput = {
      competitionId: competition.id,
      userId: user.id,
      rank: 1,
      endingValuePaise: 12_000_000,
      roiPctBasisPoints: 2000,
      vmAwarded: 5000,
      badgeId: null,
    };

    const first = await insertCompetitionPrizeIfNew(db as never, prizeInput);
    const second = await insertCompetitionPrizeIfNew(db as never, prizeInput);

    expect(first).not.toBeNull();
    expect(second).toBeNull();
  });
});

describe("listPublishedCompetitionsPastWindowEnd", () => {
  it("only returns published, unsettled competitions whose window has already ended", async () => {
    const instrument = await makeInstrument();
    const staff = await makeStaffMember();
    const now = new Date("2026-11-01T00:00:00.000Z");

    const past = await makeDraftCompetition(instrument.id, {
      windowStart: new Date("2026-09-01T00:00:00.000Z"),
      windowEnd: new Date("2026-09-30T00:00:00.000Z"),
    });
    await publishCompetitionRow(past.id, staff.id);

    const future = await makeDraftCompetition(instrument.id, {
      windowStart: new Date("2026-12-01T00:00:00.000Z"),
      windowEnd: new Date("2026-12-31T00:00:00.000Z"),
    });
    await publishCompetitionRow(future.id, staff.id);

    const stillDraft = await makeDraftCompetition(instrument.id, {
      windowStart: new Date("2026-09-01T00:00:00.000Z"),
      windowEnd: new Date("2026-09-30T00:00:00.000Z"),
    });

    const due = await listPublishedCompetitionsPastWindowEnd(now);
    const dueIds = due.map((c) => c.id);

    expect(dueIds).toContain(past.id);
    expect(dueIds).not.toContain(future.id);
    expect(dueIds).not.toContain(stillDraft.id);
  });
});

describe("admin CRUD", () => {
  it("updateDraftCompetition only affects a competition still in draft", async () => {
    const instrument = await makeInstrument();
    const competition = await makeDraftCompetition(instrument.id);
    const staff = await makeStaffMember();
    await publishCompetitionRow(competition.id, staff.id);

    const updated = await updateDraftCompetition(competition.id, {
      name: { en: "Changed", hi: "Changed", hx: "Changed" },
      instrumentId: instrument.id,
      virtualCapitalPaise: 5_000_000,
      windowStart: competition.windowStart,
      windowEnd: competition.windowEnd,
      prizes: competition.prizes,
      rules: competition.rules,
    });

    expect(updated).toBeNull();
  });

  it("publishCompetitionRow only publishes a draft, never a published competition twice", async () => {
    const instrument = await makeInstrument();
    const competition = await makeDraftCompetition(instrument.id);
    const staff = await makeStaffMember();

    const firstPublish = await publishCompetitionRow(competition.id, staff.id);
    const secondPublish = await publishCompetitionRow(competition.id, staff.id);

    expect(firstPublish).not.toBeNull();
    expect(firstPublish!.status).toBe("published");
    expect(secondPublish).toBeNull();
  });

  it("setContestImageKey sets and clears imageKey without touching any other field", async () => {
    const instrument = await makeInstrument();
    const competition = await makeDraftCompetition(instrument.id);

    const withImage = await setContestImageKey(competition.id, "contests/x/image/a.png");
    expect(withImage!.imageKey).toBe("contests/x/image/a.png");
    expect(withImage!.name).toEqual(competition.name);
    expect(withImage!.status).toBe("draft");

    const cleared = await setContestImageKey(competition.id, null);
    expect(cleared!.imageKey).toBeNull();
  });

  it("setContestImageKey returns null for a nonexistent competition", async () => {
    expect(await setContestImageKey(randomUUID(), "x")).toBeNull();
  });
});

// Sanity check on the trade lookup used by the idempotency check itself.
describe("getCompetitionTradeByIdempotencyKeyTx", () => {
  it("returns null when no trade exists yet for that key", async () => {
    const instrument = await makeInstrument();
    const competition = await makeDraftCompetition(instrument.id);
    const user = await makeUser();
    const entry = await insertEntryIfNew(competition.id, user.id, competition.virtualCapitalPaise);

    const found = await getCompetitionTradeByIdempotencyKeyTx(db as never, entry!.id, freshIdempotencyKey());

    expect(found).toBeNull();
  });
});

// App asks batch, item A11 - same semantics as src/server/orders/
// repo.test.ts's listOrdersForUserPage tests.
describe("listCompetitionTradesForEntryPage", () => {
  it("looks up a single trade by idempotencyKey, scoped to this entry", async () => {
    const instrument = await makeInstrument();
    const competition = await makeDraftCompetition(instrument.id);
    const userA = await makeUser();
    const userB = await makeUser();
    const entryA = (await insertEntryIfNew(competition.id, userA.id, competition.virtualCapitalPaise))!;
    const entryB = (await insertEntryIfNew(competition.id, userB.id, competition.virtualCapitalPaise))!;
    mockGetRelayPrice.mockResolvedValue({ pricePaise: 10000, ts: MARKET_OPEN_NOW.getTime() });
    const key = freshIdempotencyKey();
    await placeCompetitionTradeTx(entryA.id, instrument, { side: "buy", qty: 5 }, key, 10, MARKET_OPEN_NOW);
    // Another entry guessing the same key never matches - idempotencyKey is
    // unique per-entry, not global.
    await placeCompetitionTradeTx(entryB.id, instrument, { side: "buy", qty: 7 }, key, 10, MARKET_OPEN_NOW);

    const { data } = await listCompetitionTradesForEntryPage(entryA.id, { limit: 20, cursor: null, idempotencyKey: key });

    expect(data).toHaveLength(1);
    expect(data[0]!.qty).toBe(5);
  });

  it("paginates newest-first with a stable cursor", async () => {
    const instrument = await makeInstrument();
    const competition = await makeDraftCompetition(instrument.id);
    const user = await makeUser();
    const entry = (await insertEntryIfNew(competition.id, user.id, competition.virtualCapitalPaise))!;
    mockGetRelayPrice.mockResolvedValue({ pricePaise: 10000, ts: MARKET_OPEN_NOW.getTime() });
    for (let i = 0; i < 3; i++) {
      await placeCompetitionTradeTx(entry.id, instrument, { side: "buy", qty: 1 }, freshIdempotencyKey(), 10, MARKET_OPEN_NOW);
    }

    const page1 = await listCompetitionTradesForEntryPage(entry.id, { limit: 2, cursor: null });
    expect(page1.data).toHaveLength(2);
    expect(page1.nextCursor).not.toBeNull();

    const { decodeCursor } = await import("@/lib/http");
    const page2 = await listCompetitionTradesForEntryPage(entry.id, { limit: 2, cursor: decodeCursor(page1.nextCursor) });
    expect(page2.data).toHaveLength(1);
    expect(page2.nextCursor).toBeNull();
  });
});

// arena-update Phase 1 item 1.
describe("listTradesForEntries", () => {
  it("returns every trade for the given entries, oldest first, and excludes other entries", async () => {
    const instrument = await makeInstrument();
    const competition = await makeDraftCompetition(instrument.id);
    const userA = await makeUser();
    const userB = await makeUser();
    const entryA = (await insertEntryIfNew(competition.id, userA.id, competition.virtualCapitalPaise))!;
    const entryB = (await insertEntryIfNew(competition.id, userB.id, competition.virtualCapitalPaise))!;
    mockGetRelayPrice.mockResolvedValue({ pricePaise: 10000, ts: MARKET_OPEN_NOW.getTime() });
    await placeCompetitionTradeTx(entryA.id, instrument, { side: "buy", qty: 5 }, freshIdempotencyKey(), 10, MARKET_OPEN_NOW);
    await placeCompetitionTradeTx(
      entryA.id,
      instrument,
      { side: "buy", qty: 2 },
      freshIdempotencyKey(),
      10,
      new Date(MARKET_OPEN_NOW.getTime() + 60_000),
    );
    await placeCompetitionTradeTx(entryB.id, instrument, { side: "buy", qty: 1 }, freshIdempotencyKey(), 10, MARKET_OPEN_NOW);

    const result = await listTradesForEntries([entryA.id]);

    expect(result).toHaveLength(2);
    expect(result.map((t) => t.qty)).toEqual([5, 2]); // oldest first
    expect(result.every((t) => t.entryId === entryA.id)).toBe(true);
  });

  it("returns an empty array for an empty input, with no query at all", async () => {
    expect(await listTradesForEntries([])).toEqual([]);
  });
});

// --- Contests ('trade_tab' model) - arena-contests Phase 1 ---

async function makeContestCompetition(instrumentId: string, overrides: Partial<Record<string, unknown>> = {}) {
  const draft = await insertDraftCompetition({
    name: { en: "Contest Cup", hi: "Contest Cup", hx: "Contest Cup" },
    instrumentId,
    virtualCapitalPaise: 10_000_000,
    windowStart: new Date("2026-10-01T00:00:00.000Z"),
    windowEnd: new Date("2026-10-31T00:00:00.000Z"),
    prizes: [{ rankFrom: 1, rankTo: 1, vmAmount: 5000, xpAmount: 500, badgeId: null }],
    rules: { en: "r", hi: "r", hx: "r" },
    model: "trade_tab",
    criterion: "total_realized_profit",
    entryWindowPct: 50,
    minQualifyingTrades: 1,
    minInvestedVm: 1,
    ...overrides,
  });
  const staff = await makeStaffMember();
  const published = await publishCompetitionRow(draft.id, staff.id);
  return published!;
}

async function makeOrder(
  userId: string,
  instrumentId: string,
  overrides: Partial<Record<string, unknown>> = {},
) {
  const [row] = await db
    .insert(orders)
    .values({
      userId,
      instrumentId,
      side: "buy",
      type: "market",
      qty: 1,
      status: "filled",
      fillPricePaise: 10_000,
      filledAt: new Date("2026-10-05T00:00:00.000Z"),
      createdAt: new Date("2026-10-05T00:00:00.000Z"),
      idempotencyKey: randomUUID(),
      ...overrides,
    })
    .returning();
  return row!;
}

describe("listPublishedContests / getPublishedContestById", () => {
  it("only ever returns published trade_tab rows - never a draft, and never a legacy sandbox row", async () => {
    const instrument = await makeInstrument();
    const contest = await makeContestCompetition(instrument.id);
    const sandbox = await makeDraftCompetition(instrument.id); // draft, model defaults to 'sandbox'
    const staff = await makeStaffMember();
    const publishedSandbox = await publishCompetitionRow(sandbox.id, staff.id);

    const list = await listPublishedContests();

    expect(list.map((c) => c.id)).toContain(contest.id);
    expect(list.map((c) => c.id)).not.toContain(publishedSandbox!.id);
    expect(await getPublishedContestById(publishedSandbox!.id)).toBeNull();
    expect((await getPublishedContestById(contest.id))?.id).toBe(contest.id);
  });

  it("getPublishedContestById returns null for a draft trade_tab row (not yet publicly visible)", async () => {
    const instrument = await makeInstrument();
    const draft = await insertDraftCompetition({
      name: { en: "Draft Cup", hi: "Draft Cup", hx: "Draft Cup" },
      instrumentId: instrument.id,
      virtualCapitalPaise: 10_000_000,
      windowStart: new Date("2026-10-01T00:00:00.000Z"),
      windowEnd: new Date("2026-10-31T00:00:00.000Z"),
      prizes: [{ rankFrom: 1, rankTo: 1, vmAmount: 5000, badgeId: null }],
      rules: { en: "r", hi: "r", hx: "r" },
      model: "trade_tab",
      criterion: "total_realized_profit",
      entryWindowPct: 50,
      minQualifyingTrades: 1,
      minInvestedVm: 1,
    });

    expect(await getPublishedContestById(draft.id)).toBeNull();
  });
});

describe("countEntriesForCompetition / insertContestEntryIfNew", () => {
  it("is idempotent: a second join for the same (competition, user) is a no-op, and the count stays 1", async () => {
    const instrument = await makeInstrument();
    const contest = await makeContestCompetition(instrument.id);
    const user = await makeUser();
    const joinedAt = new Date("2026-10-02T00:00:00.000Z");

    const first = await insertContestEntryIfNew(contest.id, user.id, joinedAt);
    const second = await insertContestEntryIfNew(contest.id, user.id, joinedAt);

    expect(first).not.toBeNull();
    expect(first!.joinedAt).toEqual(joinedAt);
    expect(first!.cashPaise).toBe(0); // free to join - never seeds a sandbox cash balance
    expect(second).toBeNull();
    expect(await countEntriesForCompetition(contest.id)).toBe(1);
  });

  it("counts 0 for a contest nobody has joined", async () => {
    const instrument = await makeInstrument();
    const contest = await makeContestCompetition(instrument.id);
    expect(await countEntriesForCompetition(contest.id)).toBe(0);
  });
});

describe("listQualifyingOrdersForEntry", () => {
  const JOINED_AT = new Date("2026-10-05T00:00:00.000Z");
  const WINDOW_START = new Date("2026-10-01T00:00:00.000Z");
  const WINDOW_END = new Date("2026-10-31T00:00:00.000Z");

  it("excludes an order placed BEFORE joinedAt even if it fills after (amendment a - both conditions required)", async () => {
    const instrument = await makeInstrument();
    const user = await makeUser();
    await makeOrder(user.id, instrument.id, {
      createdAt: new Date("2026-10-04T00:00:00.000Z"), // placed before joining
      filledAt: new Date("2026-10-06T00:00:00.000Z"), // fills after joining
    });

    const result = await listQualifyingOrdersForEntry(user.id, instrument.id, JOINED_AT, WINDOW_START, WINDOW_END);
    expect(result).toEqual([]);
  });

  it("excludes an order that fills before windowStart or at/after windowEnd", async () => {
    const instrument = await makeInstrument();
    const user = await makeUser();
    await makeOrder(user.id, instrument.id, { createdAt: JOINED_AT, filledAt: new Date("2026-09-30T23:59:59.000Z") });
    await makeOrder(user.id, instrument.id, { createdAt: JOINED_AT, filledAt: WINDOW_END }); // exclusive upper bound

    const result = await listQualifyingOrdersForEntry(user.id, instrument.id, JOINED_AT, WINDOW_START, WINDOW_END);
    expect(result).toEqual([]);
  });

  it("excludes an order that never filled (open/cancelled)", async () => {
    const instrument = await makeInstrument();
    const user = await makeUser();
    await makeOrder(user.id, instrument.id, {
      createdAt: JOINED_AT,
      status: "open",
      fillPricePaise: null,
      filledAt: null,
    });

    const result = await listQualifyingOrdersForEntry(user.id, instrument.id, JOINED_AT, WINDOW_START, WINDOW_END);
    expect(result).toEqual([]);
  });

  it("excludes another user's order and another instrument's order", async () => {
    const instrument = await makeInstrument();
    const otherInstrument = await makeInstrument();
    const user = await makeUser();
    const otherUser = await makeUser();
    await makeOrder(otherUser.id, instrument.id, { createdAt: JOINED_AT, filledAt: new Date("2026-10-10T00:00:00.000Z") });
    await makeOrder(user.id, otherInstrument.id, { createdAt: JOINED_AT, filledAt: new Date("2026-10-10T00:00:00.000Z") });

    const result = await listQualifyingOrdersForEntry(user.id, instrument.id, JOINED_AT, WINDOW_START, WINDOW_END);
    expect(result).toEqual([]);
  });

  it("includes a qualifying order and returns results oldest-filledAt-first", async () => {
    const instrument = await makeInstrument();
    const user = await makeUser();
    const second = await makeOrder(user.id, instrument.id, { createdAt: JOINED_AT, filledAt: new Date("2026-10-11T00:00:00.000Z") });
    const first = await makeOrder(user.id, instrument.id, { createdAt: JOINED_AT, filledAt: new Date("2026-10-10T00:00:00.000Z") });

    const result = await listQualifyingOrdersForEntry(user.id, instrument.id, JOINED_AT, WINDOW_START, WINDOW_END);

    expect(result.map((o) => o.id)).toEqual([first.id, second.id]);
  });
});

describe("insertContestLeaderboardSnapshotIfNew / getContestLeaderboardSnapshot", () => {
  it("is idempotent (onConflictDoNothing): a second write for the same competition never overwrites the first", async () => {
    const instrument = await makeInstrument();
    const contest = await makeContestCompetition(instrument.id);
    const first = [
      { userId: "u1", rank: 1, criterionValueScaled: 100, tradesCount: 2, avgBuyPricePaise: 10_000, bestTradePct: 5, winRatePct: 100, avgHoldHours: 10 },
    ];
    const second = [
      { userId: "u2", rank: 1, criterionValueScaled: 999, tradesCount: 9, avgBuyPricePaise: null, bestTradePct: null, winRatePct: null, avgHoldHours: null },
    ];

    await insertContestLeaderboardSnapshotIfNew(contest.id, first);
    await insertContestLeaderboardSnapshotIfNew(contest.id, second);

    const snapshot = await getContestLeaderboardSnapshot(contest.id);
    expect(snapshot?.rankings).toEqual(first);
  });

  it("returns null when no snapshot has been written yet", async () => {
    const instrument = await makeInstrument();
    const contest = await makeContestCompetition(instrument.id);
    expect(await getContestLeaderboardSnapshot(contest.id)).toBeNull();
  });
});

// arena-contests Phase 2 - the settlement sweep's "find work" query.
describe("listPublishedContestsPastWindowEnd", () => {
  const NOW = new Date("2026-11-01T00:00:00.000Z");

  it("includes a published, unsettled trade_tab contest whose window has ended", async () => {
    const instrument = await makeInstrument();
    const contest = await makeContestCompetition(instrument.id, { windowEnd: new Date("2026-10-31T00:00:00.000Z") });

    const due = await listPublishedContestsPastWindowEnd(NOW);

    expect(due.map((c) => c.id)).toContain(contest.id);
  });

  it("excludes a contest whose window hasn't ended yet", async () => {
    const instrument = await makeInstrument();
    const contest = await makeContestCompetition(instrument.id, { windowEnd: new Date("2026-12-01T00:00:00.000Z") });

    const due = await listPublishedContestsPastWindowEnd(NOW);

    expect(due.map((c) => c.id)).not.toContain(contest.id);
  });

  it("excludes a draft trade_tab row even past its window end", async () => {
    const instrument = await makeInstrument();
    const draft = await insertDraftCompetition({
      name: { en: "Draft", hi: "Draft", hx: "Draft" },
      instrumentId: instrument.id,
      virtualCapitalPaise: 0,
      windowStart: new Date("2026-10-01T00:00:00.000Z"),
      windowEnd: new Date("2026-10-31T00:00:00.000Z"),
      prizes: [{ rankFrom: 1, rankTo: 1, vmAmount: 100, badgeId: null }],
      rules: { en: "r", hi: "r", hx: "r" },
      model: "trade_tab",
      criterion: "total_realized_profit",
      entryWindowPct: 50,
      minQualifyingTrades: 1,
      minInvestedVm: 1,
    });

    const due = await listPublishedContestsPastWindowEnd(NOW);

    expect(due.map((c) => c.id)).not.toContain(draft.id);
  });

  it("excludes a published sandbox row past its window end - that model's own sweep owns it", async () => {
    const instrument = await makeInstrument();
    const sandbox = await makeDraftCompetition(instrument.id, { windowEnd: new Date("2026-10-31T00:00:00.000Z") });
    const staff = await makeStaffMember();
    const publishedSandbox = await publishCompetitionRow(sandbox.id, staff.id);

    const due = await listPublishedContestsPastWindowEnd(NOW);

    expect(due.map((c) => c.id)).not.toContain(publishedSandbox!.id);
  });

  it("excludes a contest that's already settled", async () => {
    const instrument = await makeInstrument();
    const contest = await makeContestCompetition(instrument.id, { windowEnd: new Date("2026-10-31T00:00:00.000Z") });
    // DbOrTx is derived from the real (postgres-js) db singleton - structurally
    // identical at runtime to PGlite's tx, same test-only reconciliation cast
    // used above (lockCompetitionForSettlement/markCompetitionSettled).
    await db.transaction(async (tx) => {
      await markContestSettledWithClosingPrice(tx as never, contest.id, 10_000, NOW);
    });

    const due = await listPublishedContestsPastWindowEnd(NOW);

    expect(due.map((c) => c.id)).not.toContain(contest.id);
  });
});

// arena-contests Phase 2 fix: the admin Contests page's "why unsettled" badge.
describe("getLatestContestSettlementSkipReason", () => {
  async function logSkip(competitionId: string, reason: string, createdAt: Date) {
    await db.insert(activityLogs).values({
      actorType: "system",
      action: "contests.settlement_skipped",
      targetType: "competitions",
      targetId: competitionId,
      metadata: { reason },
      createdAt,
    });
  }

  it("returns null when no skip has ever been logged for this contest", async () => {
    expect(await getLatestContestSettlementSkipReason(randomUUID())).toBeNull();
  });

  it("returns the most recently logged reason, not an earlier one", async () => {
    const competitionId = randomUUID();
    await logSkip(competitionId, "price_fetch_failed", new Date("2026-10-19T10:00:00.000Z"));
    await logSkip(competitionId, "missing_closing_bar", new Date("2026-10-20T10:00:00.000Z"));

    const result = await getLatestContestSettlementSkipReason(competitionId);

    expect(result?.reason).toBe("missing_closing_bar");
  });

  it("never returns another contest's logged reason", async () => {
    const competitionId = randomUUID();
    const otherId = randomUUID();
    await logSkip(otherId, "mock_provider_in_production", new Date());

    expect(await getLatestContestSettlementSkipReason(competitionId)).toBeNull();
  });
});

// profile-contests: GET /me/arena/contests.
describe("listJoinedContestsForUserPage", () => {
  it("returns only the contests this user actually joined, newest-joined first", async () => {
    const instrument = await makeInstrument();
    const user = await makeUser();
    const contestA = await makeContestCompetition(instrument.id);
    const contestB = await makeContestCompetition(instrument.id);
    await insertContestEntryIfNew(contestA.id, user.id, new Date("2026-10-02T00:00:00.000Z"));
    await insertContestEntryIfNew(contestB.id, user.id, new Date("2026-10-05T00:00:00.000Z"));

    const { data, nextCursor } = await listJoinedContestsForUserPage(user.id, { limit: 20, cursor: null });

    expect(data.map((r) => r.competition.id)).toEqual([contestB.id, contestA.id]); // newest joinedAt first
    expect(nextCursor).toBeNull();
  });

  it("excludes a legacy sandbox competition entry (never sets joinedAt)", async () => {
    const instrument = await makeInstrument();
    const user = await makeUser();
    const sandbox = await makeDraftCompetition(instrument.id);
    const staff = await makeStaffMember();
    const publishedSandbox = await publishCompetitionRow(sandbox.id, staff.id);
    await insertEntryIfNew(publishedSandbox!.id, user.id, publishedSandbox!.virtualCapitalPaise);

    const { data } = await listJoinedContestsForUserPage(user.id, { limit: 20, cursor: null });

    expect(data).toEqual([]);
  });

  it("excludes another user's joined contests", async () => {
    const instrument = await makeInstrument();
    const user = await makeUser();
    const otherUser = await makeUser();
    const contest = await makeContestCompetition(instrument.id);
    await insertContestEntryIfNew(contest.id, otherUser.id, new Date("2026-10-02T00:00:00.000Z"));

    const { data } = await listJoinedContestsForUserPage(user.id, { limit: 20, cursor: null });

    expect(data).toEqual([]);
  });

  it("paginates with a cursor, newest-joined first, with no overlap or gap across pages", async () => {
    const instrument = await makeInstrument();
    const user = await makeUser();
    const contests = [];
    for (let i = 0; i < 3; i++) {
      const contest = await makeContestCompetition(instrument.id);
      await insertContestEntryIfNew(contest.id, user.id, new Date(2026, 9, 2 + i));
      contests.push(contest);
    }

    const page1 = await listJoinedContestsForUserPage(user.id, { limit: 2, cursor: null });
    expect(page1.data).toHaveLength(2);
    expect(page1.nextCursor).not.toBeNull();

    const { decodeCursor } = await import("@/lib/http");
    const page2 = await listJoinedContestsForUserPage(user.id, { limit: 2, cursor: decodeCursor(page1.nextCursor) });

    const allIds = [...page1.data, ...page2.data].map((r) => r.competition.id);
    expect(allIds).toEqual([contests[2]!.id, contests[1]!.id, contests[0]!.id]); // newest-joined first, no dup/gap
    expect(page2.nextCursor).toBeNull();
  });
});

