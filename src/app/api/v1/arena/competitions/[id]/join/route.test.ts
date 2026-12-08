import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";

const mockRequireUser = vi.fn();
vi.mock("@/lib/auth", () => ({ requireUser: (req: Request) => mockRequireUser(req) }));

const mockRequireFullAccess = vi.fn();
vi.mock("@/server/onboarding/service", () => ({
  requireFullAccess: (user: unknown) => mockRequireFullAccess(user),
}));

const mockJoinContest = vi.fn();
vi.mock("@/server/competitions/service", () => ({
  joinContest: (user: unknown, contestId: unknown, meta: unknown) => mockJoinContest(user, contestId, meta),
}));

import { POST } from "./route";

const USER = { id: "u1" };
const CONTEST_ID = "11111111-1111-4111-8111-111111111111";

function makeRequest() {
  return new Request(`http://localhost/api/v1/arena/competitions/${CONTEST_ID}/join`, { method: "POST" });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("POST /api/v1/arena/competitions/{id}/join", () => {
  it("returns 401 when not signed in", async () => {
    mockRequireUser.mockRejectedValueOnce(new AppError("UNAUTHENTICATED", "Sign-in required"));

    const res = await POST(makeRequest(), { params: Promise.resolve({ id: CONTEST_ID }) });

    expect(res.status).toBe(401);
    expect(mockJoinContest).not.toHaveBeenCalled();
  });

  it("returns 400 for a non-uuid id", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);

    const res = await POST(makeRequest(), { params: Promise.resolve({ id: "not-a-uuid" }) });

    expect(res.status).toBe(400);
    expect(mockJoinContest).not.toHaveBeenCalled();
  });

  it("returns 404 when there's no such contest", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);
    mockJoinContest.mockRejectedValueOnce(new AppError("NOT_FOUND", "No such contest right now"));

    const res = await POST(makeRequest(), { params: Promise.resolve({ id: CONTEST_ID }) });

    expect(res.status).toBe(404);
  });

  it("returns 409 once the entry window has closed", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);
    mockJoinContest.mockRejectedValueOnce(new AppError("COMPETITION_ENTRY_CLOSED", "Entry for this contest has closed"));

    const res = await POST(makeRequest(), { params: Promise.resolve({ id: CONTEST_ID }) });

    expect(res.status).toBe(409);
  });

  it("joins and returns the entry", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);
    mockJoinContest.mockResolvedValueOnce({
      id: "entry_1",
      competitionId: CONTEST_ID,
      joinedAt: new Date("2026-10-05T00:00:00.000Z"),
      enteredAt: new Date("2026-10-05T00:00:00.000Z"),
    });

    const res = await POST(makeRequest(), { params: Promise.resolve({ id: CONTEST_ID }) });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data).toEqual({
      id: "entry_1",
      competitionId: CONTEST_ID,
      joinedAt: "2026-10-05T00:00:00.000Z",
    });
    expect(mockJoinContest).toHaveBeenCalledWith(USER, CONTEST_ID, { ip: null, userAgent: null });
  });
});
