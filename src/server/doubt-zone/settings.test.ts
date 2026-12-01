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

const mockIsActiveStaffEmail = vi.fn();
vi.mock("./repo", () => ({
  isActiveStaffEmail: (email: unknown) => mockIsActiveStaffEmail(email),
}));

import {
  getDoubtZoneAccessSettings,
  getDoubtZoneSafetySettings,
  isDoubtZoneEnabledForUser,
  requireDoubtZoneEnabled,
  updateDoubtZoneAccessSettings,
  updateDoubtZoneSafetySettings,
} from "./settings";
import {
  DEFAULT_DOUBT_ZONE_ACCESS_SETTINGS,
  DEFAULT_DOUBT_ZONE_SAFETY_SETTINGS,
  DOUBT_ZONE_ACCESS_SETTINGS_KEY,
  DOUBT_ZONE_SAFETY_SETTINGS_KEY,
} from "./schemas";

const ACTOR = { id: "staff_1" };
const META = { ip: "1.2.3.4", userAgent: "test-agent" };

beforeEach(() => {
  vi.clearAllMocks();
  mockIsActiveStaffEmail.mockResolvedValue(false);
});

describe("getDoubtZoneSafetySettings", () => {
  it("returns the stored value when it matches the current shape", async () => {
    const custom = { ...DEFAULT_DOUBT_ZONE_SAFETY_SETTINGS, perLearnerDailyMessageCap: 10 };
    mockGetSettingJson.mockResolvedValueOnce(custom);

    const result = await getDoubtZoneSafetySettings();

    expect(result).toEqual(custom);
  });

  it("falls back to defaults when nothing is seeded yet", async () => {
    mockGetSettingJson.mockResolvedValueOnce(null);

    const result = await getDoubtZoneSafetySettings();

    expect(result).toEqual(DEFAULT_DOUBT_ZONE_SAFETY_SETTINGS);
  });

  it("falls back to defaults (never disabling the safety redirect) when the stored value doesn't match the schema", async () => {
    mockGetSettingJson.mockResolvedValueOnce({ garbage: true });

    const result = await getDoubtZoneSafetySettings();

    expect(result).toEqual(DEFAULT_DOUBT_ZONE_SAFETY_SETTINGS);
  });
});

describe("updateDoubtZoneSafetySettings", () => {
  it("writes the new value and logs the change with before/after", async () => {
    mockGetSettingJson.mockResolvedValueOnce(DEFAULT_DOUBT_ZONE_SAFETY_SETTINGS);
    const next = { ...DEFAULT_DOUBT_ZONE_SAFETY_SETTINGS, flagOnAnySignal: false };

    const result = await updateDoubtZoneSafetySettings(ACTOR, next, META);

    expect(result).toEqual(next);
    expect(mockSetSettingJson).toHaveBeenCalledWith(DOUBT_ZONE_SAFETY_SETTINGS_KEY, next, expect.any(String));
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        actorType: "staff",
        actorId: "staff_1",
        action: "settings.doubt_zone_safety_updated",
        targetType: "settings_kv",
        targetId: DOUBT_ZONE_SAFETY_SETTINGS_KEY,
        metadata: { previous: DEFAULT_DOUBT_ZONE_SAFETY_SETTINGS, next },
        ip: "1.2.3.4",
        userAgent: "test-agent",
      }),
    );
  });
});

// App asks batch, item C4 (free-llm-groq: widened to a staff+allowlist
// rollout gate - see schemas.ts's own comment on DoubtZoneAccessSettingsSchema).
describe("getDoubtZoneAccessSettings", () => {
  it("falls back to OFF/empty defaults when unseeded", async () => {
    mockGetSettingJson.mockResolvedValueOnce(null);

    expect(await getDoubtZoneAccessSettings()).toEqual(DEFAULT_DOUBT_ZONE_ACCESS_SETTINGS);
  });

  it("falls back to OFF/empty defaults (fails closed) when the stored value doesn't match the schema", async () => {
    mockGetSettingJson.mockResolvedValueOnce({ enabledForEveryone: "yes" });

    expect(await getDoubtZoneAccessSettings()).toEqual(DEFAULT_DOUBT_ZONE_ACCESS_SETTINGS);
  });

  it("returns the stored value once an admin has set it", async () => {
    const custom = { enabledForEveryone: false, allowlistEmails: ["deepakbmr07@gmail.com"] };
    mockGetSettingJson.mockResolvedValueOnce(custom);

    expect(await getDoubtZoneAccessSettings()).toEqual(custom);
  });
});

describe("updateDoubtZoneAccessSettings", () => {
  it("writes the new value and logs the change with before/after", async () => {
    mockGetSettingJson.mockResolvedValueOnce(DEFAULT_DOUBT_ZONE_ACCESS_SETTINGS);
    const next = { enabledForEveryone: false, allowlistEmails: ["deepakbmr07@gmail.com"] };

    const result = await updateDoubtZoneAccessSettings(ACTOR, next, META);

    expect(result).toEqual(next);
    expect(mockSetSettingJson).toHaveBeenCalledWith(DOUBT_ZONE_ACCESS_SETTINGS_KEY, next, expect.any(String));
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        actorType: "staff",
        actorId: "staff_1",
        action: "settings.doubt_zone_access_updated",
        targetType: "settings_kv",
        targetId: DOUBT_ZONE_ACCESS_SETTINGS_KEY,
        metadata: { previous: DEFAULT_DOUBT_ZONE_ACCESS_SETTINGS, next },
      }),
    );
  });
});

describe("isDoubtZoneEnabledForUser", () => {
  it("is false for an unrecognized email when nothing is enabled (default)", async () => {
    mockGetSettingJson.mockResolvedValueOnce(DEFAULT_DOUBT_ZONE_ACCESS_SETTINGS);

    expect(await isDoubtZoneEnabledForUser("random@example.com")).toBe(false);
  });

  it("is true for everyone once enabledForEveryone is on", async () => {
    mockGetSettingJson.mockResolvedValueOnce({ enabledForEveryone: true, allowlistEmails: [] });

    expect(await isDoubtZoneEnabledForUser("random@example.com")).toBe(true);
  });

  it("is true for an email on the allowlist, even with enabledForEveryone off", async () => {
    mockGetSettingJson.mockResolvedValueOnce({ enabledForEveryone: false, allowlistEmails: ["deepakbmr07@gmail.com"] });

    expect(await isDoubtZoneEnabledForUser("deepakbmr07@gmail.com")).toBe(true);
  });

  // The user's explicit requirement: everyone else stays OFF exactly as today.
  it("is false for an email that is NOT on the allowlist, not staff, and enabledForEveryone is off", async () => {
    mockGetSettingJson.mockResolvedValueOnce({ enabledForEveryone: false, allowlistEmails: ["deepakbmr07@gmail.com"] });
    mockIsActiveStaffEmail.mockResolvedValueOnce(false);

    expect(await isDoubtZoneEnabledForUser("someone-else@example.com")).toBe(false);
  });

  it("is true for an active staff member's email, even with enabledForEveryone off and an empty allowlist", async () => {
    mockGetSettingJson.mockResolvedValueOnce(DEFAULT_DOUBT_ZONE_ACCESS_SETTINGS);
    mockIsActiveStaffEmail.mockResolvedValueOnce(true);

    expect(await isDoubtZoneEnabledForUser("staffer@finlamma.in")).toBe(true);
  });

  it("is false for a null email (no staff check possible) when nothing else is enabled", async () => {
    mockGetSettingJson.mockResolvedValueOnce(DEFAULT_DOUBT_ZONE_ACCESS_SETTINGS);

    expect(await isDoubtZoneEnabledForUser(null)).toBe(false);
    expect(mockIsActiveStaffEmail).toHaveBeenCalledWith(null);
  });
});

describe("requireDoubtZoneEnabled", () => {
  it("throws DOUBT_ZONE_DISABLED when nothing allows this user (unseeded default)", async () => {
    mockGetSettingJson.mockResolvedValueOnce(null);

    await expect(requireDoubtZoneEnabled("random@example.com")).rejects.toMatchObject({
      code: "DOUBT_ZONE_DISABLED",
      status: 403,
    });
  });

  it("resolves without throwing when enabledForEveryone is true", async () => {
    mockGetSettingJson.mockResolvedValueOnce({ enabledForEveryone: true, allowlistEmails: [] });

    await expect(requireDoubtZoneEnabled("random@example.com")).resolves.toBeUndefined();
  });

  it("resolves without throwing for an allowlisted email", async () => {
    mockGetSettingJson.mockResolvedValueOnce({ enabledForEveryone: false, allowlistEmails: ["deepakbmr07@gmail.com"] });

    await expect(requireDoubtZoneEnabled("deepakbmr07@gmail.com")).resolves.toBeUndefined();
  });
});
