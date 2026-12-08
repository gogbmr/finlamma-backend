import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ env: { MARKET_SERVICE_URL: undefined, MARKET_SERVICE_SECRET: undefined } }));

const { env } = await import("@/lib/env");
const { getMarketServiceClosingPrice } = await import("./market-service-client");

const originalFetch = global.fetch;

beforeEach(() => {
  global.fetch = vi.fn();
  (env as { MARKET_SERVICE_URL?: string }).MARKET_SERVICE_URL = undefined;
  (env as { MARKET_SERVICE_SECRET?: string }).MARKET_SERVICE_SECRET = undefined;
});

afterEach(() => {
  global.fetch = originalFetch;
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe("getMarketServiceClosingPrice", () => {
  it("returns null without calling fetch when MARKET_SERVICE_URL is unset", async () => {
    const result = await getMarketServiceClosingPrice("RELIANCE", "NSE", "2026-11-30");
    expect(result).toBeNull();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("returns the parsed closing price on a valid 200 response, with the secret header when set", async () => {
    (env as { MARKET_SERVICE_URL?: string }).MARKET_SERVICE_URL = "https://market.finlamma.com";
    (env as { MARKET_SERVICE_SECRET?: string }).MARKET_SERVICE_SECRET = "shh";
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        symbol: "RELIANCE",
        exchange: "NSE",
        requestedDate: "2026-11-30",
        tradingDate: "2026-11-28",
        closePaise: 284_510,
        source: "nse_close",
      }),
    });

    const result = await getMarketServiceClosingPrice("RELIANCE", "NSE", "2026-11-30");

    expect(result).toEqual({ closePaise: 284_510, tradingDate: "2026-11-28" });
    const [url, init] = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(String(url)).toContain("/v1/close");
    expect(String(url)).toContain("symbol=RELIANCE");
    expect((init as RequestInit).headers).toEqual({ "X-Market-Service-Secret": "shh" });
  });

  it("times out after 3s and returns null (falls through to Twelve Data) without throwing", async () => {
    vi.useFakeTimers();
    (env as { MARKET_SERVICE_URL?: string }).MARKET_SERVICE_URL = "https://market.finlamma.com";
    (global.fetch as ReturnType<typeof vi.fn>).mockImplementation(
      (_url: unknown, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
        }),
    );

    const resultPromise = getMarketServiceClosingPrice("RELIANCE", "NSE", "2026-11-30");
    await vi.advanceTimersByTimeAsync(3000);

    expect(await resultPromise).toBeNull();
  });

  it("returns null on a non-200 response", async () => {
    (env as { MARKET_SERVICE_URL?: string }).MARKET_SERVICE_URL = "https://market.finlamma.com";
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ ok: false, json: async () => ({}) });

    expect(await getMarketServiceClosingPrice("RELIANCE", "NSE", "2026-11-30")).toBeNull();
  });

  it("returns null when the response fails schema validation", async () => {
    (env as { MARKET_SERVICE_URL?: string }).MARKET_SERVICE_URL = "https://market.finlamma.com";
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ ok: true, json: async () => ({ closePaise: "not a number" }) });

    expect(await getMarketServiceClosingPrice("RELIANCE", "NSE", "2026-11-30")).toBeNull();
  });

  it("returns null on a network error", async () => {
    (env as { MARKET_SERVICE_URL?: string }).MARKET_SERVICE_URL = "https://market.finlamma.com";
    (global.fetch as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("network down"));

    expect(await getMarketServiceClosingPrice("RELIANCE", "NSE", "2026-11-30")).toBeNull();
  });
});
