import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";

const mockRequireUser = vi.fn();
vi.mock("@/lib/auth", () => ({ requireUser: (req: Request) => mockRequireUser(req) }));

const mockRequireFullAccess = vi.fn();
vi.mock("@/server/onboarding/service", () => ({
  requireFullAccess: (user: unknown) => mockRequireFullAccess(user),
}));

const mockGetInstrumentChartCandles = vi.fn();
vi.mock("@/server/market/service", () => ({
  getInstrumentChartCandles: (symbol: unknown, params: unknown) => mockGetInstrumentChartCandles(symbol, params),
}));

import { GET } from "./route";

const USER = { id: "u1" };

function makeRequest(query: string) {
  return new Request(`http://localhost/api/v1/trade/instruments/reliance/chart-candles${query}`);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("GET /api/v1/trade/instruments/{symbol}/chart-candles", () => {
  it("returns 401 when not signed in", async () => {
    mockRequireUser.mockRejectedValueOnce(new AppError("UNAUTHENTICATED", "Sign-in required"));

    const res = await GET(makeRequest("?interval=15m&range=1D"), { params: Promise.resolve({ symbol: "reliance" }) });

    expect(res.status).toBe(401);
  });

  it("passes through interval+range, upper-cased symbol, no cursor", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);
    mockGetInstrumentChartCandles.mockResolvedValueOnce({ data: { candles: [], hasMore: false }, disclaimer: "x" });

    await GET(makeRequest("?interval=15m&range=1D"), { params: Promise.resolve({ symbol: "reliance" }) });

    expect(mockGetInstrumentChartCandles).toHaveBeenCalledWith("RELIANCE", {
      interval: "15m",
      range: "1D",
      before: undefined,
    });
  });

  it("parses a `before` cursor into a Date", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);
    mockGetInstrumentChartCandles.mockResolvedValueOnce({ data: { candles: [], hasMore: false }, disclaimer: "x" });

    await GET(makeRequest("?interval=15m&range=1D&before=2026-12-14T10:00:00.000Z"), {
      params: Promise.resolve({ symbol: "reliance" }),
    });

    expect(mockGetInstrumentChartCandles).toHaveBeenCalledWith("RELIANCE", {
      interval: "15m",
      range: "1D",
      before: new Date("2026-12-14T10:00:00.000Z"),
    });
  });

  it("rejects a missing interval with VALIDATION_FAILED, never reaching the service", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);

    const res = await GET(makeRequest("?range=1D"), { params: Promise.resolve({ symbol: "reliance" }) });

    expect(res.status).toBe(400);
    expect(mockGetInstrumentChartCandles).not.toHaveBeenCalled();
  });

  it("rejects an invalid interval with VALIDATION_FAILED", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);

    const res = await GET(makeRequest("?interval=10m&range=1D"), { params: Promise.resolve({ symbol: "reliance" }) });

    expect(res.status).toBe(400);
  });

  it("rejects a missing range with VALIDATION_FAILED", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);

    const res = await GET(makeRequest("?interval=15m"), { params: Promise.resolve({ symbol: "reliance" }) });

    expect(res.status).toBe(400);
  });

  it("rejects an invalid before with VALIDATION_FAILED", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);

    const res = await GET(makeRequest("?interval=15m&range=1D&before=not-a-date"), {
      params: Promise.resolve({ symbol: "reliance" }),
    });

    expect(res.status).toBe(400);
  });

  it("surfaces a VALIDATION_FAILED thrown by the service (e.g. an unsupported interval/range combo)", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);
    mockGetInstrumentChartCandles.mockRejectedValueOnce(
      new AppError("VALIDATION_FAILED", "range 5Y isn't supported for interval 15m - allowed: 1D, 5D, 1M"),
    );

    const res = await GET(makeRequest("?interval=15m&range=5Y"), { params: Promise.resolve({ symbol: "reliance" }) });

    expect(res.status).toBe(400);
  });

  it("returns 404 for an unknown symbol", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);
    mockGetInstrumentChartCandles.mockRejectedValueOnce(new AppError("NOT_FOUND", "No instrument"));

    const res = await GET(makeRequest("?interval=15m&range=1D"), { params: Promise.resolve({ symbol: "reliance" }) });

    expect(res.status).toBe(404);
  });

  it("returns 403 when onboarding/consent/legal is incomplete", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockRejectedValueOnce(new AppError("FORBIDDEN", "Complete onboarding before using this feature"));

    const res = await GET(makeRequest("?interval=15m&range=1D"), { params: Promise.resolve({ symbol: "reliance" }) });

    expect(res.status).toBe(403);
    expect(mockGetInstrumentChartCandles).not.toHaveBeenCalled();
  });
});
