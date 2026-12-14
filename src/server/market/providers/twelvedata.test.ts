import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ env: { TWELVEDATA_API_KEY: "test-key" } }));

const { TwelveDataProvider } = await import("./twelvedata");

const originalFetch = global.fetch;

beforeEach(() => {
  global.fetch = vi.fn();
});

afterEach(() => {
  global.fetch = originalFetch;
  vi.clearAllMocks();
});

function mockFetchOnce(body: unknown) {
  (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
    json: async () => body,
  });
}

describe("TwelveDataProvider.getQuote", () => {
  it("converts decimal-rupee strings to exact integer paise", async () => {
    mockFetchOnce({
      symbol: "RELIANCE",
      exchange: "NSE",
      timestamp: 1_700_000_000,
      open: "2830.00",
      high: "2852.00",
      low: "2825.00",
      close: "2845.10",
      previous_close: "2832.60",
      change: "12.50",
      percent_change: "0.44",
      volume: "5231400",
    });

    const quote = await new TwelveDataProvider().getQuote("RELIANCE", "NSE");

    expect(quote).toEqual({
      symbol: "RELIANCE",
      exchange: "NSE",
      pricePaise: 284510,
      changePaise: 1250,
      changePercent: 0.44,
      openPaise: 283000,
      highPaise: 285200,
      lowPaise: 282500,
      previousClosePaise: 283260,
      volume: 5231400,
      asOf: new Date(1_700_000_000 * 1000),
    });
  });

  it("returns null (not a throw) when the vendor reports an error status", async () => {
    mockFetchOnce({ status: "error", code: 400, message: "symbol not found" });

    const quote = await new TwelveDataProvider().getQuote("NOPE", "NSE");

    expect(quote).toBeNull();
  });

  it("returns null when the response has no close price", async () => {
    mockFetchOnce({ symbol: "RELIANCE" });

    const quote = await new TwelveDataProvider().getQuote("RELIANCE", "NSE");

    expect(quote).toBeNull();
  });

  it("wraps a network failure as SERVICE_UNAVAILABLE, never a raw throw", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("network down"));

    await expect(new TwelveDataProvider().getQuote("RELIANCE", "NSE")).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
    });
  });
});

describe("TwelveDataProvider.getCandles", () => {
  it("normalizes vendor candles to oldest-first with exact paise", async () => {
    mockFetchOnce({
      status: "ok",
      values: [
        { datetime: "2026-01-02", open: "2840.00", high: "2850.00", low: "2830.00", close: "2845.00", volume: "100" },
        { datetime: "2026-01-01", open: "2830.00", high: "2840.00", low: "2820.00", close: "2835.00", volume: "90" },
      ],
    });

    const candles = await new TwelveDataProvider().getCandles("RELIANCE", "NSE", "1M");

    expect(candles.map((c) => c.timestamp.toISOString().slice(0, 10))).toEqual(["2026-01-01", "2026-01-02"]);
    expect(candles[0]).toMatchObject({ openPaise: 283000, closePaise: 283500, volume: 90 });
  });

  it("returns an empty array (not a throw) when the vendor reports an error status", async () => {
    mockFetchOnce({ status: "error", code: 400, message: "symbol not found" });

    const candles = await new TwelveDataProvider().getCandles("NOPE", "NSE", "1D");

    expect(candles).toEqual([]);
  });
});

// arena-contests Phase 2 fix: settlement-only, bypasses the display cache -
// always interval=1day, with the caller's own count as outputsize, never
// one of getCandles' timeframe mappings (even though "1M" happens to also
// be 1day today - the two must change independently, see types.ts's comment).
describe("TwelveDataProvider.getDailyCandles", () => {
  it("requests interval=1day with the given count as outputsize", async () => {
    mockFetchOnce({ status: "ok", values: [] });

    await new TwelveDataProvider().getDailyCandles("RELIANCE", "NSE", 10);

    const url = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0]![0] as string;
    expect(url).toContain("interval=1day");
    expect(url).toContain("outputsize=10");
  });

  it("normalizes vendor candles to oldest-first with exact paise, same as getCandles", async () => {
    mockFetchOnce({
      status: "ok",
      values: [
        { datetime: "2026-10-19", open: "2840.00", high: "2850.00", low: "2830.00", close: "2845.00", volume: "100" },
        { datetime: "2026-10-17", open: "2830.00", high: "2840.00", low: "2820.00", close: "2835.00", volume: "90" },
      ],
    });

    const candles = await new TwelveDataProvider().getDailyCandles("RELIANCE", "NSE", 10);

    expect(candles.map((c) => c.timestamp.toISOString().slice(0, 10))).toEqual(["2026-10-17", "2026-10-19"]);
    expect(candles[1]).toMatchObject({ closePaise: 284500 });
  });

  it("returns an empty array (not a throw) when the vendor reports an error status", async () => {
    mockFetchOnce({ status: "error", code: 400, message: "symbol not found" });

    const candles = await new TwelveDataProvider().getDailyCandles("NOPE", "NSE", 10);

    expect(candles).toEqual([]);
  });

  it("wraps a network failure as SERVICE_UNAVAILABLE, never a raw throw", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("network down"));

    await expect(new TwelveDataProvider().getDailyCandles("RELIANCE", "NSE", 10)).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
    });
  });
});

// TradingView-style full chart (trading-control-charts Part B) - Twelve
// Data documents native support for all 11 of our intervals (context7,
// their own OpenAPI spec), so this is always a direct interval mapping,
// never an aggregation.
describe("TwelveDataProvider.getChartCandles", () => {
  it("uses start_date/end_date (not outputsize) so a scroll-back cursor works", async () => {
    mockFetchOnce({ status: "ok", values: [] });

    await new TwelveDataProvider().getChartCandles("RELIANCE", "NSE", { interval: "15m", range: "1D" });

    const url = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0]![0] as string;
    expect(url).toContain("interval=15min");
    expect(url).toContain("start_date=");
    expect(url).toContain("end_date=");
  });

  it.each([
    ["1m", "1min"],
    ["45m", "45min"],
    ["2h", "2h"],
    ["4h", "4h"],
    ["1w", "1week"],
    ["1mo", "1month"],
  ] as const)("maps our interval %s to Twelve Data's %s", async (ours, theirs) => {
    mockFetchOnce({ status: "ok", values: [] });

    await new TwelveDataProvider().getChartCandles("RELIANCE", "NSE", { interval: ours, range: "1Y" });

    const url = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0]![0] as string;
    expect(url).toContain(`interval=${theirs}`);
  });

  it("normalizes to oldest-first with exact paise, same as getCandles", async () => {
    mockFetchOnce({
      status: "ok",
      values: [
        { datetime: "2026-01-02", open: "2840.00", high: "2850.00", low: "2830.00", close: "2845.00", volume: "100" },
        { datetime: "2026-01-01", open: "2830.00", high: "2840.00", low: "2820.00", close: "2835.00", volume: "90" },
      ],
    });

    const page = await new TwelveDataProvider().getChartCandles("RELIANCE", "NSE", { interval: "1d", range: "1Y" });

    expect(page.candles.map((c) => c.timestamp.toISOString().slice(0, 10))).toEqual(["2026-01-01", "2026-01-02"]);
    expect(page.hasMore).toBe(true);
  });

  it("returns hasMore: false (not a throw) when the vendor reports an error status", async () => {
    mockFetchOnce({ status: "error", code: 400, message: "symbol not found" });

    const page = await new TwelveDataProvider().getChartCandles("NOPE", "NSE", { interval: "1d", range: "1Y" });

    expect(page).toEqual({ candles: [], hasMore: false });
  });
});
