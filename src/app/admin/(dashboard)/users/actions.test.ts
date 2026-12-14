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

import { setUserTradingAccessAction } from "./actions";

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
