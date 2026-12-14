import { describe, expect, it } from "vitest";
import { MockMarketDataProvider } from "./mock";

describe("MockMarketDataProvider.getQuote", () => {
  it("returns the same exact price for the same symbol every call (deterministic, no randomness)", async () => {
    const provider = new MockMarketDataProvider();
    const a = await provider.getQuote("RELIANCE", "NSE");
    const b = await provider.getQuote("RELIANCE", "NSE");

    expect(a!.pricePaise).toBe(b!.pricePaise);
    expect(a!.pricePaise).toBe(284510); // 2845.10 - docs/ECONOMY.md's seeded baseline
  });

  it("produces a self-consistent quote shape (high >= price >= low, etc.)", async () => {
    const quote = await new MockMarketDataProvider().getQuote("TCS", "NSE");

    expect(quote!.highPaise).toBeGreaterThanOrEqual(quote!.pricePaise);
    expect(quote!.lowPaise).toBeLessThanOrEqual(quote!.pricePaise);
    expect(quote!.changePaise).toBe(quote!.pricePaise - quote!.previousClosePaise);
  });

  it("never throws for a symbol outside the baseline table - falls back to a deterministic price", async () => {
    const a = await new MockMarketDataProvider().getQuote("UNKNOWNSYMBOL", "NSE");
    const b = await new MockMarketDataProvider().getQuote("UNKNOWNSYMBOL", "NSE");

    expect(a).not.toBeNull();
    expect(a!.pricePaise).toBe(b!.pricePaise);
  });
});

describe("MockMarketDataProvider.getCandles", () => {
  it("returns the requested number of candles, oldest first", async () => {
    const candles = await new MockMarketDataProvider().getCandles("RELIANCE", "NSE", "1M");

    expect(candles).toHaveLength(22);
    expect(candles[0]!.timestamp.getTime()).toBeLessThan(candles.at(-1)!.timestamp.getTime());
  });

  it("is deterministic across calls for the same symbol/timeframe", async () => {
    const provider = new MockMarketDataProvider();
    const a = await provider.getCandles("TCS", "NSE", "1W");
    const b = await provider.getCandles("TCS", "NSE", "1W");

    expect(a.map((c) => c.closePaise)).toEqual(b.map((c) => c.closePaise));
  });

  it("every candle has high >= open/close >= low", async () => {
    const candles = await new MockMarketDataProvider().getCandles("RELIANCE", "NSE", "1D");

    for (const c of candles) {
      expect(c.highPaise).toBeGreaterThanOrEqual(c.openPaise);
      expect(c.highPaise).toBeGreaterThanOrEqual(c.closePaise);
      expect(c.lowPaise).toBeLessThanOrEqual(c.openPaise);
      expect(c.lowPaise).toBeLessThanOrEqual(c.closePaise);
    }
  });
});

// arena-contests Phase 2 fix - settlement-only, bypasses the display cache.
describe("MockMarketDataProvider.getDailyCandles", () => {
  it("returns exactly the requested count of daily bars, oldest first", async () => {
    const candles = await new MockMarketDataProvider().getDailyCandles("RELIANCE", "NSE", 10);

    expect(candles).toHaveLength(10);
    expect(candles[0]!.timestamp.getTime()).toBeLessThan(candles.at(-1)!.timestamp.getTime());
  });

  it("is deterministic across calls for the same symbol", async () => {
    const provider = new MockMarketDataProvider();
    const a = await provider.getDailyCandles("TCS", "NSE", 10);
    const b = await provider.getDailyCandles("TCS", "NSE", 10);

    expect(a.map((c) => c.closePaise)).toEqual(b.map((c) => c.closePaise));
  });
});

// TradingView-style full chart (trading-control-charts Part B).
describe("MockMarketDataProvider.getChartCandles", () => {
  it("spans the requested range at the interval's own spacing, oldest first", async () => {
    const page = await new MockMarketDataProvider().getChartCandles("RELIANCE", "NSE", {
      interval: "15m",
      range: "1D",
    });

    expect(page.candles.length).toBeGreaterThan(0);
    expect(page.candles[0]!.timestamp.getTime()).toBeLessThan(page.candles.at(-1)!.timestamp.getTime());
    expect(page.hasMore).toBe(true);
  });

  it("is deterministic across calls for the same symbol/interval/range", async () => {
    const provider = new MockMarketDataProvider();
    const a = await provider.getChartCandles("TCS", "NSE", { interval: "1h", range: "1M" });
    const b = await provider.getChartCandles("TCS", "NSE", { interval: "1h", range: "1M" });

    expect(a.candles.map((c) => c.closePaise)).toEqual(b.candles.map((c) => c.closePaise));
  });

  it("every candle has high >= open/close >= low", async () => {
    const page = await new MockMarketDataProvider().getChartCandles("RELIANCE", "NSE", { interval: "1d", range: "1Y" });

    for (const c of page.candles) {
      expect(c.highPaise).toBeGreaterThanOrEqual(c.openPaise);
      expect(c.highPaise).toBeGreaterThanOrEqual(c.closePaise);
      expect(c.lowPaise).toBeLessThanOrEqual(c.openPaise);
      expect(c.lowPaise).toBeLessThanOrEqual(c.closePaise);
    }
  });

  it("reaches hasMore: false once scrolled back past the deterministic 5-year test boundary", async () => {
    const sixYearsAgo = new Date(Date.now() - 6 * 365 * 86_400_000);

    const page = await new MockMarketDataProvider().getChartCandles("RELIANCE", "NSE", {
      interval: "1mo",
      range: "MAX",
      before: sixYearsAgo,
    });

    expect(page.hasMore).toBe(false);
  });
});
