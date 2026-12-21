import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";

const mockRequireStaff = vi.fn();
vi.mock("@/lib/auth", () => ({
  requireStaff: (permission: unknown) => mockRequireStaff(permission),
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
}));

const mockRevalidatePath = vi.fn();
vi.mock("next/cache", () => ({
  revalidatePath: (path: unknown) => mockRevalidatePath(path),
}));

const mockSetUserTradingAccess = vi.fn();
vi.mock("@/server/trading/service", () => ({
  setUserTradingAccess: (...args: unknown[]) => mockSetUserTradingAccess(...args),
}));

const mockSetUserAvatarByAdmin = vi.fn();
vi.mock("@/server/avatars/service", () => ({
  setUserAvatarByAdmin: (...args: unknown[]) => mockSetUserAvatarByAdmin(...args),
}));

import { setUserAvatarAction, setUserTradingAccessAction } from "./actions";

const ACTOR = { id: "staff_1" };
const USER_ID = "11111111-1111-1111-1111-111111111111";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("setUserTradingAccessAction", () => {
  it("requires ops.edit, not a new permission", async () => {
    mockRequireStaff.mockRejectedValueOnce(new AppError("FORBIDDEN", "Missing permission: ops.edit"));

    const result = await setUserTradingAccessAction(USER_ID, "force_enabled", "founder testing");

    expect(mockRequireStaff).toHaveBeenCalledWith("ops.edit");
    expect(result).toEqual({ ok: false, error: "Missing permission: ops.edit" });
    expect(mockSetUserTradingAccess).not.toHaveBeenCalled();
  });

  it("rejects force_enabled with no reason, without calling the service", async () => {
    mockRequireStaff.mockResolvedValueOnce(ACTOR);

    const result = await setUserTradingAccessAction(USER_ID, "force_enabled", undefined);

    expect(result.ok).toBe(false);
    expect(mockSetUserTradingAccess).not.toHaveBeenCalled();
  });

  it("rejects an invalid mode", async () => {
    mockRequireStaff.mockResolvedValueOnce(ACTOR);

    const result = await setUserTradingAccessAction(USER_ID, "super_enabled", "reason");

    expect(result.ok).toBe(false);
    expect(mockSetUserTradingAccess).not.toHaveBeenCalled();
  });

  it("succeeds for mode default with no reason, and revalidates the detail page", async () => {
    mockRequireStaff.mockResolvedValueOnce(ACTOR);
    mockSetUserTradingAccess.mockResolvedValueOnce({
      access: { userId: USER_ID, mode: "default", reason: null },
      cancelledOrders: 0,
      pausedSips: 0,
    });

    const result = await setUserTradingAccessAction(USER_ID, "default", undefined);

    expect(result).toEqual({ ok: true });
    expect(mockSetUserTradingAccess).toHaveBeenCalledWith(
      ACTOR,
      USER_ID,
      { mode: "default", reason: undefined },
      expect.any(Object),
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/admin/users/${USER_ID}`);
  });

  it("succeeds for force_disabled with a reason", async () => {
    mockRequireStaff.mockResolvedValueOnce(ACTOR);
    mockSetUserTradingAccess.mockResolvedValueOnce({
      access: { userId: USER_ID, mode: "force_disabled", reason: "support escalation" },
      cancelledOrders: 2,
      pausedSips: 1,
    });

    const result = await setUserTradingAccessAction(USER_ID, "force_disabled", "support escalation");

    expect(result).toEqual({ ok: true });
    expect(mockSetUserTradingAccess).toHaveBeenCalledWith(
      ACTOR,
      USER_ID,
      { mode: "force_disabled", reason: "support escalation" },
      expect.any(Object),
    );
  });

  it("surfaces an AppError from the service as a plain error result", async () => {
    mockRequireStaff.mockResolvedValueOnce(ACTOR);
    mockSetUserTradingAccess.mockRejectedValueOnce(new AppError("NOT_FOUND", "No user with this id"));

    const result = await setUserTradingAccessAction(USER_ID, "force_enabled", "reason");

    expect(result).toEqual({ ok: false, error: "No user with this id" });
  });
});

describe("setUserAvatarAction", () => {
  // AdminSetUserAvatarSchema validates both ids with z.uuid() (unlike
  // SetUserTradingAccessSchema, which never validates userId as a uuid) -
  // this file's top-level USER_ID constant isn't a valid v4 uuid (wrong
  // variant nibble), so this block uses its own, same shape as other
  // schemas' example uuids across the codebase.
  const USER_ID_V4 = "b3b6c6f0-8f2a-4b8b-9f0a-2b8b8b8b8b8b";
  const AVATAR_ID = "c4c7d7a1-9f3b-4c9c-8a1b-3c9c9c9c9c9c";

  it("requires avatar.edit, not ops.edit", async () => {
    mockRequireStaff.mockRejectedValueOnce(new AppError("FORBIDDEN", "Missing permission: avatar.edit"));

    const result = await setUserAvatarAction(USER_ID_V4, AVATAR_ID);

    expect(mockRequireStaff).toHaveBeenCalledWith("avatar.edit");
    expect(result).toEqual({ ok: false, error: "Missing permission: avatar.edit" });
    expect(mockSetUserAvatarByAdmin).not.toHaveBeenCalled();
  });

  it("sets a specific avatar and revalidates the detail page", async () => {
    mockRequireStaff.mockResolvedValueOnce(ACTOR);
    mockSetUserAvatarByAdmin.mockResolvedValueOnce({ id: USER_ID_V4, avatarId: AVATAR_ID });

    const result = await setUserAvatarAction(USER_ID_V4, AVATAR_ID);

    expect(result).toEqual({ ok: true });
    expect(mockSetUserAvatarByAdmin).toHaveBeenCalledWith(
      ACTOR,
      { userId: USER_ID_V4, avatarId: AVATAR_ID },
      expect.any(Object),
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/admin/users/${USER_ID_V4}`);
  });

  it("allows reverting to the default avatar via avatarId: null", async () => {
    mockRequireStaff.mockResolvedValueOnce(ACTOR);
    mockSetUserAvatarByAdmin.mockResolvedValueOnce({ id: USER_ID_V4, avatarId: null });

    const result = await setUserAvatarAction(USER_ID_V4, null);

    expect(result).toEqual({ ok: true });
    expect(mockSetUserAvatarByAdmin).toHaveBeenCalledWith(
      ACTOR,
      { userId: USER_ID_V4, avatarId: null },
      expect.any(Object),
    );
  });

  it("surfaces an AppError from the service as a plain error result", async () => {
    mockRequireStaff.mockResolvedValueOnce(ACTOR);
    mockSetUserAvatarByAdmin.mockRejectedValueOnce(new AppError("NOT_FOUND", "Avatar not found"));

    const result = await setUserAvatarAction(USER_ID_V4, AVATAR_ID);

    expect(result).toEqual({ ok: false, error: "Avatar not found" });
  });
});
