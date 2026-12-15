import { logInternalError } from "@/lib/http";
import { checkRateLimit, setRedisJsonValue, type RateLimitConfig } from "@/lib/redis";
import { isMarketOpen } from "@/server/market/hours";
import { getMarketDataProvider } from "@/server/market/provider";
import { getRelayPrice, type RelayPrice } from "@/server/trading/relay-price";
import { listMarketHolidays } from "@/server/trading/repo";
import { PRICE_STALE_MS } from "./repo";

// stock-catalog (2026-12-15, founder-approved design): a symbol outside the
// "hot" set (src/server/trading/repo.ts's listHotInstruments) has no relay
// price kept warm by the dev-live sweep (or, once it exists, the real
// market relay - D40's GET /relay/config now hands out the same hot set,
// so this gap exists for either feed). Rather than reject every cold-
// symbol order with PRICE_UNAVAILABLE, placeOrder (orders/service.ts) calls
// this FIRST, outside placeOrderTx's own transaction (an HTTP vendor call
// must never happen while holding the user-row lock - same reasoning as
// every other "pre-check before the transaction opens" step in that
// function). It writes into the exact same `px:<SYMBOL>:NSE` key D40
// documents as "writer: the relay, and only the relay" - a deliberate,
// narrow, founder-approved exception to that rule for the specific case of
// a symbol the feed isn't tracking, not a general change to who prices
// trades. placeOrderTx's own 60s staleness check (PRICE_STALE_MS, imported
// from orders/repo.ts so the two thresholds can never drift apart) is
// completely unchanged - this function only ever makes a key fresher
// before that check runs, never bypasses it.
const RELAY_PRICE_TTL_SECONDS = 120; // same as dev-live-price-sweep.ts - D40's "EX 120" recommendation

// A global (not per-user) ceiling - this exists to protect the market-data
// vendor from request volume, not to limit any one learner. Generous
// enough that a believable burst of distinct cold-symbol orders across all
// users never gets throttled in normal use, but bounded so a pathological
// case (many different symbols searched and ordered in the same few
// seconds) can't turn into an unbounded burst of vendor calls. failOpen:
// true (checkRateLimit's third argument) on the "can't verify" case only -
// this is a politeness limit on an external vendor, not a money-safety
// gate, so an unreachable Redis should never be the reason a trade gets
// rejected; a genuine over-limit still skips the fetch (see below).
const ON_DEMAND_FETCH_RATE_LIMIT: RateLimitConfig = {
  requests: 20,
  window: "10 s",
  prefix: "ratelimit:on_demand_price_fetch",
};
const ON_DEMAND_FETCH_RATE_LIMIT_IDENTIFIER = "global";

function relayPriceKey(symbol: string, exchange: string): string {
  return `px:${symbol}:${exchange}`;
}

// Coalesces concurrent callers for the SAME symbol into one upstream fetch
// - two order attempts landing on the same cold symbol a few milliseconds
// apart (two different learners, or a retried request) make exactly one
// Yahoo/vendor call between them, never two. In-process only, same scope
// and same reasoning as src/server/market/cache.ts's
// inFlightChartRequests - cross-instance de-duplication doesn't need this,
// since the second instance's placeOrderTx re-reads a now-fresh Redis key
// almost immediately after the first instance's write.
const inFlightFetches = new Map<string, Promise<void>>();

async function fetchAndWriteOnce(symbol: string, exchange: string): Promise<void> {
  const { allowed } = await checkRateLimit(ON_DEMAND_FETCH_RATE_LIMIT_IDENTIFIER, ON_DEMAND_FETCH_RATE_LIMIT, true);
  if (!allowed) {
    console.warn(`[on-demand-price-fetch] rate-limited - skipping fetch for ${symbol}:${exchange}`);
    return;
  }

  try {
    const quote = await getMarketDataProvider().getQuote(symbol, exchange);
    if (!quote) {
      console.warn(`[on-demand-price-fetch] vendor had no quote for ${symbol}:${exchange}`);
      return;
    }

    const price: RelayPrice = { pricePaise: quote.pricePaise, ts: quote.asOf.getTime() };
    await setRedisJsonValue(relayPriceKey(symbol, exchange), price, RELAY_PRICE_TTL_SECONDS);
    console.info(`[on-demand-price-fetch] wrote a fresh price for ${symbol}:${exchange}`);
  } catch (err) {
    logInternalError("orders.on_demand_price_fetch_failed", err);
  }
}

// Called before placeOrderTx opens its transaction. A no-op (returns
// immediately) when: the symbol already has a price fresh enough that
// placeOrderTx's own check would pass anyway (never fetches "just to be
// sure" for an already-hot symbol - the sweep is already keeping those
// warm), or the market is closed right now (trading-rules: never simulate
// a price outside NSE hours - a LIMIT order placed while closed doesn't
// need a price at all, and a MARKET order placed while closed is rejected
// by placeOrderTx regardless of price, so fetching one here would be
// wasted work either way).
export async function ensureFreshRelayPrice(symbol: string, exchange: string, now: Date): Promise<void> {
  const existing = await getRelayPrice(symbol, exchange);
  if (existing && now.getTime() - existing.ts <= PRICE_STALE_MS) {
    return;
  }

  const holidays = await listMarketHolidays();
  const holidayDates = new Set(holidays.map((h) => h.date));
  if (!isMarketOpen(now, holidayDates)) {
    return;
  }

  const key = relayPriceKey(symbol, exchange);
  const inFlight = inFlightFetches.get(key);
  if (inFlight) return inFlight;

  const promise = fetchAndWriteOnce(symbol, exchange).finally(() => {
    inFlightFetches.delete(key);
  });
  inFlightFetches.set(key, promise);
  return promise;
}
