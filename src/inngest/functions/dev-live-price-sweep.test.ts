import { beforeEach, describe, expect, it, vi } from "vitest";

const mockListHotInstruments = vi.fn();
vi.mock("@/server/trading/repo", () => ({
  listHotInstruments: () => mockListHotInstruments(),
  listMarketHolidays: vi.fn(),
}));

const mockGetQuote = vi.fn();
vi.mock("@/server/market/provider", () => ({
  getMarketDataProvider: () => ({ getQuote: mockGetQuote }),
  getMarketDataProviderKind: vi.fn(),
}));

const mockSetRedisJsonValue = vi.fn();
vi.mock("@/lib/redis", () => ({
  setRedisJsonValue: (key: string, value: unknown, ttl: number) => mockSetRedisJsonValue(key, value, ttl),
}));

vi.mock("@/server/market/dev-live-status", () => ({ recordDevLiveProviderFetch: vi.fn() }));

// Module-load-time inngest.createFunction() call pulls in @/lib/env's real
// validation otherwise (this test only exercises fetchAndWriteOneTick, not
// the wrapped job itself).
vi.mock("@/lib/inngest", () => ({ inngest: { createFunction: () => ({}) } }));

const { fetchAndWriteOneTick } = await import("./dev-live-price-sweep");

beforeEach(() => {
  mockListHotInstruments.mockReset();
  mockGetQuote.mockReset();
  mockSetRedisJsonValue.mockReset();
});

describe("fetchAndWriteOneTick", () => {
  it("writes px:<SYMBOL>:NSE with the quote's price/asOf, EX 120 (D40's TTL), for every instrument with a quote", async () => {
    mockListHotInstruments.mockResolvedValue([{ symbol: "RELIANCE", exchange: "NSE" }]);
    const asOf = new Date("2026-12-13T09:20:00.000Z");
    mockGetQuote.mockResolvedValue({ pricePaise: 284510, asOf });

    const result = await fetchAndWriteOneTick();

    expect(mockSetRedisJsonValue).toHaveBeenCalledWith("px:RELIANCE:NSE", { pricePaise: 284510, ts: asOf.getTime() }, 120);
    expect(result).toEqual({ written: 1, failed: 0 });
  });

  it("skips writing (not a 0 price) when the provider returns null for an instrument", async () => {
    mockListHotInstruments.mockResolvedValue([{ symbol: "NOPE", exchange: "NSE" }]);
    mockGetQuote.mockResolvedValue(null);

    const result = await fetchAndWriteOneTick();

    expect(mockSetRedisJsonValue).not.toHaveBeenCalled();
    expect(result).toEqual({ written: 0, failed: 1 });
  });

  it("counts a thrown fetch as failed, never blocking the rest of the batch", async () => {
    mockListHotInstruments.mockResolvedValue([
      { symbol: "A", exchange: "NSE" },
      { symbol: "B", exchange: "NSE" },
    ]);
    mockGetQuote.mockImplementation((symbol: string) => (symbol === "A" ? Promise.reject(new Error("boom")) : Promise.resolve({ pricePaise: 100, asOf: new Date() })));

    const result = await fetchAndWriteOneTick();

    expect(result).toEqual({ written: 1, failed: 1 });
  });

  it("reports written: 0, failed: 0 for an empty instrument list", async () => {
    mockListHotInstruments.mockResolvedValue([]);

    const result = await fetchAndWriteOneTick();

    expect(result).toEqual({ written: 0, failed: 0 });
  });
});
