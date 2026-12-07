import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";

const mockRequireUser = vi.fn();
vi.mock("@/lib/auth", () => ({ requireUser: (req: Request) => mockRequireUser(req) }));

const mockRequireFullAccess = vi.fn();
vi.mock("@/server/onboarding/service", () => ({
  requireFullAccess: (user: unknown) => mockRequireFullAccess(user),
}));

const mockGetContestDetail = vi.fn();
vi.mock("@/server/competitions/service", () => ({
  getContestDetail: (id: unknown, user: unknown) => mockGetContestDetail(id, user),
}));

import { GET } from "./route";

const USER = { id: "u1" };
const CONTEST_ID = "11111111-1111-4111-8111-111111111111";

function makeRequest() {
  return new Request(`http://localhost/api/v1/arena/competitions/${CONTEST_ID}`);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("GET /api/v1/arena/competitions/{id}", () => {
  it("returns 401 when not signed in", async () => {
    mockRequireUser.mockRejectedValueOnce(new AppError("UNAUTHENTICATED", "Sign-in required"));

    const res = await GET(makeRequest(), { params: Promise.resolve({ id: CONTEST_ID }) });

    expect(res.status).toBe(401);
    expect(mockGetContestDetail).not.toHaveBeenCalled();
  });

  it("returns 400 for a non-uuid id", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);

    const res = await GET(makeRequest(), { params: Promise.resolve({ id: "not-a-uuid" }) });

    expect(res.status).toBe(400);
    expect(mockGetContestDetail).not.toHaveBeenCalled();
  });

  it("returns 404 when no published trade_tab contest matches the id", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);
    mockGetContestDetail.mockResolvedValueOnce(null);

    const res = await GET(makeRequest(), { params: Promise.resolve({ id: CONTEST_ID }) });

    expect(res.status).toBe(404);
  });

  it("returns the contest detail", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);
    mockGetContestDetail.mockResolvedValueOnce({ id: CONTEST_ID, minQualifyingTrades: 5 });

    const res = await GET(makeRequest(), { params: Promise.resolve({ id: CONTEST_ID }) });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.id).toBe(CONTEST_ID);
    expect(mockGetContestDetail).toHaveBeenCalledWith(CONTEST_ID, USER);
  });
});
