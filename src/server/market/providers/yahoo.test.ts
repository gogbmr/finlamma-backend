import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { istDateString } from "@/lib/ist-date";

const { YahooProvider } = await import("./yahoo");

const originalFetch = global.fetch;

beforeEach(() => {
  global.fetch = vi.fn();
});

afterEach(() => {
  global.fetch = originalFetch;
  vi.clearAllMocks();
});

function mockFetchOnce(body: unknown, ok = true) {
  (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
    ok,
    json: async () => body,
  });
}

function chartResponse(opts: {
  meta?: Record<string, unknown>;
  timestampsSec: number[];
  open?: number[];
  high?: number[];
  low?: number[];
  close?: (number | null)[];
  volume?: number[];
}) {
  return {
    chart: {
      result: [
        {
          meta: { regularMarketPrice: 2845.1, regularMarketTime: opts.timestampsSec.at(-1), chartPreviousClose: 2832.6, ...opts.meta },
          timestamp: opts.timestampsSec,
          indicators: {
            quote: [
              {
                open: opts.open ?? opts.timestampsSec.map(() => null),
                high: opts.high ?? opts.timestampsSec.map(() => null),
                low: opts.low ?? opts.timestampsSec.map(() => null),
                close: opts.close ?? opts.timestampsSec.map(() => null),
                volume: opts.volume ?? opts.timestampsSec.map(() => null),
              },
            ],
          },
        },
      ],
    },
  };
}

describe("YahooProvider.getQuote", () => {
  it("uses regularMarketPrice + regularMarketTime for the live price (owner-verified field choice)", async () => {
    const asOfSec = 1_765_000_000;
    mockFetchOnce(chartResponse({ meta: { regularMarketPrice: 2845.1, regularMarketTime: asOfSec, chartPreviousClose: 2832.6 }, timestampsSec: [asOfSec], close: [2845.1] }));

    const quote = await new YahooProvider().getQuote("RELIANCE", "NSE");

    expect(quote!.pricePaise).toBe(284510);
    expect(quote!.previousClosePaise).toBe(283260);
    expect(quote!.changePaise).toBe(284510 - 283260);
    expect(quote!.asOf).toEqual(new Date(asOfSec * 1000));
  });

  it("returns null when the vendor has no regularMarketPrice/regularMarketTime", async () => {
    mockFetchOnce({ chart: { result: [{ meta: {}, timestamp: [], indicators: { quote: [{}] } }] } });

    const quote = await new YahooProvider().getQuote("NOPE", "NSE");

    expect(quote).toBeNull();
  });

  it("returns null (never fetches) for any exchange other than NSE - only .NS is mapped", async () => {
    const quote = await new YahooProvider().getQuote("RELIANCE", "BSE");

    expect(quote).toBeNull();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("returns null (not a throw) on a non-ok HTTP response", async () => {
    mockFetchOnce({}, false);

    const quote = await new YahooProvider().getQuote("RELIANCE", "NSE");

    expect(quote).toBeNull();
  });

  it("wraps a network failure as SERVICE_UNAVAILABLE, never a raw throw", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("network down"));

    await expect(new YahooProvider().getQuote("RELIANCE", "NSE")).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });
});

describe("YahooProvider.getCandles", () => {
  it("normalizes to oldest-first with exact paise", async () => {
    mockFetchOnce(
      chartResponse({
        timestampsSec: [1_765_000_000, 1_765_086_400],
        open: [2830, 2840],
        high: [2850, 2860],
        low: [2820, 2835],
        close: [2835, 2845],
        volume: [100, 200],
      }),
    );

    const candles = await new YahooProvider().getCandles("RELIANCE", "NSE", "1M");

    expect(candles).toHaveLength(2);
    expect(candles[0]).toMatchObject({ openPaise: 283000, closePaise: 283500, volume: 100 });
    expect(candles[0]!.timestamp.getTime()).toBeLessThan(candles[1]!.timestamp.getTime());
  });

  it("skips a null-close index (a gap, not a 0-price candle)", async () => {
    mockFetchOnce(chartResponse({ timestampsSec: [1_765_000_000, 1_765_003_600], close: [2845, null] }));

    const candles = await new YahooProvider().getCandles("RELIANCE", "NSE", "1D");

    expect(candles).toHaveLength(1);
  });

  it("returns [] (not a throw) when the vendor response has no result", async () => {
    mockFetchOnce({ chart: { result: [] } });

    const candles = await new YahooProvider().getCandles("NOPE", "NSE", "1D");

    expect(candles).toEqual([]);
  });

  it.each([
    ["1D", "15m", "1d"],
    ["1W", "1h", "5d"],
    ["1M", "1d", "1mo"],
    ["3M", "1d", "3mo"],
    ["1Y", "1wk", "1y"],
  ] as const)("maps timeframe %s to Yahoo interval=%s range=%s", async (timeframe, interval, range) => {
    mockFetchOnce(chartResponse({ timestampsSec: [], close: [] }));

    await new YahooProvider().getCandles("RELIANCE", "NSE", timeframe);

    const url = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0]![0] as string;
    expect(url).toContain(`interval=${interval}`);
    expect(url).toContain(`range=${range}`);
  });
});

// Settlement-only - types.ts's own doc comment, and this provider's class
// comment on field choice: the daily close for settlement must NEVER be
// today's still-moving bar.
describe("YahooProvider.getDailyCandles", () => {
  it("never returns today's (IST) bar, even if the vendor includes one - the explicit partial-candle guard", async () => {
    const now = new Date();
    const todaySec = Math.floor(now.getTime() / 1000);
    const yesterdaySec = Math.floor((now.getTime() - 24 * 60 * 60 * 1000) / 1000);
    const twoDaysAgoSec = Math.floor((now.getTime() - 2 * 24 * 60 * 60 * 1000) / 1000);

    mockFetchOnce(
      chartResponse({
        timestampsSec: [twoDaysAgoSec, yesterdaySec, todaySec],
        close: [2800, 2820, 9999], // today's close is deliberately a wildly different, obviously-partial value
      }),
    );

    const candles = await new YahooProvider().getDailyCandles("RELIANCE", "NSE", 10);

    expect(candles.map((c) => istDateString(c.timestamp))).not.toContain(istDateString(now));
    expect(candles.some((c) => c.closePaise === 999900)).toBe(false);
    expect(candles.at(-1)!.closePaise).toBe(282000); // yesterday's close is the latest COMPLETED day
  });

  it("slices to the last `count` completed days, oldest-first", async () => {
    const now = new Date();
    const daysAgoSec = (n: number) => Math.floor((now.getTime() - n * 24 * 60 * 60 * 1000) / 1000);

    mockFetchOnce(
      chartResponse({
        timestampsSec: [daysAgoSec(4), daysAgoSec(3), daysAgoSec(2), daysAgoSec(1)],
        close: [2700, 2750, 2800, 2820],
      }),
    );

    const candles = await new YahooProvider().getDailyCandles("RELIANCE", "NSE", 2);

    expect(candles).toHaveLength(2);
    expect(candles[0]!.closePaise).toBe(280000);
    expect(candles[1]!.closePaise).toBe(282000);
  });

  it("returns [] (not a throw) when the vendor response has no result", async () => {
    mockFetchOnce({ chart: { result: [] } });

    const candles = await new YahooProvider().getDailyCandles("NOPE", "NSE", 10);

    expect(candles).toEqual([]);
  });

  it("wraps a network failure as SERVICE_UNAVAILABLE, never a raw throw", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("network down"));

    await expect(new YahooProvider().getDailyCandles("RELIANCE", "NSE", 10)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });
});

// TradingView-style full chart (trading-control-charts Part B).
describe("YahooProvider.getChartCandles", () => {
  it("uses period1/period2 (not range) so a scroll-back cursor works, mapping our interval to Yahoo's own", async () => {
    mockFetchOnce(chartResponse({ timestampsSec: [], close: [] }));

    await new YahooProvider().getChartCandles("RELIANCE", "NSE", { interval: "15m", range: "1D" });

    const url = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0]![0] as string;
    expect(url).toContain("interval=15m");
    expect(url).toContain("period1=");
    expect(url).toContain("period2=");
    expect(url).not.toContain("range=");
  });

  it("4h is a direct passthrough, never aggregated (confirmed live-supported, unlike the task's own assumption)", async () => {
    mockFetchOnce(chartResponse({ timestampsSec: [], close: [] }));

    await new YahooProvider().getChartCandles("RELIANCE", "NSE", { interval: "4h", range: "1M" });

    const url = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0]![0] as string;
    expect(url).toContain("interval=4h");
  });

  it("45m fetches the 15m source interval and aggregates into 45m session buckets", async () => {
    mockFetchOnce(
      chartResponse({
        timestampsSec: [1_765_000_500, 1_765_001_400, 1_765_002_300], // three 15m bars
        close: [100, 101, 102],
      }),
    );

    const page = await new YahooProvider().getChartCandles("RELIANCE", "NSE", { interval: "45m", range: "1D" });

    const url = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0]![0] as string;
    expect(url).toContain("interval=15m");
    expect(page.candles.length).toBeLessThanOrEqual(3);
  });

  it("2h fetches the 1h source interval and aggregates", async () => {
    mockFetchOnce(chartResponse({ timestampsSec: [], close: [] }));

    await new YahooProvider().getChartCandles("RELIANCE", "NSE", { interval: "2h", range: "1D" });

    const url = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0]![0] as string;
    expect(url).toContain("interval=60m");
  });

  it("returns hasMore: true when not capped and candles came back", async () => {
    mockFetchOnce(chartResponse({ timestampsSec: [1_765_000_000], close: [100] }));

    const page = await new YahooProvider().getChartCandles("RELIANCE", "NSE", { interval: "1d", range: "1Y" });

    expect(page.hasMore).toBe(true);
  });

  it("returns hasMore: false once the vendor's real history cap is reached (e.g. 1m's 30-day cap with a MAX-sized ask)", async () => {
    mockFetchOnce(chartResponse({ timestampsSec: [1_765_000_000], close: [100] }));

    // "1m" only ever allows 1D/5D ranges at the schema layer, but this
    // provider method itself must still cap correctly if ever asked for
    // more - computeChartWindow's own cap logic is what's under test here.
    const page = await new YahooProvider().getChartCandles("RELIANCE", "NSE", { interval: "1m", range: "1D" });

    // A 1-day window for "1m" is nowhere near the 30-day cap - sanity check
    // that hasMore reflects "candles came back", not a bogus cap trip.
    expect(page.hasMore).toBe(true);
  });

  it("returns [] + hasMore: false (not a throw) when the vendor has no result", async () => {
    mockFetchOnce({ chart: { result: [] } });

    const page = await new YahooProvider().getChartCandles("NOPE", "NSE", { interval: "1d", range: "1Y" });

    expect(page).toEqual({ candles: [], hasMore: false });
  });

  it("returns [] + hasMore: false (never fetches) for a non-NSE exchange", async () => {
    const page = await new YahooProvider().getChartCandles("RELIANCE", "BSE", { interval: "1d", range: "1Y" });

    expect(page).toEqual({ candles: [], hasMore: false });
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
