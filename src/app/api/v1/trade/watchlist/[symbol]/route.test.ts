import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";

const mockRequireUser = vi.fn();
vi.mock("@/lib/auth", () => ({ requireUser: (req: Request) => mockRequireUser(req) }));

const mockRequireFullAccess = vi.fn();
vi.mock("@/server/onboarding/service", () => ({
  requireFullAccess: (user: unknown) => mockRequireFullAccess(user),
}));

const mockRemoveFromWatchlist = vi.fn();
vi.mock("@/server/watchlist/service", () => ({
  removeFromWatchlist: (userId: unknown, symbol: unknown, meta: unknown) => mockRemoveFromWatchlist(userId, symbol, meta),
}));

const { DELETE } = await import("./route");

const USER = { id: "u1" };
const DISCLAIMER_FIELDS = { disclaimer: "d", disclaimerLocalized: { en: "d", hi: "d", hx: "d" } };

function makeRequest(symbol: string): Request {
  return new Request(`http://localhost/api/v1/trade/watchlist/${symbol}`, { method: "DELETE" });
}

function callDelete(symbol: string) {
  return DELETE(makeRequest(symbol), { params: Promise.resolve({ symbol }) });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("DELETE /api/v1/trade/watchlist/{symbol}", () => {
  it("returns 401 when not signed in", async () => {
    mockRequireUser.mockRejectedValueOnce(new AppError("UNAUTHENTICATED", "Sign-in required"));

    const res = await callDelete("RELIANCE");

    expect(res.status).toBe(401);
    expect(mockRemoveFromWatchlist).not.toHaveBeenCalled();
  });

  it("uppercases the symbol before calling the service", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);
    mockRemoveFromWatchlist.mockResolvedValueOnce({ items: [], ...DISCLAIMER_FIELDS });

    await callDelete("reliance");

    expect(mockRemoveFromWatchlist).toHaveBeenCalledWith("u1", "RELIANCE", expect.any(Object));
  });

  it("returns 200 with the updated list, never a 404, even for a symbol that was never in the watchlist", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);
    mockRemoveFromWatchlist.mockResolvedValueOnce({ items: [{ symbol: "TCS" }], ...DISCLAIMER_FIELDS });

    const res = await callDelete("NOPE");

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.items).toEqual([{ symbol: "TCS" }]);
  });

  it("returns 429 when the rate limit is exceeded", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);
    mockRemoveFromWatchlist.mockRejectedValueOnce(new AppError("RATE_LIMITED", "Too many watchlist changes - slow down and try again shortly"));

    const res = await callDelete("RELIANCE");

    expect(res.status).toBe(429);
  });
});
