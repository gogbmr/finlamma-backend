// stock-catalog (2026-12-15): one-time (but idempotent) backfill of
// `logoUrl` for the 50 curated/featured instruments, using the same
// Parqet ticker-based lookup scripts/import-nse-equities.ts already uses
// for auto-imported stocks - those 50 predate the import script and were
// never given a logo. Touches ONLY `logoUrl`, and only for a row that
// currently has none (never re-fetches or overwrites an already-set
// logoUrl, same COALESCE-style idempotency as the import script's own
// upsert) - about/tip/featured/active/sector/tags/mcap/pe are never
// written here. Safe to re-run: a second run finds every row already has
// a value (hit or not - see below) and does nothing.
//
// A "no logo found" result is recorded as-is (logoUrl stays null, same as
// every other symbol Parqet has no logo for) - this script does not retry
// or fall back to a second source. See scripts/import-nse-equities.ts's
// own comment for the licensing/terms caveat (Parqet's endpoint is
// unofficial and undocumented) - this backfill is covered by the exact
// same go-live checklist item (docs/ROADMAP.md): cache logos in our own
// storage before launch, never third-party hotlinking for real users.
import "../../envConfig";
import { eq } from "drizzle-orm";
import { db } from "../../src/db/client";
import { instruments } from "../../src/db/schema";
import { fetchLogoUrl } from "../import-nse-equities";

async function run() {
  const featured = await db.select().from(instruments).where(eq(instruments.featured, true));
  console.log(`${featured.length} featured instrument(s) found.`);

  const toFetch = featured.filter((row) => row.logoUrl === null);
  console.log(
    `${featured.length - toFetch.length} already have a logoUrl (skipped); fetching for the remaining ${toFetch.length}...`,
  );

  const noLogo: string[] = [];
  let filled = 0;

  for (const row of toFetch) {
    const logoUrl = await fetchLogoUrl(row.symbol);
    if (logoUrl) {
      await db.update(instruments).set({ logoUrl }).where(eq(instruments.id, row.id));
      filled++;
    } else {
      noLogo.push(row.symbol);
    }
  }

  const totalWithLogo = featured.length - toFetch.length + filled;
  console.log(`\nBackfilled ${filled} new logo(s) this run.`);
  console.log(`Total featured instruments with a logoUrl: ${totalWithLogo}/${featured.length} (${((totalWithLogo / featured.length) * 100).toFixed(1)}%)`);
  console.log(`\nFeatured symbols with no logo found (${noLogo.length}):`);
  console.log(noLogo.length > 0 ? noLogo.sort().join(", ") : "(none)");
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
