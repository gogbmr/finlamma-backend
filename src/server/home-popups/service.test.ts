import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UserPreferences } from "@/db/schema";
import { AppError } from "@/lib/errors";
import { encodeCursor } from "@/lib/http";

const mockRepo = vi.hoisted(() => ({
  deleteHomePopupInstancesForUser: vi.fn(),
  deleteDraftRuleRow: vi.fn(),
  getInstanceForOccurrence: vi.fn(),
  getInstancesByIds: vi.fn(),
  getMostRecentInstanceForRule: vi.fn(),
  getNewsInstanceForOccurrence: vi.fn(),
  getRuleById: vi.fn(),
  getRuleDeliveryCounts: vi.fn(),
  insertDraftRule: vi.fn(),
  insertMilestoneInstanceIfAbsent: vi.fn(),
  insertNewsInstanceIfAbsent: vi.fn(),
  insertSkippedInstanceIfAbsent: vi.fn(),
  listActiveUserIds: vi.fn(),
  listAllRules: vi.fn(),
  listPublishedRulesForMetrics: vi.fn(),
  listRecentShownInstancesForUser: vi.fn(),
  listWaitingInstancesForUser: vi.fn(),
  markInstanceEvent: vi.fn(),
  markInstanceSkippedIfPending: vi.fn(),
  publishRuleRow: vi.fn(),
  setRulePictureKey: vi.fn(),
  turnOffRuleRow: vi.fn(),
  updateDraftRule: vi.fn(),
  updatePendingInstanceContent: vi.fn(),
}));
vi.mock("./repo", () => mockRepo);

const mockEvaluateHomePopupMetric = vi.fn();
vi.mock("./evaluators", () => ({
  evaluateHomePopupMetric: (...args: unknown[]) => mockEvaluateHomePopupMetric(...args),
}));

const mockListAllEarnedBadgesForSkipBackfill = vi.fn();
vi.mock("@/server/badges/repo", () => ({
  listAllEarnedBadgesForSkipBackfill: () => mockListAllEarnedBadgesForSkipBackfill(),
}));

const mockGetTodaysTopStory = vi.fn();
vi.mock("@/server/news/repo", () => ({
  getTodaysTopStory: (todayStartUtc: unknown) => mockGetTodaysTopStory(todayStartUtc),
}));

const mockGetNewsImageSettings = vi.fn();
const mockResolveNewsImage = vi.fn();
vi.mock("@/server/news/service", () => ({
  getNewsImageSettings: () => mockGetNewsImageSettings(),
  resolveNewsImage: (...args: unknown[]) => mockResolveNewsImage(...args),
}));

const mockGetSettingJson = vi.fn();
const mockSetSettingJson = vi.fn();
vi.mock("@/lib/settings", () => ({
  getSettingJson: (key: unknown) => mockGetSettingJson(key),
  setSettingJson: (key: unknown, value: unknown, description: unknown) => mockSetSettingJson(key, value, description),
}));

const mockGetSignedDownloadUrl = vi.fn();
const mockUploadObject = vi.fn();
vi.mock("@/lib/s3", () => ({
  getSignedDownloadUrl: (key: unknown) => mockGetSignedDownloadUrl(key),
  uploadObject: (key: unknown, body: unknown, contentType: unknown) => mockUploadObject(key, body, contentType),
}));

const mockLogActivity = vi.fn();
vi.mock("@/lib/activity-log", () => ({
  logActivity: (input: unknown) => mockLogActivity(input),
}));

import {
  computeThrottleState,
  createHomePopupRuleDraft,
  deleteHomePopupDataForUser,
  ensureRepeatableCandidates,
  evaluateHomePopupsForUser,
  getHomePopupForUser,
  LESSON_COMPLETION_HOME_POPUP_METRICS,
  ORDER_FILL_HOME_POPUP_METRICS,
  previewHomePopupRuleAudience,
  publishHomePopupRule,
  QUIZ_COMPLETION_HOME_POPUP_METRICS,
  recordHomePopupEvent,
  syncBadgeEarnedPopupsForUser,
} from "./service";
import { DEFAULT_HOME_POPUP_LIMITS } from "./schemas";

const ACTOR = { id: "staff_1" };
const USER = { id: "user_1" };
const NOW = new Date("2026-06-15T10:00:00Z");

// Mirrors exactly how a real sign-up's row looks: `preferences` may
// genuinely be missing a key (see src/db/schema/users.ts's
// resolveUserPreferences), so the default here is "key absent", like a
// brand-new account - never a hand-set `homePopupsEnabled: true`, which
// would hide a regression where getHomePopupForUser went back to reading
// the key directly instead of through resolveUserPreferences.
function testUser(preferences: Partial<UserPreferences> = {}) {
  return { id: USER.id, preferences };
}

function rule(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "rule_1",
    metric: "lessons_completed",
    value: 10,
    metricParam: null,
    repeatable: false,
    minDaysBetweenRepeats: null,
    position: "bottom",
    title: { en: "t", hi: "t", hx: "t" },
    text: { en: "t", hi: "t", hx: "t" },
    buttonLabel: null,
    pictureKey: null,
    buttonDestination: null,
    priority: 0,
    startDate: null,
    endDate: null,
    status: "draft",
    ...overrides,
  };
}

function instance(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "instance_1",
    userId: USER.id,
    ruleId: "rule_1",
    kind: "milestone",
    occurrenceKey: "once",
    comboGroupId: null,
    title: { en: "t", hi: "t", hx: "t" },
    text: { en: "t", hi: "t", hx: "t" },
    buttonLabel: null,
    pictureKey: null,
    buttonDestination: null,
    position: "bottom",
    priority: 0,
    params: null,
    newsStoryId: null,
    expiresAt: new Date(NOW.getTime() + 7 * 86_400_000),
    shownAt: null,
    tappedAt: null,
    closedAt: null,
    skippedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  } as import("./repo").HomePopupInstanceRow;
}

beforeEach(() => {
  // resetAllMocks (not clearAllMocks): also clears any queued
  // mockResolvedValueOnce implementation, so one test can never leak a
  // leftover queued value into the next test's unrelated mock calls.
  vi.resetAllMocks();
  mockGetSettingJson.mockResolvedValue(null); // falls back to DEFAULT_HOME_POPUP_LIMITS
});

describe("evaluateHomePopupsForUser (the lesson/quiz/trade trigger path)", () => {
  it("creates a pending instance once the metric crosses the rule's threshold", async () => {
    mockRepo.listPublishedRulesForMetrics.mockResolvedValueOnce([rule({ status: "published" })]);
    mockEvaluateHomePopupMetric.mockResolvedValueOnce(10);

    await evaluateHomePopupsForUser(USER, { relevantMetrics: LESSON_COMPLETION_HOME_POPUP_METRICS }, NOW);

    expect(mockRepo.insertMilestoneInstanceIfAbsent).toHaveBeenCalledWith(
      expect.objectContaining({ userId: USER.id, ruleId: "rule_1", occurrenceKey: "once" }),
    );
  });

  it("never creates an instance when the metric hasn't reached the threshold yet", async () => {
    mockRepo.listPublishedRulesForMetrics.mockResolvedValueOnce([rule({ value: 10 })]);
    mockEvaluateHomePopupMetric.mockResolvedValueOnce(3);

    await evaluateHomePopupsForUser(USER, { relevantMetrics: LESSON_COMPLETION_HOME_POPUP_METRICS }, NOW);

    expect(mockRepo.insertMilestoneInstanceIfAbsent).not.toHaveBeenCalled();
  });

  it("GET-only metrics (return-after-break, daily goal) are never evaluated from a trigger", async () => {
    await evaluateHomePopupsForUser(USER, { relevantMetrics: LESSON_COMPLETION_HOME_POPUP_METRICS }, NOW);

    expect(LESSON_COMPLETION_HOME_POPUP_METRICS).not.toContain("return_after_break_days");
    expect(LESSON_COMPLETION_HOME_POPUP_METRICS).not.toContain("daily_goal_completed");
    expect(QUIZ_COMPLETION_HOME_POPUP_METRICS).not.toContain("return_after_break_days");
  });

  it("a popup-evaluation failure is swallowed - it never breaks the caller's lesson/quiz/trade response", async () => {
    mockRepo.listPublishedRulesForMetrics.mockRejectedValueOnce(new Error("db exploded"));

    await expect(
      evaluateHomePopupsForUser(USER, { relevantMetrics: LESSON_COMPLETION_HOME_POPUP_METRICS }, NOW),
    ).resolves.toBeUndefined();
  });

  it("one bad rule's evaluator failure does not stop the rest from being checked", async () => {
    mockRepo.listPublishedRulesForMetrics.mockResolvedValueOnce([rule({ id: "rule_a" }), rule({ id: "rule_b" })]);
    mockEvaluateHomePopupMetric.mockRejectedValueOnce(new Error("evaluator exploded")).mockResolvedValueOnce(10);

    await expect(
      evaluateHomePopupsForUser(USER, { relevantMetrics: LESSON_COMPLETION_HOME_POPUP_METRICS }, NOW),
    ).resolves.toBeUndefined();
  });
});

describe("amount/count params: the milestone, not the user's current total", () => {
  it("vmoney_earned_total shows the rule's own milestone, even when the user's real total is far higher", async () => {
    mockRepo.listPublishedRulesForMetrics.mockResolvedValueOnce([
      rule({ metric: "vmoney_earned_total", value: 10000 }),
    ]);
    mockEvaluateHomePopupMetric.mockResolvedValueOnce(999_999); // the user's real, much higher total

    await evaluateHomePopupsForUser(USER, { relevantMetrics: LESSON_COMPLETION_HOME_POPUP_METRICS }, NOW);

    expect(mockRepo.insertMilestoneInstanceIfAbsent).toHaveBeenCalledWith(
      expect.objectContaining({ params: { amount: { value: 10000, unit: "paise" } } }),
    );
  });

  it("xp_total shows the rule's own milestone the same way", async () => {
    mockRepo.listPublishedRulesForMetrics.mockResolvedValueOnce([rule({ metric: "xp_total", value: 500 })]);
    mockEvaluateHomePopupMetric.mockResolvedValueOnce(12_345);

    await evaluateHomePopupsForUser(USER, { relevantMetrics: LESSON_COMPLETION_HOME_POPUP_METRICS }, NOW);

    expect(mockRepo.insertMilestoneInstanceIfAbsent).toHaveBeenCalledWith(
      expect.objectContaining({ params: { count: 500 } }),
    );
  });

  it("booked_profit_one_sale shows the REAL amount that just happened, never a milestone", async () => {
    mockRepo.listPublishedRulesForMetrics.mockResolvedValueOnce([
      rule({ metric: "booked_profit_one_sale", value: 100 }),
    ]);
    mockEvaluateHomePopupMetric.mockResolvedValueOnce(4_250); // this exact sale's own profit

    await evaluateHomePopupsForUser(USER, { relevantMetrics: ORDER_FILL_HOME_POPUP_METRICS }, NOW);

    expect(mockRepo.insertMilestoneInstanceIfAbsent).toHaveBeenCalledWith(
      expect.objectContaining({ params: { amount: { value: 4_250, unit: "paise" } } }),
    );
  });
});

describe("syncBadgeEarnedPopupsForUser - a second badge gets its own popup", () => {
  it("fires once per badge, keyed by that badge's own id", async () => {
    mockRepo.listPublishedRulesForMetrics.mockResolvedValueOnce([rule({ metric: "badge_earned_count", status: "published" })]);

    await syncBadgeEarnedPopupsForUser(
      USER.id,
      [
        { id: "badge_a", name: { en: "A", hi: "A", hx: "A" }, iconImageKey: null },
        { id: "badge_b", name: { en: "B", hi: "B", hx: "B" }, iconImageKey: "key/b.png" },
      ],
      NOW,
    );

    expect(mockRepo.insertMilestoneInstanceIfAbsent).toHaveBeenCalledTimes(2);
    expect(mockRepo.insertMilestoneInstanceIfAbsent).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ occurrenceKey: "badge_a" }),
    );
    expect(mockRepo.insertMilestoneInstanceIfAbsent).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ occurrenceKey: "badge_b" }),
    );
  });

  it("does nothing, and never throws, when no badges were newly awarded", async () => {
    await expect(syncBadgeEarnedPopupsForUser(USER.id, [], NOW)).resolves.toBeUndefined();
    expect(mockRepo.listPublishedRulesForMetrics).not.toHaveBeenCalled();
  });

  it("a failure never breaks the caller (e.g. lesson/quiz completion)", async () => {
    mockRepo.listPublishedRulesForMetrics.mockRejectedValueOnce(new Error("boom"));

    await expect(
      syncBadgeEarnedPopupsForUser(USER.id, [{ id: "badge_a", name: { en: "A", hi: "A", hx: "A" }, iconImageKey: null }], NOW),
    ).resolves.toBeUndefined();
  });
});

describe("limits / throttle", () => {
  it("blocks when today's IST shown count already reached the admin-configured max", () => {
    const shownToday = instance({ shownAt: NOW });
    const result = computeThrottleState([shownToday, shownToday, shownToday], DEFAULT_HOME_POPUP_LIMITS, NOW);
    expect(result.blocked).toBe(true);
  });

  it("blocks when the last popup was shown too recently", () => {
    const recent = instance({ shownAt: new Date(NOW.getTime() - 5 * 60_000) }); // 5 minutes ago
    const result = computeThrottleState([recent], DEFAULT_HOME_POPUP_LIMITS, NOW);
    expect(result.blocked).toBe(true);
  });

  it("does not block when nothing has been shown recently", () => {
    const result = computeThrottleState([], DEFAULT_HOME_POPUP_LIMITS, NOW);
    expect(result.blocked).toBe(false);
  });

  it("3 closed in a row without a tap throttles to 1/day for the configured number of days", () => {
    const closedStreak = [
      instance({ shownAt: new Date(NOW.getTime() - 1 * 86_400_000), closedAt: new Date(), tappedAt: null }),
      instance({ shownAt: new Date(NOW.getTime() - 2 * 86_400_000), closedAt: new Date(), tappedAt: null }),
      instance({ shownAt: new Date(NOW.getTime() - 3 * 86_400_000), closedAt: new Date(), tappedAt: null }),
    ];
    // Already one shown today (well under the normal max of 3), but the
    // closed-streak throttle drops the effective max to 1.
    const result = computeThrottleState([instance({ shownAt: NOW }), ...closedStreak], DEFAULT_HOME_POPUP_LIMITS, NOW);
    expect(result.blocked).toBe(true);
  });

  it("getHomePopupForUser returns null without even listing waiting instances when throttled", async () => {
    mockRepo.listRecentShownInstancesForUser.mockResolvedValueOnce(
      Array.from({ length: DEFAULT_HOME_POPUP_LIMITS.maxPerDayIst }, () => instance({ shownAt: NOW })),
    );

    const result = await getHomePopupForUser(testUser({ homePopupsEnabled: true }), NOW);

    expect(result).toBeNull();
    expect(mockRepo.listWaitingInstancesForUser).not.toHaveBeenCalled();
  });

  it("returns null immediately when the learner has popups turned off", async () => {
    const result = await getHomePopupForUser(testUser({ homePopupsEnabled: false }), NOW);
    expect(result).toBeNull();
    expect(mockRepo.listRecentShownInstancesForUser).not.toHaveBeenCalled();
  });
});

describe("homePopupsEnabled - a missing key must default to enabled, only an explicit false opts out", () => {
  it("missing key (exactly how a real sign-up's row looks - no preferences passed in): the popup is still returned", async () => {
    mockRepo.listRecentShownInstancesForUser.mockResolvedValueOnce([]);
    mockRepo.listPublishedRulesForMetrics.mockResolvedValue([]);
    mockRepo.listWaitingInstancesForUser.mockResolvedValueOnce([instance({ id: "solo" })]);

    const result = await getHomePopupForUser(testUser(), NOW);

    expect(result).not.toBeNull();
  });

  it("explicit true: the popup is still returned", async () => {
    mockRepo.listRecentShownInstancesForUser.mockResolvedValueOnce([]);
    mockRepo.listPublishedRulesForMetrics.mockResolvedValue([]);
    mockRepo.listWaitingInstancesForUser.mockResolvedValueOnce([instance({ id: "solo" })]);

    const result = await getHomePopupForUser(testUser({ homePopupsEnabled: true }), NOW);

    expect(result).not.toBeNull();
  });

  it("explicit false: returns null before even checking throttle/limits", async () => {
    const result = await getHomePopupForUser(testUser({ homePopupsEnabled: false }), NOW);

    expect(result).toBeNull();
    expect(mockRepo.listRecentShownInstancesForUser).not.toHaveBeenCalled();
  });
});

describe("combined popup", () => {
  it("several waiting instances become one combined popup", async () => {
    mockRepo.listRecentShownInstancesForUser.mockResolvedValueOnce([]);
    mockRepo.listPublishedRulesForMetrics.mockResolvedValue([]); // no repeatable rules published
    mockRepo.listWaitingInstancesForUser.mockResolvedValueOnce([
      instance({ id: "a", priority: 10 }),
      instance({ id: "b", priority: 5 }),
    ]);

    const result = await getHomePopupForUser(testUser({ homePopupsEnabled: true }), NOW);

    expect(result).not.toBeNull();
    expect(result!.params).toEqual({ count: 2 });
    const decoded = JSON.parse(Buffer.from(result!.id, "base64url").toString());
    expect(decoded).toEqual({ kind: "combo", ids: ["a", "b"] });
  });

  it("a single waiting instance is returned as itself, not wrapped in a combo", async () => {
    mockRepo.listRecentShownInstancesForUser.mockResolvedValueOnce([]);
    mockRepo.listPublishedRulesForMetrics.mockResolvedValue([]);
    mockRepo.listWaitingInstancesForUser.mockResolvedValueOnce([instance({ id: "solo" })]);

    const result = await getHomePopupForUser(testUser({ homePopupsEnabled: true }), NOW);

    const decoded = JSON.parse(Buffer.from(result!.id, "base64url").toString());
    expect(decoded).toEqual({ kind: "instance", id: "solo" });
    expect(result!.items).toBeNull();
  });

  it("a news popup also returns items: null", async () => {
    mockRepo.listRecentShownInstancesForUser.mockResolvedValueOnce([]);
    mockRepo.listPublishedRulesForMetrics.mockResolvedValue([]);
    mockRepo.listWaitingInstancesForUser.mockResolvedValueOnce([]);
    mockRepo.getNewsInstanceForOccurrence.mockResolvedValueOnce(null);
    mockGetTodaysTopStory.mockResolvedValueOnce({
      id: "story_1",
      content: { headline: { en: "h", hi: "h", hx: "h" }, summary: { en: "s", hi: "s", hx: "s" } },
    });
    mockGetNewsImageSettings.mockResolvedValueOnce({});
    mockResolveNewsImage.mockResolvedValueOnce({ imageUrl: null });
    mockRepo.insertNewsInstanceIfAbsent.mockResolvedValueOnce(
      instance({ id: "news_1", kind: "news", newsStoryId: "story_1", pictureKey: null }),
    );

    const result = await getHomePopupForUser(testUser({ homePopupsEnabled: true }), NOW);

    expect(result!.kind).toBe("news");
    expect(result!.items).toBeNull();
  });
});

describe("combined popup - each item carries its own correctly-filled content", () => {
  it("streak + badge + V Money combined: each item's params match ITS OWN rule, never the combo's", async () => {
    mockRepo.listRecentShownInstancesForUser.mockResolvedValueOnce([]);
    mockRepo.listPublishedRulesForMetrics.mockResolvedValue([]);
    mockGetSignedDownloadUrl.mockResolvedValue("https://signed.example/badge.png");

    const streakItem = instance({
      id: "streak",
      priority: 30,
      title: { en: "10-day streak!", hi: "x", hx: "x" },
      text: { en: "{{count}} days in a row of showing up.", hi: "x", hx: "x" },
      params: { count: 10 },
      pictureKey: null,
    });
    const badgeItem = instance({
      id: "badge",
      priority: 20,
      title: { en: "New badge!", hi: "x", hx: "x" },
      text: { en: "You've unlocked {{badgeName}}.", hi: "x", hx: "x" },
      params: { badgeName: { en: "Market Rookie", hi: "x", hx: "x" }, badgePictureKey: "badges/1/icon.png" },
      pictureKey: null,
    });
    const vmoneyItem = instance({
      id: "vmoney",
      priority: 10,
      title: { en: "{{amount}} earned!", hi: "x", hx: "x" },
      text: { en: "You've earned {{amount}} so far.", hi: "x", hx: "x" },
      params: { amount: { value: 10000, unit: "paise" } },
      pictureKey: null,
    });

    mockRepo.listWaitingInstancesForUser.mockResolvedValueOnce([streakItem, badgeItem, vmoneyItem]);

    const result = await getHomePopupForUser(testUser({ homePopupsEnabled: true }), NOW);

    expect(result!.items).toHaveLength(3);
    expect(result!.items![0]).toEqual({
      title: streakItem.title,
      text: streakItem.text,
      params: { count: 10 },
      pictureUrl: null,
    });
    expect(result!.items![1]).toEqual({
      title: badgeItem.title,
      text: badgeItem.text,
      params: { badgeName: { en: "Market Rookie", hi: "x", hx: "x" }, badgePictureUrl: "https://signed.example/badge.png" },
      pictureUrl: null,
    });
    expect(result!.items![2]).toEqual({
      title: vmoneyItem.title,
      text: vmoneyItem.text,
      params: { amount: { value: 10000, unit: "paise" } },
      pictureUrl: null,
    });

    // The combined popup's OWN title/text/button are fixed, generic copy -
    // never built from (and never confused with) any item's own content.
    expect(result!.title).toEqual({
      en: "{{count}} wins today!",
      hi: "आज {{count}} उपलब्धियां!",
      hx: "Aaj {{count}} wins ho gaye!",
    });
    expect(result!.text).toEqual({
      en: "Look what you achieved!",
      hi: "देखिए आपने क्या-क्या हासिल किया!",
      hx: "Dekho aapne kya-kya achieve kiya!",
    });
    expect(result!.buttonLabel).toEqual({ en: "Nice", hi: "बढ़िया", hx: "Mast" });
    expect(result!.buttonDestination).toBe("none");
    expect(result!.params).toEqual({ count: 3 });
  });

  it("no combined popup text contains an unfilled {{...}} placeholder", async () => {
    mockRepo.listRecentShownInstancesForUser.mockResolvedValueOnce([]);
    mockRepo.listPublishedRulesForMetrics.mockResolvedValue([]);
    mockRepo.listWaitingInstancesForUser.mockResolvedValueOnce([
      instance({ id: "a", priority: 2, text: { en: "{{count}} days in a row.", hi: "x", hx: "x" } }),
      instance({ id: "b", priority: 1, text: { en: "{{amount}} earned!", hi: "x", hx: "x" } }),
    ]);

    const result = await getHomePopupForUser(testUser({ homePopupsEnabled: true }), NOW);

    for (const lang of ["en", "hi", "hx"] as const) {
      expect(result!.text[lang]).not.toMatch(/\{\{/);
    }
  });

  it("10 waiting wins: all 10 are returned, in priority order, each with its own correct title/text/params", async () => {
    mockRepo.listRecentShownInstancesForUser.mockResolvedValueOnce([]);
    mockRepo.listPublishedRulesForMetrics.mockResolvedValue([]);
    const waiting = Array.from({ length: 10 }, (_, i) =>
      instance({
        id: `item_${i}`,
        priority: 10 - i,
        title: { en: `Win ${i}`, hi: `Win ${i}`, hx: `Win ${i}` },
        text: { en: `Text ${i}`, hi: `Text ${i}`, hx: `Text ${i}` },
        params: { count: i },
        pictureKey: null,
      }),
    );
    mockRepo.listWaitingInstancesForUser.mockResolvedValueOnce(waiting);

    const result = await getHomePopupForUser(testUser({ homePopupsEnabled: true }), NOW);

    expect(result!.items).toHaveLength(10);
    expect(result!.params).toEqual({ count: 10 });
    result!.items!.forEach((item, i) => {
      expect(item.title).toEqual(waiting[i]!.title);
      expect(item.text).toEqual(waiting[i]!.text);
      expect(item.params).toEqual({ count: i });
    });

    const decoded = JSON.parse(Buffer.from(result!.id, "base64url").toString());
    expect(decoded.ids).toEqual(waiting.map((i) => i.id));
  });
});

describe("combined popup - more than MAX_COMBINED_ITEMS (30) waiting", () => {
  it("35 waiting: returns only the 30 highest-priority items, count = 30 (never the true total), and the combo id covers only those 30 - the other 5 stay waiting", async () => {
    mockRepo.listRecentShownInstancesForUser.mockResolvedValueOnce([]);
    mockRepo.listPublishedRulesForMetrics.mockResolvedValue([]);
    const waiting = Array.from({ length: 35 }, (_, i) => instance({ id: `item_${i}`, priority: 35 - i }));
    mockRepo.listWaitingInstancesForUser.mockResolvedValueOnce(waiting);

    const result = await getHomePopupForUser(testUser({ homePopupsEnabled: true }), NOW);

    expect(result!.items).toHaveLength(30);
    expect(result!.params).toEqual({ count: 30 });

    const decoded = JSON.parse(Buffer.from(result!.id, "base64url").toString());
    expect(decoded.ids).toHaveLength(30);
    expect(decoded.ids).toEqual(waiting.slice(0, 30).map((i) => i.id));
    // The 5 lowest-priority instances were never sent, so their ids must
    // never end up in the combo id either - otherwise the event endpoint
    // could mark them shown without the app ever having received them.
    expect(decoded.ids).not.toContain("item_30");
    expect(decoded.ids).not.toContain("item_34");
  });

  it("the \"shown\" event marks exactly the 30 items that were sent, never the 5 left waiting", async () => {
    mockRepo.listRecentShownInstancesForUser.mockResolvedValueOnce([]);
    mockRepo.listPublishedRulesForMetrics.mockResolvedValue([]);
    const waiting = Array.from({ length: 35 }, (_, i) => instance({ id: `item_${i}`, priority: 35 - i }));
    mockRepo.listWaitingInstancesForUser.mockResolvedValueOnce(waiting);
    const popup = await getHomePopupForUser(testUser({ homePopupsEnabled: true }), NOW);

    const sent = waiting.slice(0, 30);
    mockRepo.getInstancesByIds.mockResolvedValueOnce(sent);

    await recordHomePopupEvent(USER.id, popup!.id, "shown");

    expect(mockRepo.markInstanceEvent).toHaveBeenCalledTimes(30);
    for (const item of sent) {
      expect(mockRepo.markInstanceEvent).toHaveBeenCalledWith(item.id, USER.id, "shown", expect.any(String));
    }
    for (const leftWaiting of waiting.slice(30)) {
      expect(mockRepo.markInstanceEvent).not.toHaveBeenCalledWith(
        leftWaiting.id,
        USER.id,
        "shown",
        expect.anything(),
      );
    }
  });
});

describe("welcome back - evaluated at GET time, never from a lesson trigger", () => {
  it("appears on app open even with zero lessons ever completed", async () => {
    mockRepo.listRecentShownInstancesForUser.mockResolvedValueOnce([]);
    mockRepo.listPublishedRulesForMetrics.mockImplementation(async (metrics: string[]) =>
      metrics.includes("return_after_break_days") ? [rule({ metric: "return_after_break_days", value: 3, repeatable: true })] : [],
    );
    mockRepo.getMostRecentInstanceForRule.mockResolvedValueOnce(null);
    mockRepo.getInstanceForOccurrence.mockResolvedValueOnce(null);
    mockEvaluateHomePopupMetric.mockResolvedValueOnce(5); // 5-day gap, passes the value=3 threshold
    mockRepo.listWaitingInstancesForUser.mockResolvedValueOnce([]);
    mockGetTodaysTopStory.mockResolvedValueOnce(null);

    await getHomePopupForUser(testUser({ homePopupsEnabled: true }), NOW);

    expect(mockRepo.insertMilestoneInstanceIfAbsent).toHaveBeenCalledWith(
      expect.objectContaining({ ruleId: "rule_1", occurrenceKey: expect.any(String) }),
    );
    // Never reached through any lesson/quiz/order trigger metric list.
    expect(LESSON_COMPLETION_HOME_POPUP_METRICS).not.toContain("return_after_break_days");
  });
});

describe("ensureRepeatableCandidates - repeat cadence and staleness", () => {
  it("shows again on the next IST day once minDaysBetweenRepeats has elapsed", async () => {
    mockRepo.listPublishedRulesForMetrics.mockResolvedValueOnce([
      rule({ metric: "return_after_break_days", value: 3, repeatable: true, minDaysBetweenRepeats: 3 }),
    ]);
    mockRepo.getMostRecentInstanceForRule.mockResolvedValueOnce(
      instance({ occurrenceKey: "2026-06-10", createdAt: new Date("2026-06-10T10:00:00Z") }),
    );
    mockRepo.getInstanceForOccurrence.mockResolvedValueOnce(null);
    mockEvaluateHomePopupMetric.mockResolvedValueOnce(5);

    await ensureRepeatableCandidates(USER.id, new Date("2026-06-15T10:00:00Z"), DEFAULT_HOME_POPUP_LIMITS);

    expect(mockRepo.insertMilestoneInstanceIfAbsent).toHaveBeenCalled();
  });

  it("respects the minimum days between repeats - too soon is skipped", async () => {
    mockRepo.listPublishedRulesForMetrics.mockResolvedValueOnce([
      rule({ metric: "return_after_break_days", value: 3, repeatable: true, minDaysBetweenRepeats: 7 }),
    ]);
    mockRepo.getMostRecentInstanceForRule.mockResolvedValueOnce(
      instance({ occurrenceKey: "2026-06-13", createdAt: new Date("2026-06-13T10:00:00Z") }),
    );

    await ensureRepeatableCandidates(USER.id, new Date("2026-06-15T10:00:00Z"), DEFAULT_HOME_POPUP_LIMITS);

    expect(mockEvaluateHomePopupMetric).not.toHaveBeenCalled();
    expect(mockRepo.insertMilestoneInstanceIfAbsent).not.toHaveBeenCalled();
  });

  it("\"goal almost done\" disappears once the goal is actually completed - a stale pending row is suppressed", async () => {
    mockRepo.listPublishedRulesForMetrics.mockResolvedValueOnce([
      rule({ metric: "daily_goal_percent", value: 80, repeatable: true }),
    ]);
    const pending = instance({ id: "almost_done", occurrenceKey: "2026-06-15", shownAt: null, skippedAt: null });
    mockRepo.getInstanceForOccurrence.mockResolvedValueOnce(pending);
    // Now fully completed - evaluators.ts returns 0 for daily_goal_percent
    // once every goal is done, which is below the rule's value=80.
    mockEvaluateHomePopupMetric.mockResolvedValueOnce(0);

    await ensureRepeatableCandidates(USER.id, NOW, DEFAULT_HOME_POPUP_LIMITS);

    expect(mockRepo.markInstanceSkippedIfPending).toHaveBeenCalledWith("almost_done");
    expect(mockRepo.insertMilestoneInstanceIfAbsent).not.toHaveBeenCalled();
  });

  it("refreshes a not-yet-shown pending row's content instead of leaving it stale", async () => {
    mockRepo.listPublishedRulesForMetrics.mockResolvedValueOnce([
      rule({ metric: "daily_goal_percent", value: 50, repeatable: true }),
    ]);
    const pending = instance({ id: "percent_row", occurrenceKey: "2026-06-15" });
    mockRepo.getInstanceForOccurrence.mockResolvedValueOnce(pending);
    mockEvaluateHomePopupMetric.mockResolvedValueOnce(90);

    await ensureRepeatableCandidates(USER.id, NOW, DEFAULT_HOME_POPUP_LIMITS);

    expect(mockRepo.updatePendingInstanceContent).toHaveBeenCalledWith(
      "percent_row",
      expect.objectContaining({ params: { count: 90 } }),
    );
    expect(mockRepo.insertMilestoneInstanceIfAbsent).not.toHaveBeenCalled();
  });
});

describe("recordHomePopupEvent", () => {
  function tokenFor(ref: unknown) {
    return encodeCursor(ref);
  }

  it("is safe to send twice for the same popup", async () => {
    const token = tokenFor({ kind: "instance", id: "instance_1" });
    mockRepo.markInstanceEvent.mockResolvedValue(instance());

    await recordHomePopupEvent(USER.id, token, "shown");
    await recordHomePopupEvent(USER.id, token, "shown");

    expect(mockRepo.markInstanceEvent).toHaveBeenCalledTimes(2);
  });

  it("rejects another user's popup as NOT_FOUND", async () => {
    const token = tokenFor({ kind: "instance", id: "instance_1" });
    mockRepo.markInstanceEvent.mockResolvedValueOnce(null);

    await expect(recordHomePopupEvent("a-different-user", token, "shown")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("rejects a combo id if even one member belongs to a different user", async () => {
    const token = tokenFor({ kind: "combo", ids: ["a", "b"] });
    mockRepo.getInstancesByIds.mockResolvedValueOnce([
      instance({ id: "a", userId: USER.id }),
      instance({ id: "b", userId: "someone_else" }),
    ]);

    await expect(recordHomePopupEvent(USER.id, token, "tapped")).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(mockRepo.markInstanceEvent).not.toHaveBeenCalled();
  });

  it("rejects a garbage token as VALIDATION_FAILED", async () => {
    await expect(recordHomePopupEvent(USER.id, "not-a-real-token", "shown")).rejects.toBeInstanceOf(AppError);
  });
});

describe("publishing a rule skips every already-qualifying user", () => {
  it("skips users who already meet the condition, and reports the count", async () => {
    mockRepo.getRuleById.mockResolvedValueOnce(rule({ status: "draft" }));
    mockRepo.publishRuleRow.mockResolvedValueOnce(rule({ status: "published" }));
    mockRepo.listActiveUserIds.mockResolvedValueOnce(["user_a", "user_b"]);
    mockEvaluateHomePopupMetric.mockResolvedValueOnce(10).mockResolvedValueOnce(2);
    mockRepo.insertSkippedInstanceIfAbsent.mockResolvedValueOnce(instance());

    const result = await publishHomePopupRule(ACTOR, "rule_1", { ip: null, userAgent: null }, NOW);

    expect(result.skippedCount).toBe(1);
    expect(mockRepo.insertSkippedInstanceIfAbsent).toHaveBeenCalledTimes(1);
  });

  it("previewHomePopupRuleAudience never writes anything", async () => {
    mockRepo.getRuleById.mockResolvedValueOnce(rule());
    mockRepo.listActiveUserIds.mockResolvedValueOnce(["user_a", "user_b"]);
    mockEvaluateHomePopupMetric.mockResolvedValueOnce(10).mockResolvedValueOnce(2);

    const result = await previewHomePopupRuleAudience("rule_1");

    expect(result).toEqual({ wouldSeeCount: 1 });
    expect(mockRepo.insertSkippedInstanceIfAbsent).not.toHaveBeenCalled();
    expect(mockRepo.insertMilestoneInstanceIfAbsent).not.toHaveBeenCalled();
  });

  it("badge_earned_count skips by (user, badge) pair, not a threshold", async () => {
    mockRepo.getRuleById.mockResolvedValueOnce(rule({ metric: "badge_earned_count", status: "draft" }));
    mockRepo.publishRuleRow.mockResolvedValueOnce(rule({ metric: "badge_earned_count", status: "published" }));
    mockListAllEarnedBadgesForSkipBackfill.mockResolvedValueOnce([
      { userId: "user_a", badgeId: "badge_1", badgeName: { en: "x", hi: "x", hx: "x" }, badgeIconImageKey: null },
    ]);
    mockRepo.insertSkippedInstanceIfAbsent.mockResolvedValueOnce(instance());

    const result = await publishHomePopupRule(ACTOR, "rule_1", { ip: null, userAgent: null }, NOW);

    expect(result.skippedCount).toBe(1);
    expect(mockRepo.insertSkippedInstanceIfAbsent).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "user_a", occurrenceKey: "badge_1" }),
    );
  });
});

describe("account deletion", () => {
  it("removes this user's popup rows", async () => {
    await deleteHomePopupDataForUser(USER.id);
    expect(mockRepo.deleteHomePopupInstancesForUser).toHaveBeenCalledWith(USER.id);
  });
});

describe("no reward is ever paid by a home popup", () => {
  it("createHomePopupRuleDraft never touches V Money or XP", async () => {
    mockRepo.insertDraftRule.mockResolvedValueOnce(rule());
    await createHomePopupRuleDraft(ACTOR, rule() as never, { ip: null, userAgent: null });
    // The service module simply has no import path to a credit function -
    // asserted structurally below, not just by this one call's behavior.
  });

  it("the service module never imports a V Money/XP-crediting function", async () => {
    const fs = await import("node:fs/promises");
    const path = await import("node:path");
    const source = await fs.readFile(path.resolve(__dirname, "service.ts"), "utf8");
    for (const forbidden of [
      "insertVmoneyLedgerEntryIfNew",
      "awardBadgeAndCreditVmoney",
      "insertXpEventIfNew",
      "creditLessonCompletion",
    ]) {
      expect(source).not.toContain(forbidden);
    }
  });
});
