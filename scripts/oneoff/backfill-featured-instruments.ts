// stock-catalog (2026-12-15): one-time backfill for the `instruments.featured`
// column added by drizzle/0070_amazing_sunspot.sql. Marks every row that
// already has staff-written `about` copy as `featured` - that's exactly the
// curated set (the original 12 + the NIFTY 50 expansion), since every
// auto-imported row from scripts/import-nse-equities.ts is inserted with
// `about: null`. Safe to run more than once (idempotent WHERE clause) but
// only ever needs to run once, against the one dev/preview database this
// backfill's row count was sized for (docs/ARCHITECTURE.md D80) - a future
// production database is seeded fresh via seed-instruments.ts/
// seed-nifty50-expansion.ts, which set `featured: true` directly and need no
// backfill at all.
import "../../envConfig";
import { sql } from "drizzle-orm";
import { db } from "../../src/db/client";
import { instruments } from "../../src/db/schema";

async function backfill() {
  const result = await db
    .update(instruments)
    .set({ featured: true })
    .where(sql`${instruments.about} IS NOT NULL AND ${instruments.featured} = false`)
    .returning({ symbol: instruments.symbol });

  const [{ count }] = await db
    .select({ count: sql<number>`count(*)` })
    .from(instruments)
    .where(sql`${instruments.featured} = true`);

  console.log(`Backfilled ${result.length} row(s) to featured=true this run.`);
  console.log(`Total featured instruments now: ${count}`);
}

backfill()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
