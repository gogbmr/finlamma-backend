import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";

const mockRequireUser = vi.fn();
vi.mock("@/lib/auth", () => ({ requireUser: (req: Request) => mockRequireUser(req) }));

const mockRequireFullAccess = vi.fn();
vi.mock("@/server/onboarding/service", () => ({
  requireFullAccess: (user: unknown) => mockRequireFullAccess(user),
}));

const mockGetMyContestStatus = vi.fn();
vi.mock("@/server/competitions/service", () => ({
  getMyContestStatus: (id: unknown, user: unknown) => mockGetMyContestStatus(id, user),
}));

import { GET } from "./route";

const USER = { id: "u1" };
const CONTEST_ID = "11111111-1111-4111-8111-111111111111";

function makeRequest() {
  return new Request(`http://localhost/api/v1/arena/competitions/${CONTEST_ID}/me`);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("GET /api/v1/arena/competitions/{id}/me", () => {
  it("returns 401 when not signed in", async () => {
    mockRequireUser.mockRejectedValueOnce(new AppError("UNAUTHENTICATED", "Sign-in required"));

    const res = await GET(makeRequest(), { params: Promise.resolve({ id: CONTEST_ID }) });

    expect(res.status).toBe(401);
    expect(mockGetMyContestStatus).not.toHaveBeenCalled();
  });

  it("returns 400 for a non-uuid id", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);

    const res = await GET(makeRequest(), { params: Promise.resolve({ id: "not-a-uuid" }) });

    expect(res.status).toBe(400);
    expect(mockGetMyContestStatus).not.toHaveBeenCalled();
  });

  it("returns 404 when no published trade_tab contest matches the id", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);
    mockGetMyContestStatus.mockResolvedValueOnce(null);

    const res = await GET(makeRequest(), { params: Promise.resolve({ id: CONTEST_ID }) });

    expect(res.status).toBe(404);
  });

  it("returns joined: false when the caller hasn't joined", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);
    mockGetMyContestStatus.mockResolvedValueOnce({ joined: false });

    const res = await GET(makeRequest(), { params: Promise.resolve({ id: CONTEST_ID }) });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data).toEqual({ joined: false });
    expect(mockGetMyContestStatus).toHaveBeenCalledWith(CONTEST_ID, USER);
  });
});
