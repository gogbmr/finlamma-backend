import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";

const mockRequireUser = vi.fn();
vi.mock("@/lib/auth", () => ({ requireUser: (req: Request) => mockRequireUser(req) }));

const mockRequireFullAccess = vi.fn();
vi.mock("@/server/onboarding/service", () => ({
  requireFullAccess: (user: unknown) => mockRequireFullAccess(user),
}));

const mockGetMyWatchlist = vi.fn();
const mockAddToWatchlist = vi.fn();
vi.mock("@/server/watchlist/service", () => ({
  getMyWatchlist: (userId: unknown) => mockGetMyWatchlist(userId),
  addToWatchlist: (userId: unknown, symbol: unknown, meta: unknown) => mockAddToWatchlist(userId, symbol, meta),
}));

const { GET, POST } = await import("./route");

const USER = { id: "u1" };
const DISCLAIMER_FIELDS = { disclaimer: "d", disclaimerLocalized: { en: "d", hi: "d", hx: "d" } };

function makeGetRequest(): Request {
  return new Request("http://localhost/api/v1/trade/watchlist");
}

function makePostRequest(body: unknown): Request {
  return new Request("http://localhost/api/v1/trade/watchlist", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("GET /api/v1/trade/watchlist", () => {
  it("returns 401 when not signed in", async () => {
    mockRequireUser.mockRejectedValueOnce(new AppError("UNAUTHENTICATED", "Sign-in required"));

    const res = await GET(makeGetRequest());

    expect(res.status).toBe(401);
    expect(mockGetMyWatchlist).not.toHaveBeenCalled();
  });

  it("returns the caller's own watchlist with the disclaimer", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);
    mockGetMyWatchlist.mockResolvedValueOnce({ data: [{ symbol: "RELIANCE" }], ...DISCLAIMER_FIELDS });

    const res = await GET(makeGetRequest());

    expect(res.status).toBe(200);
    expect(mockGetMyWatchlist).toHaveBeenCalledWith("u1");
    const body = await res.json();
    expect(body.data).toEqual([{ symbol: "RELIANCE" }]);
    expect(typeof body.disclaimer).toBe("string");
  });
});

describe("POST /api/v1/trade/watchlist", () => {
  it("returns 401 when not signed in", async () => {
    mockRequireUser.mockRejectedValueOnce(new AppError("UNAUTHENTICATED", "Sign-in required"));

    const res = await POST(makePostRequest({ symbol: "RELIANCE" }));

    expect(res.status).toBe(401);
    expect(mockAddToWatchlist).not.toHaveBeenCalled();
  });

  it("returns 400 for a missing symbol", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);

    const res = await POST(makePostRequest({}));

    expect(res.status).toBe(400);
    expect(mockAddToWatchlist).not.toHaveBeenCalled();
  });

  it("uppercases the symbol before calling the service", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);
    mockAddToWatchlist.mockResolvedValueOnce({ items: [], alreadyPresent: false, ...DISCLAIMER_FIELDS });

    await POST(makePostRequest({ symbol: "reliance" }));

    expect(mockAddToWatchlist).toHaveBeenCalledWith("u1", "RELIANCE", expect.any(Object));
  });

  it("returns 404 when the service reports no active instrument", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);
    mockAddToWatchlist.mockRejectedValueOnce(new AppError("NOT_FOUND", "No instrument with this symbol"));

    const res = await POST(makePostRequest({ symbol: "NOPE" }));

    expect(res.status).toBe(404);
  });

  it("returns 409 WATCHLIST_LIMIT_REACHED when the cap is hit", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);
    mockAddToWatchlist.mockRejectedValueOnce(new AppError("WATCHLIST_LIMIT_REACHED", "You can only watch up to 20 instruments - remove one first"));

    const res = await POST(makePostRequest({ symbol: "RELIANCE" }));

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error.code).toBe("WATCHLIST_LIMIT_REACHED");
  });

  it("returns the updated list with alreadyPresent on success", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);
    mockAddToWatchlist.mockResolvedValueOnce({ items: [{ symbol: "RELIANCE" }], alreadyPresent: true, ...DISCLAIMER_FIELDS });

    const res = await POST(makePostRequest({ symbol: "RELIANCE" }));

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.items).toEqual([{ symbol: "RELIANCE" }]);
    expect(body.data.alreadyPresent).toBe(true);
  });
});
