// Same convention as mentors/page.test.tsx - a Server Component is just an
// async function returning a React element tree, not something rendered to
// a DOM.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";

const mockRequireStaff = vi.fn();
vi.mock("@/lib/auth", () => ({ requireStaff: (permission: unknown) => mockRequireStaff(permission) }));

const mockGetPermissionKeysForRole = vi.fn();
vi.mock("@/server/staff/repo", () => ({
  getPermissionKeysForRole: (roleId: unknown) => mockGetPermissionKeysForRole(roleId),
}));

const mockListAvatarsForAdmin = vi.fn();
vi.mock("@/server/avatars/service", () => ({
  listAvatarsForAdmin: () => mockListAvatarsForAdmin(),
}));

vi.mock("./avatars-editor", () => ({ AvatarsEditor: () => null }));

import AvatarsPage from "./page";

const STAFF = { id: "staff_1", roleId: "role_1" };

beforeEach(() => {
  vi.clearAllMocks();
  mockRequireStaff.mockResolvedValue(STAFF);
  mockGetPermissionKeysForRole.mockResolvedValue(
    new Set(["avatar.view", "avatar.create", "avatar.edit", "avatar.delete"]),
  );
  mockListAvatarsForAdmin.mockResolvedValue([]);
});

describe("AvatarsPage", () => {
  it("shows Forbidden when the staff member lacks avatar.view", async () => {
    mockRequireStaff.mockRejectedValueOnce(new AppError("FORBIDDEN", "Missing permission: avatar.view"));

    const result = await AvatarsPage();

    expect((result as { props?: { message?: string } }).props?.message).toMatch(/permission/i);
    expect(mockListAvatarsForAdmin).not.toHaveBeenCalled();
  });

  it("fetches avatars for the editor", async () => {
    await AvatarsPage();

    expect(mockListAvatarsForAdmin).toHaveBeenCalledTimes(1);
  });

  it("never calls 3+ DB-querying permission checks via a bare Promise.all - one batched getPermissionKeysForRole call instead", async () => {
    await AvatarsPage();

    expect(mockGetPermissionKeysForRole).toHaveBeenCalledTimes(1);
    expect(mockGetPermissionKeysForRole).toHaveBeenCalledWith("role_1");
  });
});
