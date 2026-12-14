// TradingView-style full chart (trading-control-charts Part B) - shared,
// vendor-neutral helpers used by every provider's getChartCandles and by
// the route/service layer. Kept separate from types.ts (which only holds
// the interface/vocabulary) so the actual math has one home, not
// reimplemented per provider.
import { AppError } from "@/lib/errors";
import { istDateString, istMinutesSinceMidnight } from "@/lib/ist-date";
import type { Candle, ChartInterval, ChartRange } from "./types";
import { CHART_INTERVALS, CHART_RANGES } from "./types";

// How much calendar time one page/chunk covers for a given range - used
// both for the FIRST page (no cursor) and every scroll-back page (a cursor
// page is the same size chunk, just ending earlier). Approximate on
// purpose (e.g. "1M" = 31 days, not a calendar month) - a day or two of
// slop at a page boundary is invisible on a chart and far simpler than
// calendar-month arithmetic.
export const RANGE_WINDOW_DAYS: Record<ChartRange, number> = {
  "1D": 1,
  "5D": 5,
  "1M": 31,
  "3M": 93,
  "1Y": 366,
  "5Y": 1831,
  MAX: 36_500, // ~100 years - "give me everything the vendor has"
};

// Not every interval/range combination makes sense (a "1D" range of 1mo
// candles is ~0 bars) or is safe against a vendor's own per-request caps.
// 5Y/MAX are reserved for 1w/1mo per the founder's own spec ("+ longer
// for 1w/1mo"); 1d gets them too since no real history limit was found
// for daily bars even at range=max (tested live against Yahoo to an
// 11305-day span, 2026-12-13/14). 1w excludes 1D/5D and 1mo excludes
// everything below 1Y - a handful of weekly/monthly bars isn't a useful
// chart window.
export const ALLOWED_RANGES_BY_INTERVAL: Record<ChartInterval, readonly ChartRange[]> = {
  "1m": ["1D", "5D"],
  "5m": ["1D", "5D", "1M"],
  "15m": ["1D", "5D", "1M"],
  "30m": ["1D", "5D", "1M"],
  "45m": ["1D", "5D", "1M"],
  "1h": ["1D", "5D", "1M", "3M", "1Y"],
  "2h": ["1D", "5D", "1M", "3M", "1Y"],
  "4h": ["1D", "5D", "1M", "3M", "1Y"],
  "1d": ["1D", "5D", "1M", "3M", "1Y", "5Y", "MAX"],
  "1w": ["1M", "3M", "1Y", "5Y", "MAX"],
  "1mo": ["1Y", "5Y", "MAX"],
};

export function assertRangeAllowedForInterval(interval: ChartInterval, range: ChartRange): void {
  const allowed = ALLOWED_RANGES_BY_INTERVAL[interval];
  if (!allowed.includes(range)) {
    throw new AppError(
      "VALIDATION_FAILED",
      `range ${range} isn't supported for interval ${interval} - allowed: ${allowed.join(", ")}`,
    );
  }
}

// Real history caps found live-testing Yahoo Finance's chart endpoint
// (owner-verified, 2026-12-13/14, explicit period1/period2 params): 1m
// keeps 30 days total (a single request tops out around 8 days, but every
// range ALLOWED_RANGES_BY_INTERVAL permits for "1m" is <=5 days, so that
// sub-limit is never actually hit here); 5m/15m/30m keep 60 days total (a
// single request CAN span the full 60); 1h/4h keep 730 days (2 years)
// exactly - Yahoo's own error message is "must be within the last 730
// days". No cap was found for 1d/1w/1mo even at range=max. This is a
// Yahoo-specific vendor limit, not a universal one - only
// providers/yahoo.ts uses this map; Twelve Data documents native support
// for all 11 intervals with no equivalent caller-side cap needed, and the
// Mock provider defines its own small deterministic boundary for testing
// "end of history" (providers/mock.ts). 45m/2h are built by aggregating
// 15m/1h (providers/yahoo.ts's CHART_INTERVAL_AGGREGATION) so they inherit
// that source interval's own cap below.
export const YAHOO_HISTORY_CAP_DAYS: Partial<Record<ChartInterval, number>> = {
  "1m": 30,
  "5m": 60,
  "15m": 60,
  "30m": 60,
  "45m": 60,
  "1h": 730,
  "2h": 730,
  "4h": 730,
};

export type ChartWindow = {
  periodStartMs: number;
  periodEndMs: number;
  cappedAtHistoryFloor: boolean;
};

// Translates {range, before?} into a concrete UTC time window. `capDays`
// is the caller's own history-cap lookup (YAHOO_HISTORY_CAP_DAYS for
// Yahoo, a provider's own value for Mock, or omitted entirely when the
// provider enforces no cap of its own, e.g. Twelve Data). `before` makes
// this a scroll-back page - it ends 1ms before that instant instead of
// "now", so the same bar is never returned twice across pages.
export function computeChartWindow(
  range: ChartRange,
  before: Date | undefined,
  capDays?: number,
  nowMs: number = Date.now(),
): ChartWindow {
  const windowMs = RANGE_WINDOW_DAYS[range] * 86_400_000;
  const periodEndMs = before ? before.getTime() - 1 : nowMs;
  let periodStartMs = periodEndMs - windowMs;

  let cappedAtHistoryFloor = false;
  if (capDays !== undefined) {
    const earliestAllowedMs = nowMs - capDays * 86_400_000;
    if (periodStartMs < earliestAllowedMs) {
      periodStartMs = earliestAllowedMs;
      cappedAtHistoryFloor = true;
    }
  }
  return { periodStartMs, periodEndMs, cappedAtHistoryFloor };
}

// "Return hasMore when no older data exists" (App asks): false once the
// vendor's real history limit has actually been reached (there is
// provably nothing older to page into), OR the vendor returned nothing at
// all for this window (most likely before the symbol's own listing date -
// scrolling further back would predictably also be empty).
export function hasMoreAfterPage(cappedAtHistoryFloor: boolean, candleCount: number): boolean {
  return !cappedAtHistoryFloor && candleCount > 0;
}

const IST_SESSION_START_MINUTES = 9 * 60 + 15; // 09:15 IST, NSE's own open

// Groups finer-grained source candles (oldest-first, a native vendor
// interval) into fixed-size buckets anchored to each IST trading day's
// 09:15 session start - so e.g. a 45m bucket from 15m bars is always
// [09:15-10:00), [10:00-10:45), ..., never an arbitrary UTC-aligned slice
// that would drift session to session. IST never observes DST (ist-date.ts),
// so this anchor is permanent. The session's last bucket is a legitimate
// partial bucket (e.g. 15:15-15:30 inside a 45m grouping, since 09:15-15:30
// is 6h15m - not an exact multiple of 45m) - kept as a real partial bar,
// the same "a gap is not a 0-price candle" treatment this codebase already
// gives incomplete data elsewhere, never dropped or padded.
export function aggregateToSessionBuckets(source: Candle[], bucketMinutes: number): Candle[] {
  const buckets = new Map<string, Candle[]>();
  for (const candle of source) {
    const day = istDateString(candle.timestamp);
    const minutesSinceOpen = istMinutesSinceMidnight(candle.timestamp) - IST_SESSION_START_MINUTES;
    const bucketIndex = Math.floor(minutesSinceOpen / bucketMinutes);
    const key = `${day}:${bucketIndex}`;
    const existing = buckets.get(key);
    if (existing) existing.push(candle);
    else buckets.set(key, [candle]);
  }

  // `source` is oldest-first and each bucket key is first seen in that same
  // chronological order, so Map iteration order already is oldest-first -
  // no extra sort needed.
  return [...buckets.values()].map((group) => ({
    timestamp: group[0]!.timestamp,
    openPaise: group[0]!.openPaise,
    highPaise: Math.max(...group.map((c) => c.highPaise)),
    lowPaise: Math.min(...group.map((c) => c.lowPaise)),
    closePaise: group.at(-1)!.closePaise,
    volume: group.reduce((sum, c) => sum + c.volume, 0),
  }));
}

export function parseChartInterval(raw: string | null): ChartInterval {
  if (raw !== null && (CHART_INTERVALS as readonly string[]).includes(raw)) return raw as ChartInterval;
  throw new AppError("VALIDATION_FAILED", `Invalid interval - must be one of ${CHART_INTERVALS.join(", ")}`);
}

export function parseChartRange(raw: string | null): ChartRange {
  if (raw !== null && (CHART_RANGES as readonly string[]).includes(raw)) return raw as ChartRange;
  throw new AppError("VALIDATION_FAILED", `Invalid range - must be one of ${CHART_RANGES.join(", ")}`);
}

export function parseBeforeCursor(raw: string | null): Date | undefined {
  if (raw === null) return undefined;
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) {
    throw new AppError("VALIDATION_FAILED", "Invalid before - must be an ISO 8601 datetime");
  }
  return date;
}
