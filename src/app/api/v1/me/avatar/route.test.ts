import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";

const mockRequireUser = vi.fn();
vi.mock("@/lib/auth", () => ({ requireUser: (req: Request) => mockRequireUser(req) }));

const mockRequireFullAccess = vi.fn();
vi.mock("@/server/onboarding/service", () => ({
  requireFullAccess: (user: unknown) => mockRequireFullAccess(user),
}));

const mockSetMyAvatar = vi.fn();
vi.mock("@/server/avatars/service", () => ({
  setMyAvatar: (user: unknown, input: unknown, meta: unknown) => mockSetMyAvatar(user, input, meta),
}));

const { PATCH } = await import("./route");

const USER = { id: "u1" };

function makeRequest(body: unknown): Request {
  return new Request("http://localhost/api/v1/me/avatar", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("PATCH /api/v1/me/avatar", () => {
  it("returns 401 when not signed in", async () => {
    mockRequireUser.mockRejectedValueOnce(new AppError("UNAUTHENTICATED", "Sign-in required"));

    const res = await PATCH(makeRequest({ avatarId: "a1" }));

    expect(res.status).toBe(401);
    expect(mockSetMyAvatar).not.toHaveBeenCalled();
  });

  it("returns 403 when onboarding/consent/legal isn't complete", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockRejectedValueOnce(
      new AppError("FORBIDDEN", "Complete onboarding before using this feature"),
    );

    const res = await PATCH(makeRequest({ avatarId: "a1" }));

    expect(res.status).toBe(403);
    expect(mockSetMyAvatar).not.toHaveBeenCalled();
  });

  it("returns 400 when avatarId is missing or not a uuid", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);

    const res = await PATCH(makeRequest({ avatarId: "not-a-uuid" }));

    expect(res.status).toBe(400);
    expect(mockSetMyAvatar).not.toHaveBeenCalled();
  });

  it("returns 404 for an avatar that doesn't exist or isn't active", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);
    mockSetMyAvatar.mockRejectedValueOnce(new AppError("NOT_FOUND", "No active avatar with this id"));

    const res = await PATCH(makeRequest({ avatarId: "b3b6c6f0-8f2a-4b8b-9f0a-2b8b8b8b8b8b" }));

    expect(res.status).toBe(404);
  });

  it("returns 429 when rate-limited", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);
    mockSetMyAvatar.mockRejectedValueOnce(
      new AppError("RATE_LIMITED", "Too many avatar changes - slow down and try again shortly"),
    );

    const res = await PATCH(makeRequest({ avatarId: "b3b6c6f0-8f2a-4b8b-9f0a-2b8b8b8b8b8b" }));

    expect(res.status).toBe(429);
  });

  it("sets the avatar and returns it", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);
    mockSetMyAvatar.mockResolvedValueOnce({
      avatarId: "b3b6c6f0-8f2a-4b8b-9f0a-2b8b8b8b8b8b",
      avatarUrl: "https://signed.example/a1.png",
    });

    const res = await PATCH(makeRequest({ avatarId: "b3b6c6f0-8f2a-4b8b-9f0a-2b8b8b8b8b8b" }));

    expect(res.status).toBe(200);
    expect(mockSetMyAvatar).toHaveBeenCalledWith(
      USER,
      { avatarId: "b3b6c6f0-8f2a-4b8b-9f0a-2b8b8b8b8b8b" },
      expect.anything(),
    );
    const body = await res.json();
    expect(body.data).toEqual({
      avatarId: "b3b6c6f0-8f2a-4b8b-9f0a-2b8b8b8b8b8b",
      avatarUrl: "https://signed.example/a1.png",
    });
  });
});
