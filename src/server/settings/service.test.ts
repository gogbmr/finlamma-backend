import { beforeEach, describe, expect, it, vi } from "vitest";

const mockGetSettingJson = vi.fn();
const mockSetSettingJson = vi.fn();
vi.mock("@/lib/settings", () => ({
  getSettingJson: (key: unknown) => mockGetSettingJson(key),
  setSettingJson: (key: unknown, value: unknown, description?: unknown) =>
    mockSetSettingJson(key, value, description),
}));

const mockLogActivity = vi.fn();
vi.mock("@/lib/activity-log", () => ({
  logActivity: (input: unknown) => mockLogActivity(input),
}));

import {
  getLessonDefaultDurationSettings,
  getLessonFlowScoringSettings,
  getTradingUnlockOverrideSettings,
  updateLessonFlowScoringSettings,
  updateTradingUnlockOverrideSettings,
} from "./service";
import {
  DEFAULT_LESSON_DEFAULT_DURATION_SECONDS,
  DEFAULT_LESSON_FLOW_SCORING,
  DEFAULT_TRADING_UNLOCK_OVERRIDE,
  LESSON_FLOW_SCORING_SETTINGS_KEY,
  TRADING_UNLOCK_OVERRIDE_SETTINGS_KEY,
} from "./schemas";

const ACTOR = { id: "staff_1" };
const META = { ip: "1.2.3.4", userAgent: "test-agent" };

beforeEach(() => {
  vi.clearAllMocks();
});

describe("getLessonFlowScoringSettings", () => {
  it("returns the stored value when it matches the current shape", async () => {
    const custom = { ...DEFAULT_LESSON_FLOW_SCORING, speedBonusXp: 999 };
    mockGetSettingJson.mockResolvedValueOnce(custom);

    const result = await getLessonFlowScoringSettings();

    expect(result).toEqual(custom);
  });

  it("falls back to defaults when nothing is seeded yet", async () => {
    mockGetSettingJson.mockResolvedValueOnce(null);

    const result = await getLessonFlowScoringSettings();

    expect(result).toEqual(DEFAULT_LESSON_FLOW_SCORING);
  });

  it("falls back to defaults when the stored value no longer matches the shape (never hard-fails scoring)", async () => {
    mockGetSettingJson.mockResolvedValueOnce({ garbage: true });

    const result = await getLessonFlowScoringSettings();

    expect(result).toEqual(DEFAULT_LESSON_FLOW_SCORING);
  });
});

describe("getLessonDefaultDurationSettings", () => {
  it("returns the stored value when it matches the current shape", async () => {
    const custom = { ...DEFAULT_LESSON_DEFAULT_DURATION_SECONDS, quiz: 999 };
    mockGetSettingJson.mockResolvedValueOnce(custom);

    const result = await getLessonDefaultDurationSettings();

    expect(result).toEqual(custom);
  });

  it("falls back to the ECONOMY.md-derived defaults when nothing is seeded yet", async () => {
    mockGetSettingJson.mockResolvedValueOnce(null);

    const result = await getLessonDefaultDurationSettings();

    expect(result).toEqual({ quiz: 180, boss_quiz: 600, role_play: 420, doubt_zone: 300 });
  });

  it("falls back to defaults when the stored value no longer matches the shape", async () => {
    mockGetSettingJson.mockResolvedValueOnce({ garbage: true });

    const result = await getLessonDefaultDurationSettings();

    expect(result).toEqual(DEFAULT_LESSON_DEFAULT_DURATION_SECONDS);
  });
});

describe("updateLessonFlowScoringSettings", () => {
  it("writes the new value and logs the change with before/after", async () => {
    mockGetSettingJson.mockResolvedValueOnce(DEFAULT_LESSON_FLOW_SCORING);
    const next = { ...DEFAULT_LESSON_FLOW_SCORING, speedBonusXp: 25 };

    const result = await updateLessonFlowScoringSettings(ACTOR, next, META);

    expect(result).toEqual(next);
    expect(mockSetSettingJson).toHaveBeenCalledWith(
      LESSON_FLOW_SCORING_SETTINGS_KEY,
      next,
      expect.any(String),
    );
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        actorType: "staff",
        actorId: "staff_1",
        action: "settings.lesson_flow_scoring_updated",
        metadata: { previous: DEFAULT_LESSON_FLOW_SCORING, next },
      }),
    );
  });
});

// watchlist-update (owner-approved, internal/support use only): user ids
// exempted from isTradingUnlocked's world-progress gate.
describe("getTradingUnlockOverrideSettings", () => {
  it("returns the stored value when it matches the current shape", async () => {
    const custom = { userIds: ["c2d51380-27eb-4d0f-86f6-73e79898ef03"] };
    mockGetSettingJson.mockResolvedValueOnce(custom);

    const result = await getTradingUnlockOverrideSettings();

    expect(result).toEqual(custom);
  });

  it("falls back to an empty list when nothing is seeded yet", async () => {
    mockGetSettingJson.mockResolvedValueOnce(null);

    const result = await getTradingUnlockOverrideSettings();

    expect(result).toEqual(DEFAULT_TRADING_UNLOCK_OVERRIDE);
    expect(result.userIds).toEqual([]);
  });

  it("falls back to an empty list (never silently widening access) when the stored value no longer matches the shape", async () => {
    mockGetSettingJson.mockResolvedValueOnce({ garbage: true });

    const result = await getTradingUnlockOverrideSettings();

    expect(result).toEqual(DEFAULT_TRADING_UNLOCK_OVERRIDE);
  });
});

describe("updateTradingUnlockOverrideSettings", () => {
  it("writes the new value and logs the change with before/after", async () => {
    mockGetSettingJson.mockResolvedValueOnce(DEFAULT_TRADING_UNLOCK_OVERRIDE);
    const next = { userIds: ["c2d51380-27eb-4d0f-86f6-73e79898ef03"] };

    const result = await updateTradingUnlockOverrideSettings(ACTOR, next, META);

    expect(result).toEqual(next);
    expect(mockSetSettingJson).toHaveBeenCalledWith(
      TRADING_UNLOCK_OVERRIDE_SETTINGS_KEY,
      next,
      expect.any(String),
    );
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        actorType: "staff",
        actorId: "staff_1",
        action: "settings.trading_unlock_override_updated",
        targetType: "settings_kv",
        targetId: TRADING_UNLOCK_OVERRIDE_SETTINGS_KEY,
        metadata: { previous: DEFAULT_TRADING_UNLOCK_OVERRIDE, next },
      }),
    );
  });
});
