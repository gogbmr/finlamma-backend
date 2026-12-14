// D38 (docs/ARCHITECTURE.md): every shape in this file is OUR OWN, vendor-
// neutral representation - never a Twelve Data (or any other vendor's) raw
// response type. `src/server/market/providers/*` are the only files allowed
// to know a specific vendor's field names/units; everything else in this
// domain (Redis caching, route handlers, response schemas) only ever sees
// these types. This is what keeps a future vendor swap (e.g. to an Indian
// broker API, if Twelve Data's NSE tier turns out too expensive) a
// contained change to one adapter file, not a rewrite of the trading domain.

// Our own timeframe vocabulary (matches TR-05's chart timeframe chips,
// docs/FEATURE_MAP.md) - deliberately NOT the vendor's own interval/
// outputsize query-param values, which differ between vendors. Each
// provider's candle method translates one of these into whatever its own
// API actually needs.
export const MARKET_TIMEFRAMES = ["1D", "1W", "1M", "3M", "1Y"] as const;
export type MarketTimeframe = (typeof MARKET_TIMEFRAMES)[number];

// trading-control-charts (Part B) - the TradingView-style full chart's own,
// separate vocabulary from MarketTimeframe above. Deliberately not reusing
// MarketTimeframe/getCandles: that one fixed timeframe->vendor-params
// mapping already backs two existing, tested surfaces (TR-16 stock detail,
// TR-06 full-screen zoom) and has no concept of a scroll-back cursor -
// changing its shape to carry interval+range+cursor would be a breaking
// change to those, not an addition. This is a new, additive endpoint
// instead (getChartCandles/GET .../chart-candles).
export const CHART_INTERVALS = [
  "1m",
  "5m",
  "15m",
  "30m",
  "45m",
  "1h",
  "2h",
  "4h",
  "1d",
  "1w",
  "1mo",
] as const;
export type ChartInterval = (typeof CHART_INTERVALS)[number];

export const CHART_RANGES = ["1D", "5D", "1M", "3M", "1Y", "5Y", "MAX"] as const;
export type ChartRange = (typeof CHART_RANGES)[number];

export type ChartCandlesParams = {
  interval: ChartInterval;
  range: ChartRange;
  // Scrollback cursor (App asks: "load OLDER bars") - when present, the
  // page ends strictly before this instant instead of "now". `range` still
  // applies on a cursor page - it sets how much history each page/chunk
  // covers, not just the very first page.
  before?: Date;
};

export type ChartCandlesPage = {
  // Oldest-first, same convention as every other candle array in this
  // domain (CandlesResponseSchema, getInstrumentCandles).
  candles: Candle[];
  // False once the vendor's own real history limit for this interval has
  // been reached (see each provider's own comment for the specific cap) -
  // the app should stop offering "load more" once this is false.
  hasMore: boolean;
};

// A live (or last-known) quote, fully normalized: all money fields in
// paise (CLAUDE.md rule 2), never the vendor's decimal-rupee strings.
export type Quote = {
  symbol: string;
  exchange: string;
  pricePaise: number;
  changePaise: number;
  changePercent: number;
  openPaise: number;
  highPaise: number;
  lowPaise: number;
  previousClosePaise: number;
  volume: number;
  // When the underlying vendor captured this quote - never "now", since a
  // stale/delayed quote must be identifiable as such by the caller (see
  // trading-rules skill's PRICE_STALE check, Checkpoint 5).
  asOf: Date;
};

export type Candle = {
  timestamp: Date;
  openPaise: number;
  highPaise: number;
  lowPaise: number;
  closePaise: number;
  volume: number;
};

// The one seam every market-data vendor integration implements. Route
// handlers and services never call a vendor's SDK/fetch directly - always
// through this interface, via getMarketDataProvider() (provider.ts).
export interface MarketDataProvider {
  // Returns null (not a thrown error) if the vendor has no data for this
  // symbol/exchange right now - callers decide how to surface that
  // (PRICE_UNAVAILABLE, per the founder's decision on the trading-rules
  // skill), rather than every provider inventing its own error shape.
  getQuote(symbol: string, exchange: string): Promise<Quote | null>;
  getCandles(
    symbol: string,
    exchange: string,
    timeframe: MarketTimeframe,
  ): Promise<Candle[]>;
  // Settlement-only (arena-contests Phase 2 fix): the last `count` DAILY
  // bars, oldest-first, each with a real calendar date - used exclusively
  // by contest settlement to find a specific past trading day's close.
  // Deliberately its own method, not a reuse of getCandles("1M") (which
  // happens to also be daily bars today) - a future change to that chart
  // timeframe's shape (interval/outputsize) must never silently change
  // what settlement reads. Callers go through the provider directly
  // (getMarketDataProvider(), never getCachedCandles) - this must never be
  // the Redis-cached, display-only path (owner decision 1 still holds for
  // ORDER EXECUTION; a one-time settlement close is the one exception the
  // owner explicitly carved out).
  getDailyCandles(symbol: string, exchange: string, count: number): Promise<Candle[]>;

  // TradingView-style full chart (trading-control-charts Part B) - the
  // granular interval+range+scrollback surface. Separate from getCandles
  // (MarketTimeframe) above for the reasons in CHART_INTERVALS' own
  // comment. Returns { candles: [], hasMore: false } rather than throwing
  // for a symbol/exchange the provider has nothing for right now (same
  // "null/empty, not an error" convention as getQuote/getCandles) - throws
  // AppError("UNSUPPORTED_INTERVAL", ...) only when the provider has no
  // mapping at all for the requested interval.
  getChartCandles(symbol: string, exchange: string, params: ChartCandlesParams): Promise<ChartCandlesPage>;
}
