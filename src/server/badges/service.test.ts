import { beforeEach, describe, expect, it, vi } from "vitest";

const mockGetBadgeById = vi.fn();
const mockInsertDraftBadge = vi.fn();
const mockUpdateDraftBadge = vi.fn();
const mockPublishBadgeRow = vi.fn();
const mockUnpublishBadgeRow = vi.fn();
const mockListAllBadges = vi.fn();
const mockListPublishedBadges = vi.fn();
const mockListUnlockedBadgeIdsForUser = vi.fn();
const mockListUserBadgesForUser = vi.fn();
const mockListActiveUserIds = vi.fn();
const mockAwardBadgeAndCreditVmoney = vi.fn();
const mockSetBadgeIconImageKey = vi.fn();
vi.mock("./repo", () => ({
  getBadgeById: (id: unknown) => mockGetBadgeById(id),
  insertDraftBadge: (input: unknown) => mockInsertDraftBadge(input),
  updateDraftBadge: (input: unknown) => mockUpdateDraftBadge(input),
  publishBadgeRow: (id: unknown, staffId: unknown) => mockPublishBadgeRow(id, staffId),
  unpublishBadgeRow: (id: unknown) => mockUnpublishBadgeRow(id),
  listAllBadges: () => mockListAllBadges(),
  listPublishedBadges: () => mockListPublishedBadges(),
  listUnlockedBadgeIdsForUser: (userId: unknown) => mockListUnlockedBadgeIdsForUser(userId),
  listUserBadgesForUser: (userId: unknown) => mockListUserBadgesForUser(userId),
  listActiveUserIds: () => mockListActiveUserIds(),
  awardBadgeAndCreditVmoney: (userId: unknown, badgeId: unknown, vmoney: unknown) =>
    mockAwardBadgeAndCreditVmoney(userId, badgeId, vmoney),
  setBadgeIconImageKey: (id: unknown, key: unknown) => mockSetBadgeIconImageKey(id, key),
}));

const mockGetSignedDownloadUrl = vi.fn();
const mockUploadObject = vi.fn();
vi.mock("@/lib/s3", () => ({
  getSignedDownloadUrl: (key: unknown) => mockGetSignedDownloadUrl(key),
  uploadObject: (key: unknown, body: unknown, contentType: unknown) =>
    mockUploadObject(key, body, contentType),
}));

// badge-conditions: evaluateConditions is the one evaluation entry point
// service.ts now calls - per-metric specifics (lessons_completed,
// streak_days_longest, ...) are covered by evaluators.test.ts instead, so
// this file only has to fake "did the conditions pass, with what progress."
const mockEvaluateConditions = vi.fn();
vi.mock("./evaluators", () => ({
  evaluateConditions: (userId: unknown, conditions: unknown, now?: unknown) =>
    mockEvaluateConditions(userId, conditions, now),
}));

function conditionResult(overrides: Partial<Record<string, unknown>> = {}) {
  return { metric: "lessons_completed", window: "all_time", windowDays: null, value: 5, current: 5, passed: true, ...overrides };
}

const mockInngestSend = vi.fn();
vi.mock("@/lib/inngest", () => ({ inngest: { send: (event: unknown) => mockInngestSend(event) } }));

const mockGetVmIssuanceMultiplier = vi.fn();
vi.mock("@/server/economy/service", () => ({
  getVmIssuanceMultiplier: () => mockGetVmIssuanceMultiplier(),
}));

const mockLogActivity = vi.fn();
vi.mock("@/lib/activity-log", () => ({
  logActivity: (input: unknown) => mockLogActivity(input),
}));

const mockLogInternalError = vi.fn();
vi.mock("@/lib/http", () => ({
  logInternalError: (errorId: unknown, err: unknown) => mockLogInternalError(errorId, err),
}));

import {
  backfillBadgeForAllActiveUsers,
  createBadgeDraft,
  evaluateBadgesForUser,
  getBadgeEditorData,
  getMyBadges,
  previewBadgeAward,
  publishBadge,
  unpublishBadge,
  updateBadgeDraft,
  uploadBadgeIcon,
} from "./service";

const ACTOR = { id: "staff_1" };
const USER = { id: "user_1" };
const META = { ip: "1.2.3.4", userAgent: "test-agent" };

const LESSONS_COMPLETED_CRITERIA = {
  kind: "conditions" as const,
  conditions: [{ metric: "lessons_completed", window: "all_time", comparison: ">=", value: 5 }],
};

function badgeRow(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "badge_1",
    name: { en: "Pehla Kadam", hi: "x", hx: "x" },
    description: { en: "x", hi: "x", hx: "x" },
    category: "learning",
    criteria: LESSONS_COMPLETED_CRITERIA,
    vmReward: 50,
    iconKey: null,
    seriesKey: null,
    tierOrder: null,
    status: "draft" as const,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockGetVmIssuanceMultiplier.mockResolvedValue(1);
});

describe("publishBadge", () => {
  it("blocks publish and names every missing field when a language is blank", async () => {
    mockGetBadgeById.mockResolvedValueOnce(
      badgeRow({ name: { en: "Pehla Kadam", hi: "", hx: "Pehla Kadam" } }),
    );

    await expect(publishBadge(ACTOR, "badge_1", META)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      details: { missingFields: ["name.hi"] },
    });
    expect(mockPublishBadgeRow).not.toHaveBeenCalled();
  });

  it("publishes, logs, and fires the publish-backfill event", async () => {
    mockGetBadgeById.mockResolvedValueOnce(badgeRow());
    mockPublishBadgeRow.mockResolvedValueOnce(badgeRow({ status: "published" }));

    const result = await publishBadge(ACTOR, "badge_1", META);

    expect(result.status).toBe("published");
    expect(mockLogActivity).toHaveBeenCalledWith(expect.objectContaining({ action: "badge.published" }));
    expect(mockInngestSend).toHaveBeenCalledWith({ name: "badges/published", data: { badgeId: "badge_1" } });
  });

  it("a failed backfill-event send never fails the publish itself", async () => {
    mockGetBadgeById.mockResolvedValueOnce(badgeRow());
    mockPublishBadgeRow.mockResolvedValueOnce(badgeRow({ status: "published" }));
    mockInngestSend.mockRejectedValueOnce(new Error("inngest down"));

    const result = await publishBadge(ACTOR, "badge_1", META);

    expect(result.status).toBe("published");
    expect(mockLogInternalError).toHaveBeenCalledWith("badges.publish_backfill_send_failed", expect.any(Error));
  });
});

describe("createBadgeDraft / updateBadgeDraft / unpublishBadge", () => {
  it("createBadgeDraft creates and logs", async () => {
    mockInsertDraftBadge.mockResolvedValueOnce(badgeRow());

    const created = await createBadgeDraft(ACTOR, badgeRow() as never, META);

    expect(created.id).toBe("badge_1");
    expect(mockLogActivity).toHaveBeenCalledWith(expect.objectContaining({ action: "badge.created" }));
  });

  it("updateBadgeDraft throws NOT_FOUND when the badge doesn't exist", async () => {
    mockUpdateDraftBadge.mockResolvedValueOnce(null);

    await expect(updateBadgeDraft(ACTOR, { ...badgeRow(), id: "missing" } as never, META)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("unpublishBadge throws CONFLICT when the badge isn't published", async () => {
    mockUnpublishBadgeRow.mockResolvedValueOnce(null);

    await expect(unpublishBadge(ACTOR, "badge_1", META)).rejects.toMatchObject({ code: "CONFLICT" });
  });
});

describe("evaluateBadgesForUser", () => {
  it("awards a badge once every condition passes, crediting VM (in one transaction) and logging", async () => {
    mockListPublishedBadges.mockResolvedValueOnce([badgeRow()]);
    mockListUnlockedBadgeIdsForUser.mockResolvedValueOnce(new Set());
    mockEvaluateConditions.mockResolvedValueOnce({ passed: true, conditions: [conditionResult()] });
    mockAwardBadgeAndCreditVmoney.mockResolvedValueOnce({
      userBadge: { id: "ub_1", userId: USER.id, badgeId: "badge_1" },
      vmRow: { id: "ledger_1" },
    });

    const unlocked = await evaluateBadgesForUser(USER, META);

    expect(unlocked).toHaveLength(1);
    expect(mockAwardBadgeAndCreditVmoney).toHaveBeenCalledWith(
      USER.id,
      "badge_1",
      expect.objectContaining({ sourceType: "badge_unlock", sourceId: "badge_1", amountPaise: 5000, multiplierApplied: 1 }),
    );
    expect(mockLogActivity).toHaveBeenCalledWith(expect.objectContaining({ action: "badge.unlocked" }));
  });

  it("applies the current VM issuance multiplier to the badge's base VM reward", async () => {
    mockListPublishedBadges.mockResolvedValueOnce([badgeRow({ vmReward: 50 })]);
    mockListUnlockedBadgeIdsForUser.mockResolvedValueOnce(new Set());
    mockEvaluateConditions.mockResolvedValueOnce({ passed: true, conditions: [conditionResult()] });
    mockGetVmIssuanceMultiplier.mockResolvedValueOnce(2);
    mockAwardBadgeAndCreditVmoney.mockResolvedValueOnce({ userBadge: { id: "ub_1" }, vmRow: { id: "ledger_1" } });

    await evaluateBadgesForUser(USER, META);

    expect(mockAwardBadgeAndCreditVmoney).toHaveBeenCalledWith(
      USER.id,
      "badge_1",
      expect.objectContaining({ amountPaise: 10000, multiplierApplied: 2 }),
    );
  });

  it("never re-awards a badge the user already has, without even evaluating it", async () => {
    mockListPublishedBadges.mockResolvedValueOnce([badgeRow()]);
    mockListUnlockedBadgeIdsForUser.mockResolvedValueOnce(new Set(["badge_1"]));

    const unlocked = await evaluateBadgesForUser(USER, META);

    expect(unlocked).toHaveLength(0);
    expect(mockEvaluateConditions).not.toHaveBeenCalled();
    expect(mockAwardBadgeAndCreditVmoney).not.toHaveBeenCalled();
  });

  it("never auto-evaluates an external badge", async () => {
    mockListPublishedBadges.mockResolvedValueOnce([badgeRow({ criteria: { kind: "external" } })]);
    mockListUnlockedBadgeIdsForUser.mockResolvedValueOnce(new Set());

    const unlocked = await evaluateBadgesForUser(USER, META);

    expect(unlocked).toHaveLength(0);
    expect(mockEvaluateConditions).not.toHaveBeenCalled();
  });

  it("skips a badge with no condition on any of this trigger's relevant metrics", async () => {
    mockListPublishedBadges.mockResolvedValueOnce([badgeRow()]); // only conditions on lessons_completed
    mockListUnlockedBadgeIdsForUser.mockResolvedValueOnce(new Set());

    const unlocked = await evaluateBadgesForUser(USER, META, { relevantMetrics: ["trades_filled"] });

    expect(unlocked).toHaveLength(0);
    expect(mockEvaluateConditions).not.toHaveBeenCalled();
  });

  it("evaluates a badge whose conditions include a relevant metric even when relevantMetrics is scoped", async () => {
    mockListPublishedBadges.mockResolvedValueOnce([badgeRow()]); // conditions on lessons_completed
    mockListUnlockedBadgeIdsForUser.mockResolvedValueOnce(new Set());
    mockEvaluateConditions.mockResolvedValueOnce({ passed: true, conditions: [conditionResult()] });
    mockAwardBadgeAndCreditVmoney.mockResolvedValueOnce({ userBadge: { id: "ub_1" }, vmRow: { id: "ledger_1" } });

    const unlocked = await evaluateBadgesForUser(USER, META, { relevantMetrics: ["lessons_completed"] });

    expect(unlocked).toHaveLength(1);
  });

  it("running evaluation twice never re-awards or re-credits (idempotent)", async () => {
    mockListPublishedBadges.mockResolvedValue([badgeRow()]);
    mockEvaluateConditions.mockResolvedValue({ passed: true, conditions: [conditionResult()] });

    // First run: genuinely unlocks.
    mockListUnlockedBadgeIdsForUser.mockResolvedValueOnce(new Set());
    mockAwardBadgeAndCreditVmoney.mockResolvedValueOnce({ userBadge: { id: "ub_1" }, vmRow: { id: "ledger_1" } });
    const first = await evaluateBadgesForUser(USER, META);
    expect(first).toHaveLength(1);

    // Second run: already unlocked, never re-evaluated.
    mockListUnlockedBadgeIdsForUser.mockResolvedValueOnce(new Set(["badge_1"]));
    const second = await evaluateBadgesForUser(USER, META);

    expect(second).toHaveLength(0);
    expect(mockAwardBadgeAndCreditVmoney).toHaveBeenCalledTimes(1);
  });

  it("does not award a badge whose conditions haven't all passed yet", async () => {
    mockListPublishedBadges.mockResolvedValueOnce([badgeRow()]);
    mockListUnlockedBadgeIdsForUser.mockResolvedValueOnce(new Set());
    mockEvaluateConditions.mockResolvedValueOnce({
      passed: false,
      conditions: [conditionResult({ current: 3, passed: false })],
    });

    const unlocked = await evaluateBadgesForUser(USER, META);

    expect(unlocked).toHaveLength(0);
    expect(mockAwardBadgeAndCreditVmoney).not.toHaveBeenCalled();
  });

  it("skips a badge that lost the award race (awardBadgeAndCreditVmoney returns null) without logging a fake unlock", async () => {
    mockListPublishedBadges.mockResolvedValueOnce([badgeRow()]);
    mockListUnlockedBadgeIdsForUser.mockResolvedValueOnce(new Set());
    mockEvaluateConditions.mockResolvedValueOnce({ passed: true, conditions: [conditionResult()] });
    mockAwardBadgeAndCreditVmoney.mockResolvedValueOnce(null);

    const unlocked = await evaluateBadgesForUser(USER, META);

    expect(unlocked).toHaveLength(0);
    expect(mockLogActivity).not.toHaveBeenCalled();
  });

  it("one badge's evaluation failure never stops the others from being checked", async () => {
    mockListPublishedBadges.mockResolvedValueOnce([
      badgeRow({ id: "badge_broken" }),
      badgeRow({ id: "badge_ok" }),
    ]);
    mockListUnlockedBadgeIdsForUser.mockResolvedValueOnce(new Set());
    mockEvaluateConditions.mockRejectedValueOnce(new Error("boom"));
    mockEvaluateConditions.mockResolvedValueOnce({ passed: true, conditions: [conditionResult()] });
    mockAwardBadgeAndCreditVmoney.mockResolvedValueOnce({ userBadge: { id: "ub_ok" }, vmRow: { id: "ledger_1" } });

    const unlocked = await evaluateBadgesForUser(USER, META);

    expect(unlocked).toHaveLength(1);
    expect(unlocked[0]!.id).toBe("badge_ok");
    expect(mockLogInternalError).toHaveBeenCalledWith("badges.evaluate_failed", expect.any(Error));
  });

  it("a credit failure inside the transaction never logs a fake unlock - the caller's try/catch still isolates this badge from the others", async () => {
    mockListPublishedBadges.mockResolvedValueOnce([
      badgeRow({ id: "badge_broken" }),
      badgeRow({ id: "badge_ok" }),
    ]);
    mockListUnlockedBadgeIdsForUser.mockResolvedValueOnce(new Set());
    mockEvaluateConditions.mockResolvedValue({ passed: true, conditions: [conditionResult()] });
    // Simulates the whole transaction (award + credit) failing/rolling back -
    // the real repo function throws in that case (a rejected transaction
    // promise), never returns a half-done result.
    mockAwardBadgeAndCreditVmoney.mockRejectedValueOnce(new Error("db down"));
    mockAwardBadgeAndCreditVmoney.mockResolvedValueOnce({ userBadge: { id: "ub_ok" }, vmRow: { id: "ledger_1" } });

    const unlocked = await evaluateBadgesForUser(USER, META);

    expect(unlocked).toHaveLength(1);
    expect(unlocked[0]!.id).toBe("badge_ok");
    expect(mockLogActivity).not.toHaveBeenCalledWith(
      expect.objectContaining({ targetId: "badge_broken" }),
    );
    expect(mockLogInternalError).toHaveBeenCalledWith("badges.evaluate_failed", expect.any(Error));
  });
});

describe("previewBadgeAward", () => {
  it("returns zero for an external badge without listing any users", async () => {
    mockGetBadgeById.mockResolvedValueOnce(badgeRow({ criteria: { kind: "external" } }));

    const result = await previewBadgeAward("badge_1");

    expect(result).toEqual({ wouldAwardUserCount: 0, totalVm: 0 });
    expect(mockListActiveUserIds).not.toHaveBeenCalled();
  });

  it("counts every active user who would qualify, in whole VM (not paise)", async () => {
    mockGetBadgeById.mockResolvedValueOnce(badgeRow({ vmReward: 50 }));
    mockListActiveUserIds.mockResolvedValueOnce(["u1", "u2", "u3"]);
    mockEvaluateConditions
      .mockResolvedValueOnce({ passed: true, conditions: [conditionResult()] })
      .mockResolvedValueOnce({ passed: false, conditions: [conditionResult({ current: 1, passed: false })] })
      .mockResolvedValueOnce({ passed: true, conditions: [conditionResult()] });
    mockGetVmIssuanceMultiplier.mockResolvedValueOnce(1);

    const result = await previewBadgeAward("badge_1");

    expect(result).toEqual({ wouldAwardUserCount: 2, totalVm: 100 });
  });

  it("never calls awardBadgeAndCreditVmoney - it only reads", async () => {
    mockGetBadgeById.mockResolvedValueOnce(badgeRow());
    mockListActiveUserIds.mockResolvedValueOnce(["u1"]);
    mockEvaluateConditions.mockResolvedValueOnce({ passed: true, conditions: [conditionResult()] });
    mockGetVmIssuanceMultiplier.mockResolvedValueOnce(1);

    await previewBadgeAward("badge_1");

    expect(mockAwardBadgeAndCreditVmoney).not.toHaveBeenCalled();
  });
});

describe("backfillBadgeForAllActiveUsers", () => {
  it("awards every active user who already qualifies, via the real evaluateBadgesForUser path", async () => {
    mockGetBadgeById.mockResolvedValueOnce(badgeRow());
    mockListActiveUserIds.mockResolvedValueOnce(["u1", "u2"]);
    mockListPublishedBadges.mockResolvedValue([badgeRow()]);
    mockListUnlockedBadgeIdsForUser.mockResolvedValueOnce(new Set()).mockResolvedValueOnce(new Set(["badge_1"]));
    mockEvaluateConditions.mockResolvedValueOnce({ passed: true, conditions: [conditionResult()] });
    mockAwardBadgeAndCreditVmoney.mockResolvedValueOnce({ userBadge: { id: "ub_1" }, vmRow: { id: "ledger_1" } });

    const result = await backfillBadgeForAllActiveUsers("badge_1", META);

    expect(result).toEqual({ awarded: 1 }); // u2 already had it
  });

  it("is a no-op for an external badge", async () => {
    mockGetBadgeById.mockResolvedValueOnce(badgeRow({ criteria: { kind: "external" } }));

    const result = await backfillBadgeForAllActiveUsers("badge_1", META);

    expect(result).toEqual({ awarded: 0 });
    expect(mockListActiveUserIds).not.toHaveBeenCalled();
  });
});

describe("getMyBadges", () => {
  it("shows real progress for a locked badge, capped at the threshold", async () => {
    mockListPublishedBadges.mockResolvedValueOnce([badgeRow()]);
    mockListUserBadgesForUser.mockResolvedValueOnce([]);
    mockEvaluateConditions.mockResolvedValueOnce({
      passed: false,
      conditions: [conditionResult({ current: 3, passed: false })],
    });

    const result = await getMyBadges(USER.id);

    expect(result).toEqual([
      expect.objectContaining({ id: "badge_1", target: 5, progress: 3, unlocked: false, unlockedAt: null }),
    ]);
  });

  it("shows an unlocked badge at full progress with its unlock date, without re-evaluating", async () => {
    const unlockedAt = new Date("2026-04-17T00:00:00.000Z");
    mockListPublishedBadges.mockResolvedValueOnce([badgeRow()]);
    mockListUserBadgesForUser.mockResolvedValueOnce([{ badgeId: "badge_1", createdAt: unlockedAt }]);

    const result = await getMyBadges(USER.id);

    expect(result).toEqual([
      expect.objectContaining({ progress: 5, target: 5, unlocked: true, unlockedAt }),
    ]);
    expect(mockEvaluateConditions).not.toHaveBeenCalled();
  });

  it("reports target/progress from the condition furthest from done, for a multi-condition badge", async () => {
    mockListPublishedBadges.mockResolvedValueOnce([
      badgeRow({
        criteria: {
          kind: "conditions",
          conditions: [
            { metric: "lessons_completed", window: "all_time", comparison: ">=", value: 10 },
            { metric: "quiz_accuracy_pct", window: "all_time", comparison: ">=", value: 80 },
          ],
        },
      }),
    ]);
    mockListUserBadgesForUser.mockResolvedValueOnce([]);
    mockEvaluateConditions.mockResolvedValueOnce({
      passed: false,
      conditions: [
        conditionResult({ metric: "lessons_completed", value: 10, current: 9, passed: false }), // 90% done
        conditionResult({ metric: "quiz_accuracy_pct", value: 80, current: 40, passed: false }), // 50% done - the bottleneck
      ],
    });

    const result = await getMyBadges(USER.id);

    expect(result[0]).toMatchObject({ target: 80, progress: 40 });
    expect(result[0]!.conditions).toHaveLength(2);
  });

  it("gives an external badge a binary 0/1 target/progress with no conditions array entries", async () => {
    mockListPublishedBadges.mockResolvedValueOnce([badgeRow({ criteria: { kind: "external" } })]);
    mockListUserBadgesForUser.mockResolvedValueOnce([]);

    const result = await getMyBadges(USER.id);

    expect(result[0]).toMatchObject({ target: 1, progress: 0, conditions: [] });
    expect(mockEvaluateConditions).not.toHaveBeenCalled();
  });

  // App asks batch, item A10.
  it("reports iconUrl: null when no icon has been uploaded, never calling getSignedDownloadUrl", async () => {
    mockListPublishedBadges.mockResolvedValueOnce([badgeRow()]);
    mockListUserBadgesForUser.mockResolvedValueOnce([]);
    mockEvaluateConditions.mockResolvedValueOnce({ passed: false, conditions: [conditionResult({ current: 0, passed: false })] });

    const result = await getMyBadges(USER.id);

    expect(result[0]!.iconUrl).toBeNull();
    expect(mockGetSignedDownloadUrl).not.toHaveBeenCalled();
  });

  it("resolves iconUrl via a signed URL once an icon has been uploaded", async () => {
    mockListPublishedBadges.mockResolvedValueOnce([badgeRow({ iconImageKey: "badges/badge_1/x.png" })]);
    mockListUserBadgesForUser.mockResolvedValueOnce([]);
    mockEvaluateConditions.mockResolvedValueOnce({ passed: false, conditions: [conditionResult({ current: 0, passed: false })] });
    mockGetSignedDownloadUrl.mockResolvedValueOnce("https://signed.example/icon.png");

    const result = await getMyBadges(USER.id);

    expect(result[0]!.iconUrl).toBe("https://signed.example/icon.png");
    expect(mockGetSignedDownloadUrl).toHaveBeenCalledWith("badges/badge_1/x.png");
  });
});

describe("getBadgeEditorData", () => {
  it("merges iconUrl into every badge for the admin preview", async () => {
    mockListAllBadges.mockResolvedValueOnce([
      badgeRow({ id: "badge_1", iconImageKey: null }),
      badgeRow({ id: "badge_2", iconImageKey: "badges/badge_2/x.png" }),
    ]);
    mockGetSignedDownloadUrl.mockResolvedValueOnce("https://signed.example/icon2.png");

    const result = await getBadgeEditorData();

    expect(result[0]).toMatchObject({ id: "badge_1", iconUrl: null });
    expect(result[1]).toMatchObject({ id: "badge_2", iconUrl: "https://signed.example/icon2.png" });
  });
});

// App asks batch, item A10 - mirrors mentors/service.test.ts's
// uploadMentorArt tests.
const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

describe("uploadBadgeIcon", () => {
  it("uploads to storage under a server-generated, unique key, records old+new keys, and logs it", async () => {
    mockGetBadgeById.mockResolvedValueOnce(badgeRow({ iconImageKey: "badges/badge_1/old-key.png" }));
    mockSetBadgeIconImageKey.mockResolvedValueOnce(badgeRow({ iconImageKey: "badges/badge_1/new-key.png" }));
    mockGetSignedDownloadUrl.mockResolvedValueOnce("https://signed.example/new-key.png");

    const result = await uploadBadgeIcon(ACTOR, "badge_1", { body: PNG_BYTES }, META);

    expect(mockUploadObject).toHaveBeenCalledWith(
      expect.stringMatching(/^badges\/badge_1\/[0-9a-f-]+\.png$/),
      PNG_BYTES,
      "image/png",
    );
    expect(result.iconUrl).toBe("https://signed.example/new-key.png");
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "badge.icon_uploaded",
        metadata: expect.objectContaining({
          previousIconImageKey: "badges/badge_1/old-key.png",
          newIconImageKey: expect.stringMatching(/^badges\/badge_1\/[0-9a-f-]+\.png$/),
        }),
      }),
    );
  });

  it("rejects a file whose bytes aren't a real PNG/JPEG/WebP", async () => {
    mockGetBadgeById.mockResolvedValueOnce(badgeRow());
    const svgDisguisedAsImage = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      "utf8",
    );

    await expect(
      uploadBadgeIcon(ACTOR, "badge_1", { body: svgDisguisedAsImage }, META),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    expect(mockUploadObject).not.toHaveBeenCalled();
    expect(mockSetBadgeIconImageKey).not.toHaveBeenCalled();
  });

  it("rejects a file over the 2MB cap even if the bytes are a real PNG", async () => {
    mockGetBadgeById.mockResolvedValueOnce(badgeRow());
    const oversized = Buffer.concat([PNG_BYTES, Buffer.alloc(2 * 1024 * 1024)]);

    await expect(
      uploadBadgeIcon(ACTOR, "badge_1", { body: oversized }, META),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    expect(mockUploadObject).not.toHaveBeenCalled();
  });

  it("throws NOT_FOUND for an unknown badge", async () => {
    mockGetBadgeById.mockResolvedValueOnce(null);

    await expect(
      uploadBadgeIcon(ACTOR, "nope", { body: PNG_BYTES }, META),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(mockUploadObject).not.toHaveBeenCalled();
  });
});
