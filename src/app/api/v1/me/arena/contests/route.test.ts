import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";

const mockRequireUser = vi.fn();
vi.mock("@/lib/auth", () => ({ requireUser: (req: Request) => mockRequireUser(req) }));

const mockRequireFullAccess = vi.fn();
vi.mock("@/server/onboarding/service", () => ({
  requireFullAccess: (user: unknown) => mockRequireFullAccess(user),
}));

const mockGetMyJoinedContests = vi.fn();
vi.mock("@/server/competitions/service", () => ({
  getMyJoinedContests: (user: unknown, opts: unknown) => mockGetMyJoinedContests(user, opts),
}));

import { GET } from "./route";

const USER = { id: "u1" };

function makeRequest(query = "") {
  return new Request(`http://localhost/api/v1/me/arena/contests${query}`);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("GET /api/v1/me/arena/contests", () => {
  it("returns 401 when not signed in", async () => {
    mockRequireUser.mockRejectedValueOnce(new AppError("UNAUTHENTICATED", "Sign-in required"));

    const res = await GET(makeRequest());

    expect(res.status).toBe(401);
  });

  it("defaults to the max page limit (20) with no query params", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);
    mockGetMyJoinedContests.mockResolvedValueOnce({ data: [], nextCursor: null });

    const res = await GET(makeRequest());

    expect(res.status).toBe(200);
    expect(mockGetMyJoinedContests).toHaveBeenCalledWith(USER, { limit: 20, cursor: null });
  });

  it("clamps a requested limit above 20 down to 20", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);
    mockGetMyJoinedContests.mockResolvedValueOnce({ data: [], nextCursor: null });

    await GET(makeRequest("?limit=500"));

    expect(mockGetMyJoinedContests).toHaveBeenCalledWith(USER, { limit: 20, cursor: null });
  });

  it("forwards the cursor and returns the page", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);
    const row = { id: "contest_1", name: { en: "Cup", hi: "Cup", hx: "Cup" } };
    mockGetMyJoinedContests.mockResolvedValueOnce({ data: [row], nextCursor: "next_cursor" });

    const res = await GET(makeRequest("?cursor=abc&limit=5"));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(mockGetMyJoinedContests).toHaveBeenCalledWith(USER, { limit: 5, cursor: "abc" });
    expect(body).toEqual({ data: [row], nextCursor: "next_cursor" });
  });
});
