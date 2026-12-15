// Integration test against an in-process PGlite database (src/test/db.ts),
// not a mock - proves the real unique constraints (symbol, holiday date, the
// market_controls singleton) actually hold at the database level. Never
// touches the real Supabase database (see @/db/client's NODE_ENV=test guard).
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { competitions, holdings, orders, users, watchlistItems } from "@/db/schema";
import { createTestDb, type TestDb } from "@/test/db";
import { uniqueClerkUserId } from "@/test/fixtures";

vi.mock("@/db/client", async () => ({ db: await createTestDb() }));

const {
  deleteMarketHolidayRow,
  getInstrumentById,
  getInstrumentBySymbol,
  getOrCreateMarketControls,
  insertInstrument,
  insertMarketHoliday,
  listActiveInstruments,
  listAllInstruments,
  listFeaturedActiveInstruments,
  listHotInstruments,
  listInstrumentsBySymbols,
  listMarketHolidays,
  searchInstrumentsPage,
  setInstrumentHalted,
  updateInstrumentRow,
} = await import("./repo");
const { db } = (await import("@/db/client")) as unknown as { db: TestDb };

afterAll(async () => {
  await db.$client.close();
});

function uniqueSymbol(label: string) {
  return `${label.toUpperCase()}${randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase()}`;
}

const ABOUT = { en: "en about", hi: "hi about", hx: "hx about" };
const TIP = { en: "en tip", hi: "hi tip", hx: "hx tip" };

function instrumentInput(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    symbol: uniqueSymbol("TST"),
    exchange: "NSE",
    name: "Test Co Ltd",
    sector: "Testing",
    about: ABOUT,
    tip: TIP,
    tags: ["Large cap"],
    mcap: null,
    pe: null,
    lotSize: 1,
    active: true,
    ...overrides,
  };
}

describe("insertInstrument / getInstrumentBySymbol", () => {
  it("creates an instrument and reads it back by symbol", async () => {
    const symbol = uniqueSymbol("ABC");
    await insertInstrument(instrumentInput({ symbol }));

    const found = await getInstrumentBySymbol(symbol);
    expect(found?.symbol).toBe(symbol);
    expect(found?.about?.en).toBe("en about");
  });

  it("rejects a duplicate symbol", async () => {
    const symbol = uniqueSymbol("DUP");
    await insertInstrument(instrumentInput({ symbol }));
    await expect(insertInstrument(instrumentInput({ symbol }))).rejects.toThrow();
  });
});

describe("updateInstrumentRow", () => {
  it("updates an instrument's fields", async () => {
    const created = await insertInstrument(instrumentInput());
    const updated = await updateInstrumentRow({
      id: created.id,
      exchange: created.exchange,
      name: "Updated Name",
      sector: created.sector!,
      about: created.about!,
      tip: created.tip!,
      tags: created.tags,
      mcap: 1_000_000,
      pe: 25.5,
      lotSize: created.lotSize,
      active: created.active,
    });
    expect(updated?.name).toBe("Updated Name");
    expect(updated?.mcap).toBe(1_000_000);
    expect(updated?.pe).toBe(25.5);
  });

  it("returns null for a nonexistent instrument", async () => {
    const result = await updateInstrumentRow({
      id: randomUUID(),
      exchange: "NSE",
      name: "x",
      sector: "x",
      about: ABOUT,
      tip: TIP,
      tags: [],
      mcap: null,
      pe: null,
      lotSize: 1,
      active: true,
    });
    expect(result).toBeNull();
  });
});

describe("setInstrumentHalted / listActiveInstruments", () => {
  it("toggles the halted flag independently of active", async () => {
    const created = await insertInstrument(instrumentInput());
    const halted = await setInstrumentHalted(created.id, true);
    expect(halted?.halted).toBe(true);
    expect(halted?.active).toBe(true);
  });

  it("excludes inactive instruments from listActiveInstruments", async () => {
    const symbol = uniqueSymbol("INA");
    await insertInstrument(instrumentInput({ symbol, active: false }));

    const active = await listActiveInstruments();
    expect(active.some((i) => i.symbol === symbol)).toBe(false);

    const all = await listAllInstruments();
    expect(all.some((i) => i.symbol === symbol)).toBe(true);
  });
});

async function makeUser() {
  const [user] = await db
    .insert(users)
    .values({
      clerkUserId: uniqueClerkUserId("trading-repo-user"),
      clerkUpdatedAt: new Date(),
      firstName: "Riya",
      lastInitial: "P",
    })
    .returning();
  return user!;
}

describe("listFeaturedActiveInstruments", () => {
  it("returns only active AND featured instruments", async () => {
    const featured = uniqueSymbol("FEA");
    const unfeatured = uniqueSymbol("UNF");
    const inactiveFeatured = uniqueSymbol("IAF");
    await insertInstrument(instrumentInput({ symbol: featured, featured: true }));
    await insertInstrument(instrumentInput({ symbol: unfeatured, featured: false }));
    await insertInstrument(instrumentInput({ symbol: inactiveFeatured, featured: true, active: false }));

    const result = await listFeaturedActiveInstruments();

    expect(result.some((i) => i.symbol === featured)).toBe(true);
    expect(result.some((i) => i.symbol === unfeatured)).toBe(false);
    expect(result.some((i) => i.symbol === inactiveFeatured)).toBe(false);
  });
});

describe("listHotInstruments", () => {
  it("includes featured instruments with no other hot signal", async () => {
    const symbol = uniqueSymbol("HFE");
    await insertInstrument(instrumentInput({ symbol, featured: true }));

    const result = await listHotInstruments();
    expect(result.some((i) => i.symbol === symbol)).toBe(true);
  });

  it("includes a non-featured instrument via a watchlist item", async () => {
    const symbol = uniqueSymbol("HWL");
    const instrument = await insertInstrument(instrumentInput({ symbol, featured: false }));
    const user = await makeUser();
    await db.insert(watchlistItems).values({ userId: user.id, instrumentId: instrument.id });

    const result = await listHotInstruments();
    expect(result.some((i) => i.symbol === symbol)).toBe(true);
  });

  it("includes a non-featured instrument via an open holding, but not a zero-qty one", async () => {
    const heldSymbol = uniqueSymbol("HHL");
    const zeroQtySymbol = uniqueSymbol("HZQ");
    const held = await insertInstrument(instrumentInput({ symbol: heldSymbol, featured: false }));
    const zeroQty = await insertInstrument(instrumentInput({ symbol: zeroQtySymbol, featured: false }));
    const user = await makeUser();
    await db.insert(holdings).values({ userId: user.id, instrumentId: held.id, qty: 10, avgPricePaise: 100 });
    await db.insert(holdings).values({ userId: user.id, instrumentId: zeroQty.id, qty: 0, avgPricePaise: 100 });

    const result = await listHotInstruments();
    expect(result.some((i) => i.symbol === heldSymbol)).toBe(true);
    expect(result.some((i) => i.symbol === zeroQtySymbol)).toBe(false);
  });

  it("includes a non-featured instrument via an open limit order, but not a filled/cancelled one", async () => {
    const openSymbol = uniqueSymbol("HOP");
    const filledSymbol = uniqueSymbol("HFL");
    const open = await insertInstrument(instrumentInput({ symbol: openSymbol, featured: false }));
    const filled = await insertInstrument(instrumentInput({ symbol: filledSymbol, featured: false }));
    const user = await makeUser();
    await db.insert(orders).values({
      userId: user.id,
      instrumentId: open.id,
      side: "buy",
      type: "limit",
      qty: 1,
      limitPricePaise: 100,
      idempotencyKey: randomUUID(),
      status: "open",
    });
    await db.insert(orders).values({
      userId: user.id,
      instrumentId: filled.id,
      side: "buy",
      type: "market",
      qty: 1,
      idempotencyKey: randomUUID(),
      status: "filled",
      fillPricePaise: 100,
      filledAt: new Date(),
    });

    const result = await listHotInstruments();
    expect(result.some((i) => i.symbol === openSymbol)).toBe(true);
    expect(result.some((i) => i.symbol === filledSymbol)).toBe(false);
  });

  it("includes a non-featured instrument via a published, not-yet-ended contest", async () => {
    const liveSymbol = uniqueSymbol("HCL");
    const endedSymbol = uniqueSymbol("HCE");
    const live = await insertInstrument(instrumentInput({ symbol: liveSymbol, featured: false }));
    const ended = await insertInstrument(instrumentInput({ symbol: endedSymbol, featured: false }));
    const now = new Date();
    await db.insert(competitions).values({
      name: { en: "Live Contest", hi: "x", hx: "x" },
      instrumentId: live.id,
      virtualCapitalPaise: 10_000_00,
      windowStart: now,
      windowEnd: new Date(now.getTime() + 60 * 60 * 1000),
      prizes: [],
      rules: { en: "x", hi: "x", hx: "x" },
      status: "published",
    });
    await db.insert(competitions).values({
      name: { en: "Ended Contest", hi: "x", hx: "x" },
      instrumentId: ended.id,
      virtualCapitalPaise: 10_000_00,
      windowStart: new Date(now.getTime() - 60 * 60 * 1000),
      windowEnd: new Date(now.getTime() - 1000),
      prizes: [],
      rules: { en: "x", hi: "x", hx: "x" },
      status: "published",
    });

    const result = await listHotInstruments();
    expect(result.some((i) => i.symbol === liveSymbol)).toBe(true);
    expect(result.some((i) => i.symbol === endedSymbol)).toBe(false);
  });

  it("excludes a non-featured instrument with no hot signal at all", async () => {
    const symbol = uniqueSymbol("HCO");
    await insertInstrument(instrumentInput({ symbol, featured: false }));

    const result = await listHotInstruments();
    expect(result.some((i) => i.symbol === symbol)).toBe(false);
  });

  it("excludes an inactive instrument even if it's featured", async () => {
    const symbol = uniqueSymbol("HIA");
    await insertInstrument(instrumentInput({ symbol, featured: true, active: false }));

    const result = await listHotInstruments();
    expect(result.some((i) => i.symbol === symbol)).toBe(false);
  });
});

describe("searchInstrumentsPage", () => {
  it("matches by symbol substring, case-insensitively", async () => {
    await insertInstrument(instrumentInput({ symbol: "ZZSEARCHALPHA", name: "Alpha Industries Ltd" }));

    const { data } = await searchInstrumentsPage("searchalpha", { limit: 20, cursor: null });

    expect(data.some((i) => i.symbol === "ZZSEARCHALPHA")).toBe(true);
  });

  it("matches by company name substring", async () => {
    await insertInstrument(instrumentInput({ symbol: "ZZSEARCHBETA", name: "Zebra Beta Holdings Ltd" }));

    const { data } = await searchInstrumentsPage("Beta Holdings", { limit: 20, cursor: null });

    expect(data.some((i) => i.symbol === "ZZSEARCHBETA")).toBe(true);
  });

  it("ranks a symbol-prefix match ahead of a name-only match", async () => {
    await insertInstrument(instrumentInput({ symbol: "ZZSRCHGAMMAX", name: "Unrelated Co" }));
    await insertInstrument(instrumentInput({ symbol: "ZZOTHERCODE1", name: "ZZSRCHGAMMA Holdings" }));

    const { data } = await searchInstrumentsPage("ZZSRCHGAMMA", { limit: 20, cursor: null });

    expect(data[0]?.symbol).toBe("ZZSRCHGAMMAX");
  });

  it("excludes inactive instruments", async () => {
    await insertInstrument(instrumentInput({ symbol: "ZZSEARCHDELTA", active: false }));

    const { data } = await searchInstrumentsPage("ZZSEARCHDELTA", { limit: 20, cursor: null });

    expect(data.some((i) => i.symbol === "ZZSEARCHDELTA")).toBe(false);
  });

  it("returns no results and a null cursor for a query with no match", async () => {
    const { data, nextCursor } = await searchInstrumentsPage("ZZNOMATCHQUERY", { limit: 20, cursor: null });
    expect(data).toEqual([]);
    expect(nextCursor).toBeNull();
  });

  it("paginates with no gaps or duplicates across pages", async () => {
    for (const suffix of ["A", "B", "C", "D", "E"]) {
      await insertInstrument(instrumentInput({ symbol: `ZZSEARCHPAGE${suffix}`, name: "Page Co" }));
    }

    const page1 = await searchInstrumentsPage("ZZSEARCHPAGE", { limit: 2, cursor: null });
    expect(page1.data).toHaveLength(2);
    expect(page1.nextCursor).not.toBeNull();

    const page2 = await searchInstrumentsPage("ZZSEARCHPAGE", { limit: 2, cursor: page1.nextCursor });
    expect(page2.data).toHaveLength(2);
    expect(page2.nextCursor).not.toBeNull();

    const page3 = await searchInstrumentsPage("ZZSEARCHPAGE", { limit: 2, cursor: page2.nextCursor });
    expect(page3.data).toHaveLength(1);
    expect(page3.nextCursor).toBeNull();

    const allSymbols = [...page1.data, ...page2.data, ...page3.data].map((i) => i.symbol);
    expect(new Set(allSymbols).size).toBe(5);
    expect(allSymbols.sort()).toEqual(["ZZSEARCHPAGEA", "ZZSEARCHPAGEB", "ZZSEARCHPAGEC", "ZZSEARCHPAGED", "ZZSEARCHPAGEE"]);
  });

  it("treats a literal % in the query as a literal character, not a wildcard", async () => {
    await insertInstrument(instrumentInput({ symbol: "ZZSEARCHPCT", name: "50% Holdings" }));
    await insertInstrument(instrumentInput({ symbol: "ZZSEARCHNOPCT", name: "No Percent Co" }));

    const { data } = await searchInstrumentsPage("50%", { limit: 20, cursor: null });

    expect(data.map((i) => i.symbol)).toEqual(["ZZSEARCHPCT"]);
  });
});

describe("listInstrumentsBySymbols", () => {
  it("returns only the rows matching the given symbols, in no particular guaranteed order", async () => {
    const a = uniqueSymbol("LBA");
    const b = uniqueSymbol("LBB");
    const other = uniqueSymbol("LBC");
    await insertInstrument(instrumentInput({ symbol: a }));
    await insertInstrument(instrumentInput({ symbol: b }));
    await insertInstrument(instrumentInput({ symbol: other }));

    const found = await listInstrumentsBySymbols([a, b]);

    expect(found.map((i) => i.symbol).sort()).toEqual([a, b].sort());
  });

  it("returns an empty array when none of the symbols match", async () => {
    const found = await listInstrumentsBySymbols([uniqueSymbol("NOPE")]);
    expect(found).toEqual([]);
  });
});

describe("getInstrumentById", () => {
  it("returns null for a nonexistent id", async () => {
    expect(await getInstrumentById(randomUUID())).toBeNull();
  });
});

describe("market holidays", () => {
  it("creates and lists a holiday", async () => {
    const date = "2031-01-26";
    await insertMarketHoliday({ date, name: "Republic Day" });

    const holidays = await listMarketHolidays();
    expect(holidays.some((h) => h.date === date && h.name === "Republic Day")).toBe(true);
  });

  it("rejects a duplicate date", async () => {
    const date = "2031-03-03";
    await insertMarketHoliday({ date, name: "Holi" });
    await expect(insertMarketHoliday({ date, name: "Holi (again)" })).rejects.toThrow();
  });

  it("deletes a holiday, returning null for a nonexistent id", async () => {
    const created = await insertMarketHoliday({ date: "2031-05-01", name: "Maharashtra Day" });
    const deleted = await deleteMarketHolidayRow(created.id);
    expect(deleted?.id).toBe(created.id);

    const result = await deleteMarketHolidayRow(created.id);
    expect(result).toBeNull();
  });
});

describe("getOrCreateMarketControls", () => {
  it("creates the singleton row on first read, with live/no-halt defaults", async () => {
    const controls = await getOrCreateMarketControls();
    expect(controls.feedMode).toBe("live");
    expect(controls.globalHalt).toBe(false);
  });

  it("returns the same row on a second read (never creates a second one)", async () => {
    const first = await getOrCreateMarketControls();
    const second = await getOrCreateMarketControls();
    expect(second.id).toBe(first.id);
  });
});
