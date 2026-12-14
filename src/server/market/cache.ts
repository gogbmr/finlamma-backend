import { getOrSetJsonCache } from "@/lib/redis";
import { getMarketDataProvider } from "./provider";
import type { Candle, ChartCandlesParams, ChartCandlesPage, ChartInterval, MarketTimeframe, Quote } from "./types";

// trading-rules skill: "Never call Twelve Data per user request without the
// cache." Quotes are cached briefly (well under the 60s PRICE_STALE window
// Checkpoint 5's execution price check uses, so this cache never becomes
// the reason a price looks stale) - short enough that the Trade tab still
// feels live, long enough that a busy screen doesn't burn a vendor credit
// per render.
const QUOTE_CACHE_TTL_SECONDS = 10;

// Longer-period candles don't meaningfully change within an hour; the 1D
// (intraday) timeframe still refreshes often enough to feel live without
// re-fetching on every request.
const CANDLE_CACHE_TTL_SECONDS: Record<MarketTimeframe, number> = {
  "1D": 60,
  "1W": 300,
  "1M": 3600,
  "3M": 3600,
  "1Y": 3600,
};

function quoteCacheKey(symbol: string, exchange: string): string {
  return `market:quote:${exchange}:${symbol}`;
}

function candleCacheKey(symbol: string, exchange: string, timeframe: MarketTimeframe): string {
  return `market:candles:${exchange}:${symbol}:${timeframe}`;
}

// Re-hydrates a Date field that may have come back as an ISO string from the
// JSON cache (a cache hit round-trips through JSON.stringify/parse, which
// turns a Date into a string) - `new Date(x)` is a correct no-op when `x`
// is already a Date instance (the cache-miss/fresh-fetch path), so this is
// safe to apply unconditionally rather than branching on cache hit/miss.
function rehydrateQuote(quote: Quote): Quote {
  return { ...quote, asOf: new Date(quote.asOf) };
}
function rehydrateCandle(candle: Candle): Candle {
  return { ...candle, timestamp: new Date(candle.timestamp) };
}

export async function getCachedQuote(symbol: string, exchange: string): Promise<Quote | null> {
  const result = await getOrSetJsonCache(quoteCacheKey(symbol, exchange), QUOTE_CACHE_TTL_SECONDS, () =>
    getMarketDataProvider().getQuote(symbol, exchange),
  );
  return result ? rehydrateQuote(result) : null;
}

export async function getCachedCandles(
  symbol: string,
  exchange: string,
  timeframe: MarketTimeframe,
): Promise<Candle[]> {
  const result = await getOrSetJsonCache(
    candleCacheKey(symbol, exchange, timeframe),
    CANDLE_CACHE_TTL_SECONDS[timeframe],
    () => getMarketDataProvider().getCandles(symbol, exchange, timeframe),
  );
  return result.map(rehydrateCandle);
}

// TradingView-style full chart (trading-control-charts Part B). Shorter
// TTLs for finer intervals (an intraday chart feels stale faster than a
// monthly one), same reasoning as CANDLE_CACHE_TTL_SECONDS above.
const CHART_CANDLES_CACHE_TTL_SECONDS: Record<ChartInterval, number> = {
  "1m": 30,
  "5m": 60,
  "15m": 120,
  "30m": 180,
  "45m": 180,
  "1h": 300,
  "2h": 300,
  "4h": 300,
  "1d": 3600,
  "1w": 3600,
  "1mo": 3600,
};

function chartCandlesCacheKey(symbol: string, exchange: string, params: ChartCandlesParams): string {
  const beforeKey = params.before ? params.before.getTime() : "latest";
  return `market:chart-candles:${exchange}:${symbol}:${params.interval}:${params.range}:${beforeKey}`;
}

function rehydrateChartCandlesPage(page: ChartCandlesPage): ChartCandlesPage {
  return { candles: page.candles.map(rehydrateCandle), hasMore: page.hasMore };
}

// App asks (Part B): "coalesce identical concurrent requests" - a burst of
// renders/clicks for the exact same symbol/interval/range/cursor shares
// ONE upstream fetch instead of each one hitting the vendor and each
// separately writing the Redis cache. This is in-process only (per Next.js
// server instance) - cross-instance de-duplication is already handled by
// the Redis cache's own TTL (the second instance's request lands as a
// cache hit almost immediately after the first instance's write), so this
// only needs to cover the narrower, cheaper case of two requests landing
// on the SAME instance a few milliseconds apart.
const inFlightChartRequests = new Map<string, Promise<ChartCandlesPage>>();

export async function getCachedChartCandles(
  symbol: string,
  exchange: string,
  params: ChartCandlesParams,
): Promise<ChartCandlesPage> {
  const key = chartCandlesCacheKey(symbol, exchange, params);

  const inFlight = inFlightChartRequests.get(key);
  if (inFlight) return inFlight;

  const promise = (async () => {
    try {
      const result = await getOrSetJsonCache(key, CHART_CANDLES_CACHE_TTL_SECONDS[params.interval], () =>
        getMarketDataProvider().getChartCandles(symbol, exchange, params),
      );
      return rehydrateChartCandlesPage(result);
    } finally {
      inFlightChartRequests.delete(key);
    }
  })();
  inFlightChartRequests.set(key, promise);
  return promise;
}
