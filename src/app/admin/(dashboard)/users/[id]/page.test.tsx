// UserDetailPage is a Server Component - just an async function returning a
// React element tree, not something rendered to a DOM (same approach as
// src/app/admin/(dashboard)/ops/page.test.tsx).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";

const mockRequireStaff = vi.fn();
vi.mock("@/lib/auth", () => ({
  requireStaff: (permission: unknown) => mockRequireStaff(permission),
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
}));

const mockGetUserTradingDetailForAdmin = vi.fn();
vi.mock("@/server/trading/service", () => ({
  getUserTradingDetailForAdmin: (...args: unknown[]) => mockGetUserTradingDetailForAdmin(...args),
}));

const mockGetPermissionKeysForRole = vi.fn();
vi.mock("@/server/staff/repo", () => ({
  getPermissionKeysForRole: (roleId: unknown) => mockGetPermissionKeysForRole(roleId),
}));

const mockGetUserAvatarIdForAdmin = vi.fn();
const mockGetActiveAvatarsForApp = vi.fn();
vi.mock("@/server/avatars/service", () => ({
  getUserAvatarIdForAdmin: (userId: unknown) => mockGetUserAvatarIdForAdmin(userId),
  getActiveAvatarsForApp: () => mockGetActiveAvatarsForApp(),
}));

vi.mock("./trading-access-control", () => ({ TradingAccessControl: () => null }));
vi.mock("./user-avatar-control", () => ({ UserAvatarControl: () => null }));

import UserDetailPage from "./page";

const ACTOR = { id: "staff_1", roleId: "role_1" };
const USER_ID = "11111111-1111-1111-1111-111111111111";

function containsComponentNamed(node: unknown, name: string): boolean {
  if (!node) return false;
  if (Array.isArray(node)) return node.some((n) => containsComponentNamed(n, name));
  if (typeof node !== "object") return false;
  const el = node as { type?: { name?: string }; props?: { children?: unknown } };
  if (el.type?.name === name) return true;
  return containsComponentNamed(el.props?.children, name);
}

beforeEach(() => {
  vi.clearAllMocks();
  mockRequireStaff.mockResolvedValue(ACTOR);
  mockGetUserTradingDetailForAdmin.mockResolvedValue({
    user: { id: USER_ID, displayName: "Aarav S.", email: "aarav@example.com" },
    access: null,
    status: { unlocked: false, reason: "locked_by_progress", worldsToGo: 2 },
  });
  mockGetPermissionKeysForRole.mockResolvedValue(new Set());
  mockGetUserAvatarIdForAdmin.mockResolvedValue(null);
  mockGetActiveAvatarsForApp.mockResolvedValue([]);
});

describe("UserDetailPage - gated on ops.view", () => {
  it("shows Forbidden for a viewer without ops.view", async () => {
    mockRequireStaff.mockRejectedValueOnce(new AppError("FORBIDDEN", "Missing permission: ops.view"));

    const tree = await UserDetailPage({ params: Promise.resolve({ id: USER_ID }) });

    expect(mockRequireStaff).toHaveBeenCalledWith("ops.view");
    expect(mockGetUserTradingDetailForAdmin).not.toHaveBeenCalled();
    expect(containsComponentNamed(tree, "Forbidden")).toBe(true);
  });

  it("renders the detail page for a viewer who holds ops.view", async () => {
    const tree = await UserDetailPage({ params: Promise.resolve({ id: USER_ID }) });

    expect(tree).toBeTruthy();
    expect(mockGetUserTradingDetailForAdmin).toHaveBeenCalledWith(ACTOR, USER_ID, expect.any(Object));
  });

  it("shows Forbidden (not a crash) when the user id doesn't exist", async () => {
    mockGetUserTradingDetailForAdmin.mockRejectedValueOnce(new AppError("NOT_FOUND", "No user with this id"));

    const tree = await UserDetailPage({ params: Promise.resolve({ id: USER_ID }) });

    expect(containsComponentNamed(tree, "Forbidden")).toBe(true);
  });

  it("re-throws an unexpected error instead of swallowing it", async () => {
    mockGetUserTradingDetailForAdmin.mockRejectedValueOnce(new Error("boom"));

    await expect(UserDetailPage({ params: Promise.resolve({ id: USER_ID }) })).rejects.toThrow("boom");
  });

  it("skips fetching avatar data for a staff member without avatar.edit", async () => {
    mockGetPermissionKeysForRole.mockResolvedValueOnce(new Set());

    await UserDetailPage({ params: Promise.resolve({ id: USER_ID }) });

    expect(mockGetUserAvatarIdForAdmin).not.toHaveBeenCalled();
    expect(mockGetActiveAvatarsForApp).not.toHaveBeenCalled();
  });

  it("fetches the learner's current avatar and the active catalog for a staff member with avatar.edit", async () => {
    mockGetPermissionKeysForRole.mockResolvedValueOnce(new Set(["avatar.edit"]));

    await UserDetailPage({ params: Promise.resolve({ id: USER_ID }) });

    expect(mockGetUserAvatarIdForAdmin).toHaveBeenCalledWith(USER_ID);
    expect(mockGetActiveAvatarsForApp).toHaveBeenCalled();
  });
});
