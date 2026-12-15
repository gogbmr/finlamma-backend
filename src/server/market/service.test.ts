import { beforeEach, describe, expect, it, vi } from "vitest";

const mockGetInstrumentBySymbol = vi.fn();
const mockListFeaturedActiveInstruments = vi.fn();
const mockListMarketHolidays = vi.fn();
const mockGetOrCreateMarketControls = vi.fn();
const mockSearchInstrumentsPage = vi.fn();
vi.mock("@/server/trading/repo", () => ({
  getInstrumentBySymbol: (symbol: unknown) => mockGetInstrumentBySymbol(symbol),
  listFeaturedActiveInstruments: () => mockListFeaturedActiveInstruments(),
  listMarketHolidays: () => mockListMarketHolidays(),
  getOrCreateMarketControls: () => mockGetOrCreateMarketControls(),
  searchInstrumentsPage: (query: unknown, opts: unknown) => mockSearchInstrumentsPage(query, opts),
}));

const mockGetTradingAccessStatus = vi.fn();
vi.mock("@/server/worlds/service", () => ({
  getTradingAccessStatus: (userId: unknown) => mockGetTradingAccessStatus(userId),
}));

const mockGetCachedQuote = vi.fn();
const mockGetCachedCandles = vi.fn();
const mockGetCachedChartCandles = vi.fn();
vi.mock("./cache", () => ({
  getCachedQuote: (symbol: unknown, exchange: unknown) => mockGetCachedQuote(symbol, exchange),
  getCachedCandles: (symbol: unknown, exchange: unknown, tf: unknown) =>
    mockGetCachedCandles(symbol, exchange, tf),
  getCachedChartCandles: (symbol: unknown, exchange: unknown, params: unknown) =>
    mockGetCachedChartCandles(symbol, exchange, params),
}));

const mockIsMarketOpen = vi.fn();
vi.mock("./hours", () => ({
  isMarketOpen: (now: unknown, holidays: unknown) => mockIsMarketOpen(now, holidays),
}));

const {
  computeRecommendedPollIntervalMs,
  getIndexQuotes,
  getInstrumentCandles,
  getInstrumentChartCandles,
  getMarketStatus,
  getPublicInstrumentBySymbol,
  listPublicInstruments,
  searchPublicInstruments,
} = await import("./service");

beforeEach(() => {
  vi.clearAllMocks();
  mockGetCachedCandles.mockResolvedValue([]);
});

function instrumentRow(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "inst_1",
    symbol: "RELIANCE",
    exchange: "NSE",
    name: "Reliance Industries Ltd",
    sector: "Oil & Gas",
    about: { en: "a", hi: "a", hx: "a" },
    tip: { en: "t", hi: "t", hx: "t" },
    tags: ["Large cap"],
    mcap: null,
    pe: null,
    lotSize: 1,
    active: true,
    halted: false,
    ...overrides,
  };
}

function quote(overrides: Partial<Record<string, unknown>> = {}) {
  return {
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
    asOf: new Date("2026-09-25T10:00:00.000Z"),
    ...overrides,
  };
}

describe("listPublicInstruments", () => {
  it("merges each active instrument with its own live quote", async () => {
    mockListFeaturedActiveInstruments.mockResolvedValueOnce([instrumentRow()]);
    mockGetCachedQuote.mockResolvedValueOnce(quote());

    const result = await listPublicInstruments();

    expect(result.data).toHaveLength(1);
    expect(result.data[0]).toMatchObject({ symbol: "RELIANCE", quote: { pricePaise: 284510 } });
    expect(result.disclaimer).toMatch(/investment advice/i);
    expect(result.disclaimerLocalized).toMatchObject({ en: result.disclaimer });
    expect(result.disclaimerLocalized.hi).toBeTruthy();
    expect(result.disclaimerLocalized.hx).toBeTruthy();
  });

  it("never lets one symbol's failed quote fetch break the whole list", async () => {
    mockListFeaturedActiveInstruments.mockResolvedValueOnce([
      instrumentRow({ symbol: "RELIANCE" }),
      instrumentRow({ symbol: "TCS", id: "inst_2" }),
    ]);
    mockGetCachedQuote.mockResolvedValueOnce(quote());
    mockGetCachedQuote.mockRejectedValueOnce(new Error("vendor down"));

    const result = await listPublicInstruments();

    expect(result.data).toHaveLength(2);
    expect(result.data[0]!.quote).not.toBeNull();
    expect(result.data[1]!.quote).toBeNull();
  });

  it("shows quote: null (never a synthetic price) when the vendor has no data", async () => {
    mockListFeaturedActiveInstruments.mockResolvedValueOnce([instrumentRow()]);
    mockGetCachedQuote.mockResolvedValueOnce(null);

    const result = await listPublicInstruments();

    expect(result.data[0]!.quote).toBeNull();
  });

  it("includes a 1D-candle sparkline per instrument (app ask A4)", async () => {
    mockListFeaturedActiveInstruments.mockResolvedValueOnce([instrumentRow()]);
    mockGetCachedQuote.mockResolvedValueOnce(quote());
    mockGetCachedCandles.mockResolvedValueOnce([
      { timestamp: new Date(), openPaise: 100, highPaise: 110, lowPaise: 90, closePaise: 283000, volume: 1 },
      { timestamp: new Date(), openPaise: 100, highPaise: 110, lowPaise: 90, closePaise: 284510, volume: 1 },
    ]);

    const result = await listPublicInstruments();

    expect(result.data[0]!.sparkline).toEqual([283000, 284510]);
    expect(mockGetCachedCandles).toHaveBeenCalledWith("RELIANCE", "NSE", "1D");
  });

  it("gives an empty sparkline (never throwing) when the candle fetch fails", async () => {
    mockListFeaturedActiveInstruments.mockResolvedValueOnce([instrumentRow()]);
    mockGetCachedQuote.mockResolvedValueOnce(quote());
    mockGetCachedCandles.mockRejectedValueOnce(new Error("vendor down"));

    const result = await listPublicInstruments();

    expect(result.data[0]!.sparkline).toEqual([]);
  });
});

describe("searchPublicInstruments", () => {
  it("quote-enriches only the matched page's rows and encodes nextCursor", async () => {
    mockSearchInstrumentsPage.mockResolvedValueOnce({
      data: [instrumentRow({ symbol: "RELIANCE" })],
      nextCursor: { rank: 0, symbol: "RELIANCE" },
    });
    mockGetCachedQuote.mockResolvedValueOnce(quote());

    const result = await searchPublicInstruments("RELI", { limit: 20, cursor: null });

    expect(mockSearchInstrumentsPage).toHaveBeenCalledWith("RELI", { limit: 20, cursor: null });
    expect(result.data).toHaveLength(1);
    expect(result.data[0]).toMatchObject({ symbol: "RELIANCE", quote: { pricePaise: 284510 } });
    expect(typeof result.nextCursor).toBe("string");
    expect(result.disclaimer).toMatch(/investment advice/i);
  });

  it("returns a null nextCursor (never a string) when there's no next page", async () => {
    mockSearchInstrumentsPage.mockResolvedValueOnce({ data: [], nextCursor: null });

    const result = await searchPublicInstruments("ZZZNOPE", { limit: 20, cursor: null });

    expect(result.data).toEqual([]);
    expect(result.nextCursor).toBeNull();
  });

  it("decodes an incoming cursor string before passing it to the repo", async () => {
    mockSearchInstrumentsPage.mockResolvedValueOnce({ data: [], nextCursor: null });
    const cursor = Buffer.from(JSON.stringify({ rank: 1, symbol: "TCS" })).toString("base64url");

    await searchPublicInstruments("TCS", { limit: 20, cursor });

    expect(mockSearchInstrumentsPage).toHaveBeenCalledWith("TCS", {
      limit: 20,
      cursor: { rank: 1, symbol: "TCS" },
    });
  });
});

describe("getPublicInstrumentBySymbol", () => {
  it("throws NOT_FOUND for an unknown symbol", async () => {
    mockGetInstrumentBySymbol.mockResolvedValueOnce(null);

    await expect(getPublicInstrumentBySymbol("NOPE")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("throws NOT_FOUND for an inactive instrument", async () => {
    mockGetInstrumentBySymbol.mockResolvedValueOnce(instrumentRow({ active: false }));

    await expect(getPublicInstrumentBySymbol("RELIANCE")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("returns the instrument detail with about/tip and a live quote", async () => {
    mockGetInstrumentBySymbol.mockResolvedValueOnce(instrumentRow());
    mockGetCachedQuote.mockResolvedValueOnce(quote());

    const result = await getPublicInstrumentBySymbol("RELIANCE");

    expect(result.data.about).toEqual({ en: "a", hi: "a", hx: "a" });
    expect(result.data.quote?.pricePaise).toBe(284510);
    expect(result.disclaimer).toMatch(/investment advice/i);
    expect(result.disclaimerLocalized).toMatchObject({ en: result.disclaimer });
  });
});

describe("getInstrumentCandles", () => {
  it("throws NOT_FOUND for an unknown symbol", async () => {
    mockGetInstrumentBySymbol.mockResolvedValueOnce(null);

    await expect(getInstrumentCandles("NOPE", "1M")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("returns candles for an active instrument", async () => {
    mockGetInstrumentBySymbol.mockResolvedValueOnce(instrumentRow());
    mockGetCachedCandles.mockResolvedValueOnce([
      {
        timestamp: new Date("2026-09-01T00:00:00.000Z"),
        openPaise: 1,
        highPaise: 2,
        lowPaise: 1,
        closePaise: 2,
        volume: 10,
      },
    ]);

    const result = await getInstrumentCandles("RELIANCE", "1M");

    expect(mockGetCachedCandles).toHaveBeenCalledWith("RELIANCE", "NSE", "1M");
    expect(result.data[0]).toMatchObject({ openPaise: 1, closePaise: 2 });
  });
});

describe("getInstrumentChartCandles", () => {
  it("throws NOT_FOUND for an unknown symbol, without reaching the cache", async () => {
    mockGetInstrumentBySymbol.mockResolvedValueOnce(null);

    await expect(getInstrumentChartCandles("NOPE", { interval: "15m", range: "1D" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(mockGetCachedChartCandles).not.toHaveBeenCalled();
  });

  it("throws VALIDATION_FAILED for a range not allowed for the interval, without reaching the cache", async () => {
    mockGetInstrumentBySymbol.mockResolvedValueOnce(instrumentRow());

    await expect(getInstrumentChartCandles("RELIANCE", { interval: "15m", range: "5Y" })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    expect(mockGetCachedChartCandles).not.toHaveBeenCalled();
  });

  it("returns candles + hasMore for an active instrument", async () => {
    mockGetInstrumentBySymbol.mockResolvedValueOnce(instrumentRow());
    mockGetCachedChartCandles.mockResolvedValueOnce({
      candles: [
        {
          timestamp: new Date("2026-09-01T00:00:00.000Z"),
          openPaise: 1,
          highPaise: 2,
          lowPaise: 1,
          closePaise: 2,
          volume: 10,
        },
      ],
      hasMore: true,
    });

    const result = await getInstrumentChartCandles("RELIANCE", { interval: "15m", range: "1D" });

    expect(mockGetCachedChartCandles).toHaveBeenCalledWith("RELIANCE", "NSE", { interval: "15m", range: "1D" });
    expect(result.data.candles[0]).toMatchObject({ openPaise: 1, closePaise: 2 });
    expect(result.data.hasMore).toBe(true);
    expect(result.disclaimer).toMatch(/investment advice/i);
  });

  it("throws NOT_FOUND for an inactive instrument", async () => {
    mockGetInstrumentBySymbol.mockResolvedValueOnce(instrumentRow({ active: false }));

    await expect(getInstrumentChartCandles("RELIANCE", { interval: "1d", range: "1Y" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});

describe("getMarketStatus", () => {
  it("combines market hours, feed controls and this learner's effective trading access status", async () => {
    mockListMarketHolidays.mockResolvedValueOnce([{ date: "2026-10-02", name: "Gandhi Jayanti" }]);
    mockGetOrCreateMarketControls.mockResolvedValueOnce({
      id: "singleton",
      feedMode: "live",
      globalHalt: false,
    });
    mockGetTradingAccessStatus.mockResolvedValueOnce({ unlocked: false, reason: "locked_by_progress", worldsToGo: 2 });
    mockIsMarketOpen.mockReturnValueOnce(true);

    const result = await getMarketStatus("user_1");

    expect(result).toEqual({
      marketOpen: true,
      feedMode: "live",
      globalHalt: false,
      tradingUnlocked: false,
      tradingLockReason: "locked_by_progress",
      worldsToGo: 2,
      recommendedPollIntervalMs: 5000,
    });
    expect(mockIsMarketOpen).toHaveBeenCalledWith(expect.any(Date), new Set(["2026-10-02"]));
    expect(mockGetTradingAccessStatus).toHaveBeenCalledWith("user_1");
  });

  // trading-control-charts: the exact bug this fixes - a force_enabled
  // user must see tradingUnlocked: true HERE too, not just at the write
  // paths, since both now derive from the same getTradingAccessStatus call.
  it("reports unlocked with reason 'disabled_by_admin' for a force_disabled user, regardless of world progress", async () => {
    mockListMarketHolidays.mockResolvedValueOnce([]);
    mockGetOrCreateMarketControls.mockResolvedValueOnce({ id: "singleton", feedMode: "live", globalHalt: false });
    mockGetTradingAccessStatus.mockResolvedValueOnce({ unlocked: false, reason: "disabled_by_admin", worldsToGo: 0 });
    mockIsMarketOpen.mockReturnValueOnce(true);

    const result = await getMarketStatus("user_1");

    expect(result.tradingUnlocked).toBe(false);
    expect(result.tradingLockReason).toBe("disabled_by_admin");
  });

  it("reflects an Ops console global halt", async () => {
    mockListMarketHolidays.mockResolvedValueOnce([]);
    mockGetOrCreateMarketControls.mockResolvedValueOnce({
      id: "singleton",
      feedMode: "paused",
      globalHalt: true,
    });
    mockGetTradingAccessStatus.mockResolvedValueOnce({ unlocked: true, reason: "unlocked", worldsToGo: 0 });
    mockIsMarketOpen.mockReturnValueOnce(true);

    const result = await getMarketStatus("user_1");

    expect(result.feedMode).toBe("paused");
    expect(result.globalHalt).toBe(true);
    expect(result.recommendedPollIntervalMs).toBe(60_000);
  });
});

describe("computeRecommendedPollIntervalMs", () => {
  it("polls fast when the market is open and the feed is live", () => {
    expect(computeRecommendedPollIntervalMs(true, "live")).toBe(5_000);
  });

  it("polls slower when open but delayed - already lagged, no benefit polling at live speed", () => {
    expect(computeRecommendedPollIntervalMs(true, "delayed_15m")).toBe(15_000);
  });

  it("polls slowly when the feed is paused, even if the market is open", () => {
    expect(computeRecommendedPollIntervalMs(true, "paused")).toBe(60_000);
  });

  it("polls slowly when the market is closed, regardless of feed mode", () => {
    expect(computeRecommendedPollIntervalMs(false, "live")).toBe(60_000);
  });
});

describe("getIndexQuotes", () => {
  it("returns the fixed NIFTY 50 / BANK NIFTY / SENSEX strip with quotes merged in", async () => {
    mockGetCachedQuote.mockImplementation((symbol: string) =>
      Promise.resolve(quote({ symbol, pricePaise: 2450035, changePaise: 12500, changePercent: 0.51 })),
    );

    const result = await getIndexQuotes();

    expect(result.data.indices).toEqual([
      { symbol: "NIFTY50", name: "NIFTY 50", valuePaise: 2450035, changePaise: 12500, changePercent: 0.51, asOf: "2026-09-25T10:00:00.000Z" },
      { symbol: "NIFTYBANK", name: "BANK NIFTY", valuePaise: 2450035, changePaise: 12500, changePercent: 0.51, asOf: "2026-09-25T10:00:00.000Z" },
      { symbol: "SENSEX", name: "SENSEX", valuePaise: 2450035, changePaise: 12500, changePercent: 0.51, asOf: "2026-09-25T10:00:00.000Z" },
    ]);
    expect(result.disclaimer).toBeTruthy();
  });

  it("omits an index the vendor has no data for right now, rather than returning a synthetic value", async () => {
    mockGetCachedQuote.mockImplementation((symbol: string) =>
      Promise.resolve(symbol === "SENSEX" ? null : quote({ symbol })),
    );

    const result = await getIndexQuotes();

    expect(result.data.indices.map((i) => i.symbol)).toEqual(["NIFTY50", "NIFTYBANK"]);
  });

  it("returns an empty list, never throwing, when every index quote is unavailable", async () => {
    mockGetCachedQuote.mockResolvedValue(null);

    const result = await getIndexQuotes();

    expect(result.data.indices).toEqual([]);
  });
});
