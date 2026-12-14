import { beforeEach, describe, expect, it, vi } from "vitest";

const mockDeleteMarketHolidayRow = vi.fn();
const mockGetInstrumentById = vi.fn();
const mockGetOrCreateMarketControls = vi.fn();
const mockInsertInstrument = vi.fn();
const mockInsertMarketHoliday = vi.fn();
const mockListAllInstruments = vi.fn();
const mockListMarketHolidays = vi.fn();
const mockUpdateInstrumentRow = vi.fn();
const mockSetGlobalHalt = vi.fn();
const mockSetFeedMode = vi.fn();
const mockSetInstrumentHalted = vi.fn();
const mockGetUserTradingAccess = vi.fn();
const mockUpsertUserTradingAccess = vi.fn();
vi.mock("./repo", () => ({
  deleteMarketHolidayRow: (id: unknown) => mockDeleteMarketHolidayRow(id),
  getInstrumentById: (id: unknown) => mockGetInstrumentById(id),
  getOrCreateMarketControls: () => mockGetOrCreateMarketControls(),
  insertInstrument: (input: unknown) => mockInsertInstrument(input),
  insertMarketHoliday: (input: unknown) => mockInsertMarketHoliday(input),
  listAllInstruments: () => mockListAllInstruments(),
  listMarketHolidays: () => mockListMarketHolidays(),
  updateInstrumentRow: (input: unknown) => mockUpdateInstrumentRow(input),
  setGlobalHalt: (halt: unknown) => mockSetGlobalHalt(halt),
  setFeedMode: (mode: unknown) => mockSetFeedMode(mode),
  setInstrumentHalted: (id: unknown, halted: unknown) => mockSetInstrumentHalted(id, halted),
  getUserTradingAccess: (userId: unknown) => mockGetUserTradingAccess(userId),
  upsertUserTradingAccess: (...args: unknown[]) => mockUpsertUserTradingAccess(...args),
}));

const mockCancelAllOpenOrdersForUserTx = vi.fn();
vi.mock("@/server/orders/repo", () => ({
  cancelAllOpenOrdersForUserTx: (userId: unknown) => mockCancelAllOpenOrdersForUserTx(userId),
}));

const mockPauseAllActiveSipPlansForUserTx = vi.fn();
vi.mock("@/server/fund-orders/sip-repo", () => ({
  pauseAllActiveSipPlansForUserTx: (userId: unknown) => mockPauseAllActiveSipPlansForUserTx(userId),
}));

const mockGetUserById = vi.fn();
vi.mock("@/server/users/repo", () => ({
  getUserById: (id: unknown) => mockGetUserById(id),
}));

const mockGetTradingAccessStatus = vi.fn();
vi.mock("@/server/worlds/service", () => ({
  getTradingAccessStatus: (userId: unknown) => mockGetTradingAccessStatus(userId),
}));

const mockLogActivity = vi.fn();
vi.mock("@/lib/activity-log", () => ({
  logActivity: (input: unknown) => mockLogActivity(input),
}));

import {
  createInstrument,
  createMarketHoliday,
  deleteMarketHoliday,
  getInstrumentEditorData,
  getMarketControls,
  getMarketHolidayEditorData,
  getUserTradingDetailForAdmin,
  setUserTradingAccess,
  updateFeedMode,
  updateGlobalHalt,
  updateInstrument,
  updateInstrumentHalted,
} from "./service";

const META = { ip: "1.2.3.4", userAgent: "test-agent" };
const ACTOR = { id: "staff_1" };

function instrumentInput(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    symbol: "RELIANCE",
    exchange: "NSE",
    name: "Reliance Industries Ltd",
    sector: "Oil & Gas",
    about: { en: "a", hi: "a", hx: "a" },
    tip: { en: "t", hi: "t", hx: "t" },
    tags: ["Large cap"],
    mcap: null,
    pe: null,
    lotSize: 1,
    active: true,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("createInstrument", () => {
  it("creates and logs the activity", async () => {
    const created = { id: "inst_1", symbol: "RELIANCE", name: "Reliance Industries Ltd" };
    mockInsertInstrument.mockResolvedValue(created);

    const result = await createInstrument(ACTOR, instrumentInput(), META);

    expect(result).toBe(created);
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({ action: "instrument.created", targetId: "inst_1" }),
    );
  });

  it("maps a duplicate symbol to a clean CONFLICT", async () => {
    mockInsertInstrument.mockRejectedValue(
      Object.assign(new Error("duplicate"), { cause: { code: "23505" } }),
    );

    await expect(createInstrument(ACTOR, instrumentInput({ symbol: "DUP" }), META)).rejects.toMatchObject({
      code: "CONFLICT",
    });
    expect(mockLogActivity).not.toHaveBeenCalled();
  });
});

describe("updateInstrument", () => {
  it("throws NOT_FOUND when the instrument doesn't exist", async () => {
    mockGetInstrumentById.mockResolvedValue(null);

    await expect(
      updateInstrument(ACTOR, { id: "missing", ...instrumentInput() } as never, META),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(mockUpdateInstrumentRow).not.toHaveBeenCalled();
  });

  it("updates and logs the activity", async () => {
    const existing = { id: "inst_1", symbol: "RELIANCE" };
    const updated = { id: "inst_1", symbol: "RELIANCE", name: "New Name" };
    mockGetInstrumentById.mockResolvedValue(existing);
    mockUpdateInstrumentRow.mockResolvedValue(updated);

    const result = await updateInstrument(ACTOR, { id: "inst_1", ...instrumentInput() } as never, META);

    expect(result).toBe(updated);
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({ action: "instrument.updated", targetId: "inst_1" }),
    );
  });
});

describe("getInstrumentEditorData", () => {
  it("delegates to listAllInstruments", async () => {
    mockListAllInstruments.mockResolvedValue([{ id: "inst_1" }]);
    const result = await getInstrumentEditorData();
    expect(result).toEqual([{ id: "inst_1" }]);
  });
});

describe("createMarketHoliday", () => {
  it("creates and logs the activity", async () => {
    const created = { id: "hol_1", date: "2026-10-02", name: "Mahatma Gandhi Jayanti" };
    mockInsertMarketHoliday.mockResolvedValue(created);

    const result = await createMarketHoliday(ACTOR, { date: "2026-10-02", name: "Mahatma Gandhi Jayanti" }, META);

    expect(result).toBe(created);
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({ action: "market_holiday.created", targetId: "hol_1" }),
    );
  });

  it("maps a duplicate date to a clean CONFLICT", async () => {
    mockInsertMarketHoliday.mockRejectedValue(
      Object.assign(new Error("duplicate"), { cause: { code: "23505" } }),
    );

    await expect(
      createMarketHoliday(ACTOR, { date: "2026-10-02", name: "x" }, META),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });
});

describe("deleteMarketHoliday", () => {
  it("throws NOT_FOUND when the holiday doesn't exist", async () => {
    mockDeleteMarketHolidayRow.mockResolvedValue(null);
    await expect(deleteMarketHoliday(ACTOR, "missing", META)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("deletes and logs the activity", async () => {
    const deleted = { id: "hol_1", date: "2026-10-02", name: "Mahatma Gandhi Jayanti" };
    mockDeleteMarketHolidayRow.mockResolvedValue(deleted);

    const result = await deleteMarketHoliday(ACTOR, "hol_1", META);

    expect(result).toBe(deleted);
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({ action: "market_holiday.deleted", targetId: "hol_1" }),
    );
  });
});

describe("getMarketHolidayEditorData", () => {
  it("delegates to listMarketHolidays", async () => {
    mockListMarketHolidays.mockResolvedValue([{ id: "hol_1" }]);
    const result = await getMarketHolidayEditorData();
    expect(result).toEqual([{ id: "hol_1" }]);
  });
});

describe("getMarketControls", () => {
  it("delegates to getOrCreateMarketControls", async () => {
    const controls = { id: "singleton", feedMode: "live", globalHalt: false };
    mockGetOrCreateMarketControls.mockResolvedValue(controls);
    const result = await getMarketControls();
    expect(result).toBe(controls);
  });
});

describe("updateGlobalHalt", () => {
  it("halts and logs ops.global_halt_enabled with the reason", async () => {
    const updated = { id: "singleton", feedMode: "live", globalHalt: true };
    mockSetGlobalHalt.mockResolvedValue(updated);

    const result = await updateGlobalHalt(ACTOR, true, "Suspicious price feed - pausing to investigate", META);

    expect(result).toBe(updated);
    expect(mockSetGlobalHalt).toHaveBeenCalledWith(true);
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        actorType: "staff",
        actorId: "staff_1",
        action: "ops.global_halt_enabled",
        targetType: "market_controls",
        metadata: { reason: "Suspicious price feed - pausing to investigate" },
      }),
    );
  });

  it("unhalts and logs ops.global_halt_disabled", async () => {
    mockSetGlobalHalt.mockResolvedValue({ id: "singleton", feedMode: "live", globalHalt: false });

    await updateGlobalHalt(ACTOR, false, "Feed confirmed healthy again", META);

    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({ action: "ops.global_halt_disabled" }),
    );
  });
});

describe("updateFeedMode", () => {
  it("changes the feed mode and logs previous/next", async () => {
    mockGetOrCreateMarketControls.mockResolvedValue({ id: "singleton", feedMode: "live", globalHalt: false });
    mockSetFeedMode.mockResolvedValue({ id: "singleton", feedMode: "paused", globalHalt: false });

    const result = await updateFeedMode(ACTOR, "paused", META, "Vendor outage");

    expect(result.feedMode).toBe("paused");
    expect(mockSetFeedMode).toHaveBeenCalledWith("paused");
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "ops.feed_mode_changed",
        metadata: { previous: "live", next: "paused", reason: "Vendor outage" },
      }),
    );
  });

  it("logs a null reason when none is given", async () => {
    mockGetOrCreateMarketControls.mockResolvedValue({ id: "singleton", feedMode: "live", globalHalt: false });
    mockSetFeedMode.mockResolvedValue({ id: "singleton", feedMode: "delayed_15m", globalHalt: false });

    await updateFeedMode(ACTOR, "delayed_15m", META);

    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({ metadata: expect.objectContaining({ reason: null }) }),
    );
  });
});

describe("updateInstrumentHalted", () => {
  it("throws NOT_FOUND for an unknown instrument", async () => {
    mockGetInstrumentById.mockResolvedValue(null);

    await expect(updateInstrumentHalted(ACTOR, "inst_1", true, "Halting on rumor", META)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(mockSetInstrumentHalted).not.toHaveBeenCalled();
  });

  it("halts a symbol and logs ops.symbol_halted with the symbol and reason", async () => {
    mockGetInstrumentById.mockResolvedValue({ id: "inst_1", symbol: "RELIANCE" });
    mockSetInstrumentHalted.mockResolvedValue({ id: "inst_1", symbol: "RELIANCE", halted: true });

    const result = await updateInstrumentHalted(ACTOR, "inst_1", true, "Unusual order flow", META);

    expect(result.halted).toBe(true);
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "ops.symbol_halted",
        targetType: "instrument",
        targetId: "inst_1",
        metadata: { symbol: "RELIANCE", reason: "Unusual order flow" },
      }),
    );
  });

  it("unhalts a symbol and logs ops.symbol_unhalted", async () => {
    mockGetInstrumentById.mockResolvedValue({ id: "inst_1", symbol: "RELIANCE" });
    mockSetInstrumentHalted.mockResolvedValue({ id: "inst_1", symbol: "RELIANCE", halted: false });

    await updateInstrumentHalted(ACTOR, "inst_1", false, "Confirmed non-issue", META);

    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({ action: "ops.symbol_unhalted" }),
    );
  });
});

const USER_ID = "22222222-2222-2222-2222-222222222222";

describe("getUserTradingDetailForAdmin", () => {
  it("throws NOT_FOUND for an unknown user, without logging a view", async () => {
    mockGetUserById.mockResolvedValue(null);

    await expect(getUserTradingDetailForAdmin(ACTOR, USER_ID, META)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(mockLogActivity).not.toHaveBeenCalled();
  });

  it("combines user identity, the stored override row and the live effective status, and logs the view", async () => {
    mockGetUserById.mockResolvedValue({
      id: USER_ID,
      firstName: "Aarav",
      lastInitial: "S",
      email: "aarav@example.com",
    });
    mockGetUserTradingAccess.mockResolvedValue({
      userId: USER_ID,
      mode: "force_enabled",
      reason: "founder testing",
      setByStaffId: "staff_1",
      updatedAt: new Date("2026-12-01T00:00:00Z"),
    });
    mockGetTradingAccessStatus.mockResolvedValue({ unlocked: true, reason: "unlocked", worldsToGo: 0 });

    const result = await getUserTradingDetailForAdmin(ACTOR, USER_ID, META);

    expect(result.user).toEqual({ id: USER_ID, displayName: "Aarav S.", email: "aarav@example.com" });
    expect(result.access).toEqual({
      mode: "force_enabled",
      reason: "founder testing",
      setByStaffId: "staff_1",
      updatedAt: new Date("2026-12-01T00:00:00Z"),
    });
    expect(result.status).toEqual({ unlocked: true, reason: "unlocked", worldsToGo: 0 });
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        actorType: "staff",
        actorId: "staff_1",
        action: "ops.user_detail_viewed",
        targetType: "user",
        targetId: USER_ID,
      }),
    );
  });

  it("reports access: null when no override row exists", async () => {
    mockGetUserById.mockResolvedValue({ id: USER_ID, firstName: "Aarav", lastInitial: null, email: null });
    mockGetUserTradingAccess.mockResolvedValue(null);
    mockGetTradingAccessStatus.mockResolvedValue({ unlocked: false, reason: "locked_by_progress", worldsToGo: 3 });

    const result = await getUserTradingDetailForAdmin(ACTOR, USER_ID, META);

    expect(result.access).toBeNull();
  });
});

describe("setUserTradingAccess", () => {
  it("force_disabled cancels open orders and pauses active SIPs before writing the access row, and logs both counts", async () => {
    mockGetUserTradingAccess.mockResolvedValue({ mode: "default" });
    mockCancelAllOpenOrdersForUserTx.mockResolvedValue(2);
    mockPauseAllActiveSipPlansForUserTx.mockResolvedValue(1);
    const updated = { userId: USER_ID, mode: "force_disabled", reason: "support escalation" };
    mockUpsertUserTradingAccess.mockResolvedValue(updated);

    const result = await setUserTradingAccess(
      ACTOR,
      USER_ID,
      { mode: "force_disabled", reason: "support escalation" },
      META,
    );

    expect(mockCancelAllOpenOrdersForUserTx).toHaveBeenCalledWith(USER_ID);
    expect(mockPauseAllActiveSipPlansForUserTx).toHaveBeenCalledWith(USER_ID);
    expect(mockUpsertUserTradingAccess).toHaveBeenCalledWith(
      USER_ID,
      "force_disabled",
      "support escalation",
      "staff_1",
    );
    expect(result).toEqual({ access: updated, cancelledOrders: 2, pausedSips: 1 });
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "trading_access.mode_changed",
        targetId: USER_ID,
        metadata: expect.objectContaining({
          previousMode: "default",
          nextMode: "force_disabled",
          cancelledOrders: 2,
          pausedSips: 1,
        }),
      }),
    );
  });

  it("force_enabled never cancels orders or pauses SIPs", async () => {
    mockGetUserTradingAccess.mockResolvedValue(null);
    mockUpsertUserTradingAccess.mockResolvedValue({ userId: USER_ID, mode: "force_enabled", reason: "founder" });

    await setUserTradingAccess(ACTOR, USER_ID, { mode: "force_enabled", reason: "founder" }, META);

    expect(mockCancelAllOpenOrdersForUserTx).not.toHaveBeenCalled();
    expect(mockPauseAllActiveSipPlansForUserTx).not.toHaveBeenCalled();
  });

  it("mode default never cancels orders or pauses SIPs", async () => {
    mockGetUserTradingAccess.mockResolvedValue({ mode: "force_disabled" });
    mockUpsertUserTradingAccess.mockResolvedValue({ userId: USER_ID, mode: "default", reason: null });

    await setUserTradingAccess(ACTOR, USER_ID, { mode: "default" }, META);

    expect(mockCancelAllOpenOrdersForUserTx).not.toHaveBeenCalled();
    expect(mockPauseAllActiveSipPlansForUserTx).not.toHaveBeenCalled();
    expect(mockUpsertUserTradingAccess).toHaveBeenCalledWith(USER_ID, "default", null, "staff_1");
  });

  it("logs previousMode as 'default' when no row existed yet", async () => {
    mockGetUserTradingAccess.mockResolvedValue(null);
    mockUpsertUserTradingAccess.mockResolvedValue({ userId: USER_ID, mode: "force_enabled", reason: "x" });

    await setUserTradingAccess(ACTOR, USER_ID, { mode: "force_enabled", reason: "x" }, META);

    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({ metadata: expect.objectContaining({ previousMode: "default" }) }),
    );
  });
});
