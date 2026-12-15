// stock-catalog (2026-12-15): one-time (but safely re-runnable) import of
// every NSE EQ-series equity, from NSE's own public securities list -
// https://www.nseindia.com/market-data/securities-available-for-trading ->
// "Equity" link, currently served at nsearchives.nseindia.com (NOT the
// older archives.nseindia.com host, which 404s - confirmed live,
// 2026-12-15). Fields per row: SYMBOL, NAME OF COMPANY, SERIES, DATE OF
// LISTING, PAID UP VALUE, MARKET LOT, ISIN NUMBER, FACE VALUE - no
// sector/industry field, which is why instruments.sector is nullable
// (src/db/schema/trading.ts).
//
// Only SERIES === "EQ" rows are imported (BE/BZ and the other series NSE's
// list also contains are excluded - CLAUDE.md asks for "EQ series only").
// Each EQ symbol is then verified against the SAME Yahoo chart endpoint
// src/server/market/providers/yahoo.ts already uses for live quotes
// (meta.regularMarketPrice present) - a symbol with no Yahoo .NS quote is
// not imported as tradeable (not active), since the whole trading/pricing
// path depends on that quote existing. Each verified symbol also gets a
// best-effort logoUrl from Parqet's public, keyless, ticker-based asset
// endpoint (assets.parqet.com/logos/symbol/<SYMBOL>.NS) - live-tested
// 2026-12-15 against 20 symbols (12 featured + 8 small/mid caps), 19/20
// hits; the one miss (SUZLON) returned a generic fallback icon rather than
// 404, so a "hit" here is "Parqet returned 200", not a guarantee of a real
// company logo. This is an UNOFFICIAL, undocumented asset endpoint with no
// published terms for third-party/commercial hotlinking - same category as
// the dev-live Yahoo integration. Per the founder's own decision, treat
// this as a temporary, dev-only source: **go-live checklist item - cache
// logos in our own storage before launch, no third-party hotlinking for
// real users** (docs/ROADMAP.md).
//
// Idempotent: upserts by symbol. A NEW symbol gets every field (name,
// lotSize, active: true, logoUrl) plus featured:false and null
// sector/about/tip/mcap/pe/tags, same as every other auto-imported row. An
// EXISTING symbol (already imported, or one of the original curated 50)
// only ever has `logoUrl` refreshed on conflict, and only if it was null
// before (COALESCE - never overwrites a logo staff set by hand). Every
// other field - name, sector, tags, mcap, pe, about, tip, featured, AND
// active - is left completely untouched on conflict. `active` is
// deliberately NOT auto-flipped to false for a symbol that fails this
// run's Yahoo check (it simply lands in the skipped-symbols report
// instead): a transient Yahoo/network blip during a re-run must never
// silently deactivate real, currently-tradeable stocks - a genuine
// delisting is a staff decision via the admin Instrument editor's own
// active toggle, not something this script decides unattended.
//
// Usage: npx tsx scripts/import-nse-equities.ts
// Env overrides (all optional): IMPORT_CONCURRENCY (default 6),
// IMPORT_LIMIT (cap the number of EQ symbols processed - for a quick test
// run), IMPORT_SKIP_LOGOS ("1" to skip the Parqet lookups entirely and
// import faster).
import "../envConfig";
import { sql } from "drizzle-orm";
import { db } from "../src/db/client";
import { instruments } from "../src/db/schema";

const EQUITY_CSV_URL = "https://nsearchives.nseindia.com/content/equities/EQUITY_L.csv";
const NSE_FETCH_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
};
const YAHOO_CHART_URL = "https://query1.finance.yahoo.com/v8/finance/chart";
const YAHOO_FETCH_HEADERS = { "User-Agent": "Mozilla/5.0" };
const LOGO_BASE_URL = "https://assets.parqet.com/logos/symbol";

const CONCURRENCY = Number(process.env.IMPORT_CONCURRENCY ?? 6);
const LIMIT = process.env.IMPORT_LIMIT ? Number(process.env.IMPORT_LIMIT) : undefined;
const SKIP_LOGOS = process.env.IMPORT_SKIP_LOGOS === "1";
const DB_UPSERT_CHUNK_SIZE = 500;

export type CsvRow = { symbol: string; name: string; series: string; lotSize: number };

export function parseCsv(text: string): CsvRow[] {
  const lines = text.trim().split("\n");
  const rows: CsvRow[] = [];
  for (const line of lines.slice(1)) {
    const cols = line.split(",").map((c) => c.trim());
    const [symbol, name, series, , , marketLot] = cols;
    if (!symbol || !name || !series) continue;
    const lotSize = Number(marketLot);
    rows.push({ symbol, name, series, lotSize: Number.isInteger(lotSize) && lotSize > 0 ? lotSize : 1 });
  }
  return rows;
}

async function fetchEquityList(): Promise<CsvRow[]> {
  const res = await fetch(EQUITY_CSV_URL, { headers: NSE_FETCH_HEADERS });
  if (!res.ok) {
    throw new Error(`Failed to fetch NSE's equity list: HTTP ${res.status}`);
  }
  return parseCsv(await res.text());
}

// Same endpoint/shape src/server/market/providers/yahoo.ts's getQuote
// already relies on - mirrors it rather than importing YahooProvider
// directly, since this script deliberately doesn't go through
// getMarketDataProvider() (it must always check Yahoo specifically,
// regardless of what MARKET_DATA_PROVIDER is set to in this environment).
async function hasYahooQuote(symbol: string): Promise<boolean> {
  try {
    const url = `${YAHOO_CHART_URL}/${encodeURIComponent(symbol)}.NS?interval=1d&range=5d`;
    const res = await fetch(url, { headers: YAHOO_FETCH_HEADERS });
    if (!res.ok) return false;
    const body = (await res.json()) as {
      chart?: { result?: { meta?: { regularMarketPrice?: number } }[]; error?: unknown };
    };
    if (body.chart?.error) return false;
    return Boolean(body.chart?.result?.[0]?.meta?.regularMarketPrice);
  } catch {
    return false;
  }
}

// Exported for scripts/oneoff/backfill-featured-logos.ts - the same
// Parqet lookup, reused rather than duplicated, for the one-off backfill
// of the curated 50's logoUrl.
export async function fetchLogoUrl(symbol: string): Promise<string | null> {
  if (SKIP_LOGOS) return null;
  const url = `${LOGO_BASE_URL}/${encodeURIComponent(symbol)}.NS`;
  try {
    const res = await fetch(url, { headers: YAHOO_FETCH_HEADERS });
    // Drain/cancel the body - we only need the status, and an unread
    // response body left dangling on a fetch this size (thousands of
    // calls) is worth explicitly releasing rather than relying on GC.
    await res.body?.cancel();
    return res.ok ? url : null;
  } catch {
    return null;
  }
}

async function mapWithConcurrency<T, R>(items: T[], concurrency: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < items.length) {
      const current = nextIndex++;
      results[current] = await fn(items[current]!, current);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
  return results;
}

export type VerifiedRow = { symbol: string; name: string; lotSize: number; logoUrl: string | null };

// Exported for import-nse-equities.test.ts - the conflict-preserving
// upsert logic (never clobber an existing row's curated fields or its
// active flag, only ever fill in a missing logoUrl) is the one piece of
// this script worth a real, safe test. The test mocks "../src/db/client"
// to point `db` at an in-process PGlite instance (src/test/db.ts), same
// pattern every repo.test.ts in this codebase uses - never the real
// database.
export async function upsertVerifiedInstruments(
  verified: VerifiedRow[],
  chunkSize: number = DB_UPSERT_CHUNK_SIZE,
): Promise<void> {
  for (let i = 0; i < verified.length; i += chunkSize) {
    const chunk = verified.slice(i, i + chunkSize);
    await db
      .insert(instruments)
      .values(
        chunk.map((row) => ({
          symbol: row.symbol,
          exchange: "NSE",
          name: row.name,
          sector: null,
          about: null,
          tip: null,
          tags: [],
          mcap: null,
          pe: null,
          lotSize: row.lotSize,
          active: true,
          halted: false,
          featured: false,
          logoUrl: row.logoUrl,
        })),
      )
      .onConflictDoUpdate({
        target: instruments.symbol,
        set: {
          logoUrl: sql`coalesce(${instruments.logoUrl}, excluded.logo_url)`,
        },
      });
  }
}

async function main() {
  console.log(`Fetching NSE's equity list from ${EQUITY_CSV_URL} ...`);
  const allRows = await fetchEquityList();
  const eqRows = allRows.filter((r) => r.series === "EQ");
  console.log(`${allRows.length} total rows, ${eqRows.length} EQ-series symbols.`);

  const toProcess = LIMIT ? eqRows.slice(0, LIMIT) : eqRows;
  if (LIMIT) console.log(`IMPORT_LIMIT set - processing only the first ${toProcess.length} EQ symbols.`);

  const verified: VerifiedRow[] = [];
  const skipped: string[] = [];
  let done = 0;

  await mapWithConcurrency(toProcess, CONCURRENCY, async (row) => {
    const hasQuote = await hasYahooQuote(row.symbol);
    if (hasQuote) {
      const logoUrl = await fetchLogoUrl(row.symbol);
      verified.push({ symbol: row.symbol, name: row.name, lotSize: row.lotSize, logoUrl });
    } else {
      skipped.push(row.symbol);
    }

    done++;
    if (done % 100 === 0 || done === toProcess.length) {
      console.log(`  ${done}/${toProcess.length} checked - ${verified.length} verified, ${skipped.length} skipped`);
    }
  });

  console.log(`\nVerified ${verified.length} symbol(s) with a live Yahoo .NS quote.`);
  console.log(`Skipped ${skipped.length} symbol(s) with no Yahoo quote (not imported as tradeable):`);
  console.log(skipped.length > 0 ? skipped.join(", ") : "(none)");

  console.log(`\nUpserting ${verified.length} instrument row(s) into the database...`);
  for (let i = 0; i < verified.length; i += DB_UPSERT_CHUNK_SIZE) {
    await upsertVerifiedInstruments(verified.slice(i, i + DB_UPSERT_CHUNK_SIZE));
    console.log(`  ${Math.min(i + DB_UPSERT_CHUNK_SIZE, verified.length)}/${verified.length} upserted`);
  }

  console.log(`\nDone. ${verified.length} tradeable instrument(s) upserted, ${skipped.length} skipped.`);
}

// Guard, same idiom as scripts/check-promise-all-db-concurrency.ts and
// scripts/check-response-envelope-contract.ts - this file is also now a
// module other scripts import from (fetchLogoUrl, upsertVerifiedInstruments,
// parseCsv - scripts/oneoff/backfill-featured-logos.ts,
// import-nse-equities.test.ts). Without this guard, importing it for just
// one function would ALSO fire the full CLI run (fetch NSE's entire equity
// list, verify ~2444 symbols against Yahoo, upsert them all) as a side
// effect of the import - a real bug this would otherwise reintroduce.
if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
