import { setRedisJsonValue } from "@/lib/redis";
import { logInternalError } from "@/lib/http";
import { inngest } from "@/lib/inngest";
import { recordDevLiveProviderFetch } from "@/server/market/dev-live-status";
import { isMarketOpen } from "@/server/market/hours";
import { getMarketDataProvider, getMarketDataProviderKind } from "@/server/market/provider";
import type { RelayPrice } from "@/server/trading/relay-price";
import { listHotInstruments, listMarketHolidays } from "@/server/trading/repo";

// D40's own TTL recommendation for the relay's writes (EX 120, double the
// 60s PRICE_STALE window) - unchanged, this job follows the exact same
// contract.
const RELAY_PRICE_TTL_SECONDS = 120;

function relayPriceKey(symbol: string, exchange: string): string {
  return `px:${symbol}:${exchange}`;
}

// Exported for direct testing (dev-live-price-sweep.test.ts) - this
// codebase has no existing pattern for unit-testing an Inngest-wrapped
// function body itself (no prior src/inngest/functions/*.test.ts exists),
// so the actual logic lives in this plain, independently testable
// function, same as how matchOpenLimitOrderTx/isMarketOpen are each tested
// on their own rather than through limitOrderMatchingJob's cron wrapper.
// stock-catalog: sweeps only the "hot" symbol set (listHotInstruments -
// watchlists ∪ open holdings ∪ open limit orders ∪ live/upcoming contest
// instruments ∪ featured), never every active instrument - the imported
// NSE catalog can be ~2000 rows, and sweeping all of them every tick would
// both overrun Yahoo's unofficial endpoint and defeat the point of "dev-
// only, founder + a few testers" scale. A non-hot symbol still gets a
// fresh price at order time via placeOrderTx's own on-demand fetch
// (src/server/orders/service.ts) - this job is purely a pre-warm for the
// symbols likely to be traded imminently, not the only price source.
export async function fetchAndWriteOneTick(): Promise<{ written: number; failed: number }> {
  const instruments = await listHotInstruments();
  const provider = getMarketDataProvider();

  // Concurrent HTTP calls to Yahoo + Redis writes, zero DB queries inside
  // this map - rule 15's Promise.all-concurrency-limit concern is
  // specifically about this backend's own Postgres pool (src/db/client.ts)
  // and does not apply here.
  // promise-all-db-concurrency-ok: see comment above - no DB calls in this map
  const results = await Promise.all(
    instruments.map(async (instrument) => {
      try {
        const quote = await provider.getQuote(instrument.symbol, instrument.exchange);
        if (!quote) return false;
        const price: RelayPrice = { pricePaise: quote.pricePaise, ts: quote.asOf.getTime() };
        await setRedisJsonValue(relayPriceKey(instrument.symbol, instrument.exchange), price, RELAY_PRICE_TTL_SECONDS);
        return true;
      } catch (err) {
        logInternalError("market.dev_live_sweep_tick_failed", err);
        return false;
      }
    }),
  );

  const written = results.filter(Boolean).length;
  return { written, failed: results.length - written };
}

// market-data-dev (owner-approved, internal testing only - founder + a few
// testers, never beta/launch). Mirrors limit-order-matching.ts's cron
// window (every minute, Mon-Fri) but ALSO checks isMarketOpen (holidays
// included) before doing anything - cron alone can't express holidays or
// the exact 09:15/15:30 boundary, so the window below deliberately fires
// from 09:00 (09:00-09:14 ticks are expected no-ops, gated by isMarketOpen)
// through 15:59 and isMarketOpen is the real gate, same division of
// responsibility as matchOpenLimitOrderTx's own isMarketOpen check.
//
// Writes px:<SYMBOL>:NSE (docs/ARCHITECTURE.md D40) TWICE per cron tick -
// immediately, then again after a 30s sleep - so a key is never more than
// ~30-35s old even though the cron itself only fires once a minute. This
// is purely "fetch more often, to stay comfortably under the existing
// window" - it does NOT change the 60s PRICE_STALE threshold itself
// (CLAUDE.md: never change that without the founder's OK; unchanged here).
//
// Only ever does anything when MARKET_DATA_PROVIDER=dev-live - a cheap,
// immediate no-op every other tick, never touching mock/twelvedata's own
// behavior (those are never fed by this job; the relay, or nothing, feeds
// their px keys exactly as before).
//
// concurrency: { limit: 1 }, same reasoning as limit-order-matching.ts - a
// slow tick (NSE/Yahoo latency, retries) must never overlap the next
// minute's cron firing and double-write mid-tick.
export const devLivePriceSweepJob = inngest.createFunction(
  { id: "dev-live-price-sweep", triggers: [{ cron: "TZ=Asia/Kolkata * 9-15 * * 1-5" }], concurrency: { limit: 1 } },
  async ({ step }) => {
    if (getMarketDataProviderKind() !== "dev-live") {
      return { skipped: "provider_not_dev_live" as const };
    }

    const holidayRows = await step.run("list-holidays", () => listMarketHolidays());
    const holidayDates = new Set(holidayRows.map((h) => h.date));

    if (!isMarketOpen(new Date(), holidayDates)) {
      return { skipped: "market_closed" as const };
    }

    const tick1 = await step.run("tick-1", () => fetchAndWriteOneTick());
    await step.run("record-fetch-1", () => recordDevLiveProviderFetch("yahoo"));

    await step.sleep("wait-30s", "30s");

    // Re-checked, not reused from above: a tick that starts right before
    // market close and wakes after it must not write a second,
    // now-after-close price.
    if (!isMarketOpen(new Date(), holidayDates)) {
      return { tick1, tick2: { skipped: "market_closed_after_sleep" as const } };
    }

    const tick2 = await step.run("tick-2", () => fetchAndWriteOneTick());
    await step.run("record-fetch-2", () => recordDevLiveProviderFetch("yahoo"));

    return { tick1, tick2 };
  },
);
