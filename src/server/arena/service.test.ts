import { beforeEach, describe, expect, it, vi } from "vitest";

// sendCheer's captureEvent call (docs/ARCHITECTURE.md D69) would otherwise
// pull in the real @/lib/analytics -> @/lib/env unmocked here.
vi.mock("@/lib/analytics", () => ({ captureEvent: vi.fn() }));

const mockGetCurrentWorldIdForUser = vi.fn();
const mockWeeklyXpByScope = vi.fn();
const mockXpByWorldInRange = vi.fn();
const mockListPublishedWorldsOrdered = vi.fn();
const mockGetWorldXpSparklines = vi.fn();
const mockListRecentXpEvents = vi.fn();
const mockFindCheerableUser = vi.fn();
const mockInsertCheerIfNew = vi.fn();
const mockSumCheerXpCreditedToday = vi.fn();
const mockCountCheersReceivedSince = vi.fn();
const mockListAboutMeChips = vi.fn();
const mockListActiveAboutMeChips = vi.fn();
const mockGetAboutMeChipById = vi.fn();
const mockInsertAboutMeChip = vi.fn();
const mockUpdateAboutMeChipRow = vi.fn();
const mockDeleteAboutMeChipRow = vi.fn();
const mockGetSelectedChipsForUser = vi.fn();
const mockReplaceUserChipSelection = vi.fn();
const mockGetWorldTitleById = vi.fn();
const mockGetWorldSummaryById = vi.fn();
const mockCountPublishedLessonsInWorld = vi.fn();
const mockCountCompletedLessonsForUserInWorld = vi.fn();
const mockGetLeagueZonesForScope = vi.fn();
const mockEnsureLeague = vi.fn();
const mockReplaceLeagueMembers = vi.fn();
const mockGetLastWeekRanksForScope = vi.fn();
const mockUpsertLeaderboardSnapshotIfNew = vi.fn();
const mockInsertLeagueSettlementIfNew = vi.fn();
const mockSumCheerXpFromSenderToReceiverSince = vi.fn();
const mockGetSnapshotEntryForUser = vi.fn();
const mockCountBadgesForUserIds = vi.fn();
const mockTodayXpForUserIds = vi.fn();
const mockGetLatestSettledWeekStartDate = vi.fn();
const mockListPromotionsForWeek = vi.fn();
vi.mock("./repo", () => ({
  getSnapshotEntryForUser: (scope: unknown, week: unknown, userId: unknown) =>
    mockGetSnapshotEntryForUser(scope, week, userId),
  getCurrentWorldIdForUser: (userId: unknown) => mockGetCurrentWorldIdForUser(userId),
  weeklyXpByScope: (scope: unknown, since: unknown) => mockWeeklyXpByScope(scope, since),
  xpByWorldInRange: (since: unknown, before: unknown) => mockXpByWorldInRange(since, before),
  listPublishedWorldsOrdered: () => mockListPublishedWorldsOrdered(),
  getWorldXpSparklines: (ids: unknown, days: unknown) => mockGetWorldXpSparklines(ids, days),
  listRecentXpEvents: (limit: unknown) => mockListRecentXpEvents(limit),
  findCheerableUser: (id: unknown) => mockFindCheerableUser(id),
  insertCheerIfNew: (s: unknown, r: unknown, d: unknown) => mockInsertCheerIfNew(s, r, d),
  sumCheerXpCreditedToday: (r: unknown, d: unknown) => mockSumCheerXpCreditedToday(r, d),
  countCheersReceivedSince: (r: unknown, s: unknown) => mockCountCheersReceivedSince(r, s),
  listAboutMeChips: () => mockListAboutMeChips(),
  listActiveAboutMeChips: () => mockListActiveAboutMeChips(),
  getAboutMeChipById: (id: unknown) => mockGetAboutMeChipById(id),
  insertAboutMeChip: (input: unknown) => mockInsertAboutMeChip(input),
  updateAboutMeChipRow: (id: unknown, input: unknown) => mockUpdateAboutMeChipRow(id, input),
  deleteAboutMeChipRow: (id: unknown) => mockDeleteAboutMeChipRow(id),
  getSelectedChipsForUser: (id: unknown) => mockGetSelectedChipsForUser(id),
  replaceUserChipSelection: (id: unknown, chipIds: unknown) => mockReplaceUserChipSelection(id, chipIds),
  getWorldTitleById: (id: unknown) => mockGetWorldTitleById(id),
  getWorldSummaryById: (id: unknown) => mockGetWorldSummaryById(id),
  countPublishedLessonsInWorld: (id: unknown) => mockCountPublishedLessonsInWorld(id),
  countCompletedLessonsForUserInWorld: (u: unknown, w: unknown) => mockCountCompletedLessonsForUserInWorld(u, w),
  getLeagueZonesForScope: (scope: unknown) => mockGetLeagueZonesForScope(scope),
  ensureLeague: (scope: unknown) => mockEnsureLeague(scope),
  replaceLeagueMembers: (leagueId: unknown, entries: unknown) => mockReplaceLeagueMembers(leagueId, entries),
  getLastWeekRanksForScope: (scope: unknown, week: unknown) => mockGetLastWeekRanksForScope(scope, week),
  upsertLeaderboardSnapshotIfNew: (input: unknown) => mockUpsertLeaderboardSnapshotIfNew(input),
  insertLeagueSettlementIfNew: (tx: unknown, input: unknown) => mockInsertLeagueSettlementIfNew(tx, input),
  sumCheerXpFromSenderToReceiverSince: (s: unknown, r: unknown, since: unknown) =>
    mockSumCheerXpFromSenderToReceiverSince(s, r, since),
  countBadgesForUserIds: (ids: unknown) => mockCountBadgesForUserIds(ids),
  todayXpForUserIds: (ids: unknown, since: unknown) => mockTodayXpForUserIds(ids, since),
  getLatestSettledWeekStartDate: () => mockGetLatestSettledWeekStartDate(),
  listPromotionsForWeek: (week: unknown, limit: unknown) => mockListPromotionsForWeek(week, limit),
}));

const mockDbTransaction = vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn({ execute: vi.fn() }));
vi.mock("@/db/client", () => ({ db: { transaction: (fn: (tx: unknown) => Promise<unknown>) => mockDbTransaction(fn) } }));

vi.mock("@/server/economy/schemas", () => ({ VM_TO_LEDGER_PAISE: 100 }));

const mockGetVmIssuanceMultiplier = vi.fn();
const mockPreviewLessonReward = vi.fn();
vi.mock("@/server/economy/service", () => ({
  getVmIssuanceMultiplier: () => mockGetVmIssuanceMultiplier(),
  previewLessonReward: (lesson: unknown, rules: unknown, multiplier: unknown) =>
    mockPreviewLessonReward(lesson, rules, multiplier),
}));

const mockInsertUserBadgeIfAbsent = vi.fn();
vi.mock("@/server/badges/repo", () => ({
  insertUserBadgeIfAbsent: (userId: unknown, badgeId: unknown, tx: unknown) =>
    mockInsertUserBadgeIfAbsent(userId, badgeId, tx),
}));

const mockInsertXpEventIfNew = vi.fn();
const mockSumXpSince = vi.fn();
const mockInsertVmoneyLedgerEntryIfNew = vi.fn();
const mockListRewardRules = vi.fn();
vi.mock("@/server/economy/repo", () => ({
  insertXpEventIfNew: (tx: unknown, input: unknown) => mockInsertXpEventIfNew(tx, input),
  sumXpSince: (userId: unknown, since: unknown) => mockSumXpSince(userId, since),
  insertVmoneyLedgerEntryIfNew: (tx: unknown, input: unknown) => mockInsertVmoneyLedgerEntryIfNew(tx, input),
  listRewardRules: () => mockListRewardRules(),
}));

const mockGetPortfolioSummary = vi.fn();
vi.mock("@/server/portfolio/service", () => ({
  getPortfolioSummary: (userId: unknown) => mockGetPortfolioSummary(userId),
}));

const mockGetMyCompetitionStatus = vi.fn();
vi.mock("@/server/competitions/service", () => ({
  getMyCompetitionStatus: (user: unknown) => mockGetMyCompetitionStatus(user),
}));

const mockGetCurrentPulseCheck = vi.fn();
const mockGetPulseCheckScoring = vi.fn();
vi.mock("@/server/pulse-check/service", () => ({
  getCurrentPulseCheck: (userId: unknown) => mockGetCurrentPulseCheck(userId),
  getPulseCheckScoring: () => mockGetPulseCheckScoring(),
}));

const mockListPublishedLessonsForWorld = vi.fn();
vi.mock("@/server/lessons/repo", () => ({
  listPublishedLessonsForWorld: (worldId: unknown) => mockListPublishedLessonsForWorld(worldId),
}));

const mockGetLessonProgressStatusesForUser = vi.fn();
vi.mock("@/server/lesson-progress/repo", () => ({
  getLessonProgressStatusesForUser: (userId: unknown, lessonIds: unknown) =>
    mockGetLessonProgressStatusesForUser(userId, lessonIds),
}));

const mockGetLevelInfo = vi.fn();
vi.mock("@/server/leveling/service", () => ({ getLevelInfo: (id: unknown) => mockGetLevelInfo(id) }));

const mockGetQuizAccuracyTotalsForUser = vi.fn();
vi.mock("@/server/quiz-attempts/repo", () => ({
  getQuizAccuracyTotalsForUser: (id: unknown) => mockGetQuizAccuracyTotalsForUser(id),
}));

const mockGetRankTitleForLevel = vi.fn();
vi.mock("@/server/rank-titles/service", () => ({
  getRankTitleForLevel: (level: unknown) => mockGetRankTitleForLevel(level),
}));

const mockGetStreakStats = vi.fn();
const mockGetCurrentStreaksForUserIds = vi.fn();
vi.mock("@/server/streaks/service", () => ({
  getStreakStats: (id: unknown) => mockGetStreakStats(id),
  getCurrentStreaksForUserIds: (ids: unknown) => mockGetCurrentStreaksForUserIds(ids),
}));

const mockGetMyBadges = vi.fn();
const mockEvaluateBadgesForUser = vi.fn();
vi.mock("@/server/badges/service", () => ({
  CHEER_SENT_METRICS: ["cheers_sent"],
  CHEER_RECEIVED_METRICS: ["cheers_received", "xp_total"],
  getMyBadges: (id: unknown) => mockGetMyBadges(id),
  evaluateBadgesForUser: (user: unknown, meta: unknown, opts: unknown) => mockEvaluateBadgesForUser(user, meta, opts),
}));

const mockIsUniqueViolation = vi.fn();
vi.mock("@/lib/db-errors", () => ({ isUniqueViolation: (err: unknown) => mockIsUniqueViolation(err) }));

const mockLogActivity = vi.fn();
vi.mock("@/lib/activity-log", () => ({
  logActivity: (input: unknown) => mockLogActivity(input),
}));

const mockGetSettingNumber = vi.fn();
const mockGetSettingJson = vi.fn();
const mockSetSettingJson = vi.fn();
vi.mock("@/lib/settings", () => ({
  getSettingNumber: (key: unknown, fallback: unknown) => mockGetSettingNumber(key, fallback),
  getSettingJson: (key: unknown) => mockGetSettingJson(key),
  setSettingJson: (key: unknown, value: unknown, description: unknown) =>
    mockSetSettingJson(key, value, description),
}));

const mockNotifyUser = vi.fn();
vi.mock("@/server/notifications/service", () => ({
  notifyUser: (...args: unknown[]) => mockNotifyUser(...args),
}));

const mockGetHandlesForUserIds = vi.fn();
vi.mock("@/server/peer-handles/service", () => ({
  getHandlesForUserIds: (ids: unknown) => mockGetHandlesForUserIds(ids),
}));

const mockResolveAvatarUrlsForUserIds = vi.fn().mockResolvedValue(new Map());
vi.mock("@/server/avatars/service", () => ({
  resolveAvatarUrlsForUserIds: (ids: unknown) => mockResolveAvatarUrlsForUserIds(ids),
}));

import {
  createAboutMeChipForAdmin,
  deleteAboutMeChipForAdmin,
  getActivityFeed,
  getKheloSuggestions,
  getLeaderboard,
  getMyArenaRankSummary,
  getMyCheersSummary,
  getMySelectedChips,
  getPublicProfile,
  getWorldLeaderboard,
  getWorldsLeaderboard,
  computeZonesForRankedList,
  getArenaLeagueSettingsForAdmin,
  listAboutMeChipsForAdmin,
  sendCheer,
  setMySelectedChips,
  settleArenaLeaguesForWeek,
  updateAboutMeChipForAdmin,
  updateArenaLeagueSettingsForAdmin,
} from "./service";

const META = { ip: null, userAgent: null };

function handlesFor(ids: string[]) {
  return new Map(ids.map((id) => [id, { en: `Handle-${id}`, hi: `Handle-${id}`, hx: `Handle-${id}` }]));
}

beforeEach(() => {
  vi.clearAllMocks();
  mockGetSettingNumber.mockResolvedValue(20);
  mockGetHandlesForUserIds.mockImplementation((ids: string[]) => Promise.resolve(handlesFor(ids)));
  mockGetLeagueZonesForScope.mockResolvedValue(new Map());
  mockGetLastWeekRanksForScope.mockResolvedValue(new Map());
  mockGetCurrentStreaksForUserIds.mockResolvedValue(new Map());
  // arena-update Phase 1: "My stats"/badgeCount/todayXp are computed on
  // every leaderboard response now (items 3/9) - sensible empty-state
  // defaults so every pre-existing leaderboard test (which knows nothing
  // about these new fields) keeps passing unchanged.
  mockCountBadgesForUserIds.mockResolvedValue(new Map());
  mockTodayXpForUserIds.mockResolvedValue(new Map());
  mockGetQuizAccuracyTotalsForUser.mockResolvedValue({ correct: 0, total: 0 });
  mockGetPortfolioSummary.mockResolvedValue({ allTimePnlPaise: 0 });
  mockGetLatestSettledWeekStartDate.mockResolvedValue(null);
  mockListPromotionsForWeek.mockResolvedValue([]);
  mockGetMyCompetitionStatus.mockResolvedValue(null);
  // getActivityFeed's world_change composition (item 5) calls these too now.
  mockXpByWorldInRange.mockResolvedValue([]);
  mockListPublishedWorldsOrdered.mockResolvedValue([]);
  // arena-world-order: sensible empty-state default, same reasoning as the
  // other additive-field mocks above - every pre-existing test (which
  // knows nothing about journeyOrder/theme/code) keeps passing unchanged.
  mockGetWorldSummaryById.mockResolvedValue(null);
});

describe("getLeaderboard", () => {
  it("ranks a global leaderboard by weekly XP, descending", async () => {
    mockWeeklyXpByScope.mockResolvedValueOnce(
      Array.from({ length: 25 }, (_, i) => ({ userId: `u${i}`, xp: i })),
    );

    const result = await getLeaderboard({ id: "u24", state: null }, "global");

    expect(result.scope).toBe("global");
    expect(result.fallbackApplied).toBe(false);
    expect(result.notEnoughPlayers).toBe(false);
    expect(result.rows[0]).toMatchObject({ rank: 1, userId: "u24", xp: 24, isSelf: true });
    // Owner decision (arena-contests player-list cap): at most ARENA_TOP_N
    // (10) rows, even though the pool has 25 - the caller is already rank 1
    // (within the top 10), so no extra self-append is needed here.
    expect(result.rows).toHaveLength(10);
  });

  // arena-update Phase 1 item 3: badgeCount is batched for every visible
  // row; todayXp stays null here (only ever populated by getWorldLeaderboard).
  it("includes badgeCount per row (batched) and leaves todayXp null on the general leaderboard", async () => {
    mockWeeklyXpByScope.mockResolvedValueOnce([{ userId: "u1", xp: 10 }, { userId: "u2", xp: 5 }]);
    mockCountBadgesForUserIds.mockResolvedValueOnce(new Map([["u1", 3]]));

    const result = await getLeaderboard({ id: "u1", state: null }, "global");

    expect(result.rows.find((r) => r.userId === "u1")).toMatchObject({ badgeCount: 3, todayXp: null });
    expect(result.rows.find((r) => r.userId === "u2")).toMatchObject({ badgeCount: 0, todayXp: null });
    expect(mockTodayXpForUserIds).not.toHaveBeenCalled();
  });

  // arena-update Phase 1 item 9: the Players "My stats" tile.
  it("includes myStats (lessonsCompleted in my current world, quizAccuracyPct, simPnlPaise), independent of the requested scope", async () => {
    mockWeeklyXpByScope.mockResolvedValueOnce([{ userId: "u1", xp: 10 }]);
    mockGetCurrentWorldIdForUser.mockResolvedValueOnce("w1");
    mockCountCompletedLessonsForUserInWorld.mockResolvedValueOnce(6);
    mockGetQuizAccuracyTotalsForUser.mockResolvedValueOnce({ correct: 41, total: 50 });
    mockGetPortfolioSummary.mockResolvedValueOnce({ allTimePnlPaise: -12500 });

    const result = await getLeaderboard({ id: "u1", state: null }, "global");

    expect(result.myStats).toEqual({ lessonsCompleted: 6, quizAccuracyPct: 82, simPnlPaise: -12500 });
    expect(mockCountCompletedLessonsForUserInWorld).toHaveBeenCalledWith("u1", "w1");
  });

  it("myStats.lessonsCompleted is 0 and quizAccuracyPct is null when the caller has no current world/quiz history", async () => {
    mockWeeklyXpByScope.mockResolvedValueOnce([{ userId: "u1", xp: 10 }]);
    mockGetCurrentWorldIdForUser.mockResolvedValueOnce(null);

    const result = await getLeaderboard({ id: "u1", state: null }, "global");

    expect(result.myStats).toEqual({ lessonsCompleted: 0, quizAccuracyPct: null, simPnlPaise: 0 });
    expect(mockCountCompletedLessonsForUserInWorld).not.toHaveBeenCalled();
  });

  // App asks batch, item A7.
  it("reports promoteCount/demoteCount from the same Math.max(1, round(poolSize/4)) formula computeZonesForRankedList uses", async () => {
    mockWeeklyXpByScope.mockResolvedValueOnce(
      Array.from({ length: 25 }, (_, i) => ({ userId: `u${i}`, xp: i })),
    );

    const result = await getLeaderboard({ id: "u24", state: null }, "global");

    expect(result.poolSize).toBe(25);
    expect(result.promoteCount).toBe(Math.max(1, Math.round(25 / 4)));
    expect(result.demoteCount).toBe(Math.max(1, Math.round(25 / 4)));
  });

  // App asks batch, item A6.
  it("reports seasonRewards from the exact settlement-reading settings, converted to paise - demote always 0, crest only on promote", async () => {
    mockWeeklyXpByScope.mockResolvedValueOnce(
      Array.from({ length: 25 }, (_, i) => ({ userId: `u${i}`, xp: i })),
    );
    mockGetSettingNumber.mockImplementation((key: string, fallback: number) => {
      if (key === "arena_promote_vm_reward") return Promise.resolve(500);
      if (key === "arena_safe_vm_reward") return Promise.resolve(0);
      return Promise.resolve(fallback);
    });
    mockGetSettingJson.mockResolvedValueOnce("badge-123");

    const result = await getLeaderboard({ id: "u24", state: null }, "global");

    expect(result.seasonRewards).toEqual({
      promote: { vmAmountPaise: 50000, badgeId: "badge-123" },
      safe: { vmAmountPaise: 0, badgeId: null },
      demote: { vmAmountPaise: 0, badgeId: null },
    });
  });

  it("caps returned rows at the top 10 (owner decision) but still surfaces the caller's own rank/zone outside that window", async () => {
    // Pool of 25, caller (u22) ranked #23 - outside the top 10.
    mockWeeklyXpByScope.mockResolvedValueOnce(
      Array.from({ length: 25 }, (_, i) => ({ userId: `u${i}`, xp: 25 - i })),
    );
    mockGetLeagueZonesForScope.mockResolvedValueOnce(new Map([["u22", "demote"]]));

    const result = await getLeaderboard({ id: "u22", state: null }, "global");

    expect(result.poolSize).toBe(25); // counts stay real, never trimmed
    expect(result.rows).toHaveLength(11); // top 10 + self appended
    expect(result.self).toEqual({ rank: 23, xp: 3, rankDelta: null, zone: "demote" });
    expect(result.rows.at(-1)).toMatchObject({ userId: "u22", isSelf: true, rank: 23, zone: "demote" });
  });

  it("AR-09: reports a weekly move indicator from last week's settled rank, and null when there's nothing to compare", async () => {
    mockWeeklyXpByScope.mockResolvedValueOnce([
      { userId: "u1", xp: 30 }, // was rank 3 last week, now rank 1 -> moved up 2
      { userId: "u2", xp: 20 }, // was rank 1 last week, now rank 2 -> moved down 1
      { userId: "u3", xp: 10 }, // new entrant this week -> no comparison
    ]);
    mockGetLastWeekRanksForScope.mockResolvedValueOnce(new Map([["u1", 3], ["u2", 1]]));

    const result = await getLeaderboard({ id: "u1", state: null }, "global");

    expect(result.rows.find((r) => r.userId === "u1")).toMatchObject({ rank: 1, rankDelta: 2 });
    expect(result.rows.find((r) => r.userId === "u2")).toMatchObject({ rank: 2, rankDelta: -1 });
    expect(result.rows.find((r) => r.userId === "u3")).toMatchObject({ rank: 3, rankDelta: null });
    expect(result.self).toMatchObject({ rank: 1, rankDelta: 2 });
  });

  it("falls back a thin state pool to india and reports fallbackApplied", async () => {
    mockWeeklyXpByScope
      .mockResolvedValueOnce([{ userId: "u1", xp: 10 }]) // requested state pool: thin
      .mockResolvedValueOnce(
        Array.from({ length: 30 }, (_, i) => ({ userId: `u${i}`, xp: i })),
      ); // india pool: meets floor

    const result = await getLeaderboard({ id: "u1", state: "Sikkim" }, "state");

    expect(result.requestedScope).toBe("state:Sikkim");
    expect(result.scope).toBe("india");
    expect(result.fallbackApplied).toBe(true);
    expect(result.notEnoughPlayers).toBe(false);
  });

  it("marks notEnoughPlayers when even the india fallback is thin (very early launch)", async () => {
    mockWeeklyXpByScope
      .mockResolvedValueOnce([{ userId: "u1", xp: 10 }])
      .mockResolvedValueOnce([{ userId: "u1", xp: 10 }, { userId: "u2", xp: 5 }]);

    const result = await getLeaderboard({ id: "u1", state: "Sikkim" }, "state");

    expect(result.scope).toBe("india");
    expect(result.notEnoughPlayers).toBe(true);
  });

  it("marks a thin world scope as notEnoughPlayers with no fallback", async () => {
    mockGetCurrentWorldIdForUser.mockResolvedValueOnce("world-1");
    mockWeeklyXpByScope.mockResolvedValueOnce([{ userId: "u1", xp: 10 }]);

    const result = await getLeaderboard({ id: "u1", state: null }, "world");

    expect(result.scope).toBe("world:world-1");
    expect(result.fallbackApplied).toBe(false);
    expect(result.notEnoughPlayers).toBe(true);
  });

  it("a state-scope request with no users.state on file goes straight to india", async () => {
    mockWeeklyXpByScope.mockResolvedValueOnce(
      Array.from({ length: 25 }, (_, i) => ({ userId: `u${i}`, xp: i })),
    );

    const result = await getLeaderboard({ id: "u0", state: null }, "state");

    expect(result.requestedScope).toBe("india");
    expect(result.scope).toBe("india");
    expect(mockWeeklyXpByScope).toHaveBeenCalledTimes(1);
  });

  it("returns self: null when the caller has no XP yet this week", async () => {
    mockWeeklyXpByScope.mockResolvedValueOnce([{ userId: "someone-else", xp: 5 }]);

    const result = await getLeaderboard({ id: "u1", state: null }, "global");

    expect(result.self).toBeNull();
  });

  it("D54: shows demote only on the caller's own row, never on anyone else's", async () => {
    mockWeeklyXpByScope.mockResolvedValueOnce([
      { userId: "u1", xp: 10 }, // the caller - actually in the demote zone
      { userId: "u2", xp: 20 },
    ]);
    mockGetLeagueZonesForScope.mockResolvedValueOnce(new Map([["u1", "demote"], ["u2", "demote"]]));

    const result = await getLeaderboard({ id: "u1", state: null }, "global");

    const self = result.rows.find((r) => r.userId === "u1")!;
    const other = result.rows.find((r) => r.userId === "u2")!;
    expect(self.zone).toBe("demote"); // visible to the caller about themselves
    expect(other.zone).toBeNull(); // never visible for a peer, even though it's really "demote" too
  });

  it("D54: shows promote and safe on any row, not just the caller's own", async () => {
    mockWeeklyXpByScope.mockResolvedValueOnce([
      { userId: "u1", xp: 30 },
      { userId: "u2", xp: 20 },
    ]);
    mockGetLeagueZonesForScope.mockResolvedValueOnce(new Map([["u1", "promote"], ["u2", "safe"]]));

    const result = await getLeaderboard({ id: "u1", state: null }, "global");

    expect(result.rows.find((r) => r.userId === "u1")!.zone).toBe("promote");
    expect(result.rows.find((r) => r.userId === "u2")!.zone).toBe("safe");
  });

  it("returns zone: null for a scope that hasn't settled yet (no league_members row)", async () => {
    mockWeeklyXpByScope.mockResolvedValueOnce([{ userId: "u1", xp: 10 }]);
    // mockGetLeagueZonesForScope's beforeEach default (empty Map) applies.

    const result = await getLeaderboard({ id: "u1", state: null }, "global");

    expect(result.rows[0].zone).toBeNull();
  });

  it("world is null for a non-world scope", async () => {
    mockWeeklyXpByScope.mockResolvedValueOnce([{ userId: "u1", xp: 10 }]);

    const result = await getLeaderboard({ id: "u1", state: null }, "global");

    expect(result.world).toBeNull();
    expect(mockGetWorldSummaryById).not.toHaveBeenCalled();
  });

  it("world is set to the resolved world's id/name/journeyOrder/theme/code for scope=world", async () => {
    mockGetCurrentWorldIdForUser.mockResolvedValueOnce("world-1");
    mockWeeklyXpByScope.mockResolvedValueOnce(
      Array.from({ length: 21 }, (_, i) => ({ userId: `u${i}`, xp: i })),
    );
    mockGetWorldSummaryById.mockResolvedValueOnce({
      id: "world-1",
      order: 1,
      title: { en: "Money World", hi: "मनी वर्ल्ड", hx: "Money World" },
      theme: "#7C3AED",
      code: "MW",
    });

    const result = await getLeaderboard({ id: "u1", state: null }, "world");

    expect(result.world).toEqual({
      id: "world-1",
      name: { en: "Money World", hi: "मनी वर्ल्ड", hx: "Money World" },
      journeyOrder: 1,
      theme: "#7C3AED",
      code: "MW",
    });
  });

  it("world's code is null for a pre-existing world that predates the code field", async () => {
    mockGetCurrentWorldIdForUser.mockResolvedValueOnce("world-1");
    mockWeeklyXpByScope.mockResolvedValueOnce(
      Array.from({ length: 21 }, (_, i) => ({ userId: `u${i}`, xp: i })),
    );
    mockGetWorldSummaryById.mockResolvedValueOnce({
      id: "world-1",
      order: 2,
      title: { en: "Savings Valley", hi: "", hx: "" },
      theme: "#06B6D4",
      code: null,
    });

    const result = await getLeaderboard({ id: "u1", state: null }, "world");

    expect(result.world).toMatchObject({ journeyOrder: 2, theme: "#06B6D4", code: null });
  });

  // Each row's streak comes from the SAME public-profile value
  // (getCurrentStreaksForUserIds), batched for the whole page in one call -
  // never one lookup per row (CLAUDE.md rule 15's "no N+1" spirit).
  it("attaches each row's current learning streak, batched in one call for every visible row", async () => {
    mockWeeklyXpByScope.mockResolvedValueOnce([
      { userId: "u1", xp: 10 },
      { userId: "u2", xp: 5 },
    ]);
    mockGetCurrentStreaksForUserIds.mockResolvedValueOnce(new Map([["u1", 4], ["u2", 0]]));

    const result = await getLeaderboard({ id: "u1", state: null }, "global");

    expect(mockGetCurrentStreaksForUserIds).toHaveBeenCalledTimes(1);
    expect(mockGetCurrentStreaksForUserIds).toHaveBeenCalledWith(expect.arrayContaining(["u1", "u2"]));
    expect(result.rows.find((r) => r.userId === "u1")).toMatchObject({ streak: 4 });
    expect(result.rows.find((r) => r.userId === "u2")).toMatchObject({ streak: 0 });
  });

  it("reports streak: null for a row the batch streak lookup has no entry for", async () => {
    mockWeeklyXpByScope.mockResolvedValueOnce([{ userId: "u1", xp: 10 }]);
    // mockGetCurrentStreaksForUserIds's beforeEach default (empty Map) applies.

    const result = await getLeaderboard({ id: "u1", state: null }, "global");

    expect(result.rows[0].streak).toBeNull();
  });

  it("includes an out-of-window self row in the same single streak batch call, not a second lookup", async () => {
    mockWeeklyXpByScope.mockResolvedValueOnce(
      Array.from({ length: 60 }, (_, i) => ({ userId: `u${i}`, xp: 60 - i })),
    );
    mockGetCurrentStreaksForUserIds.mockResolvedValueOnce(new Map([["u59", 7]]));

    const result = await getLeaderboard({ id: "u59", state: null }, "global");

    expect(mockGetCurrentStreaksForUserIds).toHaveBeenCalledTimes(1);
    expect(result.rows.at(-1)).toMatchObject({ userId: "u59", streak: 7 });
  });
});

describe("getWorldLeaderboard", () => {
  it("ranks a specific world's own pool, not the caller's current world", async () => {
    mockWeeklyXpByScope.mockResolvedValueOnce([
      { userId: "u1", xp: 50 },
      { userId: "u2", xp: 10 },
    ]);

    const result = await getWorldLeaderboard({ id: "u2", state: null }, "world-9");

    // The RESOLVED scope is the drilled-into world, never the caller's own
    // current world - getCurrentWorldIdForUser is still called once now
    // (arena-update Phase 1 item 9's scope-independent myStats block), but
    // its result only ever feeds myStats, never which scope gets ranked.
    expect(result.scope).toBe("world:world-9");
    expect(result.self).toEqual({ rank: 2, xp: 10, rankDelta: null, zone: null });
  });

  it("reports notEnoughPlayers for a thin world with no fallback", async () => {
    mockWeeklyXpByScope.mockResolvedValueOnce([{ userId: "u1", xp: 5 }]);

    const result = await getWorldLeaderboard({ id: "u1", state: null }, "world-1");

    expect(result.notEnoughPlayers).toBe(true);
    expect(result.fallbackApplied).toBe(false);
  });

  it("caps returned rows at the top 10 here too (same shared buildLeaderboardView), caller's own rank/zone still available outside it", async () => {
    mockWeeklyXpByScope.mockResolvedValueOnce(
      Array.from({ length: 25 }, (_, i) => ({ userId: `u${i}`, xp: 25 - i })),
    );
    mockGetLeagueZonesForScope.mockResolvedValueOnce(new Map([["u22", "safe"]]));

    const result = await getWorldLeaderboard({ id: "u22", state: null }, "world-9");

    expect(result.poolSize).toBe(25);
    expect(result.rows).toHaveLength(11); // top 10 + self appended
    expect(result.self).toEqual({ rank: 23, xp: 3, rankDelta: null, zone: "safe" });
  });

  it("sets world to the drilled-into world's id/name/journeyOrder/theme/code, and attaches each row's streak", async () => {
    mockWeeklyXpByScope.mockResolvedValueOnce([
      { userId: "u1", xp: 50 },
      { userId: "u2", xp: 10 },
    ]);
    mockGetWorldSummaryById.mockResolvedValueOnce({
      id: "world-9",
      order: 1,
      title: { en: "Money World", hi: "मनी वर्ल्ड", hx: "Money World" },
      theme: "#7C3AED",
      code: "MW",
    });
    mockGetCurrentStreaksForUserIds.mockResolvedValueOnce(new Map([["u1", 3], ["u2", 1]]));

    const result = await getWorldLeaderboard({ id: "u2", state: null }, "world-9");

    expect(result.world).toEqual({
      id: "world-9",
      name: { en: "Money World", hi: "मनी वर्ल्ड", hx: "Money World" },
      journeyOrder: 1,
      theme: "#7C3AED",
      code: "MW",
    });
    expect(result.rows.find((r) => r.userId === "u1")).toMatchObject({ streak: 3 });
    expect(result.rows.find((r) => r.userId === "u2")).toMatchObject({ streak: 1 });
  });

  // arena-update Phase 1 item 3: todayXp is populated ONLY here, never on
  // the general GET /arena/leaderboard (see getLeaderboard's own test above).
  it("includes todayXp per row, scoped to the visible rows only", async () => {
    mockWeeklyXpByScope.mockResolvedValueOnce([{ userId: "u1", xp: 50 }, { userId: "u2", xp: 10 }]);
    mockTodayXpForUserIds.mockResolvedValueOnce(new Map([["u1", 120]]));

    const result = await getWorldLeaderboard({ id: "u2", state: null }, "world-9");

    expect(result.rows.find((r) => r.userId === "u1")).toMatchObject({ todayXp: 120 });
    expect(result.rows.find((r) => r.userId === "u2")).toMatchObject({ todayXp: 0 });
  });
});

describe("getWorldsLeaderboard", () => {
  it("ranks worlds by weekly XP, computes xpPerMember and week-over-week deltaPct", async () => {
    mockXpByWorldInRange
      .mockResolvedValueOnce([
        { worldId: "w1", xp: 100, memberCount: 10 },
        { worldId: "w2", xp: 500, memberCount: 5 },
      ])
      .mockResolvedValueOnce([{ worldId: "w1", xp: 50, memberCount: 8 }]); // last week: w2 had 0
    mockListPublishedWorldsOrdered.mockResolvedValueOnce([
      { id: "w1", title: { en: "Money World", hi: "", hx: "" }, order: 1, theme: "#7C3AED", code: "MW" },
      { id: "w2", title: { en: "Trade World", hi: "", hx: "" }, order: 2, theme: "#06B6D4", code: null },
    ]);
    mockGetWorldXpSparklines.mockResolvedValueOnce(new Map());
    mockGetCurrentWorldIdForUser.mockResolvedValueOnce(null);

    const result = await getWorldsLeaderboard({ id: "u1" });

    expect(result.worlds).toHaveLength(2);
    expect(result.worlds[0]).toMatchObject({ worldId: "w2", xp: 500, memberCount: 5, xpPerMember: 100, deltaPct: null, journeyOrder: 2, theme: "#06B6D4", code: null });
    expect(result.worlds[1]).toMatchObject({ worldId: "w1", xp: 100, memberCount: 10, xpPerMember: 10, deltaPct: 100, journeyOrder: 1, theme: "#7C3AED", code: "MW" });
  });

  it("omits a world with no title (e.g. deleted/unpublished since) rather than crashing", async () => {
    mockXpByWorldInRange.mockResolvedValueOnce([{ worldId: "ghost", xp: 10, memberCount: 1 }]).mockResolvedValueOnce([]);
    mockListPublishedWorldsOrdered.mockResolvedValueOnce([]);
    mockGetWorldXpSparklines.mockResolvedValueOnce(new Map());
    mockGetCurrentWorldIdForUser.mockResolvedValueOnce(null);

    const result = await getWorldsLeaderboard({ id: "u1" });

    expect(result.worlds).toHaveLength(0);
  });

  it("returns a self block with rank/contribution/gap-to-next-world when the caller's current world is in the table", async () => {
    mockXpByWorldInRange
      .mockResolvedValueOnce([
        { worldId: "w1", xp: 1000, memberCount: 10 },
        { worldId: "w2", xp: 400, memberCount: 5 },
      ])
      .mockResolvedValueOnce([]);
    mockListPublishedWorldsOrdered.mockResolvedValueOnce([
      { id: "w1", title: { en: "Money World", hi: "", hx: "" }, order: 1, theme: "#7C3AED", code: null },
      { id: "w2", title: { en: "Trade World", hi: "", hx: "" }, order: 2, theme: "#06B6D4", code: null },
    ]);
    mockGetWorldXpSparklines.mockResolvedValueOnce(new Map());
    mockGetCurrentWorldIdForUser.mockResolvedValueOnce("w2");
    mockSumXpSince.mockResolvedValueOnce(180);
    mockGetSettingNumber.mockImplementation((key: string, fallback: number) =>
      Promise.resolve(key === "arena_daily_xp_target_per_learner" ? 500 : fallback),
    );

    const result = await getWorldsLeaderboard({ id: "u1" });

    expect(result.self).toEqual({
      worldId: "w2",
      rank: 2,
      myContributionXp: 180,
      gapToNextWorldXp: 600, // w1's 1000 - w2's 400
      dailyTargetXp: 500,
    });
  });

  it("reports gapToNextWorldXp null when the caller's world is already #1", async () => {
    mockXpByWorldInRange
      .mockResolvedValueOnce([{ worldId: "w1", xp: 1000, memberCount: 10 }])
      .mockResolvedValueOnce([]);
    mockListPublishedWorldsOrdered.mockResolvedValueOnce([
      { id: "w1", title: { en: "Money World", hi: "", hx: "" }, order: 1, theme: "#7C3AED", code: null },
    ]);
    mockGetWorldXpSparklines.mockResolvedValueOnce(new Map());
    mockGetCurrentWorldIdForUser.mockResolvedValueOnce("w1");
    mockSumXpSince.mockResolvedValueOnce(1000);

    const result = await getWorldsLeaderboard({ id: "u1" });

    expect(result.self?.gapToNextWorldXp).toBeNull();
  });
});

describe("sendCheer", () => {
  it("rejects cheering yourself", async () => {
    await expect(sendCheer({ id: "u1" }, "u1", META)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    expect(mockFindCheerableUser).not.toHaveBeenCalled();
  });

  it("rejects a receiver that doesn't exist or is deleted", async () => {
    mockFindCheerableUser.mockResolvedValueOnce(null);
    await expect(sendCheer({ id: "u1" }, "ghost", META)).rejects.toMatchObject({ code: "NOT_FOUND" });

    mockFindCheerableUser.mockResolvedValueOnce({ id: "u2", deletedAt: new Date(), preferences: {} });
    await expect(sendCheer({ id: "u1" }, "u2", META)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("rejects a receiver who opted out (explicit false only)", async () => {
    mockFindCheerableUser.mockResolvedValueOnce({ id: "u2", deletedAt: null, preferences: { cheersEnabled: false } });

    await expect(sendCheer({ id: "u1" }, "u2", META)).rejects.toMatchObject({
      code: "CHEER_RECEIVER_OPTED_OUT",
    });
    expect(mockInsertCheerIfNew).not.toHaveBeenCalled();
  });

  it("allows a receiver with cheersEnabled missing (predates the preference) - defaults to enabled", async () => {
    mockFindCheerableUser.mockResolvedValueOnce({ id: "u2", deletedAt: null, preferences: {} });
    mockInsertCheerIfNew.mockResolvedValueOnce({ id: "cheer-1" });
    mockGetSettingNumber.mockResolvedValueOnce(5).mockResolvedValueOnce(50).mockResolvedValueOnce(15);
    mockSumCheerXpCreditedToday.mockResolvedValueOnce(0);
    mockSumCheerXpFromSenderToReceiverSince.mockResolvedValueOnce(0);

    const result = await sendCheer({ id: "u1" }, "u2", META);

    expect(result).toEqual({ alreadyCheeredToday: false, xpAwarded: 5, dailyCapReached: false });
    expect(mockInsertXpEventIfNew).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ userId: "u2", amount: 5, sourceType: "cheer", sourceId: "cheer-1" }),
    );
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({ action: "arena.cheer_sent", actorId: "u1", targetId: "u2" }),
    );
    expect(mockNotifyUser).toHaveBeenCalledWith("u2", "cheer_received", expect.anything());
  });

  it("is a no-op (no additional credit, no notification) when already cheered today", async () => {
    mockFindCheerableUser.mockResolvedValueOnce({ id: "u2", deletedAt: null, preferences: { cheersEnabled: true } });
    mockInsertCheerIfNew.mockResolvedValueOnce(null); // conflict - already cheered today

    const result = await sendCheer({ id: "u1" }, "u2", META);

    expect(result).toEqual({ alreadyCheeredToday: true, xpAwarded: 0, dailyCapReached: false });
    expect(mockInsertXpEventIfNew).not.toHaveBeenCalled();
    expect(mockLogActivity).not.toHaveBeenCalled();
    expect(mockNotifyUser).not.toHaveBeenCalled();
  });

  it("clamps the award to what remains of the receiver's daily cap", async () => {
    mockFindCheerableUser.mockResolvedValueOnce({ id: "u2", deletedAt: null, preferences: { cheersEnabled: true } });
    mockInsertCheerIfNew.mockResolvedValueOnce({ id: "cheer-2" });
    mockGetSettingNumber.mockResolvedValueOnce(5).mockResolvedValueOnce(50).mockResolvedValueOnce(15);
    mockSumCheerXpCreditedToday.mockResolvedValueOnce(48); // only 2 remain of the 50 cap
    mockSumCheerXpFromSenderToReceiverSince.mockResolvedValueOnce(0);

    const result = await sendCheer({ id: "u1" }, "u2", META);

    expect(result).toEqual({ alreadyCheeredToday: false, xpAwarded: 2, dailyCapReached: true });
    expect(mockInsertXpEventIfNew).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ amount: 2 }));
  });

  it("credits zero (never negative) and skips the ledger write once the cap is fully used", async () => {
    mockFindCheerableUser.mockResolvedValueOnce({ id: "u2", deletedAt: null, preferences: { cheersEnabled: true } });
    mockInsertCheerIfNew.mockResolvedValueOnce({ id: "cheer-3" });
    mockGetSettingNumber.mockResolvedValueOnce(5).mockResolvedValueOnce(50).mockResolvedValueOnce(15);
    mockSumCheerXpCreditedToday.mockResolvedValueOnce(50);
    mockSumCheerXpFromSenderToReceiverSince.mockResolvedValueOnce(0);

    const result = await sendCheer({ id: "u1" }, "u2", META);

    expect(result).toEqual({ alreadyCheeredToday: false, xpAwarded: 0, dailyCapReached: true });
    expect(mockInsertXpEventIfNew).not.toHaveBeenCalled();
    // The cheer itself (and its idempotency record) still logs, even at 0 XP.
    expect(mockLogActivity).toHaveBeenCalled();
  });

  it("D56: clamps to what remains of the weekly per-sender-receiver cap, even under the daily cap", async () => {
    mockFindCheerableUser.mockResolvedValueOnce({ id: "u2", deletedAt: null, preferences: { cheersEnabled: true } });
    mockInsertCheerIfNew.mockResolvedValueOnce({ id: "cheer-4" });
    mockGetSettingNumber.mockResolvedValueOnce(5).mockResolvedValueOnce(50).mockResolvedValueOnce(15);
    mockSumCheerXpCreditedToday.mockResolvedValueOnce(0); // nowhere near the daily cap
    mockSumCheerXpFromSenderToReceiverSince.mockResolvedValueOnce(13); // only 2 remain of this pair's 15/week

    const result = await sendCheer({ id: "u1" }, "u2", META);

    expect(result).toEqual({ alreadyCheeredToday: false, xpAwarded: 2, dailyCapReached: true });
    expect(mockSumCheerXpFromSenderToReceiverSince).toHaveBeenCalledWith("u1", "u2", expect.any(Date));
  });
});

describe("getMyCheersSummary", () => {
  it("returns only an aggregate count, never sender identity", async () => {
    mockCountCheersReceivedSince.mockResolvedValueOnce(12);

    const result = await getMyCheersSummary({ id: "u1" });

    expect(result).toEqual({ receivedThisWeek: 12 });
  });
});

describe("getActivityFeed", () => {
  it("shapes recent XP events into handle-only activity items, kind from sourceType/activityKind", async () => {
    const createdAt = new Date("2026-09-28T10:00:00.000Z");
    mockListRecentXpEvents.mockResolvedValueOnce([
      { userId: "u1", amount: 80, createdAt, sourceType: "lesson_completion", activityKind: "quiz" },
    ]);
    mockGetHandlesForUserIds.mockResolvedValueOnce(
      new Map([["u1", { en: "Bright Bull", hi: "तेज़ बैल", hx: "Bright Bull" }]]),
    );

    const result = await getActivityFeed();

    expect(result.items).toEqual([
      {
        kind: "quiz",
        handle: { en: "Bright Bull", hi: "तेज़ बैल", hx: "Bright Bull" },
        avatarUrl: null,
        amount: 80,
        worldName: null,
        deltaPct: null,
        createdAt: "2026-09-28T10:00:00.000Z",
      },
    ]);
  });

  it("maps a cheer by sourceType and a lesson-kind activity (video/story/role_play/ai_chat) to 'lesson'", async () => {
    const createdAt = new Date("2026-09-28T10:00:00.000Z");
    mockListRecentXpEvents.mockResolvedValueOnce([
      { userId: "u1", amount: 5, createdAt, sourceType: "cheer", activityKind: null },
      { userId: "u2", amount: 40, createdAt, sourceType: "lesson_completion", activityKind: "video" },
    ]);
    mockGetHandlesForUserIds.mockResolvedValueOnce(handlesFor(["u1", "u2"]));

    const result = await getActivityFeed();

    expect(result.items.map((i) => i.kind)).toEqual(["cheer", "lesson"]);
  });

  it("includes a promotion item (from the latest settled week) and a world_change item, merged by recency", async () => {
    mockListRecentXpEvents.mockResolvedValueOnce([]);
    mockGetLatestSettledWeekStartDate.mockResolvedValueOnce("2026-09-21");
    mockListPromotionsForWeek.mockResolvedValueOnce([
      { userId: "u1", scope: "world:w1", createdAt: new Date("2026-09-28T00:30:00.000Z") },
    ]);
    mockGetWorldTitleById.mockResolvedValueOnce({ en: "Money World", hi: "", hx: "" });
    mockXpByWorldInRange
      .mockResolvedValueOnce([{ worldId: "w1", xp: 200, memberCount: 10 }])
      .mockResolvedValueOnce([{ worldId: "w1", xp: 100, memberCount: 10 }]);
    mockListPublishedWorldsOrdered.mockResolvedValueOnce([{ id: "w1", title: { en: "Money World", hi: "", hx: "" }, order: 1 }]);
    mockGetHandlesForUserIds.mockResolvedValueOnce(handlesFor(["u1"]));

    const result = await getActivityFeed();

    expect(result.items).toContainEqual(expect.objectContaining({ kind: "promotion", worldName: { en: "Money World", hi: "", hx: "" } }));
    expect(result.items).toContainEqual(expect.objectContaining({ kind: "world_change", deltaPct: 100 }));
  });
});

describe("about-me chips - admin", () => {
  it("lists, creates and updates a chip, logging every mutation", async () => {
    mockListAboutMeChips.mockResolvedValueOnce([{ id: "c1" }]);
    expect(await listAboutMeChipsForAdmin()).toEqual([{ id: "c1" }]);

    const input = { name: { en: "Saver", hi: "x", hx: "x" }, iconKey: "piggy-bank", active: true };
    mockInsertAboutMeChip.mockResolvedValueOnce({ id: "c2", ...input });
    const created = await createAboutMeChipForAdmin({ id: "staff1" }, input, META);
    expect(created).toEqual({ id: "c2", ...input });
    expect(mockLogActivity).toHaveBeenCalledWith(expect.objectContaining({ action: "about_me_chips.created" }));

    mockGetAboutMeChipById.mockResolvedValueOnce({ id: "c2", name: input.name, active: true });
    mockUpdateAboutMeChipRow.mockResolvedValueOnce({ id: "c2", ...input, active: false });
    const updated = await updateAboutMeChipForAdmin({ id: "staff1" }, "c2", { ...input, active: false }, META);
    expect(updated.active).toBe(false);
  });

  it("rejects updating a chip that doesn't exist", async () => {
    mockGetAboutMeChipById.mockResolvedValueOnce(null);

    await expect(
      updateAboutMeChipForAdmin({ id: "staff1" }, "ghost", { name: { en: "x", hi: "x", hx: "x" }, active: true }, META),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("turns a delete of an in-use chip into a clear CONFLICT, not a raw FK error", async () => {
    mockGetAboutMeChipById.mockResolvedValueOnce({ id: "c1", name: { en: "Saver", hi: "x", hx: "x" } });
    mockDeleteAboutMeChipRow.mockRejectedValueOnce(new Error("foreign key violation"));
    mockIsUniqueViolation.mockReturnValueOnce(false);

    await expect(deleteAboutMeChipForAdmin({ id: "staff1" }, "c1", META)).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });

  it("rejects deleting a chip that doesn't exist", async () => {
    mockGetAboutMeChipById.mockResolvedValueOnce(null);

    await expect(deleteAboutMeChipForAdmin({ id: "staff1" }, "ghost", META)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});

describe("about-me chips - learner selection", () => {
  it("returns the learner's currently selected chips", async () => {
    mockGetSelectedChipsForUser.mockResolvedValueOnce([{ id: "c1", name: { en: "Saver" }, iconKey: null }]);

    const result = await getMySelectedChips("u1");

    expect(result).toEqual([{ id: "c1", name: { en: "Saver" }, iconKey: null }]);
  });

  it("rejects more than the max allowed chips", async () => {
    await expect(setMySelectedChips({ id: "u1" }, ["c1", "c2", "c3", "c4"], META)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    expect(mockReplaceUserChipSelection).not.toHaveBeenCalled();
  });

  it("rejects a chip id that isn't currently active", async () => {
    mockListActiveAboutMeChips.mockResolvedValueOnce([{ id: "c1" }]);

    await expect(setMySelectedChips({ id: "u1" }, ["c1", "c2"], META)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    expect(mockReplaceUserChipSelection).not.toHaveBeenCalled();
  });

  it("de-duplicates and saves a valid selection, logging the change", async () => {
    mockListActiveAboutMeChips.mockResolvedValueOnce([{ id: "c1" }, { id: "c2" }]);

    await setMySelectedChips({ id: "u1" }, ["c1", "c1", "c2"], META);

    expect(mockReplaceUserChipSelection).toHaveBeenCalledWith("u1", ["c1", "c2"]);
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({ action: "about_me_chips.selection_updated", actorId: "u1" }),
    );
  });
});

describe("getPublicProfile", () => {
  it("throws NOT_FOUND for a missing or deleted learner", async () => {
    mockFindCheerableUser.mockResolvedValueOnce(null);
    await expect(getPublicProfile("ghost")).rejects.toMatchObject({ code: "NOT_FOUND" });

    mockFindCheerableUser.mockResolvedValueOnce({ id: "u2", deletedAt: new Date() });
    await expect(getPublicProfile("u2")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("shapes the full allowlisted public profile, only unlocked badges, no private fields", async () => {
    mockFindCheerableUser.mockResolvedValueOnce({ id: "u2", deletedAt: null });
    mockGetHandlesForUserIds.mockResolvedValueOnce(
      new Map([["u2", { en: "Smart Saver", hi: "समझदार बचतकर्ता", hx: "Smart Saver" }]]),
    );
    mockGetLevelInfo.mockResolvedValueOnce({ level: 4, totalXp: 1000 });
    mockGetStreakStats.mockResolvedValueOnce({ learning: { current: 4, longest: 12 }, pulseCheck: {} });
    mockGetQuizAccuracyTotalsForUser.mockResolvedValueOnce({ correct: 41, total: 50 });
    mockGetMyBadges.mockResolvedValueOnce([
      { id: "b1", name: { en: "First Trade" }, description: { en: "x" }, iconKey: "trophy", unlocked: true },
      { id: "b2", name: { en: "Locked" }, description: { en: "x" }, iconKey: null, unlocked: false },
    ]);
    mockGetSelectedChipsForUser.mockResolvedValueOnce([{ id: "c1", name: { en: "Saver" }, iconKey: null }]);
    mockGetCurrentWorldIdForUser.mockResolvedValueOnce("w1");
    mockSumXpSince.mockResolvedValueOnce(1240);
    mockGetRankTitleForLevel.mockResolvedValueOnce({ title: { en: "Investor" } });
    mockGetWorldTitleById.mockResolvedValueOnce({ en: "Money World" });
    mockCountCompletedLessonsForUserInWorld.mockResolvedValueOnce(6);
    mockCountPublishedLessonsInWorld.mockResolvedValueOnce(40);

    const result = await getPublicProfile("u2");

    expect(result).toEqual({
      handle: { en: "Smart Saver", hi: "समझदार बचतकर्ता", hx: "Smart Saver" },
      avatarUrl: null,
      level: 4,
      rankTitle: { en: "Investor" },
      badges: [{ id: "b1", name: { en: "First Trade" }, description: { en: "x" }, iconKey: "trophy" }],
      chips: [{ id: "c1", name: { en: "Saver" }, iconKey: null }],
      weekXp: 1240,
      streak: { current: 4, longest: 12 },
      quizAccuracyPct: 82,
      currentWorld: { id: "w1", title: { en: "Money World" }, completedLessons: 6, totalLessons: 40 },
      competitionRoiBps: null,
    });
    // Never in the output at all - not just falsy:
    expect(result).not.toHaveProperty("email");
    expect(result).not.toHaveProperty("state");
    expect(result).not.toHaveProperty("bio");
    expect(result).not.toHaveProperty("dateOfBirth");
  });

  it("returns currentWorld: null when the learner has no world yet (no published catalog)", async () => {
    mockFindCheerableUser.mockResolvedValueOnce({ id: "u2", deletedAt: null });
    mockGetHandlesForUserIds.mockResolvedValueOnce(new Map());
    mockGetLevelInfo.mockResolvedValueOnce({ level: 1, totalXp: 0 });
    mockGetStreakStats.mockResolvedValueOnce({ learning: { current: 0, longest: 0 }, pulseCheck: {} });
    mockGetQuizAccuracyTotalsForUser.mockResolvedValueOnce({ correct: 0, total: 0 });
    mockGetMyBadges.mockResolvedValueOnce([]);
    mockGetSelectedChipsForUser.mockResolvedValueOnce([]);
    mockGetCurrentWorldIdForUser.mockResolvedValueOnce(null);
    mockSumXpSince.mockResolvedValueOnce(0);
    mockGetRankTitleForLevel.mockResolvedValueOnce(null);

    const result = await getPublicProfile("u2");

    expect(result.currentWorld).toBeNull();
    expect(result.quizAccuracyPct).toBeNull();
    expect(mockGetWorldTitleById).not.toHaveBeenCalled();
  });

  it("surfaces competitionRoiBps only when this learner has actually entered the current competition", async () => {
    mockFindCheerableUser.mockResolvedValueOnce({ id: "u2", deletedAt: null });
    mockGetHandlesForUserIds.mockResolvedValueOnce(new Map());
    mockGetLevelInfo.mockResolvedValueOnce({ level: 1, totalXp: 0 });
    mockGetStreakStats.mockResolvedValueOnce({ learning: { current: 0, longest: 0 }, pulseCheck: {} });
    mockGetQuizAccuracyTotalsForUser.mockResolvedValueOnce({ correct: 0, total: 0 });
    mockGetMyBadges.mockResolvedValueOnce([]);
    mockGetSelectedChipsForUser.mockResolvedValueOnce([]);
    mockGetCurrentWorldIdForUser.mockResolvedValueOnce(null);
    mockSumXpSince.mockResolvedValueOnce(0);
    mockGetRankTitleForLevel.mockResolvedValueOnce(null);
    mockGetMyCompetitionStatus.mockResolvedValueOnce({ entered: true, roiPctBasisPoints: 823, rank: 2, poolSize: 10, tradeCount: 4, cashPaise: 0, qtyHeld: 0 });

    const result = await getPublicProfile("u2");

    expect(result.competitionRoiBps).toBe(823);
    expect(mockGetMyCompetitionStatus).toHaveBeenCalledWith({ id: "u2" });
  });
});

describe("computeZonesForRankedList", () => {
  it("matches the prototype's formula: promoN = demoN = max(1, round(n/4))", () => {
    const ranked = Array.from({ length: 20 }, (_, i) => ({ userId: `u${i}`, rank: i + 1 }));

    const zones = computeZonesForRankedList(ranked);

    expect(zones.get("u0")).toBe("promote"); // rank 1
    expect(zones.get("u4")).toBe("promote"); // rank 5 - last of the top 5 (zoneN=5)
    expect(zones.get("u5")).toBe("safe"); // rank 6
    expect(zones.get("u14")).toBe("safe"); // rank 15
    expect(zones.get("u15")).toBe("demote"); // rank 16 - first of the bottom 5
    expect(zones.get("u19")).toBe("demote"); // rank 20
  });

  it("never produces a zero-size zone for a tiny pool - max(1, ...)", () => {
    const ranked = [{ userId: "u0", rank: 1 }, { userId: "u1", rank: 2 }, { userId: "u2", rank: 3 }];

    const zones = computeZonesForRankedList(ranked);

    expect(zones.get("u0")).toBe("promote");
    expect(zones.get("u1")).toBe("safe");
    expect(zones.get("u2")).toBe("demote");
  });
});

describe("settleArenaLeaguesForWeek", () => {
  function settingsImpl(overrides: Record<string, number> = {}) {
    const defaults: Record<string, number> = {
      arena_promote_vm_reward: 500,
      arena_safe_vm_reward: 0,
      arena_league_weekly_vm_cap: 500,
      arena_min_leaderboard_pool_size: 2,
    };
    return (key: string, fallback: number) => Promise.resolve(overrides[key] ?? defaults[key] ?? fallback);
  }

  beforeEach(() => {
    mockListPublishedWorldsOrdered.mockResolvedValue([]);
    mockGetLastWeekRanksForScope.mockResolvedValue(new Map());
    mockEnsureLeague.mockImplementation((scope: string) => Promise.resolve({ id: `league-${scope}` }));
    mockGetVmIssuanceMultiplier.mockResolvedValue(1);
    mockGetSettingJson.mockResolvedValue(null); // no crest badge configured, by default
  });

  it("pays the promote-zone reward, writes league_members + snapshot, no crest when none is configured", async () => {
    mockGetSettingNumber.mockImplementation(settingsImpl());
    mockWeeklyXpByScope.mockImplementation((scope: { kind: string }) =>
      scope.kind === "global"
        ? Promise.resolve([{ userId: "u1", xp: 100 }, { userId: "u2", xp: 10 }])
        : Promise.resolve([]),
    );
    mockInsertLeagueSettlementIfNew.mockImplementation((_tx: unknown, input: unknown) =>
      Promise.resolve({ id: "settlement-1", ...(input as object) }),
    );

    const result = await settleArenaLeaguesForWeek();

    expect(result.scopesSettled).toBe(1); // only "global" met the floor
    expect(result.usersSettled).toBe(2);
    expect(mockReplaceLeagueMembers).toHaveBeenCalledWith("league-global", [
      { userId: "u1", zone: "promote", rank: 1 },
      { userId: "u2", zone: "demote", rank: 2 },
    ]);
    expect(mockInsertVmoneyLedgerEntryIfNew).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ userId: "u1", amountPaise: 500 * 100, sourceType: "arena_league_reward" }),
    );
    expect(mockInsertVmoneyLedgerEntryIfNew).toHaveBeenCalledTimes(1); // u2 (demote) gets none
    expect(mockInsertUserBadgeIfAbsent).not.toHaveBeenCalled();
    expect(mockNotifyUser).toHaveBeenCalledWith("u1", "league_rank_change", expect.anything()); // promote only
    expect(mockNotifyUser).not.toHaveBeenCalledWith("u2", expect.anything(), expect.anything()); // never demote
  });

  it("D55: pays only the single best zone across scopes, never summed", async () => {
    mockGetSettingNumber.mockImplementation(settingsImpl());
    mockWeeklyXpByScope.mockImplementation((scope: { kind: string; state?: string }) => {
      if (scope.kind === "global") {
        return Promise.resolve([
          { userId: "u1", xp: 100 },
          { userId: "u2", xp: 50 },
          { userId: "u3", xp: 40 },
          { userId: "u4", xp: 10 },
        ]); // n=4, zoneN=1: u1 promote
      }
      if (scope.kind === "state" && scope.state === "Maharashtra") {
        return Promise.resolve([
          { userId: "u5", xp: 100 },
          { userId: "u1", xp: 50 }, // u1 only "safe" here
          { userId: "u6", xp: 10 },
          { userId: "u7", xp: 5 },
        ]);
      }
      return Promise.resolve([]);
    });
    mockInsertLeagueSettlementIfNew.mockImplementation((_tx: unknown, input: unknown) =>
      Promise.resolve({ id: "settlement", ...(input as object) }),
    );

    await settleArenaLeaguesForWeek();

    expect(mockInsertLeagueSettlementIfNew).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ userId: "u1", scope: "global", zone: "promote", xp: 100, vmAwarded: 500 }),
    );
  });

  it("clamps the awarded VM to the weekly cap even for a promote-zone reward", async () => {
    mockGetSettingNumber.mockImplementation(settingsImpl({ arena_league_weekly_vm_cap: 200, arena_min_leaderboard_pool_size: 1 }));
    mockWeeklyXpByScope.mockImplementation((scope: { kind: string }) =>
      scope.kind === "global" ? Promise.resolve([{ userId: "u1", xp: 100 }]) : Promise.resolve([]),
    );
    mockInsertLeagueSettlementIfNew.mockImplementation((_tx: unknown, input: unknown) =>
      Promise.resolve({ id: "s1", ...(input as object) }),
    );

    await settleArenaLeaguesForWeek();

    expect(mockInsertVmoneyLedgerEntryIfNew).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ amountPaise: 200 * 100 }),
    );
  });

  it("applies the global VM issuance multiplier before the weekly cap clamp", async () => {
    mockGetSettingNumber.mockImplementation(settingsImpl({ arena_league_weekly_vm_cap: 5000, arena_min_leaderboard_pool_size: 1 }));
    mockGetVmIssuanceMultiplier.mockResolvedValueOnce(2);
    mockWeeklyXpByScope.mockImplementation((scope: { kind: string }) =>
      scope.kind === "global" ? Promise.resolve([{ userId: "u1", xp: 100 }]) : Promise.resolve([]),
    );
    mockInsertLeagueSettlementIfNew.mockImplementation((_tx: unknown, input: unknown) =>
      Promise.resolve({ id: "s1", ...(input as object) }),
    );

    await settleArenaLeaguesForWeek();

    expect(mockInsertVmoneyLedgerEntryIfNew).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ amountPaise: 1000 * 100, multiplierApplied: 2 }),
    );
  });

  it("is idempotent - a user already settled this week is skipped, no VM/badge credit attempted", async () => {
    mockGetSettingNumber.mockImplementation(settingsImpl());
    mockWeeklyXpByScope.mockImplementation((scope: { kind: string }) =>
      scope.kind === "global" ? Promise.resolve([{ userId: "u1", xp: 100 }]) : Promise.resolve([]),
    );
    mockInsertLeagueSettlementIfNew.mockResolvedValueOnce(null); // conflict - already settled

    const result = await settleArenaLeaguesForWeek();

    expect(result.usersSettled).toBe(0);
    expect(mockInsertVmoneyLedgerEntryIfNew).not.toHaveBeenCalled();
    expect(mockInsertUserBadgeIfAbsent).not.toHaveBeenCalled();
    expect(mockNotifyUser).not.toHaveBeenCalled();
  });

  it("D55: safe zone pays 0 VM by default but still records a settlement row", async () => {
    mockGetSettingNumber.mockImplementation(settingsImpl());
    mockWeeklyXpByScope.mockImplementation((scope: { kind: string }) =>
      scope.kind === "global"
        ? Promise.resolve([
            { userId: "u1", xp: 100 },
            { userId: "u2", xp: 50 },
            { userId: "u3", xp: 10 },
            { userId: "u4", xp: 5 },
          ])
        : Promise.resolve([]),
    );
    mockInsertLeagueSettlementIfNew.mockImplementation((_tx: unknown, input: unknown) =>
      Promise.resolve({ id: `s-${(input as { userId: string }).userId}`, ...(input as object) }),
    );

    await settleArenaLeaguesForWeek();

    expect(mockInsertLeagueSettlementIfNew).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ userId: "u2", zone: "safe", vmAwarded: 0 }),
    );
    expect(mockInsertVmoneyLedgerEntryIfNew).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ userId: "u2" }),
    );
    expect(mockNotifyUser).not.toHaveBeenCalledWith("u2", expect.anything(), expect.anything()); // safe zone, not promote
  });

  it("awards the configured crest badge for a promote-zone payout, inside the same transaction", async () => {
    mockGetSettingNumber.mockImplementation(settingsImpl({ arena_min_leaderboard_pool_size: 1 }));
    mockGetSettingJson.mockResolvedValueOnce("badge-123");
    mockWeeklyXpByScope.mockImplementation((scope: { kind: string }) =>
      scope.kind === "global" ? Promise.resolve([{ userId: "u1", xp: 100 }]) : Promise.resolve([]),
    );
    mockInsertLeagueSettlementIfNew.mockImplementation((_tx: unknown, input: unknown) =>
      Promise.resolve({ id: "s1", ...(input as object) }),
    );

    await settleArenaLeaguesForWeek();

    expect(mockInsertUserBadgeIfAbsent).toHaveBeenCalledWith("u1", "badge-123", expect.anything());
  });

  it("D52: skips a scope entirely when its pool is below the privacy floor - no league_members or snapshot write", async () => {
    mockGetSettingNumber.mockImplementation(settingsImpl({ arena_min_leaderboard_pool_size: 10 }));
    mockWeeklyXpByScope.mockImplementation((scope: { kind: string }) =>
      scope.kind === "global" ? Promise.resolve([{ userId: "u1", xp: 100 }, { userId: "u2", xp: 10 }]) : Promise.resolve([]),
    );

    const result = await settleArenaLeaguesForWeek();

    expect(result.scopesSettled).toBe(0);
    expect(result.usersSettled).toBe(0);
    expect(mockReplaceLeagueMembers).not.toHaveBeenCalled();
    expect(mockUpsertLeaderboardSnapshotIfNew).not.toHaveBeenCalled();
  });
});

describe("getArenaLeagueSettingsForAdmin / updateArenaLeagueSettingsForAdmin", () => {
  it("reads every setting with its documented default", async () => {
    mockGetSettingNumber.mockImplementation((_key: string, fallback: number) => Promise.resolve(fallback));
    mockGetSettingJson.mockResolvedValueOnce(null);

    const result = await getArenaLeagueSettingsForAdmin();

    expect(result).toEqual({
      promoteVmReward: 500,
      safeVmReward: 0,
      weeklyVmCap: 500,
      cheerWeeklySenderReceiverCap: 15,
      crestBadgeId: null,
      zonePct: 25,
      minLeaderboardPoolSize: 20,
      dailyXpTargetPerLearner: 500,
    });
  });

  it("writes every setting and logs the change", async () => {
    mockGetSettingNumber.mockImplementation((_key: string, fallback: number) => Promise.resolve(fallback));
    mockGetSettingJson.mockResolvedValueOnce(null);
    const input = {
      promoteVmReward: 600,
      safeVmReward: 50,
      weeklyVmCap: 600,
      cheerWeeklySenderReceiverCap: 20,
      crestBadgeId: "badge-1",
      zonePct: 30,
      minLeaderboardPoolSize: 25,
      dailyXpTargetPerLearner: 600,
    };

    const result = await updateArenaLeagueSettingsForAdmin({ id: "staff1" }, input, META);

    expect(result).toEqual(input);
    expect(mockSetSettingJson).toHaveBeenCalledTimes(8);
    expect(mockSetSettingJson).toHaveBeenCalledWith(
      "arena_league_zone_pct",
      30,
      expect.stringContaining("NOT YET wired"),
    );
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({ action: "arena.league_settings_updated", actorId: "staff1" }),
    );
  });
});

describe("getMyArenaRankSummary", () => {
  it("returns all-null when Arena has never settled a week for this learner", async () => {
    mockGetCurrentWorldIdForUser.mockResolvedValueOnce("w1");
    mockGetSnapshotEntryForUser.mockResolvedValue(null);

    const result = await getMyArenaRankSummary({ id: "u1", state: "Maharashtra" });

    expect(result).toEqual({ world: null, stateOrIndia: null, global: null });
  });

  it("a scope the settlement job skipped for being below the privacy floor reads identically to 'never settled' - both are cleanly null", async () => {
    // The repo layer collapses "never settled" and "below the D52 floor"
    // into the same null (neither ever gets a leaderboard_snapshots row) -
    // this test documents that both real-world causes produce the same,
    // correctly-empty result here, not a distinguishable third state.
    mockGetCurrentWorldIdForUser.mockResolvedValueOnce(null);
    mockGetSnapshotEntryForUser.mockResolvedValue(null);

    const result = await getMyArenaRankSummary({ id: "u1", state: "Sikkim" });

    expect(result).toEqual({ world: null, stateOrIndia: null, global: null });
  });

  it("world is null outright when the learner has no current world at all", async () => {
    mockGetCurrentWorldIdForUser.mockResolvedValueOnce(null);
    mockGetSnapshotEntryForUser.mockResolvedValue(null);

    await getMyArenaRankSummary({ id: "u1", state: null });

    expect(mockGetSnapshotEntryForUser).not.toHaveBeenCalledWith(
      expect.stringMatching(/^world:/),
      expect.anything(),
      expect.anything(),
    );
  });

  it("shapes a real entry into rank/poolSize/topPercentPct/rankDelta", async () => {
    mockGetCurrentWorldIdForUser.mockResolvedValueOnce(null);
    mockGetSnapshotEntryForUser.mockImplementation((scope: string) =>
      scope === "global" ? Promise.resolve({ rank: 8, poolSize: 100, prevRank: 20 }) : Promise.resolve(null),
    );

    const result = await getMyArenaRankSummary({ id: "u1", state: null });

    expect(result.global).toEqual({
      scope: "global",
      rank: 8,
      poolSize: 100,
      topPercentPct: 8, // ceil(8/100*100)
      rankDelta: 12, // prevRank(20) - rank(8) = improved by 12 places
    });
  });

  it("never reports a 0% - a rank-1 entry in a huge pool still reads as top 1%, and rankDelta is null with no prior week", async () => {
    mockGetCurrentWorldIdForUser.mockResolvedValueOnce(null);
    mockGetSnapshotEntryForUser.mockImplementation((scope: string) =>
      scope === "global" ? Promise.resolve({ rank: 1, poolSize: 10000, prevRank: null }) : Promise.resolve(null),
    );

    const result = await getMyArenaRankSummary({ id: "u1", state: null });

    expect(result.global!.topPercentPct).toBe(1);
    expect(result.global!.rankDelta).toBeNull();
  });

  it("state-or-india: uses the state entry when the learner has a state and it settled", async () => {
    mockGetCurrentWorldIdForUser.mockResolvedValueOnce(null);
    mockGetSnapshotEntryForUser.mockImplementation((scope: string) =>
      scope === "state:Maharashtra"
        ? Promise.resolve({ rank: 5, poolSize: 200, prevRank: null })
        : Promise.resolve(null),
    );

    const result = await getMyArenaRankSummary({ id: "u1", state: "Maharashtra" });

    expect(result.stateOrIndia).toEqual({
      scope: "state:Maharashtra",
      rank: 5,
      poolSize: 200,
      topPercentPct: 3,
      rankDelta: null,
    });
  });

  it("state-or-india: falls back to India when the learner has no state set", async () => {
    mockGetCurrentWorldIdForUser.mockResolvedValueOnce(null);
    mockGetSnapshotEntryForUser.mockImplementation((scope: string) =>
      scope === "india" ? Promise.resolve({ rank: 40, poolSize: 500, prevRank: null }) : Promise.resolve(null),
    );

    const result = await getMyArenaRankSummary({ id: "u1", state: null });

    expect(result.stateOrIndia).toEqual({
      scope: "india",
      rank: 40,
      poolSize: 500,
      topPercentPct: 8,
      rankDelta: null,
    });
  });

  it("state-or-india: falls back to India when the state scope has a state set but didn't settle (below floor) that week", async () => {
    mockGetCurrentWorldIdForUser.mockResolvedValueOnce(null);
    mockGetSnapshotEntryForUser.mockImplementation((scope: string) => {
      if (scope === "state:Sikkim") return Promise.resolve(null); // below floor, never settled
      if (scope === "india") return Promise.resolve({ rank: 40, poolSize: 500, prevRank: null });
      return Promise.resolve(null);
    });

    const result = await getMyArenaRankSummary({ id: "u1", state: "Sikkim" });

    expect(result.stateOrIndia?.scope).toBe("india");
  });
});

describe("getKheloSuggestions", () => {
  it("suggests the first not-yet-completed published lesson in the caller's current world, with its real XP preview", async () => {
    mockGetCurrentWorldIdForUser.mockResolvedValueOnce("w1");
    mockListPublishedLessonsForWorld.mockResolvedValueOnce([
      { id: "l1", title: { en: "Intro" }, worldId: "w1", kind: "video", xpOverride: null, vmOverride: null },
      { id: "l2", title: { en: "Quiz 1" }, worldId: "w1", kind: "quiz", xpOverride: null, vmOverride: null },
    ]);
    mockGetLessonProgressStatusesForUser.mockResolvedValueOnce(new Map([["l1", "completed"]]));
    mockListRewardRules.mockResolvedValueOnce([{ activityKind: "quiz", defaultXp: 30, defaultVm: 10, active: true }]);
    mockGetVmIssuanceMultiplier.mockResolvedValueOnce(1);
    mockPreviewLessonReward.mockReturnValueOnce({ xpReward: 30, vmRewardPaise: 1000 });
    mockGetCurrentPulseCheck.mockResolvedValueOnce({
      editionId: "e1",
      alreadyCompletedToday: false,
      vmEarnedToday: 40,
    });
    mockGetPulseCheckScoring.mockResolvedValueOnce({ dailyVmCap: 200 });

    const result = await getKheloSuggestions({ id: "u1" });

    expect(result.nextLesson).toEqual({
      lessonId: "l2",
      title: { en: "Quiz 1" },
      worldId: "w1",
      xpReward: 30,
      lessonsRemainingInWorld: 1,
    });
  });

  it("returns nextLesson: null once every published lesson in the current world is completed", async () => {
    mockGetCurrentWorldIdForUser.mockResolvedValueOnce("w1");
    mockListPublishedLessonsForWorld.mockResolvedValueOnce([
      { id: "l1", title: { en: "Intro" }, worldId: "w1", kind: "video", xpOverride: null, vmOverride: null },
    ]);
    mockGetLessonProgressStatusesForUser.mockResolvedValueOnce(new Map([["l1", "completed"]]));
    mockGetCurrentPulseCheck.mockResolvedValueOnce({ editionId: null, alreadyCompletedToday: false, vmEarnedToday: 0 });
    mockGetPulseCheckScoring.mockResolvedValueOnce({ dailyVmCap: 200 });

    const result = await getKheloSuggestions({ id: "u1" });

    expect(result.nextLesson).toBeNull();
    expect(mockListRewardRules).not.toHaveBeenCalled();
  });

  it("reports pulseCheck.state as not_ready/completed/startable from getCurrentPulseCheck, and never sets rewardKind to anything but 'vm'", async () => {
    mockGetCurrentWorldIdForUser.mockResolvedValueOnce(null);
    mockGetCurrentPulseCheck.mockResolvedValueOnce({ editionId: null, alreadyCompletedToday: false, vmEarnedToday: 0 });
    mockGetPulseCheckScoring.mockResolvedValueOnce({ dailyVmCap: 200 });

    const notReady = await getKheloSuggestions({ id: "u1" });
    expect(notReady.pulseCheck).toEqual({ state: "not_ready", rewardKind: "vm", vmRemainingToday: 200 });

    mockGetCurrentPulseCheck.mockResolvedValueOnce({ editionId: "e1", alreadyCompletedToday: true, vmEarnedToday: 150 });
    mockGetPulseCheckScoring.mockResolvedValueOnce({ dailyVmCap: 200 });
    const completed = await getKheloSuggestions({ id: "u1" });
    expect(completed.pulseCheck).toEqual({ state: "completed", rewardKind: "vm", vmRemainingToday: 50 });

    mockGetCurrentPulseCheck.mockResolvedValueOnce({ editionId: "e1", alreadyCompletedToday: false, vmEarnedToday: 200 });
    mockGetPulseCheckScoring.mockResolvedValueOnce({ dailyVmCap: 200 });
    const capped = await getKheloSuggestions({ id: "u1" });
    expect(capped.pulseCheck).toEqual({ state: "startable", rewardKind: "vm", vmRemainingToday: 0 }); // never negative
  });
});
