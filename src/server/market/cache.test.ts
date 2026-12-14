import { beforeEach, describe, expect, it, vi } from "vitest";

const mockGetOrSetJsonCache = vi.fn();
vi.mock("@/lib/redis", () => ({
  getOrSetJsonCache: (key: unknown, ttl: unknown, compute: unknown) =>
    mockGetOrSetJsonCache(key, ttl, compute),
}));

const mockGetQuote = vi.fn();
const mockGetCandles = vi.fn();
const mockGetChartCandles = vi.fn();
vi.mock("./provider", () => ({
  getMarketDataProvider: () => ({ getQuote: mockGetQuote, getCandles: mockGetCandles, getChartCandles: mockGetChartCandles }),
}));

const { getCachedCandles, getCachedChartCandles, getCachedQuote } = await import("./cache");

beforeEach(() => {
  vi.clearAllMocks();
});

describe("getCachedQuote", () => {
  it("delegates to the cache with a symbol+exchange key, re-hydrating asOf into a real Date", async () => {
    mockGetOrSetJsonCache.mockImplementationOnce(async (key: string, _ttl: number, compute: () => unknown) => {
      expect(key).toBe("market:quote:NSE:RELIANCE");
      return compute();
    });
    mockGetQuote.mockResolvedValueOnce({
      symbol: "RELIANCE",
      exchange: "NSE",
      pricePaise: 284510,
      changePaise: 0,
      changePercent: 0,
      openPaise: 284510,
      highPaise: 284510,
      lowPaise: 284510,
      previousClosePaise: 284510,
      volume: 0,
      asOf: new Date("2026-09-25T10:00:00.000Z"),
    });

    const quote = await getCachedQuote("RELIANCE", "NSE");

    expect(quote?.asOf).toBeInstanceOf(Date);
    expect(quote?.pricePaise).toBe(284510);
  });

  it("re-hydrates asOf correctly even after a cache round-trip serializes it to a string", async () => {
    mockGetOrSetJsonCache.mockResolvedValueOnce({
      symbol: "RELIANCE",
      exchange: "NSE",
      pricePaise: 284510,
      changePaise: 0,
      changePercent: 0,
      openPaise: 284510,
      highPaise: 284510,
      lowPaise: 284510,
      previousClosePaise: 284510,
      volume: 0,
      asOf: "2026-09-25T10:00:00.000Z", // simulates what a real cache hit returns after JSON round-trip
    });

    const quote = await getCachedQuote("RELIANCE", "NSE");

    expect(quote?.asOf).toBeInstanceOf(Date);
    expect(quote?.asOf.toISOString()).toBe("2026-09-25T10:00:00.000Z");
  });

  it("returns null when the provider has no quote, without throwing on rehydration", async () => {
    mockGetOrSetJsonCache.mockResolvedValueOnce(null);

    expect(await getCachedQuote("RELIANCE", "NSE")).toBeNull();
  });
});

describe("getCachedCandles", () => {
  it("uses a symbol+exchange+timeframe cache key and re-hydrates every candle's timestamp", async () => {
    mockGetOrSetJsonCache.mockImplementationOnce(async (key: string) => {
      expect(key).toBe("market:candles:NSE:RELIANCE:1M");
      return [
        {
          timestamp: "2026-09-01T00:00:00.000Z",
          openPaise: 1,
          highPaise: 2,
          lowPaise: 1,
          closePaise: 2,
          volume: 10,
        },
      ];
    });

    const candles = await getCachedCandles("RELIANCE", "NSE", "1M");

    expect(candles[0]!.timestamp).toBeInstanceOf(Date);
  });
});

describe("getCachedChartCandles", () => {
  it("uses a symbol+exchange+interval+range+cursor cache key and re-hydrates every candle's timestamp", async () => {
    mockGetOrSetJsonCache.mockImplementationOnce(async (key: string) => {
      expect(key).toBe("market:chart-candles:NSE:RELIANCE:15m:1D:latest");
      return {
        candles: [
          { timestamp: "2026-09-01T00:00:00.000Z", openPaise: 1, highPaise: 2, lowPaise: 1, closePaise: 2, volume: 10 },
        ],
        hasMore: true,
      };
    });

    const page = await getCachedChartCandles("RELIANCE", "NSE", { interval: "15m", range: "1D" });

    expect(page.candles[0]!.timestamp).toBeInstanceOf(Date);
    expect(page.hasMore).toBe(true);
  });

  it("includes the `before` cursor in the cache key, so each scroll-back page caches separately", async () => {
    mockGetOrSetJsonCache.mockImplementationOnce(async (key: string) => {
      expect(key).toBe("market:chart-candles:NSE:RELIANCE:15m:1D:1765000000000");
      return { candles: [], hasMore: false };
    });

    await getCachedChartCandles("RELIANCE", "NSE", {
      interval: "15m",
      range: "1D",
      before: new Date(1_765_000_000_000),
    });
  });

  it("coalesces identical concurrent requests into a single upstream call", async () => {
    let resolveCompute!: (value: unknown) => void;
    mockGetOrSetJsonCache.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveCompute = resolve;
        }),
    );

    const first = getCachedChartCandles("RELIANCE", "NSE", { interval: "1d", range: "1Y" });
    const second = getCachedChartCandles("RELIANCE", "NSE", { interval: "1d", range: "1Y" });

    expect(mockGetOrSetJsonCache).toHaveBeenCalledTimes(1);

    resolveCompute({ candles: [], hasMore: false });
    const [a, b] = await Promise.all([first, second]);
    expect(a).toEqual(b);
  });

  it("does not coalesce requests for a different interval/range/cursor", async () => {
    mockGetOrSetJsonCache.mockResolvedValue({ candles: [], hasMore: false });

    await Promise.all([
      getCachedChartCandles("RELIANCE", "NSE", { interval: "1d", range: "1Y" }),
      getCachedChartCandles("RELIANCE", "NSE", { interval: "1h", range: "1Y" }),
    ]);

    expect(mockGetOrSetJsonCache).toHaveBeenCalledTimes(2);
  });
});
