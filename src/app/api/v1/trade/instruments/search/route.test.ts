import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";

const mockRequireUser = vi.fn();
vi.mock("@/lib/auth", () => ({ requireUser: (req: Request) => mockRequireUser(req) }));

const mockRequireFullAccess = vi.fn();
vi.mock("@/server/onboarding/service", () => ({
  requireFullAccess: (user: unknown) => mockRequireFullAccess(user),
}));

const mockSearchPublicInstruments = vi.fn();
vi.mock("@/server/market/service", () => ({
  searchPublicInstruments: (query: unknown, opts: unknown) => mockSearchPublicInstruments(query, opts),
}));

import { GET } from "./route";

const USER = { id: "u1" };

function makeRequest(query: string) {
  return new Request(`http://localhost/api/v1/trade/instruments/search${query}`);
}

beforeEach(() => {
  vi.clearAllMocks();
  mockRequireUser.mockResolvedValue(USER);
  mockRequireFullAccess.mockResolvedValue(undefined);
});

describe("GET /api/v1/trade/instruments/search", () => {
  it("returns 401 when not signed in", async () => {
    mockRequireUser.mockReset();
    mockRequireUser.mockRejectedValueOnce(new AppError("UNAUTHENTICATED", "Sign-in required"));

    const res = await GET(makeRequest("?q=RELI"));

    expect(res.status).toBe(401);
    expect(mockSearchPublicInstruments).not.toHaveBeenCalled();
  });

  it("returns 403 when onboarding/full access is incomplete", async () => {
    mockRequireFullAccess.mockRejectedValueOnce(new AppError("FORBIDDEN", "nope"));

    const res = await GET(makeRequest("?q=RELI"));

    expect(res.status).toBe(403);
  });

  it("returns 400 for a query shorter than 2 characters", async () => {
    const res = await GET(makeRequest("?q=R"));

    expect(res.status).toBe(400);
    expect(mockSearchPublicInstruments).not.toHaveBeenCalled();
  });

  it("returns 400 for a missing q param", async () => {
    const res = await GET(makeRequest(""));

    expect(res.status).toBe(400);
  });

  it("passes q, a clamped limit and the cursor straight through", async () => {
    mockSearchPublicInstruments.mockResolvedValueOnce({
      data: [],
      nextCursor: null,
      disclaimer: "d",
      disclaimerLocalized: { en: "d", hi: "d", hx: "d" },
    });

    await GET(makeRequest("?q=RELI&limit=500&cursor=abc"));

    // MAX_INSTRUMENT_SEARCH_LIMIT (20) wins even though limit=500 was passed -
    // this endpoint's page size never grows as large as the generic
    // MAX_PAGE_LIMIT (100) parseLimit alone would allow.
    expect(mockSearchPublicInstruments).toHaveBeenCalledWith("RELI", { limit: 20, cursor: "abc" });
  });

  it("returns data, nextCursor and the disclaimer fields together", async () => {
    mockSearchPublicInstruments.mockResolvedValueOnce({
      data: [{ symbol: "RELIANCE", quote: null }],
      nextCursor: "next-page-token",
      disclaimer: "test disclaimer",
      disclaimerLocalized: { en: "test disclaimer", hi: "x", hx: "x" },
    });

    const res = await GET(makeRequest("?q=RELI"));

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data[0].symbol).toBe("RELIANCE");
    expect(body.nextCursor).toBe("next-page-token");
    expect(body.disclaimer).toBe("test disclaimer");
    expect(body.disclaimerLocalized.en).toBe("test disclaimer");
  });
});
