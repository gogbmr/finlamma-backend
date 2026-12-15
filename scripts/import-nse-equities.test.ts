// Integration test against an in-process PGlite database (src/test/db.ts),
// never the real Supabase database - proves the import script's
// conflict-preserving upsert actually behaves as documented, without
// risking a real curated row (same reasoning as every other repo.test.ts
// in this codebase). parseCsv is a pure function, tested with plain unit
// cases.
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { instruments } from "@/db/schema";
import { createTestDb, type TestDb } from "@/test/db";

vi.mock("../src/db/client", async () => ({ db: await createTestDb() }));

const { parseCsv, upsertVerifiedInstruments } = await import("./import-nse-equities");
const { db } = (await import("../src/db/client")) as unknown as { db: TestDb };

afterAll(async () => {
  await db.$client.close();
});

describe("parseCsv", () => {
  it("parses rows and keeps the series field for EQ-only filtering upstream", () => {
    const csv =
      "SYMBOL,NAME OF COMPANY, SERIES, DATE OF LISTING, PAID UP VALUE, MARKET LOT, ISIN NUMBER, FACE VALUE\n" +
      "RELIANCE,Reliance Industries Limited,EQ,08-NOV-1995,10,1,INE002A01018,10\n" +
      "21STCENMGM,21st Century Management Services Limited,BE,03-MAY-1995,10,1,INE253B01015,10\n";

    const rows = parseCsv(csv);

    expect(rows).toEqual([
      { symbol: "RELIANCE", name: "Reliance Industries Limited", series: "EQ", lotSize: 1 },
      { symbol: "21STCENMGM", name: "21st Century Management Services Limited", series: "BE", lotSize: 1 },
    ]);
  });

  it("defaults lotSize to 1 for a missing/non-numeric MARKET LOT value", () => {
    const csv =
      "SYMBOL,NAME OF COMPANY, SERIES, DATE OF LISTING, PAID UP VALUE, MARKET LOT, ISIN NUMBER, FACE VALUE\n" +
      "TEST,Test Co,EQ,01-JAN-2020,10,,INE000000000,10\n";

    expect(parseCsv(csv)).toEqual([{ symbol: "TEST", name: "Test Co", series: "EQ", lotSize: 1 }]);
  });

  it("skips a malformed row with no symbol", () => {
    const csv =
      "SYMBOL,NAME OF COMPANY, SERIES, DATE OF LISTING, PAID UP VALUE, MARKET LOT, ISIN NUMBER, FACE VALUE\n" +
      ",,,,,,,\n";

    expect(parseCsv(csv)).toEqual([]);
  });
});

async function makeCuratedInstrument(symbol: string, overrides: Partial<Record<string, unknown>> = {}) {
  const [row] = await db
    .insert(instruments)
    .values({
      symbol,
      exchange: "NSE",
      name: "Curated Co Ltd",
      sector: "Banking",
      about: { en: "a", hi: "a", hx: "a" },
      tip: { en: "t", hi: "t", hx: "t" },
      tags: ["NIFTY 50"],
      mcap: 100,
      pe: 20,
      lotSize: 1,
      active: true,
      halted: false,
      featured: true,
      logoUrl: null,
      ...overrides,
    })
    .returning();
  return row!;
}

describe("upsertVerifiedInstruments", () => {
  it("inserts a brand-new symbol with every field set and featured: false", async () => {
    await upsertVerifiedInstruments([
      { symbol: "NEWCO", name: "New Co Ltd", lotSize: 1, logoUrl: "https://assets.parqet.com/logos/symbol/NEWCO.NS" },
    ]);

    const [row] = await db.select().from(instruments).where(eq(instruments.symbol, "NEWCO")).limit(1);
    expect(row).toMatchObject({
      symbol: "NEWCO",
      name: "New Co Ltd",
      sector: null,
      about: null,
      tip: null,
      active: true,
      featured: false,
      logoUrl: "https://assets.parqet.com/logos/symbol/NEWCO.NS",
    });
  });

  it("never touches an existing curated row's sector/about/tip/tags/mcap/pe/featured/active", async () => {
    const symbol = "CURATED1";
    await makeCuratedInstrument(symbol);

    await upsertVerifiedInstruments([
      { symbol, name: "SHOULD NOT APPLY", lotSize: 99, logoUrl: "https://assets.parqet.com/logos/symbol/SHOULD-NOT-APPLY.NS" },
    ]);

    const [row] = await db.select().from(instruments).where(eq(instruments.symbol, symbol)).limit(1);
    expect(row).toMatchObject({
      name: "Curated Co Ltd",
      sector: "Banking",
      about: { en: "a", hi: "a", hx: "a" },
      tip: { en: "t", hi: "t", hx: "t" },
      tags: ["NIFTY 50"],
      mcap: 100,
      pe: 20,
      lotSize: 1,
      active: true,
      featured: true,
    });
  });

  it("fills in logoUrl for an existing row that had none, via COALESCE", async () => {
    const symbol = "CURATED2";
    await makeCuratedInstrument(symbol, { logoUrl: null });

    await upsertVerifiedInstruments([
      { symbol, name: "x", lotSize: 1, logoUrl: "https://assets.parqet.com/logos/symbol/CURATED2.NS" },
    ]);

    const [row] = await db.select().from(instruments).where(eq(instruments.symbol, symbol)).limit(1);
    expect(row?.logoUrl).toBe("https://assets.parqet.com/logos/symbol/CURATED2.NS");
  });

  it("never overwrites an existing row's already-set logoUrl", async () => {
    const symbol = "CURATED3";
    await makeCuratedInstrument(symbol, { logoUrl: "https://example.com/staff-set-logo.png" });

    await upsertVerifiedInstruments([
      { symbol, name: "x", lotSize: 1, logoUrl: "https://assets.parqet.com/logos/symbol/CURATED3.NS" },
    ]);

    const [row] = await db.select().from(instruments).where(eq(instruments.symbol, symbol)).limit(1);
    expect(row?.logoUrl).toBe("https://example.com/staff-set-logo.png");
  });

  it("never flips an existing row's active flag, even implicitly", async () => {
    const symbol = "CURATED4";
    await makeCuratedInstrument(symbol, { active: false });

    await upsertVerifiedInstruments([{ symbol, name: "x", lotSize: 1, logoUrl: null }]);

    const [row] = await db.select().from(instruments).where(eq(instruments.symbol, symbol)).limit(1);
    expect(row?.active).toBe(false);
  });
});
