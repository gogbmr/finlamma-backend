import { AppError } from "@/lib/errors";
import { istDateString } from "@/lib/ist-date";
import { logInternalError } from "@/lib/http";
import { aggregateToSessionBuckets, computeChartWindow, hasMoreAfterPage, YAHOO_HISTORY_CAP_DAYS } from "../chart-candles";
import type {
  Candle,
  ChartCandlesParams,
  ChartCandlesPage,
  ChartInterval,
  MarketDataProvider,
  MarketTimeframe,
  Quote,
} from "../types";

// market-data-dev (owner-approved, internal testing only - founder + 2-3
// testers, never beta/launch): the ONLY file that knows Yahoo Finance's
// chart endpoint shape. Selected by getMarketDataProvider() (../provider.ts)
// when MARKET_DATA_PROVIDER=dev-live. No API key, no package - a plain
// fetch() against Yahoo's public (undocumented, unofficial) chart JSON
// endpoint, exactly as approved. MUST be removed before beta/launch, per
// CLAUDE.md's go-live checklist - replaced by MARKET_SERVICE_URL
// (docs/MARKET_SERVICE_CONTRACT.md) once that service actually exists.
//
// Field choices (owner-verified against the NSE website for ASIANPAINT,
// 2026-12-13 - see docs/STATUS.md):
// - Live quote: meta.regularMarketPrice + meta.regularMarketTime. This is
//   the vendor's own "last traded price" and when it was captured - a real
//   tick during market hours, the prior session's close when checked while
//   the market is shut (confirmed: it exactly matches that day's own daily
//   candle close, never "now").
// - Daily close (settlement, getDailyCandles below): the dated daily-candle
//   array, matched by IST calendar date - NEVER meta.chartPreviousClose
//   (not pinned to any specific requested date - it tracks the close
//   immediately before whatever date range was requested, not "yesterday"
//   in any fixed sense) and NEVER meta.regularMarketPrice (today's
//   still-moving price if called while the market is open - a genuine
//   partial-candle risk for a one-time settlement read).
const BASE_URL = "https://query1.finance.yahoo.com/v8/finance/chart";

// Yahoo's chart endpoint 403s a default Node fetch with no User-Agent at
// all - this is the minimum that gets a real response, not an attempt to
// impersonate a browser for any other purpose.
const FETCH_HEADERS = { "User-Agent": "Mozilla/5.0" };

const TIMEFRAME_TO_YAHOO_PARAMS: Record<MarketTimeframe, { interval: string; range: string }> = {
  "1D": { interval: "15m", range: "1d" },
  "1W": { interval: "1h", range: "5d" },
  "1M": { interval: "1d", range: "1mo" },
  "3M": { interval: "1d", range: "3mo" },
  "1Y": { interval: "1wk", range: "1y" },
};

// trading-control-charts Part B - our ChartInterval vocabulary to Yahoo's
// own interval strings, for every interval Yahoo supports natively
// (owner-verified live, 2026-12-13/14). Notably "4h" IS natively
// supported - the founder's own task spec assumed it would need
// aggregating from 60m like "2h", but live testing showed otherwise, so
// it's a direct passthrough here, not listed in CHART_INTERVAL_AGGREGATION
// below.
const CHART_INTERVAL_TO_YAHOO: Record<Exclude<ChartInterval, "45m" | "2h">, string> = {
  "1m": "1m",
  "5m": "5m",
  "15m": "15m",
  "30m": "30m",
  "1h": "60m",
  "4h": "4h",
  "1d": "1d",
  "1w": "1wk",
  "1mo": "1mo",
};

// "45m" and "2h" both return HTTP 400 "interval not supported" from Yahoo
// (owner-verified live) - built here instead by fetching a finer native
// interval and aggregating into IST-session-aligned buckets
// (chart-candles.ts's aggregateToSessionBuckets).
const CHART_INTERVAL_AGGREGATION: Record<"45m" | "2h", { sourceInterval: ChartInterval; bucketMinutes: number }> = {
  "45m": { sourceInterval: "15m", bucketMinutes: 45 },
  "2h": { sourceInterval: "1h", bucketMinutes: 120 },
};

// getDailyCandles (settlement-only) always requests a generous fixed range
// rather than trying to translate `count` into a Yahoo range string - 3
// months of daily bars is a small, cheap response and comfortably covers
// every `count` this codebase actually asks for (SETTLEMENT_DAILY_CANDLE_LOOKBACK
// = 10, competitions/service.ts). The caller's `count` is applied by
// slicing the result, not by the request itself.
const DAILY_CANDLES_RANGE = "3mo";

function rupeesToPaise(value: number): number {
  return Math.round(value * 100);
}

type YahooChartMeta = {
  regularMarketPrice?: number;
  regularMarketTime?: number;
  chartPreviousClose?: number;
  regularMarketVolume?: number;
};

type YahooChartResult = {
  meta?: YahooChartMeta;
  timestamp?: number[];
  indicators?: {
    quote?: { open?: (number | null)[]; high?: (number | null)[]; low?: (number | null)[]; close?: (number | null)[]; volume?: (number | null)[] }[];
  };
};

type YahooChartResponse = {
  chart?: { result?: YahooChartResult[]; error?: { code?: string; description?: string } };
};

async function fetchChartJson(url: string): Promise<YahooChartResult | null> {
  let body: YahooChartResponse;
  try {
    const res = await fetch(url, { headers: FETCH_HEADERS });
    if (!res.ok) return null;
    body = (await res.json()) as YahooChartResponse;
  } catch (err) {
    logInternalError("market.yahoo_chart_fetch_failed", err);
    throw new AppError("SERVICE_UNAVAILABLE", "Could not reach the market data provider");
  }

  const result = body.chart?.result?.[0];
  if (!result || body.chart?.error) return null;
  return result;
}

async function fetchChart(symbol: string, exchange: string, interval: string, range: string): Promise<YahooChartResult | null> {
  // Yahoo's ".NS" suffix is specifically the NSE market - the only exchange
  // this codebase has (docs/MARKET_SERVICE_CONTRACT.md: "Only NSE exists in
  // v1, not optional/defaulted"), so a different exchange has no vendor
  // mapping at all rather than guessing one.
  if (exchange !== "NSE") return null;

  const url = `${BASE_URL}/${encodeURIComponent(symbol)}.NS?interval=${interval}&range=${range}`;
  return fetchChartJson(url);
}

// trading-control-charts Part B (chart-candles) - the scroll-back path
// needs an explicit window, not one of Yahoo's own named ranges. Passing
// period1/period2 (unix seconds) instead of `range` is Yahoo's own
// documented alternative for exactly this (owner-verified live, 2026-12-13/14).
async function fetchChartByPeriod(
  symbol: string,
  exchange: string,
  interval: string,
  period1: number,
  period2: number,
): Promise<YahooChartResult | null> {
  if (exchange !== "NSE") return null;

  const url = `${BASE_URL}/${encodeURIComponent(symbol)}.NS?interval=${interval}&period1=${period1}&period2=${period2}`;
  return fetchChartJson(url);
}

// Oldest-first Candle[] built from a chart result's parallel timestamp/quote
// arrays - the same normalization TwelveDataProvider does for its own
// vendor shape (types.ts: every shape outside providers/* is our own,
// vendor-neutral one). Skips any index with a null close (Yahoo leaves
// gaps for non-trading intervals inside a requested range, e.g. overnight/
// weekend slots for intraday intervals) - a gap is not a 0-price candle.
function toCandles(result: YahooChartResult): Candle[] {
  const timestamps = result.timestamp ?? [];
  const quote = result.indicators?.quote?.[0] ?? {};
  const candles: Candle[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const close = quote.close?.[i];
    if (close == null) continue;
    candles.push({
      timestamp: new Date(timestamps[i]! * 1000),
      openPaise: rupeesToPaise(quote.open?.[i] ?? close),
      highPaise: rupeesToPaise(quote.high?.[i] ?? close),
      lowPaise: rupeesToPaise(quote.low?.[i] ?? close),
      closePaise: rupeesToPaise(close),
      volume: quote.volume?.[i] ?? 0,
    });
  }
  return candles;
}

export class YahooProvider implements MarketDataProvider {
  async getQuote(symbol: string, exchange: string): Promise<Quote | null> {
    const result = await fetchChart(symbol, exchange, "1d", "1d");
    const meta = result?.meta;
    if (!result || !meta?.regularMarketPrice || !meta.regularMarketTime) return null;

    const pricePaise = rupeesToPaise(meta.regularMarketPrice);
    const previousClosePaise = meta.chartPreviousClose ? rupeesToPaise(meta.chartPreviousClose) : pricePaise;
    // The latest bar in this same response, if any, for today's open/high/
    // low - display-only fields, never the settlement path (see class
    // comment above).
    const candles = toCandles(result);
    const latestBar = candles.at(-1);

    return {
      symbol,
      exchange,
      pricePaise,
      changePaise: pricePaise - previousClosePaise,
      changePercent: previousClosePaise ? Number((((pricePaise - previousClosePaise) / previousClosePaise) * 100).toFixed(2)) : 0,
      openPaise: latestBar?.openPaise ?? pricePaise,
      highPaise: latestBar?.highPaise ?? pricePaise,
      lowPaise: latestBar?.lowPaise ?? pricePaise,
      previousClosePaise,
      volume: meta.regularMarketVolume ?? latestBar?.volume ?? 0,
      asOf: new Date(meta.regularMarketTime * 1000),
    };
  }

  async getCandles(symbol: string, exchange: string, timeframe: MarketTimeframe): Promise<Candle[]> {
    const { interval, range } = TIMEFRAME_TO_YAHOO_PARAMS[timeframe];
    const result = await fetchChart(symbol, exchange, interval, range);
    return result ? toCandles(result) : [];
  }

  // Settlement-only - see MarketDataProvider.getDailyCandles' own comment
  // (types.ts) and this file's class comment on field choice. Defensively
  // drops any bar dated today (IST), even though no caller in this
  // codebase is expected to ask for today - settlement always targets an
  // already-closed past trading day, reached only after its own 00:45 IST
  // cron has run. This filter is what actually guarantees "never a partial
  // candle" rather than relying on caller discipline alone: Yahoo's daily
  // chart legitimately includes a still-moving bar for the current session
  // while the market is open, and this method must never hand that back.
  async getDailyCandles(symbol: string, exchange: string, count: number): Promise<Candle[]> {
    const result = await fetchChart(symbol, exchange, "1d", DAILY_CANDLES_RANGE);
    if (!result) return [];
    const todayIst = istDateString(new Date());
    const completedDays = toCandles(result).filter((c) => istDateString(c.timestamp) !== todayIst);
    return completedDays.slice(-count);
  }

  // TradingView-style full chart (trading-control-charts Part B). See
  // CHART_INTERVAL_TO_YAHOO/CHART_INTERVAL_AGGREGATION above for which
  // intervals are native vs. built by aggregation, and chart-candles.ts's
  // YAHOO_HISTORY_CAP_DAYS for the real per-interval history limits this
  // enforces.
  async getChartCandles(symbol: string, exchange: string, params: ChartCandlesParams): Promise<ChartCandlesPage> {
    const { interval, range, before } = params;
    const aggregation = interval === "45m" || interval === "2h" ? CHART_INTERVAL_AGGREGATION[interval] : undefined;
    const fetchInterval = aggregation?.sourceInterval ?? interval;
    const yahooInterval = (CHART_INTERVAL_TO_YAHOO as Partial<Record<ChartInterval, string>>)[fetchInterval];
    if (!yahooInterval) {
      throw new AppError("UNSUPPORTED_INTERVAL", `Yahoo has no mapping for interval ${interval}`);
    }

    const capDays = YAHOO_HISTORY_CAP_DAYS[interval];
    const { periodStartMs, periodEndMs, cappedAtHistoryFloor } = computeChartWindow(range, before, capDays);

    const result = await fetchChartByPeriod(
      symbol,
      exchange,
      yahooInterval,
      Math.floor(periodStartMs / 1000),
      Math.floor(periodEndMs / 1000),
    );
    let candles = result ? toCandles(result) : [];
    if (aggregation) candles = aggregateToSessionBuckets(candles, aggregation.bucketMinutes);

    return { candles, hasMore: hasMoreAfterPage(cappedAtHistoryFloor, candles.length) };
  }
}
