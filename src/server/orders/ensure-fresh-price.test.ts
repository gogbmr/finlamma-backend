import { beforeEach, describe, expect, it, vi } from "vitest";

const mockGetRelayPrice = vi.fn();
vi.mock("@/server/trading/relay-price", () => ({
  getRelayPrice: (symbol: unknown, exchange: unknown) => mockGetRelayPrice(symbol, exchange),
}));

const mockListMarketHolidays = vi.fn();
vi.mock("@/server/trading/repo", () => ({
  listMarketHolidays: () => mockListMarketHolidays(),
}));

const mockIsMarketOpen = vi.fn();
vi.mock("@/server/market/hours", () => ({
  isMarketOpen: (now: unknown, holidays: unknown) => mockIsMarketOpen(now, holidays),
}));

const mockGetQuote = vi.fn();
vi.mock("@/server/market/provider", () => ({
  getMarketDataProvider: () => ({ getQuote: mockGetQuote }),
}));

const mockCheckRateLimit = vi.fn();
const mockSetRedisJsonValue = vi.fn();
vi.mock("@/lib/redis", () => ({
  checkRateLimit: (id: unknown, config: unknown, failOpen: unknown) => mockCheckRateLimit(id, config, failOpen),
  setRedisJsonValue: (key: unknown, value: unknown, ttl: unknown) => mockSetRedisJsonValue(key, value, ttl),
}));

// Only PRICE_STALE_MS is pulled from "./repo" - mocked rather than letting
// the real file load (it imports @/db/client at module scope, which throws
// outside a real DATABASE_URL, same reasoning as every other repo.ts mock
// in this domain's test files).
vi.mock("./repo", () => ({ PRICE_STALE_MS: 60_000 }));

const { ensureFreshRelayPrice } = await import("./ensure-fresh-price");

beforeEach(() => {
  vi.clearAllMocks();
  mockListMarketHolidays.mockResolvedValue([]);
  mockIsMarketOpen.mockReturnValue(true);
  mockCheckRateLimit.mockResolvedValue({ allowed: true, configured: true });
});

describe("ensureFreshRelayPrice", () => {
  it("does nothing when the symbol already has a fresh relay price", async () => {
    const now = new Date("2026-12-15T10:00:00.000Z");
    mockGetRelayPrice.mockResolvedValueOnce({ pricePaise: 100, ts: now.getTime() - 5_000 });

    await ensureFreshRelayPrice("RELIANCE", "NSE", now);

    expect(mockGetQuote).not.toHaveBeenCalled();
    expect(mockSetRedisJsonValue).not.toHaveBeenCalled();
  });

  it("fetches and writes a fresh price when the key is missing", async () => {
    const now = new Date("2026-12-15T10:00:00.000Z");
    mockGetRelayPrice.mockResolvedValueOnce(null);
    mockGetQuote.mockResolvedValueOnce({ pricePaise: 284510, asOf: now });

    await ensureFreshRelayPrice("RELIANCE", "NSE", now);

    expect(mockGetQuote).toHaveBeenCalledWith("RELIANCE", "NSE");
    expect(mockSetRedisJsonValue).toHaveBeenCalledWith(
      "px:RELIANCE:NSE",
      { pricePaise: 284510, ts: now.getTime() },
      120,
    );
  });

  it("fetches a fresh price when the existing one is older than 60s", async () => {
    const now = new Date("2026-12-15T10:00:00.000Z");
    mockGetRelayPrice.mockResolvedValueOnce({ pricePaise: 100, ts: now.getTime() - 61_000 });
    mockGetQuote.mockResolvedValueOnce({ pricePaise: 200, asOf: now });

    await ensureFreshRelayPrice("RELIANCE", "NSE", now);

    expect(mockGetQuote).toHaveBeenCalled();
    expect(mockSetRedisJsonValue).toHaveBeenCalled();
  });

  it("never fetches when the market is closed, even with no existing price", async () => {
    const now = new Date("2026-12-15T20:00:00.000Z");
    mockGetRelayPrice.mockResolvedValueOnce(null);
    mockIsMarketOpen.mockReturnValueOnce(false);

    await ensureFreshRelayPrice("RELIANCE", "NSE", now);

    expect(mockGetQuote).not.toHaveBeenCalled();
    expect(mockSetRedisJsonValue).not.toHaveBeenCalled();
  });

  it("skips the fetch (never throws) when the on-demand rate limit is exceeded", async () => {
    const now = new Date("2026-12-15T10:00:00.000Z");
    mockGetRelayPrice.mockResolvedValueOnce(null);
    mockCheckRateLimit.mockResolvedValueOnce({ allowed: false, configured: true });

    await ensureFreshRelayPrice("RELIANCE", "NSE", now);

    expect(mockGetQuote).not.toHaveBeenCalled();
    expect(mockSetRedisJsonValue).not.toHaveBeenCalled();
  });

  it("never writes a price when the vendor returns null", async () => {
    const now = new Date("2026-12-15T10:00:00.000Z");
    mockGetRelayPrice.mockResolvedValueOnce(null);
    mockGetQuote.mockResolvedValueOnce(null);

    await ensureFreshRelayPrice("RELIANCE", "NSE", now);

    expect(mockSetRedisJsonValue).not.toHaveBeenCalled();
  });

  it("never throws when the vendor call itself throws", async () => {
    const now = new Date("2026-12-15T10:00:00.000Z");
    mockGetRelayPrice.mockResolvedValueOnce(null);
    mockGetQuote.mockRejectedValueOnce(new Error("vendor down"));

    await expect(ensureFreshRelayPrice("RELIANCE", "NSE", now)).resolves.toBeUndefined();
    expect(mockSetRedisJsonValue).not.toHaveBeenCalled();
  });

  it("coalesces two concurrent calls for the same symbol into one fetch", async () => {
    const now = new Date("2026-12-15T10:00:00.000Z");
    mockGetRelayPrice.mockResolvedValue(null);
    let resolveQuote!: (value: unknown) => void;
    mockGetQuote.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveQuote = resolve;
      }),
    );

    const first = ensureFreshRelayPrice("RELIANCE", "NSE", now);
    const second = ensureFreshRelayPrice("RELIANCE", "NSE", now);

    resolveQuote({ pricePaise: 100, asOf: now });
    await Promise.all([first, second]);

    expect(mockGetQuote).toHaveBeenCalledTimes(1);
  });
});
