import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";

const mockRequireUser = vi.fn();
vi.mock("@/lib/auth", () => ({ requireUser: (req: Request) => mockRequireUser(req) }));

const mockRequireFullAccess = vi.fn();
vi.mock("@/server/onboarding/service", () => ({
  requireFullAccess: (user: unknown) => mockRequireFullAccess(user),
}));

const mockGetContestsList = vi.fn();
vi.mock("@/server/competitions/service", () => ({
  getContestsList: (user: unknown, statusFilter: unknown, now?: unknown) => mockGetContestsList(user, statusFilter, now),
}));

import { GET } from "./route";

const USER = { id: "u1" };

function makeRequest(query = "") {
  return new Request(`http://localhost/api/v1/arena/competitions${query}`);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("GET /api/v1/arena/competitions", () => {
  it("returns 401 when not signed in", async () => {
    mockRequireUser.mockRejectedValueOnce(new AppError("UNAUTHENTICATED", "Sign-in required"));

    const res = await GET(makeRequest());

    expect(res.status).toBe(401);
    expect(mockGetContestsList).not.toHaveBeenCalled();
  });

  it("returns 400 for an invalid status query parameter", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);

    const res = await GET(makeRequest("?status=nonsense"));

    expect(res.status).toBe(400);
    expect(mockGetContestsList).not.toHaveBeenCalled();
  });

  it("passes null when no status filter is given", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);
    mockGetContestsList.mockResolvedValueOnce([]);

    const res = await GET(makeRequest());

    expect(res.status).toBe(200);
    expect(mockGetContestsList).toHaveBeenCalledWith(USER, null, undefined);
  });

  it("passes the parsed status filter through", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);
    mockGetContestsList.mockResolvedValueOnce([{ id: "c1" }]);

    const res = await GET(makeRequest("?status=active"));

    expect(res.status).toBe(200);
    expect(mockGetContestsList).toHaveBeenCalledWith(USER, "active", undefined);
    const body = await res.json();
    expect(body.data).toEqual([{ id: "c1" }]);
  });
});
