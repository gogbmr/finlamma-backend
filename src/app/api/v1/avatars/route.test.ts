import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";

const mockRequireUser = vi.fn();
vi.mock("@/lib/auth", () => ({
  requireUser: (req: Request) => mockRequireUser(req),
}));

const mockRequireFullAccess = vi.fn();
vi.mock("@/server/onboarding/service", () => ({
  requireFullAccess: (user: unknown) => mockRequireFullAccess(user),
}));

const mockGetActiveAvatarsForApp = vi.fn();
vi.mock("@/server/avatars/service", () => ({
  getActiveAvatarsForApp: () => mockGetActiveAvatarsForApp(),
}));

import { GET } from "./route";

const USER = { id: "u1" };

function makeRequest() {
  return new Request("http://localhost/api/v1/avatars");
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("GET /api/v1/avatars", () => {
  it("returns 401 when not signed in", async () => {
    mockRequireUser.mockRejectedValueOnce(new AppError("UNAUTHENTICATED", "Sign-in required"));

    const res = await GET(makeRequest());

    expect(res.status).toBe(401);
    expect(mockGetActiveAvatarsForApp).not.toHaveBeenCalled();
  });

  it("returns 403 when onboarding/consent/legal isn't complete (requireFullAccess)", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockRejectedValueOnce(
      new AppError("FORBIDDEN", "Complete onboarding before using this feature"),
    );

    const res = await GET(makeRequest());

    expect(res.status).toBe(403);
    expect(mockGetActiveAvatarsForApp).not.toHaveBeenCalled();
  });

  it("returns the active avatar list", async () => {
    mockRequireUser.mockResolvedValueOnce(USER);
    mockRequireFullAccess.mockResolvedValueOnce(undefined);
    mockGetActiveAvatarsForApp.mockResolvedValueOnce([
      { id: "a1", name: { en: "Panda", hi: "x", hx: "x" }, imageUrl: "https://signed.example/a1.png", isDefault: true },
    ]);

    const res = await GET(makeRequest());

    expect(res.status).toBe(200);
    expect(mockRequireFullAccess).toHaveBeenCalledWith(USER);
    const body = await res.json();
    expect(body.data).toEqual([
      { id: "a1", name: { en: "Panda", hi: "x", hx: "x" }, imageUrl: "https://signed.example/a1.png", isDefault: true },
    ]);
  });
});
