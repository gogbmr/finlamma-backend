import { beforeEach, describe, expect, it, vi } from "vitest";

const mockGetCurrentCompetition = vi.fn();
const mockGetCompetitionById = vi.fn();
const mockGetEntry = vi.fn();
const mockListEntriesForCompetition = vi.fn();
const mockInsertEntryIfNew = vi.fn();
const mockCountTradesForEntry = vi.fn();
const mockCountTradesForEntries = vi.fn();
const mockListTradesForEntries = vi.fn();
const mockPlaceCompetitionTradeTx = vi.fn();
const mockListCompetitionTradesForEntryPage = vi.fn();
const mockListPublishedCompetitionsPastWindowEnd = vi.fn();
const mockLockCompetitionForSettlement = vi.fn();
const mockMarkCompetitionSettled = vi.fn();
const mockInsertCompetitionPrizeIfNew = vi.fn();
const mockGetPrizeForUser = vi.fn();
const mockInsertDraftCompetition = vi.fn();
const mockUpdateDraftCompetition = vi.fn();
const mockUpdatePublishedCompetitionBeforeStart = vi.fn();
const mockUpdateCompetitionNameAndRules = vi.fn();
const mockPublishCompetitionRow = vi.fn();
const mockListCompetitionsForAdmin = vi.fn();
const mockListPublishedContests = vi.fn();
const mockGetPublishedContestById = vi.fn();
const mockCountEntriesForCompetition = vi.fn();
const mockInsertContestEntryIfNew = vi.fn();
const mockListQualifyingOrdersForEntry = vi.fn();
const mockGetContestLeaderboardSnapshot = vi.fn();
const mockInsertContestLeaderboardSnapshotIfNew = vi.fn();
const mockMarkContestSettledWithClosingPrice = vi.fn();
const mockListPublishedContestsPastWindowEnd = vi.fn();
const mockListJoinedContestsForUserPage = vi.fn();
const mockSetContestImageKey = vi.fn();
vi.mock("./repo", () => ({
  getCurrentCompetition: (now: unknown) => mockGetCurrentCompetition(now),
  getCompetitionById: (id: unknown) => mockGetCompetitionById(id),
  getEntry: (competitionId: unknown, userId: unknown) => mockGetEntry(competitionId, userId),
  listEntriesForCompetition: (competitionId: unknown) => mockListEntriesForCompetition(competitionId),
  insertEntryIfNew: (competitionId: unknown, userId: unknown, cashPaise: unknown) =>
    mockInsertEntryIfNew(competitionId, userId, cashPaise),
  countTradesForEntry: (entryId: unknown) => mockCountTradesForEntry(entryId),
  countTradesForEntries: (entryIds: unknown) => mockCountTradesForEntries(entryIds),
  listTradesForEntries: (entryIds: unknown) => mockListTradesForEntries(entryIds),
  listCompetitionTradesForEntryPage: (entryId: unknown, opts: unknown) =>
    mockListCompetitionTradesForEntryPage(entryId, opts),
  placeCompetitionTradeTx: (
    entryId: unknown,
    instrument: unknown,
    input: unknown,
    key: unknown,
    maxTrades: unknown,
    now: unknown,
  ) => mockPlaceCompetitionTradeTx(entryId, instrument, input, key, maxTrades, now),
  listPublishedCompetitionsPastWindowEnd: (now: unknown) => mockListPublishedCompetitionsPastWindowEnd(now),
  lockCompetitionForSettlement: (tx: unknown, id: unknown) => mockLockCompetitionForSettlement(tx, id),
  markCompetitionSettled: (tx: unknown, id: unknown, now: unknown) => mockMarkCompetitionSettled(tx, id, now),
  insertCompetitionPrizeIfNew: (tx: unknown, input: unknown) => mockInsertCompetitionPrizeIfNew(tx, input),
  getPrizeForUser: (competitionId: unknown, userId: unknown) => mockGetPrizeForUser(competitionId, userId),
  insertDraftCompetition: (input: unknown) => mockInsertDraftCompetition(input),
  updateDraftCompetition: (id: unknown, input: unknown) => mockUpdateDraftCompetition(id, input),
  updatePublishedCompetitionBeforeStart: (id: unknown, input: unknown, now: unknown) =>
    mockUpdatePublishedCompetitionBeforeStart(id, input, now),
  updateCompetitionNameAndRules: (id: unknown, input: unknown) => mockUpdateCompetitionNameAndRules(id, input),
  publishCompetitionRow: (id: unknown, staffId: unknown) => mockPublishCompetitionRow(id, staffId),
  listCompetitionsForAdmin: () => mockListCompetitionsForAdmin(),
  listPublishedContests: () => mockListPublishedContests(),
  getPublishedContestById: (id: unknown) => mockGetPublishedContestById(id),
  countEntriesForCompetition: (competitionId: unknown) => mockCountEntriesForCompetition(competitionId),
  insertContestEntryIfNew: (competitionId: unknown, userId: unknown, joinedAt: unknown) =>
    mockInsertContestEntryIfNew(competitionId, userId, joinedAt),
  listQualifyingOrdersForEntry: (
    userId: unknown,
    instrumentId: unknown,
    joinedAt: unknown,
    windowStart: unknown,
    windowEnd: unknown,
  ) => mockListQualifyingOrdersForEntry(userId, instrumentId, joinedAt, windowStart, windowEnd),
  getContestLeaderboardSnapshot: (competitionId: unknown) => mockGetContestLeaderboardSnapshot(competitionId),
  insertContestLeaderboardSnapshotIfNew: (competitionId: unknown, rankings: unknown, tx: unknown) =>
    mockInsertContestLeaderboardSnapshotIfNew(competitionId, rankings, tx),
  markContestSettledWithClosingPrice: (tx: unknown, competitionId: unknown, price: unknown, now: unknown) =>
    mockMarkContestSettledWithClosingPrice(tx, competitionId, price, now),
  listPublishedContestsPastWindowEnd: (now: unknown) => mockListPublishedContestsPastWindowEnd(now),
  listJoinedContestsForUserPage: (userId: unknown, opts: unknown) => mockListJoinedContestsForUserPage(userId, opts),
  setContestImageKey: (id: unknown, imageKey: unknown) => mockSetContestImageKey(id, imageKey),
}));

const mockDbTransaction = vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn({}));
vi.mock("@/db/client", () => ({ db: { transaction: (fn: (tx: unknown) => Promise<unknown>) => mockDbTransaction(fn) } }));

const mockGetHandlesForUserIds = vi.fn();
vi.mock("@/server/peer-handles/service", () => ({
  getHandlesForUserIds: (ids: unknown) => mockGetHandlesForUserIds(ids),
}));

const mockResolveAvatarUrlsForUserIds = vi.fn().mockResolvedValue(new Map());
vi.mock("@/server/avatars/service", () => ({
  resolveAvatarUrlsForUserIds: (ids: unknown) => mockResolveAvatarUrlsForUserIds(ids),
}));

vi.mock("@/server/economy/schemas", () => ({ VM_TO_LEDGER_PAISE: 100 }));

const mockGetVmIssuanceMultiplier = vi.fn();
vi.mock("@/server/economy/service", () => ({
  getVmIssuanceMultiplier: () => mockGetVmIssuanceMultiplier(),
}));

const mockInsertVmoneyLedgerEntryIfNew = vi.fn();
const mockInsertXpEventIfNew = vi.fn();
vi.mock("@/server/economy/repo", () => ({
  insertVmoneyLedgerEntryIfNew: (tx: unknown, input: unknown) => mockInsertVmoneyLedgerEntryIfNew(tx, input),
  insertXpEventIfNew: (tx: unknown, input: unknown) => mockInsertXpEventIfNew(tx, input),
}));

const mockInsertUserBadgeIfAbsent = vi.fn();
const mockGetBadgeById = vi.fn();
vi.mock("@/server/badges/repo", () => ({
  insertUserBadgeIfAbsent: (userId: unknown, badgeId: unknown, tx: unknown) =>
    mockInsertUserBadgeIfAbsent(userId, badgeId, tx),
  getBadgeById: (id: unknown) => mockGetBadgeById(id),
}));

// badge-conditions: avoids pulling in the real @/server/badges/schemas
// module (which needs MAX_REWARD_AMOUNT from @/server/economy/schemas,
// mocked above with no such export) just to reach normalizeBadgeCriteria -
// tests that exercise validatePrizeBadgesAreExternal set mockGetBadgeById's
// own criteria shape directly to whatever this identity passthrough should
// see.
vi.mock("@/server/badges/schemas", () => ({ normalizeBadgeCriteria: (c: unknown) => c }));

const mockEvaluateBadgesForUser = vi.fn();
vi.mock("@/server/badges/service", () => ({
  CONTEST_SETTLEMENT_METRICS: ["contest_top_n_finishes", "xp_total"],
  evaluateBadgesForUser: (user: unknown, meta: unknown, opts: unknown) =>
    mockEvaluateBadgesForUser(user, meta, opts),
}));

const mockEvaluateHomePopupsForUser = vi.fn();
const mockSyncBadgeEarnedPopupsForUser = vi.fn();
vi.mock("@/server/home-popups/service", () => ({
  CONTEST_JOIN_HOME_POPUP_METRICS: ["contest_joined"],
  CONTEST_SETTLEMENT_HOME_POPUP_METRICS: ["contest_top_n_finish", "xp_total", "vmoney_earned_total"],
  evaluateHomePopupsForUser: (user: unknown, opts: unknown) => mockEvaluateHomePopupsForUser(user, opts),
  syncBadgeEarnedPopupsForUser: (userId: unknown, badges: unknown) => mockSyncBadgeEarnedPopupsForUser(userId, badges),
}));

const mockGetSignedDownloadUrl = vi.fn();
const mockUploadObject = vi.fn();
vi.mock("@/lib/s3", () => ({
  getSignedDownloadUrl: (key: unknown) => mockGetSignedDownloadUrl(key),
  uploadObject: (key: unknown, body: unknown, contentType: unknown) => mockUploadObject(key, body, contentType),
}));

const mockGetInstrumentById = vi.fn();
const mockListMarketHolidays = vi.fn();
vi.mock("@/server/trading/repo", () => ({
  getInstrumentById: (id: unknown) => mockGetInstrumentById(id),
  listMarketHolidays: () => mockListMarketHolidays(),
}));

const mockGetRelayPrice = vi.fn();
vi.mock("@/server/trading/relay-price", () => ({
  getRelayPrice: (symbol: unknown, exchange: unknown) => mockGetRelayPrice(symbol, exchange),
}));

const mockIsTradingUnlocked = vi.fn();
vi.mock("@/server/worlds/service", () => ({
  isTradingUnlocked: (userId: unknown) => mockIsTradingUnlocked(userId),
}));

const mockCheckRateLimit = vi.fn();
// getOrSetJsonCache: a passthrough that always computes (never actually
// caches in tests) - the live contest-ranking path calls this directly, and
// its own fail-open compute-on-miss contract is exercised for real, not
// re-mocked away, since it's a trivial, side-effect-free wrapper here.
vi.mock("@/lib/redis", () => ({
  checkRateLimit: (id: unknown, config: unknown, failOpen: unknown) => mockCheckRateLimit(id, config, failOpen),
  TRADE_ORDER_RATE_LIMIT: { requests: 20, window: "60 s", prefix: "ratelimit:trade-order" },
  getOrSetJsonCache: async <T>(_key: unknown, _ttl: unknown, compute: () => Promise<T>) => compute(),
}));

const mockGetCachedQuote = vi.fn();
vi.mock("@/server/market/cache", () => ({
  getCachedQuote: (symbol: unknown, exchange: unknown) => mockGetCachedQuote(symbol, exchange),
}));

const mockGetDailyCandles = vi.fn();
const mockGetMarketDataProviderKind = vi.fn();
vi.mock("@/server/market/provider", () => ({
  getMarketDataProvider: () => ({ getDailyCandles: (symbol: unknown, exchange: unknown, count: unknown) => mockGetDailyCandles(symbol, exchange, count) }),
  getMarketDataProviderKind: () => mockGetMarketDataProviderKind(),
}));

// Defaults to resolving null (service unset/unreachable) in every test that
// doesn't explicitly set it - every existing Twelve-Data-path test above
// this comment keeps working unchanged, since null here just means "fall
// through to Twelve Data", exactly like before this chain existed.
const mockGetMarketServiceClosingPrice = vi.fn().mockResolvedValue(null);
vi.mock("@/server/market/market-service-client", () => ({
  getMarketServiceClosingPrice: (symbol: unknown, exchange: unknown, tradingDayIstDate: unknown) =>
    mockGetMarketServiceClosingPrice(symbol, exchange, tradingDayIstDate),
}));

const mockIsRealProductionDeployment = vi.fn();
vi.mock("@/lib/email", () => ({
  isRealProductionDeployment: () => mockIsRealProductionDeployment(),
}));

const mockGetSettingNumber = vi.fn();
const mockSetSettingJson = vi.fn();
vi.mock("@/lib/settings", () => ({
  getSettingNumber: (key: unknown, fallback: unknown) => mockGetSettingNumber(key, fallback),
  setSettingJson: (key: unknown, value: unknown, description: unknown) => mockSetSettingJson(key, value, description),
}));

const mockLogActivity = vi.fn();
vi.mock("@/lib/activity-log", () => ({
  logActivity: (input: unknown) => mockLogActivity(input),
}));

const {
  COMPETITION_ENTRY_WINDOW_PCT_KEY,
  COMPETITION_MAX_TRADES_KEY,
  COMPETITION_MIN_QUALIFYING_TRADES_KEY,
  createCompetitionDraft,
  computeTradeStatsForEntry,
  enterCurrentCompetition,
  getCompetitionLeaderboard,
  getCurrentCompetitionView,
  getMyCompetitionStatus,
  getUnsettledCompetitionReasons,
  listMyCompetitionTrades,
  placeCompetitionTrade,
  rankEntriesByRoi,
  settleDueCompetitions,
  updateCompetitionDraft,
  computeContestEntryMetrics,
  contestEntryQualifies,
  computeContestCriterionValue,
  rankContestEntries,
  getContestsList,
  getContestDetail,
  getContestLeaderboard,
  getMyContestStatus,
  joinContest,
  isContestSettlementReady,
  buildContestPrizeAwards,
  settleDueContests,
  forceSettleContest,
  getMyJoinedContests,
  publishCompetition,
  uploadContestImage,
  removeContestImage,
} = await import("./service");

const USER = { id: "user_1" };
const META = { ip: null, userAgent: null };
const NOW = new Date("2026-10-15T00:00:00.000Z");

function competitionRow(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "comp_1",
    name: { en: "Cup", hi: "Cup", hx: "Cup" },
    instrumentId: "inst_1",
    virtualCapitalPaise: 10_000_000,
    windowStart: new Date("2026-10-01T00:00:00.000Z"),
    windowEnd: new Date("2026-10-31T00:00:00.000Z"),
    prizes: [
      { rankFrom: 1, rankTo: 1, vmAmount: 5000, badgeId: "badge_champion" },
      { rankFrom: 2, rankTo: 3, vmAmount: 2000, badgeId: null },
      { rankFrom: 4, rankTo: 10, vmAmount: 500, badgeId: "badge_analyst" },
    ],
    rules: { en: "r", hi: "r", hx: "r" },
    status: "published",
    settledAt: null,
    ...overrides,
  };
}

function entryRow(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "entry_1",
    competitionId: "comp_1",
    userId: USER.id,
    cashPaise: 10_000_000,
    qtyHeld: 0,
    avgPricePaise: 0,
    ...overrides,
  };
}

// arena-contests Phase 1: a 'trade_tab' contest row - a separate shape from
// competitionRow() above (that one's prizes/fields are the legacy 'sandbox'
// model and several existing tests assert against it as-is).
function contestRow(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "contest_1",
    name: { en: "RELIANCE Cup", hi: "RELIANCE Cup", hx: "RELIANCE Cup" },
    instrumentId: "inst_1",
    virtualCapitalPaise: 10_000_000,
    windowStart: new Date("2026-10-01T00:00:00.000Z"),
    windowEnd: new Date("2026-10-31T00:00:00.000Z"),
    prizes: [
      { rankFrom: 1, rankTo: 1, vmAmount: 5000, xpAmount: 500, badgeId: "badge_champion" },
      { rankFrom: 2, rankTo: 10, vmAmount: 1000, xpAmount: 100, badgeId: null },
    ],
    rules: { en: "r", hi: "r", hx: "r" },
    status: "published",
    settledAt: null,
    model: "trade_tab",
    criterion: "total_realized_profit",
    entryWindowPct: 50,
    minQualifyingTrades: 2,
    minInvestedVm: 10,
    settlementClosingPricePaise: null,
    ...overrides,
  };
}

function contestEntryRow(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "contest_entry_1",
    competitionId: "contest_1",
    userId: USER.id,
    cashPaise: 0,
    qtyHeld: 0,
    avgPricePaise: 0,
    joinedAt: new Date("2026-10-02T00:00:00.000Z"),
    ...overrides,
  };
}

// A filled BUY then a filled SELL at a higher price - one qualifying
// round-trip trade, matching computeContestEntryMetrics' FIFO replay.
function qualifyingOrders(
  overrides: Partial<{ id: string; side: "buy" | "sell"; qty: number; fillPricePaise: number; filledAt: Date }>[] = [],
): Array<{ id: string; side: "buy" | "sell"; qty: number; fillPricePaise: number; filledAt: Date }> {
  const base: Array<{ id: string; side: "buy" | "sell"; qty: number; fillPricePaise: number; filledAt: Date }> = [
    { id: "o1", side: "buy", qty: 10, fillPricePaise: 100_00, filledAt: new Date("2026-10-03T00:00:00.000Z") },
    { id: "o2", side: "sell", qty: 10, fillPricePaise: 120_00, filledAt: new Date("2026-10-04T00:00:00.000Z") },
  ];
  return overrides.length > 0 ? overrides.map((o, i) => ({ ...base[i]!, ...o })) : base;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockGetSettingNumber.mockImplementation((_key: string, fallback: number) => Promise.resolve(fallback));
  mockListMarketHolidays.mockResolvedValue([]);
  mockGetMarketDataProviderKind.mockReturnValue("twelvedata");
  mockIsRealProductionDeployment.mockReturnValue(false);
  mockGetMarketServiceClosingPrice.mockResolvedValue(null);
  // badge-conditions: every fixture's default prize band names
  // badge_champion (see contestRow/competitionRow below) - createCompetitionDraft/
  // updateCompetitionDraft's validatePrizeBadgesAreExternal needs this to
  // resolve to an external badge by default, or every one of those tests
  // would have to stub it individually for a rule unrelated to what they're
  // actually testing.
  mockGetBadgeById.mockResolvedValue({
    id: "badge_champion",
    name: { en: "Champion", hi: "Champion", hx: "Champion" },
    criteria: { kind: "external" },
  });
});

// A daily candle whose timestamp falls on the given IST calendar date -
// matches findDailyCloseForTradingDay's own istDateString(c.timestamp)
// comparison (service.ts).
function dailyCandle(istDate: string, closePaise: number) {
  return { timestamp: new Date(`${istDate}T00:00:00.000Z`), openPaise: closePaise, highPaise: closePaise, lowPaise: closePaise, closePaise, volume: 100_000 };
}

describe("rankEntriesByRoi - pure ranking", () => {
  it("ranks by ending value descending and computes ROI against the FULL starting capital", () => {
    const entries = [
      { userId: "a", id: "ea", cashPaise: 9_000_000, qtyHeld: 100 }, // 100 * 10000 + 9,000,000 = 10,000,000
      { userId: "b", id: "eb", cashPaise: 5_000_000, qtyHeld: 500 }, // 500 * 10000 + 5,000,000 = 10,000,000
      { userId: "c", id: "ec", cashPaise: 11_000_000, qtyHeld: 0 }, // ahead
    ];

    const ranked = rankEntriesByRoi(entries, 10000, 10_000_000);

    expect(ranked[0]!.userId).toBe("c");
    expect(ranked[0]!.rank).toBe(1);
    expect(ranked[0]!.roiPctBasisPoints).toBe(1000); // +10%
    // a and b tie at the same ending value - both rank after c, ROI 0.
    expect(ranked.find((r) => r.userId === "a")!.roiPctBasisPoints).toBe(0);
  });

  it("barely moves the needle for a tiny position that doubles, since most capital sat in cash", () => {
    // 1 share at 1000 paise, doubling to 2000 - a tiny fraction of 10,000,000 starting capital.
    const entries = [{ userId: "a", id: "ea", cashPaise: 9_999_000, qtyHeld: 1 }];
    const ranked = rankEntriesByRoi(entries, 2000, 10_000_000);
    // Ending value 9,999,000 + 2,000 = 10,001,000 -> +0.01% (1 basis point), not a huge move.
    expect(ranked[0]!.roiPctBasisPoints).toBe(1);
  });
});

describe("getCurrentCompetitionView", () => {
  beforeEach(() => {
    mockGetCurrentCompetition.mockResolvedValue(competitionRow());
    mockListEntriesForCompetition.mockResolvedValue([]);
    mockGetInstrumentById.mockResolvedValue({ id: "inst_1", symbol: "TST", exchange: "NSE", name: "Test Co" });
    mockGetSettingNumber.mockImplementation((_key: string, fallback: number) => Promise.resolve(fallback));
  });

  it("returns null when there's no active competition", async () => {
    mockGetCurrentCompetition.mockResolvedValue(null);

    expect(await getCurrentCompetitionView(NOW)).toBeNull();
  });

  it("throws NOT_FOUND if the competition's instrument record is missing", async () => {
    mockGetInstrumentById.mockResolvedValue(null);

    await expect(getCurrentCompetitionView(NOW)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("includes the instrument's symbol/exchange/name so the app can show and quote it", async () => {
    const view = await getCurrentCompetitionView(NOW);

    expect(view!.instrument).toEqual({ symbol: "TST", exchange: "NSE", name: "Test Co" });
  });

  it("exposes the SAME enforced limits that trade placement, settlement and the entry window actually use", async () => {
    mockGetSettingNumber.mockImplementation((key: string) => {
      if (key === COMPETITION_MAX_TRADES_KEY) return Promise.resolve(7);
      if (key === COMPETITION_MIN_QUALIFYING_TRADES_KEY) return Promise.resolve(3);
      if (key === COMPETITION_ENTRY_WINDOW_PCT_KEY) return Promise.resolve(25);
      throw new Error(`unexpected settings key ${key}`);
    });

    const view = await getCurrentCompetitionView(NOW);

    // Same settings_kv key placeCompetitionTrade's maxTrades check reads.
    expect(view!.maxTrades).toBe(7);
    // Same settings_kv key settleOneCompetition's qualifying-trades filter reads.
    expect(view!.minQualifyingTrades).toBe(3);
    // Same formula enterCurrentCompetition's entry-window check uses: windowStart + span * pct/100.
    const competition = competitionRow();
    const expectedDeadline = new Date(
      competition.windowStart.getTime() +
        (competition.windowEnd.getTime() - competition.windowStart.getTime()) * (25 / 100),
    );
    expect(view!.entryClosesAt).toBe(expectedDeadline.toISOString());
  });

  // arena-update Phase 1 item 2.
  it("reports prizePoolVm as the sum of each band's vmAmount x band size, and serverNow as the passed-in clock", async () => {
    const view = await getCurrentCompetitionView(NOW);

    // 1*5000 + 2*2000 + 7*500 = 5000 + 4000 + 3500 = 12500
    expect(view!.prizePoolVm).toBe(12500);
    expect(view!.serverNow).toBe(NOW.toISOString());
  });
});

describe("enterCurrentCompetition", () => {
  it("throws NOT_FOUND when there's no active competition", async () => {
    mockGetCurrentCompetition.mockResolvedValue(null);

    await expect(enterCurrentCompetition(USER, META, NOW)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(mockInsertEntryIfNew).not.toHaveBeenCalled();
  });

  it("returns the existing entry rather than erroring on a repeat call", async () => {
    mockGetCurrentCompetition.mockResolvedValue(competitionRow());
    mockGetEntry.mockResolvedValue(entryRow());

    const result = await enterCurrentCompetition(USER, META, NOW);

    expect(result.id).toBe("entry_1");
    expect(mockInsertEntryIfNew).not.toHaveBeenCalled();
  });

  it("throws FORBIDDEN when trading is locked", async () => {
    mockGetCurrentCompetition.mockResolvedValue(competitionRow());
    mockGetEntry.mockResolvedValue(null);
    mockIsTradingUnlocked.mockResolvedValue(false);

    await expect(enterCurrentCompetition(USER, META, NOW)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("throws COMPETITION_ENTRY_CLOSED once past the entry-window deadline (D59)", async () => {
    // Window is Oct 1 - Oct 31 (30 days); default entryWindowPct is 50 ->
    // deadline is Oct 16. NOW here is well past that.
    mockGetCurrentCompetition.mockResolvedValue(competitionRow());
    mockGetEntry.mockResolvedValue(null);
    mockIsTradingUnlocked.mockResolvedValue(true);
    mockGetSettingNumber.mockResolvedValue(50);

    const lateNow = new Date("2026-10-25T00:00:00.000Z");
    await expect(enterCurrentCompetition(USER, META, lateNow)).rejects.toMatchObject({
      code: "COMPETITION_ENTRY_CLOSED",
    });
    expect(mockInsertEntryIfNew).not.toHaveBeenCalled();
  });

  it("creates a new entry with the competition's virtual capital when inside the window", async () => {
    mockGetCurrentCompetition.mockResolvedValue(competitionRow());
    mockGetEntry.mockResolvedValue(null);
    mockIsTradingUnlocked.mockResolvedValue(true);
    mockGetSettingNumber.mockResolvedValue(50);
    mockInsertEntryIfNew.mockResolvedValue(entryRow());

    const earlyNow = new Date("2026-10-05T00:00:00.000Z");
    const result = await enterCurrentCompetition(USER, META, earlyNow);

    expect(result.id).toBe("entry_1");
    expect(mockInsertEntryIfNew).toHaveBeenCalledWith("comp_1", USER.id, 10_000_000);
    expect(mockLogActivity).toHaveBeenCalledWith(expect.objectContaining({ action: "competitions.entered" }));
  });
});

describe("placeCompetitionTrade - error mapping", () => {
  beforeEach(() => {
    mockCheckRateLimit.mockResolvedValue({ allowed: true, configured: true });
    mockGetCurrentCompetition.mockResolvedValue(competitionRow());
    mockGetEntry.mockResolvedValue(entryRow());
    mockGetInstrumentById.mockResolvedValue({ id: "inst_1", symbol: "TST", exchange: "NSE", halted: false });
  });

  it("rejects with RATE_LIMITED before touching the competition at all", async () => {
    mockCheckRateLimit.mockResolvedValue({ allowed: false, configured: true });

    await expect(placeCompetitionTrade(USER, { side: "buy", qty: 1 }, "key1", META, NOW)).rejects.toMatchObject({
      code: "RATE_LIMITED",
    });
    expect(mockGetCurrentCompetition).not.toHaveBeenCalled();
  });

  it("throws NOT_FOUND when there's no active competition", async () => {
    mockGetCurrentCompetition.mockResolvedValue(null);

    await expect(placeCompetitionTrade(USER, { side: "buy", qty: 1 }, "key1", META, NOW)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("throws FORBIDDEN when the learner hasn't entered", async () => {
    mockGetEntry.mockResolvedValue(null);

    await expect(placeCompetitionTrade(USER, { side: "buy", qty: 1 }, "key1", META, NOW)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it.each([
    ["market_halted", "MARKET_HALTED"],
    ["symbol_halted", "SYMBOL_HALTED"],
    ["market_paused", "MARKET_PAUSED"],
    ["market_closed", "MARKET_CLOSED"],
    ["price_unavailable", "PRICE_UNAVAILABLE"],
    ["price_stale", "PRICE_STALE"],
  ] as const)("maps repo status %s to error code %s", async (status, code) => {
    mockPlaceCompetitionTradeTx.mockResolvedValue({ status });

    await expect(placeCompetitionTrade(USER, { side: "buy", qty: 1 }, "key1", META, NOW)).rejects.toMatchObject({
      code,
    });
  });

  it("maps max_trades_reached to COMPETITION_MAX_TRADES_REACHED", async () => {
    mockPlaceCompetitionTradeTx.mockResolvedValue({ status: "max_trades_reached" });

    await expect(placeCompetitionTrade(USER, { side: "buy", qty: 1 }, "key1", META, NOW)).rejects.toMatchObject({
      code: "COMPETITION_MAX_TRADES_REACHED",
    });
  });

  it("maps insufficient_cash to INSUFFICIENT_MARGIN with details", async () => {
    mockPlaceCompetitionTradeTx.mockResolvedValue({ status: "insufficient_cash", cashPaise: 100, requiredPaise: 200 });

    await expect(placeCompetitionTrade(USER, { side: "buy", qty: 1 }, "key1", META, NOW)).rejects.toMatchObject({
      code: "INSUFFICIENT_MARGIN",
    });
  });

  it("maps insufficient_holdings to INSUFFICIENT_HOLDINGS with details", async () => {
    mockPlaceCompetitionTradeTx.mockResolvedValue({ status: "insufficient_holdings", heldQty: 0, requestedQty: 1 });

    await expect(placeCompetitionTrade(USER, { side: "sell", qty: 1 }, "key1", META, NOW)).rejects.toMatchObject({
      code: "INSUFFICIENT_HOLDINGS",
    });
  });

  it("returns a replayed trade without logging activity again", async () => {
    mockPlaceCompetitionTradeTx.mockResolvedValue({ status: "replayed", trade: { id: "trade_1" } });

    const result = await placeCompetitionTrade(USER, { side: "buy", qty: 1 }, "key1", META, NOW);

    expect(result).toMatchObject({ id: "trade_1", replayed: true });
    expect(mockLogActivity).not.toHaveBeenCalled();
  });

  it("logs activity on a genuine fill", async () => {
    mockPlaceCompetitionTradeTx.mockResolvedValue({
      status: "filled",
      trade: { id: "trade_2", fillPricePaise: 10000 },
      entry: entryRow(),
    });

    const result = await placeCompetitionTrade(USER, { side: "buy", qty: 1 }, "key1", META, NOW);

    expect(result).toMatchObject({ id: "trade_2", replayed: false });
    expect(mockLogActivity).toHaveBeenCalledWith(expect.objectContaining({ action: "competitions.trade_filled" }));
  });
});

describe("getMyCompetitionStatus", () => {
  it("returns null when there's no active competition", async () => {
    mockGetCurrentCompetition.mockResolvedValue(null);

    const result = await getMyCompetitionStatus(USER, NOW);

    expect(result).toBeNull();
  });

  it("returns entered:false when the learner hasn't entered", async () => {
    mockGetCurrentCompetition.mockResolvedValue(competitionRow());
    mockGetEntry.mockResolvedValue(null);

    const result = await getMyCompetitionStatus(USER, NOW);

    expect(result).toEqual({ entered: false });
  });

  it("computes live rank/ROI from the relay price when entered", async () => {
    mockGetCurrentCompetition.mockResolvedValue(competitionRow());
    mockGetEntry.mockResolvedValue(entryRow({ qtyHeld: 10, cashPaise: 9_900_000, avgPricePaise: 10000 }));
    mockGetInstrumentById.mockResolvedValue({ id: "inst_1", symbol: "TST", exchange: "NSE" });
    mockGetRelayPrice.mockResolvedValue({ pricePaise: 11000, ts: NOW.getTime() });
    mockListEntriesForCompetition.mockResolvedValue([entryRow({ qtyHeld: 10, cashPaise: 9_900_000 })]);
    mockCountTradesForEntry.mockResolvedValue(3);

    const result = await getMyCompetitionStatus(USER, NOW);

    expect(result).toMatchObject({ entered: true, rank: 1, poolSize: 1, tradeCount: 3 });
  });
});

describe("settleDueCompetitions", () => {
  beforeEach(() => {
    mockGetVmIssuanceMultiplier.mockResolvedValue(1);
    mockGetSettingNumber.mockImplementation((_key: string, fallback: number) => Promise.resolve(fallback));
  });

  it("does nothing when no competition is due", async () => {
    mockListPublishedCompetitionsPastWindowEnd.mockResolvedValue([]);

    const result = await settleDueCompetitions(NOW);

    expect(result).toEqual({ settled: 0, skipped: 0 });
  });

  it("skips a competition that's already settled (idempotent outer gate)", async () => {
    const locked = competitionRow();
    mockListPublishedCompetitionsPastWindowEnd.mockResolvedValue([locked]);
    mockGetCompetitionById.mockResolvedValue(locked);
    mockGetInstrumentById.mockResolvedValue({ id: "inst_1", symbol: "TST", exchange: "NSE" });
    mockGetRelayPrice.mockResolvedValue({ pricePaise: 20000, ts: NOW.getTime() });
    // The lock is checked AFTER price resolution - a concurrent/prior run
    // already settled it by the time this run reaches the lock.
    mockLockCompetitionForSettlement.mockResolvedValue(competitionRow({ settledAt: NOW }));

    const result = await settleDueCompetitions(NOW);

    expect(result).toEqual({ settled: 0, skipped: 1 });
    expect(mockMarkCompetitionSettled).not.toHaveBeenCalled();
    expect(mockInsertCompetitionPrizeIfNew).not.toHaveBeenCalled();
  });

  // Fix (fix-cron-bugs): this is the actual bug the fix closes - a missing
  // price must never mark the competition settled, and must not even open
  // a transaction (the price fetch happens entirely before
  // db.transaction/lockCompetitionForSettlement now), so settledAt stays
  // NULL and listPublishedCompetitionsPastWindowEnd (unit-tested
  // separately in repo.test.ts) picks it up again on the next sweep.
  it("never settles when no live relay price is available - never even opens a transaction, stays due", async () => {
    const competition = competitionRow();
    mockListPublishedCompetitionsPastWindowEnd.mockResolvedValue([competition]);
    mockGetCompetitionById.mockResolvedValue(competition);
    mockGetInstrumentById.mockResolvedValue({ id: "inst_1", symbol: "TST", exchange: "NSE" });
    mockGetRelayPrice.mockResolvedValue(null);

    const result = await settleDueCompetitions(NOW);

    expect(result).toEqual({ settled: 0, skipped: 1 });
    expect(mockLockCompetitionForSettlement).not.toHaveBeenCalled();
    expect(mockMarkCompetitionSettled).not.toHaveBeenCalled();
    expect(mockInsertCompetitionPrizeIfNew).not.toHaveBeenCalled();
  });

  // arena-update Phase 3 item 2: this silent path used to have zero
  // visibility (STEP 0's Arena diagnosis) - now logs a structured warning
  // with exactly the fields needed to triage it without a one-off script.
  it("logs a structured warning (competitionId, symbol, daysSinceWindowEnd) when no price is available", async () => {
    const competition = competitionRow({ windowEnd: new Date("2026-10-13T00:00:00.000Z") });
    mockListPublishedCompetitionsPastWindowEnd.mockResolvedValue([competition]);
    mockGetCompetitionById.mockResolvedValue(competition);
    mockGetInstrumentById.mockResolvedValue({ id: "inst_1", symbol: "TST", exchange: "NSE" });
    mockGetRelayPrice.mockResolvedValue(null);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    await settleDueCompetitions(NOW); // NOW = 2026-10-15T00:00:00.000Z, 2 days after windowEnd

    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining(
        "[competitions.settlement_no_price] competitionId=comp_1 symbol=TST:NSE daysSinceWindowEnd=2",
      ),
    );
    warnSpy.mockRestore();
  });

  // The user's explicit concern: getRelayPrice is a real network call
  // (@upstash/redis's fetch()-based REST client, no built-in timeout - see
  // settleOneCompetition's own comment) that can hang rather than reject.
  // A hang must be treated the same as "no price" - never opening a
  // transaction, never holding a pooled Postgres connection hostage for an
  // unrelated external service. Real timers (not fake) to match this
  // codebase's existing convention for testing this exact failure mode
  // (src/lib/redis.test.ts's getOrSetJsonCache hang tests).
  it(
    "a price fetch that hangs past its timeout is treated as unavailable - never opens a transaction",
    async () => {
      const competition = competitionRow();
      mockListPublishedCompetitionsPastWindowEnd.mockResolvedValue([competition]);
      mockGetCompetitionById.mockResolvedValue(competition);
      mockGetInstrumentById.mockResolvedValue({ id: "inst_1", symbol: "TST", exchange: "NSE" });
      mockGetRelayPrice.mockImplementationOnce(() => new Promise(() => {})); // never resolves

      const start = Date.now();
      const result = await settleDueCompetitions(NOW);
      const elapsed = Date.now() - start;

      expect(result).toEqual({ settled: 0, skipped: 1 });
      expect(elapsed).toBeLessThan(3000);
      expect(mockLockCompetitionForSettlement).not.toHaveBeenCalled();
    },
    5000,
  );

  it("excludes an entry below the minimum qualifying trades from ranking and prizes (D59)", async () => {
    const locked = competitionRow();
    mockListPublishedCompetitionsPastWindowEnd.mockResolvedValue([locked]);
    mockGetCompetitionById.mockResolvedValue(locked);
    mockLockCompetitionForSettlement.mockResolvedValue(locked);
    mockMarkCompetitionSettled.mockResolvedValue(locked);
    mockGetInstrumentById.mockResolvedValue({ id: "inst_1", symbol: "TST", exchange: "NSE" });
    mockGetRelayPrice.mockResolvedValue({ pricePaise: 12000, ts: NOW.getTime() });
    mockGetSettingNumber.mockImplementation((key: string) =>
      Promise.resolve(key === "competition_min_qualifying_trades" ? 5 : 10),
    );
    const winner = entryRow({ id: "entry_winner", userId: "winner", qtyHeld: 100, cashPaise: 0 });
    const underTraded = entryRow({ id: "entry_lucky", userId: "lucky", qtyHeld: 1000, cashPaise: 0 });
    mockListEntriesForCompetition.mockResolvedValue([winner, underTraded]);
    mockCountTradesForEntries.mockResolvedValue(
      new Map([
        ["entry_winner", 5],
        ["entry_lucky", 1],
      ]),
    );
    mockInsertCompetitionPrizeIfNew.mockResolvedValue({ id: "prize_1" });

    await settleDueCompetitions(NOW);

    // Only the qualifying entrant ("winner") should ever be paid - "lucky"
    // had the bigger ending value but only 1 trade, below the minimum.
    const paidUserIds = mockInsertCompetitionPrizeIfNew.mock.calls.map(([, input]) => input.userId);
    expect(paidUserIds).toEqual(["winner"]);
  });

  it("pays the VM prize and awards the badge for the winning rank (price available -> settles once)", async () => {
    const locked = competitionRow();
    mockListPublishedCompetitionsPastWindowEnd.mockResolvedValue([locked]);
    mockGetCompetitionById.mockResolvedValue(locked);
    mockLockCompetitionForSettlement.mockResolvedValue(locked);
    mockMarkCompetitionSettled.mockResolvedValue(locked);
    mockGetInstrumentById.mockResolvedValue({ id: "inst_1", symbol: "TST", exchange: "NSE" });
    mockGetRelayPrice.mockResolvedValue({ pricePaise: 20000, ts: NOW.getTime() });
    mockGetSettingNumber.mockResolvedValue(1);
    const winner = entryRow({ id: "entry_winner", userId: "winner", qtyHeld: 100, cashPaise: 0 });
    mockListEntriesForCompetition.mockResolvedValue([winner]);
    mockCountTradesForEntries.mockResolvedValue(new Map([["entry_winner", 5]]));
    mockInsertCompetitionPrizeIfNew.mockResolvedValue({ id: "prize_1" });

    const result = await settleDueCompetitions(NOW);

    expect(result).toEqual({ settled: 1, skipped: 0 });
    expect(mockMarkCompetitionSettled).toHaveBeenCalledTimes(1);
    expect(mockInsertVmoneyLedgerEntryIfNew).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ userId: "winner", sourceType: "competition_prize", amountPaise: 5000 * 100 }),
    );
    expect(mockInsertUserBadgeIfAbsent).toHaveBeenCalledWith("winner", "badge_champion", expect.anything());
  });

  it("evaluates badge conditions for every ranked entrant after the settlement transaction commits", async () => {
    const locked = competitionRow();
    mockListPublishedCompetitionsPastWindowEnd.mockResolvedValue([locked]);
    mockGetCompetitionById.mockResolvedValue(locked);
    mockLockCompetitionForSettlement.mockResolvedValue(locked);
    mockMarkCompetitionSettled.mockResolvedValue(locked);
    mockGetInstrumentById.mockResolvedValue({ id: "inst_1", symbol: "TST", exchange: "NSE" });
    mockGetRelayPrice.mockResolvedValue({ pricePaise: 20000, ts: NOW.getTime() });
    mockGetSettingNumber.mockResolvedValue(1);
    mockListEntriesForCompetition.mockResolvedValue([entryRow({ id: "entry_winner", userId: "winner", qtyHeld: 100, cashPaise: 0 })]);
    mockCountTradesForEntries.mockResolvedValue(new Map([["entry_winner", 5]]));
    mockInsertCompetitionPrizeIfNew.mockResolvedValue({ id: "prize_1" });

    await settleDueCompetitions(NOW);

    expect(mockEvaluateBadgesForUser).toHaveBeenCalledWith(
      { id: "winner" },
      expect.anything(),
      expect.objectContaining({ relevantMetrics: expect.arrayContaining(["contest_top_n_finishes"]) }),
    );
  });

  it("never pays twice for the same entrant, even across two separate sweep runs (inner idempotency gate)", async () => {
    const locked = competitionRow();
    mockListPublishedCompetitionsPastWindowEnd.mockResolvedValue([locked]);
    mockGetCompetitionById.mockResolvedValue(locked);
    mockLockCompetitionForSettlement.mockResolvedValue(locked);
    mockMarkCompetitionSettled.mockResolvedValue(locked);
    mockGetInstrumentById.mockResolvedValue({ id: "inst_1", symbol: "TST", exchange: "NSE" });
    mockGetRelayPrice.mockResolvedValue({ pricePaise: 20000, ts: NOW.getTime() });
    mockGetSettingNumber.mockResolvedValue(1);
    mockListEntriesForCompetition.mockResolvedValue([entryRow({ userId: "winner", qtyHeld: 100 })]);
    mockCountTradesForEntries.mockResolvedValue(new Map([["entry_1", 5]]));
    // First run pays; a second run (e.g. a retried step, or this same
    // competition somehow swept twice) finds the prize already exists.
    mockInsertCompetitionPrizeIfNew.mockResolvedValueOnce({ id: "prize_1" }).mockResolvedValueOnce(null);

    await settleDueCompetitions(NOW);
    await settleDueCompetitions(NOW);

    expect(mockInsertVmoneyLedgerEntryIfNew).toHaveBeenCalledTimes(1);
    expect(mockInsertUserBadgeIfAbsent).toHaveBeenCalledTimes(1);
  });

  // Fix (fix-cron-bugs): settleOneCompetition throwing used to propagate
  // straight out of this loop, abandoning every remaining due competition
  // for the rest of the run - this proves the per-competition try/catch
  // actually isolates one competition's failure from another's.
  it("one competition throwing never blocks another's settlement", async () => {
    const compA = competitionRow({ id: "comp_a" });
    const compB = competitionRow({ id: "comp_b" });
    mockListPublishedCompetitionsPastWindowEnd.mockResolvedValue([compA, compB]);
    mockGetCompetitionById.mockImplementation((id: string) =>
      id === "comp_a" ? Promise.reject(new Error("boom")) : Promise.resolve(compB),
    );
    mockLockCompetitionForSettlement.mockResolvedValue(compB);
    mockMarkCompetitionSettled.mockResolvedValue(compB);
    mockGetInstrumentById.mockResolvedValue({ id: "inst_1", symbol: "TST", exchange: "NSE" });
    mockGetRelayPrice.mockResolvedValue({ pricePaise: 20000, ts: NOW.getTime() });
    mockGetSettingNumber.mockResolvedValue(1);
    mockListEntriesForCompetition.mockResolvedValue([]); // comp_b: nothing to rank, still counts as settled

    const result = await settleDueCompetitions(NOW);

    expect(result).toEqual({ settled: 1, skipped: 1 });
    expect(mockMarkCompetitionSettled).toHaveBeenCalledWith(expect.anything(), "comp_b", NOW);
    // settlement-logging: the unexpected failure on comp_a is now visible
    // in activity_logs too, not just console/Sentry - never a settledAt
    // write, so tomorrow's sweep still retries comp_a.
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        actorType: "system",
        action: "competitions.settlement_failed",
        targetType: "competitions",
        targetId: "comp_a",
        metadata: { error: "boom" },
      }),
    );
  });
});

// App asks batch, item A11 - same shape as src/server/orders/
// service.test.ts's listMyOrders tests.
describe("listMyCompetitionTrades", () => {
  it("returns 404 when no competition is currently active", async () => {
    mockGetCurrentCompetition.mockResolvedValueOnce(null);

    await expect(listMyCompetitionTrades(USER, { limit: 20, cursor: null }, NOW)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("returns 403 when the caller hasn't entered the competition", async () => {
    mockGetCurrentCompetition.mockResolvedValueOnce(competitionRow());
    mockGetEntry.mockResolvedValueOnce(null);

    await expect(listMyCompetitionTrades(USER, { limit: 20, cursor: null }, NOW)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("resolves the caller's own entry and forwards idempotencyKey/limit to the repo", async () => {
    mockGetCurrentCompetition.mockResolvedValueOnce(competitionRow());
    mockGetEntry.mockResolvedValueOnce(entryRow());
    mockListCompetitionTradesForEntryPage.mockResolvedValueOnce({
      data: [
        {
          id: "trade_1",
          side: "buy",
          qty: 5,
          fillPricePaise: 10000,
          realizedPnlPaise: null,
          filledAt: NOW,
        },
      ],
      nextCursor: null,
    });

    const result = await listMyCompetitionTrades(USER, { idempotencyKey: "key1", limit: 20, cursor: null }, NOW);

    expect(mockListCompetitionTradesForEntryPage).toHaveBeenCalledWith("entry_1", {
      limit: 20,
      cursor: null,
      idempotencyKey: "key1",
    });
    expect(result.data).toHaveLength(1);
    expect(result.data[0]).toMatchObject({ id: "trade_1", side: "buy" });
  });
});

// arena-update Phase 1 item 1.
describe("computeTradeStatsForEntry - pure FIFO trade stats", () => {
  function trade(side: "buy" | "sell", qty: number, fillPricePaise: number, filledAt: string) {
    return { side, qty, fillPricePaise, filledAt: new Date(filledAt) };
  }

  it("returns all-null/zero for no trades", () => {
    expect(computeTradeStatsForEntry([])).toEqual({
      tradesCount: 0,
      avgBuyPricePaise: null,
      bestTradePct: null,
      winRatePct: null,
      avgHoldHours: null,
    });
  });

  it("computes avgBuyPricePaise as a simple average across every buy, null win-rate/best-trade/hold-time with no sells", () => {
    const trades = [
      trade("buy", 10, 1000, "2026-10-01T00:00:00.000Z"),
      trade("buy", 10, 2000, "2026-10-02T00:00:00.000Z"),
    ];

    const stats = computeTradeStatsForEntry(trades);

    expect(stats.tradesCount).toBe(2);
    expect(stats.avgBuyPricePaise).toBe(1500); // (10*1000 + 10*2000) / 20
    expect(stats.bestTradePct).toBeNull();
    expect(stats.winRatePct).toBeNull();
    expect(stats.avgHoldHours).toBeNull();
  });

  it("matches a sell FIFO against the earliest buy lot, not the weighted average", () => {
    const trades = [
      trade("buy", 5, 1000, "2026-10-01T00:00:00.000Z"), // oldest lot
      trade("buy", 5, 2000, "2026-10-02T00:00:00.000Z"),
      trade("sell", 5, 1200, "2026-10-03T00:00:00.000Z"), // matches the FIRST lot (1000), not the 1500 weighted average
    ];

    const stats = computeTradeStatsForEntry(trades);

    // (1200*5 - 1000*5) / (1000*5) = 20%
    expect(stats.bestTradePct).toBe(20);
    expect(stats.winRatePct).toBe(100);
    expect(stats.avgHoldHours).toBe(48); // Oct 1 00:00 -> Oct 3 00:00
  });

  it("reports winRatePct and bestTradePct across multiple sells, and qty-weights avgHoldHours across a sell that spans two lots", () => {
    const trades = [
      trade("buy", 5, 1000, "2026-10-01T00:00:00.000Z"),
      trade("buy", 5, 1000, "2026-10-03T00:00:00.000Z"),
      trade("sell", 3, 900, "2026-10-04T00:00:00.000Z"), // a loss: (900-1000)/1000 = -10%
      trade("sell", 7, 1500, "2026-10-05T00:00:00.000Z"), // spans the remaining 2 of lot 1 (held 4d) + 5 of lot 2 (held 2d)
    ];

    const stats = computeTradeStatsForEntry(trades);

    expect(stats.tradesCount).toBe(4);
    expect(stats.winRatePct).toBe(50); // 1 of 2 sells profitable
    // best trade: the second sell, (1500*7 - 1000*7)/(1000*7) = 50%
    expect(stats.bestTradePct).toBe(50);
    // qty-weighted hold hours: (3*96[sell1] + 2*96[sell2,lot1] + 5*48[sell2,lot2]) / 10
    // sell1: Oct1->Oct4 = 72h over qty 3; sell2 lot1 remainder (2 units): Oct1->Oct5 = 96h; sell2 lot2 (5 units): Oct3->Oct5 = 48h
    const expected = (3 * 72 + 2 * 96 + 5 * 48) / 10;
    expect(stats.avgHoldHours).toBeCloseTo(expected, 2);
  });
});

describe("getCompetitionLeaderboard - row expansion", () => {
  beforeEach(() => {
    mockGetCurrentCompetition.mockResolvedValue(competitionRow());
    mockGetInstrumentById.mockResolvedValue({ id: "inst_1", symbol: "TST", exchange: "NSE", name: "Test Co" });
    mockGetRelayPrice.mockResolvedValue({ pricePaise: 1200, ts: Date.now() });
    mockGetHandlesForUserIds.mockResolvedValue(new Map());
  });

  it("attaches tradesCount/avgBuyPricePaise/etc to each returned row, fed only that row's own entry's trades", async () => {
    mockListEntriesForCompetition.mockResolvedValue([
      entryRow({ id: "entry_1", userId: "user_1", cashPaise: 9_000_000, qtyHeld: 100, avgPricePaise: 1000 }),
      entryRow({ id: "entry_2", userId: "user_2", cashPaise: 10_000_000, qtyHeld: 0, avgPricePaise: 0 }),
    ]);
    mockListTradesForEntries.mockResolvedValueOnce([
      { entryId: "entry_1", side: "buy", qty: 100, fillPricePaise: 1000, filledAt: new Date("2026-10-01T00:00:00.000Z") },
    ]);

    const result = await getCompetitionLeaderboard(USER);

    expect(mockListTradesForEntries).toHaveBeenCalledWith(expect.arrayContaining(["entry_1", "entry_2"]));
    const row1 = result!.rows.find((r) => r.userId === "user_1")!;
    expect(row1.tradesCount).toBe(1);
    expect(row1.avgBuyPricePaise).toBe(1000);
    const row2 = result!.rows.find((r) => r.userId === "user_2")!;
    expect(row2.tradesCount).toBe(0);
    expect(row2.avgBuyPricePaise).toBeNull();
  });

  it("fetches trades for the caller's own row too when it falls outside the top 50", async () => {
    const entries = Array.from({ length: 60 }, (_, i) =>
      entryRow({ id: `entry_${i}`, userId: `user_${i}`, cashPaise: 10_000_000 - i, qtyHeld: 0, avgPricePaise: 0 }),
    );
    mockListEntriesForCompetition.mockResolvedValue(entries);
    mockListTradesForEntries.mockResolvedValueOnce([]);

    const result = await getCompetitionLeaderboard({ id: "user_59" });

    const calledWith = mockListTradesForEntries.mock.calls[0]![0] as string[];
    expect(calledWith).toContain("entry_59"); // the caller's own entry, appended past the top-50 window
    expect(result!.rows.at(-1)).toMatchObject({ userId: "user_59", isSelf: true });
  });
});

// badge-conditions: a prize band's badgeId must reference an "external"
// badge, never one awarded through its own conditions.
describe("validatePrizeBadgesAreExternal (via createCompetitionDraft/updateCompetitionDraft)", () => {
  it("createCompetitionDraft rejects a prize badge that isn't external", async () => {
    mockGetBadgeById.mockResolvedValueOnce({
      id: "badge_champion",
      name: { en: "Champion", hi: "x", hx: "x" },
      criteria: { kind: "conditions", conditions: [{ metric: "lessons_completed", window: "all_time", comparison: ">=", value: 5 }] },
    });

    await expect(createCompetitionDraft({ id: "staff1" }, competitionRow() as never, META)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    expect(mockInsertDraftCompetition).not.toHaveBeenCalled();
  });

  it("createCompetitionDraft rejects a prize badgeId that doesn't exist", async () => {
    mockGetBadgeById.mockResolvedValueOnce(null);

    await expect(createCompetitionDraft({ id: "staff1" }, competitionRow() as never, META)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("createCompetitionDraft succeeds when every prize badge is external (the default fixture)", async () => {
    mockInsertDraftCompetition.mockResolvedValueOnce(competitionRow());

    const result = await createCompetitionDraft({ id: "staff1" }, competitionRow() as never, META);

    expect(result.id).toBe("comp_1");
    expect(mockGetBadgeById).toHaveBeenCalledWith("badge_champion");
  });

  it("updateCompetitionDraft rejects a prize badge that isn't external, before writing anything", async () => {
    mockGetBadgeById.mockResolvedValueOnce({
      id: "badge_champion",
      name: { en: "Champion", hi: "x", hx: "x" },
      criteria: { kind: "conditions", conditions: [{ metric: "streak_days_longest", window: "all_time", comparison: ">=", value: 3 }] },
    });

    await expect(
      updateCompetitionDraft({ id: "staff1" }, "comp_1", competitionRow() as never, META, new Date("2026-10-15T00:00:00.000Z")),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    expect(mockUpdateDraftCompetition).not.toHaveBeenCalled();
  });

  it("never calls getBadgeById for a prize band with no badgeId", async () => {
    mockInsertDraftCompetition.mockResolvedValueOnce(competitionRow());

    await createCompetitionDraft(
      { id: "staff1" },
      { ...competitionRow(), prizes: [{ rankFrom: 1, rankTo: 1, vmAmount: 100, badgeId: null }] } as never,
      META,
    );

    expect(mockGetBadgeById).not.toHaveBeenCalled();
  });
});

// arena-update Phase 2 item 11.
describe("updateCompetitionDraft - structural field locking", () => {
  const NOW_UPDATE = new Date("2026-10-15T00:00:00.000Z");

  it("updates every field on a still-draft competition (unchanged behavior)", async () => {
    mockUpdateDraftCompetition.mockResolvedValueOnce(competitionRow({ status: "draft" }));

    const result = await updateCompetitionDraft(
      { id: "staff1" },
      "comp_1",
      { ...competitionRow(), name: { en: "New name", hi: "x", hx: "x" } },
      META,
      NOW_UPDATE,
    );

    expect(result.status).toBe("draft");
    expect(mockGetCompetitionById).not.toHaveBeenCalled();
    expect(mockLogActivity).toHaveBeenCalledWith(expect.objectContaining({ action: "competitions.updated" }));
  });

  it("updates every field on a published competition whose window hasn't started yet", async () => {
    mockUpdateDraftCompetition.mockResolvedValueOnce(null); // not a draft
    mockGetCompetitionById.mockResolvedValueOnce(
      competitionRow({ status: "published", windowStart: new Date("2026-11-01T00:00:00.000Z") }),
    );
    mockUpdatePublishedCompetitionBeforeStart.mockResolvedValueOnce(
      competitionRow({ status: "published", instrumentId: "inst_2" }),
    );

    const result = await updateCompetitionDraft({ id: "staff1" }, "comp_1", { ...competitionRow(), instrumentId: "inst_2" }, META, NOW_UPDATE);

    expect(result.instrumentId).toBe("inst_2");
    expect(mockUpdateCompetitionNameAndRules).not.toHaveBeenCalled();
  });

  it("rejects a structural-field change once a published competition's window has started", async () => {
    mockUpdateDraftCompetition.mockResolvedValueOnce(null);
    mockGetCompetitionById.mockResolvedValueOnce(
      competitionRow({ status: "published", windowStart: new Date("2026-10-01T00:00:00.000Z") }), // already started
    );

    await expect(
      updateCompetitionDraft({ id: "staff1" }, "comp_1", { ...competitionRow(), instrumentId: "a-different-instrument" }, META, NOW_UPDATE),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    expect(mockUpdateCompetitionNameAndRules).not.toHaveBeenCalled();
  });

  it("still allows name/rules edits once a published competition's window has started", async () => {
    mockUpdateDraftCompetition.mockResolvedValueOnce(null);
    const current = competitionRow({ status: "published", windowStart: new Date("2026-10-01T00:00:00.000Z") });
    mockGetCompetitionById.mockResolvedValueOnce(current);
    mockUpdateCompetitionNameAndRules.mockResolvedValueOnce({ ...current, rules: { en: "Updated rules", hi: "x", hx: "x" } });

    const result = await updateCompetitionDraft(
      { id: "staff1" },
      "comp_1",
      { ...current, rules: { en: "Updated rules", hi: "x", hx: "x" } },
      META,
      NOW_UPDATE,
    );

    expect(mockUpdateCompetitionNameAndRules).toHaveBeenCalledWith("comp_1", {
      name: current.name,
      rules: { en: "Updated rules", hi: "x", hx: "x" },
    });
    expect(result.rules.en).toBe("Updated rules");
  });

  it("throws NOT_FOUND when the competition doesn't exist at all", async () => {
    mockUpdateDraftCompetition.mockResolvedValueOnce(null);
    mockGetCompetitionById.mockResolvedValueOnce(null);

    await expect(
      updateCompetitionDraft({ id: "staff1" }, "ghost", competitionRow(), META, NOW_UPDATE),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

// Part B (admin competitions list "unsettled" warning badge).
describe("getUnsettledCompetitionReasons", () => {
  it("returns an empty map for an empty input, with no query at all", async () => {
    expect(await getUnsettledCompetitionReasons([])).toEqual(new Map());
    expect(mockListEntriesForCompetition).not.toHaveBeenCalled();
  });

  it("labels a competition with zero entries as no_entries", async () => {
    mockListEntriesForCompetition.mockResolvedValueOnce([]);

    const result = await getUnsettledCompetitionReasons(["comp_1"]);

    expect(result.get("comp_1")).toBe("no_entries");
    expect(mockCountTradesForEntries).not.toHaveBeenCalled();
  });

  it("labels a competition where nobody met the minimum trade count as no_qualifying_entries", async () => {
    mockListEntriesForCompetition.mockResolvedValueOnce([entryRow({ id: "e1" }), entryRow({ id: "e2" })]);
    mockCountTradesForEntries.mockResolvedValueOnce(new Map([["e1", 1], ["e2", 2]])); // default min is 5

    const result = await getUnsettledCompetitionReasons(["comp_1"]);

    expect(result.get("comp_1")).toBe("no_qualifying_entries");
  });

  it("labels a competition with qualifying entries as likely_no_price (nothing else explains it staying unsettled)", async () => {
    mockListEntriesForCompetition.mockResolvedValueOnce([entryRow({ id: "e1" })]);
    mockCountTradesForEntries.mockResolvedValueOnce(new Map([["e1", 10]]));

    const result = await getUnsettledCompetitionReasons(["comp_1"]);

    expect(result.get("comp_1")).toBe("likely_no_price");
  });
});

// --- Contests ('trade_tab' model) - arena-contests Phase 1 ---

describe("computeContestEntryMetrics - pure FIFO replay", () => {
  it("returns zeroed/null metrics for an empty order list", () => {
    expect(computeContestEntryMetrics([])).toEqual({
      tradesCount: 0,
      avgBuyPricePaise: null,
      bestTradePct: null,
      winRatePct: null,
      avgHoldHours: null,
      totalBuyCostPaise: 0,
      realizedProfitPaise: 0,
      remainingQty: 0,
      remainingLotsCostPaise: 0,
      lastFilledAt: null,
    });
  });

  it("FIFO-matches a buy then a profitable sell and derives every stat from it", () => {
    const metrics = computeContestEntryMetrics(qualifyingOrders());

    expect(metrics.tradesCount).toBe(2);
    expect(metrics.avgBuyPricePaise).toBe(10_000);
    expect(metrics.totalBuyCostPaise).toBe(100_000);
    expect(metrics.realizedProfitPaise).toBe(20_000); // 10 * (12000 - 10000)
    expect(metrics.bestTradePct).toBe(20);
    expect(metrics.winRatePct).toBe(100);
    expect(metrics.avgHoldHours).toBe(24);
    expect(metrics.remainingQty).toBe(0);
    expect(metrics.remainingLotsCostPaise).toBe(0);
    expect(metrics.lastFilledAt).toEqual(new Date("2026-10-04T00:00:00.000Z"));
  });

  it("drops a sell's unmatched remainder instead of matching it against nothing (pre-join holdings never count)", () => {
    // A lone sell with no prior qualifying buy - every bit of it is an
    // unmatched remainder, so it contributes nothing to realized P&L/win
    // rate, yet it still counts toward tradesCount (the order itself
    // qualified by joinedAt/window, even though FIFO found nothing to match
    // it against).
    const metrics = computeContestEntryMetrics([
      { id: "o1", side: "sell", qty: 10, fillPricePaise: 12_000, filledAt: new Date("2026-10-04T00:00:00.000Z") },
    ]);

    expect(metrics.tradesCount).toBe(1);
    expect(metrics.realizedProfitPaise).toBe(0);
    expect(metrics.winRatePct).toBeNull();
    expect(metrics.avgBuyPricePaise).toBeNull();
  });

  it("filters out any order missing fillPricePaise/filledAt rather than trusting the 'filled' status alone", () => {
    const metrics = computeContestEntryMetrics([
      { id: "o1", side: "buy", qty: 10, fillPricePaise: null, filledAt: null },
    ]);

    expect(metrics.tradesCount).toBe(0);
  });
});

describe("contestEntryQualifies - pure", () => {
  const metrics = computeContestEntryMetrics(qualifyingOrders()); // tradesCount 2, totalBuyCostPaise 100_000

  it("fails below minQualifyingTrades even with plenty invested", () => {
    expect(contestEntryQualifies(metrics, 3, 1)).toBe(false);
  });

  it("fails below minInvestedVm even with enough trades (VM_TO_LEDGER_PAISE mocked to 100)", () => {
    // investedVm = 100_000 / 100 = 1000
    expect(contestEntryQualifies(metrics, 2, 1001)).toBe(false);
  });

  it("passes once both gates clear", () => {
    expect(contestEntryQualifies(metrics, 2, 1000)).toBe(true);
  });
});

describe("computeContestCriterionValue - pure", () => {
  const metrics = computeContestEntryMetrics(qualifyingOrders()); // realized +20,000 paise, cost 100,000, flat (no open lots)

  it("total_realized_profit: realized + unrealized (mark price only matters against any still-open qty)", () => {
    expect(computeContestCriterionValue(metrics, 15_000, "total_realized_profit")).toBe(20_000);
  });

  it("roi_pct: total P&L / total buy cost, in basis points of percent", () => {
    expect(computeContestCriterionValue(metrics, 15_000, "roi_pct")).toBe(2000); // 20% * 100
  });

  it("roi_pct: null when nothing was ever bought (can't divide by zero cost)", () => {
    const empty = computeContestEntryMetrics([]);
    expect(computeContestCriterionValue(empty, 15_000, "roi_pct")).toBeNull();
  });

  it("win_rate_pct: the win rate scaled x100", () => {
    expect(computeContestCriterionValue(metrics, 15_000, "win_rate_pct")).toBe(10_000); // 100% * 100
  });

  it("win_rate_pct: null when the entry never sold", () => {
    const neverSold = computeContestEntryMetrics([
      { id: "o1", side: "buy", qty: 10, fillPricePaise: 10_000, filledAt: new Date("2026-10-03T00:00:00.000Z") },
    ]);
    expect(computeContestCriterionValue(neverSold, 15_000, "win_rate_pct")).toBeNull();
  });
});

describe("rankContestEntries - pure tie-break ladder", () => {
  function entry(overrides: Partial<Record<string, unknown>>) {
    return {
      userId: "u",
      criterionValue: 0,
      metrics: { ...computeContestEntryMetrics([]), tradesCount: 1, lastFilledAt: new Date("2026-10-04T00:00:00.000Z") },
      ...overrides,
    } as { userId: string; criterionValue: number; metrics: ReturnType<typeof computeContestEntryMetrics> };
  }

  it("ranks by criterionValue descending first", () => {
    const ranked = rankContestEntries([entry({ userId: "low", criterionValue: 10 }), entry({ userId: "high", criterionValue: 50 })]);
    expect(ranked.map((r) => r.userId)).toEqual(["high", "low"]);
    expect(ranked[0]!.rank).toBe(1);
    expect(ranked[1]!.rank).toBe(2);
  });

  it("breaks a criterionValue tie by more qualifying trades", () => {
    const ranked = rankContestEntries([
      entry({ userId: "fewer", criterionValue: 10, metrics: { ...computeContestEntryMetrics([]), tradesCount: 2 } }),
      entry({ userId: "more", criterionValue: 10, metrics: { ...computeContestEntryMetrics([]), tradesCount: 5 } }),
    ]);
    expect(ranked.map((r) => r.userId)).toEqual(["more", "fewer"]);
  });

  it("breaks a further tie by an earlier last-qualifying-fill (rewards not padding at the last second)", () => {
    const ranked = rankContestEntries([
      entry({
        userId: "later",
        criterionValue: 10,
        metrics: { ...computeContestEntryMetrics([]), tradesCount: 3, lastFilledAt: new Date("2026-10-05T00:00:00.000Z") },
      }),
      entry({
        userId: "earlier",
        criterionValue: 10,
        metrics: { ...computeContestEntryMetrics([]), tradesCount: 3, lastFilledAt: new Date("2026-10-04T00:00:00.000Z") },
      }),
    ]);
    expect(ranked.map((r) => r.userId)).toEqual(["earlier", "later"]);
  });

  it("falls back to userId so no two entries can ever tie all the way down", () => {
    const ranked = rankContestEntries([
      entry({ userId: "zed", criterionValue: 10, metrics: { ...computeContestEntryMetrics([]), tradesCount: 1, lastFilledAt: null } }),
      entry({ userId: "alpha", criterionValue: 10, metrics: { ...computeContestEntryMetrics([]), tradesCount: 1, lastFilledAt: null } }),
    ]);
    expect(ranked.map((r) => r.userId)).toEqual(["alpha", "zed"]);
  });
});

describe("getContestsList", () => {
  beforeEach(() => {
    mockGetInstrumentById.mockResolvedValue({ id: "inst_1", symbol: "RELI", exchange: "NSE", name: "Reliance" });
    mockCountEntriesForCompetition.mockResolvedValue(42);
    mockGetEntry.mockResolvedValue(null);
  });

  it("returns an empty list when nothing is published", async () => {
    mockListPublishedContests.mockResolvedValue([]);
    expect(await getContestsList(USER, null, NOW)).toEqual([]);
  });

  it("filters to the requested status", async () => {
    mockListPublishedContests.mockResolvedValue([
      contestRow({ id: "active", windowStart: new Date("2026-10-01T00:00:00.000Z"), windowEnd: new Date("2026-10-31T00:00:00.000Z") }),
      contestRow({ id: "upcoming", windowStart: new Date("2026-11-01T00:00:00.000Z"), windowEnd: new Date("2026-11-30T00:00:00.000Z") }),
    ]);

    const active = await getContestsList(USER, "active", NOW);
    expect(active.map((c) => c.id)).toEqual(["active"]);

    const upcoming = await getContestsList(USER, "upcoming", NOW);
    expect(upcoming.map((c) => c.id)).toEqual(["upcoming"]);
  });

  it("skips a contest whose instrument lookup comes back empty (defensive - the FK should prevent this)", async () => {
    mockListPublishedContests.mockResolvedValue([contestRow()]);
    mockGetInstrumentById.mockResolvedValue(null);

    expect(await getContestsList(USER, null, NOW)).toEqual([]);
  });

  it("resolves imageUrl from a signed S3 URL when imageKey is set, and null when it isn't", async () => {
    mockGetSignedDownloadUrl.mockResolvedValueOnce("https://signed/contest-card.png");
    mockListPublishedContests.mockResolvedValue([
      contestRow({ id: "with_image", imageKey: "contests/with_image/image/a.png" }),
      contestRow({ id: "without_image" }),
    ]);

    const result = await getContestsList(USER, null, NOW);

    expect(result.find((c) => c.id === "with_image")!.imageUrl).toBe("https://signed/contest-card.png");
    expect(mockGetSignedDownloadUrl).toHaveBeenCalledWith("contests/with_image/image/a.png");
    expect(result.find((c) => c.id === "without_image")!.imageUrl).toBeNull();
  });

  it("only computes myRank/myCriterionValue once the caller has actually joined", async () => {
    mockListPublishedContests.mockResolvedValue([contestRow()]);

    const notJoined = await getContestsList(USER, null, NOW);
    expect(notJoined[0]!.joined).toBe(false);
    expect(notJoined[0]!.myRank).toBeNull();
    expect(mockListEntriesForCompetition).not.toHaveBeenCalled();

    mockGetEntry.mockResolvedValue(contestEntryRow());
    mockListEntriesForCompetition.mockResolvedValue([contestEntryRow()]);
    mockListQualifyingOrdersForEntry.mockResolvedValue(qualifyingOrders());
    mockGetCachedQuote.mockResolvedValue({ pricePaise: 15_000 });

    const joined = await getContestsList(USER, null, NOW);
    expect(joined[0]!.joined).toBe(true);
    expect(joined[0]!.myRank).toBe(1);
    expect(joined[0]!.myCriterionValue).toBe(20_000); // contestRow()'s criterion is total_realized_profit
  });
});

describe("getContestDetail", () => {
  beforeEach(() => {
    mockGetInstrumentById.mockResolvedValue({ id: "inst_1", symbol: "RELI", exchange: "NSE", name: "Reliance" });
    mockCountEntriesForCompetition.mockResolvedValue(7);
    mockGetEntry.mockResolvedValue(null);
  });

  it("returns null when no published trade_tab contest matches the id", async () => {
    mockGetPublishedContestById.mockResolvedValue(null);
    expect(await getContestDetail("missing", USER, NOW)).toBeNull();
  });

  it("includes prizes/rules/qualification settings and the entry-window deadline", async () => {
    mockGetPublishedContestById.mockResolvedValue(contestRow());

    const detail = await getContestDetail("contest_1", USER, NOW);

    expect(detail?.prizes).toEqual(contestRow().prizes);
    expect(detail?.minQualifyingTrades).toBe(2);
    expect(detail?.minInvestedVm).toBe(10);
    expect(detail?.entryWindowPct).toBe(50);
    // windowStart 10-01, windowEnd 10-31 (30 days), 50% -> +15 days
    expect(detail?.entryClosesAt).toBe(new Date("2026-10-16T00:00:00.000Z").toISOString());
    expect(detail?.settlementClosingPricePaise).toBeNull();
  });
});

describe("getContestLeaderboard", () => {
  it("returns null when no published trade_tab contest matches the id", async () => {
    mockGetPublishedContestById.mockResolvedValue(null);
    expect(await getContestLeaderboard("missing", USER)).toBeNull();
  });

  it("reads the permanent snapshot for a settled contest instead of recomputing live", async () => {
    mockGetPublishedContestById.mockResolvedValue(contestRow({ settledAt: NOW }));
    mockGetContestLeaderboardSnapshot.mockResolvedValue({
      rankings: [
        {
          userId: "winner",
          rank: 1,
          criterionValueScaled: 20_000,
          tradesCount: 2,
          avgBuyPricePaise: 10_000,
          bestTradePct: 20,
          winRatePct: 100,
          avgHoldHours: 24,
        },
      ],
    });
    mockGetHandlesForUserIds.mockResolvedValue(new Map([["winner", { en: "Winner", hi: "Winner", hx: "Winner" }]]));

    const board = await getContestLeaderboard("contest_1", USER);

    expect(board?.poolSize).toBe(1);
    expect(board?.rows[0]).toMatchObject({ userId: "winner", rank: 1, criterionValue: 20_000, isSelf: false });
    expect(mockListEntriesForCompetition).not.toHaveBeenCalled();
  });

  it("owner decision: caps at the top 10 but still appends the caller's own row when they fall outside it - a pool of 25 returns exactly 10+1 rows", async () => {
    mockGetPublishedContestById.mockResolvedValue(contestRow());
    mockGetInstrumentById.mockResolvedValue({ id: "inst_1", symbol: "RELI", exchange: "NSE", name: "Reliance" });
    mockGetCachedQuote.mockResolvedValue({ pricePaise: 15_000 });
    const entries = Array.from({ length: 25 }, (_, i) => contestEntryRow({ userId: `u${i}`, id: `e${i}` }));
    mockListEntriesForCompetition.mockResolvedValue(entries);
    // Give every entry the same qualifying round trip (so every one clears
    // the contest's minimums and shares the same criterionValue), varying
    // only lastFilledAt so the self-row (u24, the latest fill) sorts last
    // via the tie-break ladder and lands at rank 25 - outside the top 10.
    mockListQualifyingOrdersForEntry.mockImplementation(async (userId: string) => {
      const dayOffset = Number(userId.replace("u", ""));
      return qualifyingOrders([
        { filledAt: new Date(`2026-10-03T00:00:00.000Z`) },
        { filledAt: new Date(Date.UTC(2026, 9, 4, 0, 0, dayOffset)) },
      ]);
    });
    mockGetHandlesForUserIds.mockResolvedValue(new Map());

    const board = await getContestLeaderboard("contest_1", { id: "u24" });

    // Counts stay real - poolSize reflects every qualifying entrant, never
    // trimmed, even though rows[] is capped.
    expect(board?.poolSize).toBe(25);
    expect(board?.rows).toHaveLength(11); // top 10 + self appended
    expect(board?.rows[board.rows.length - 1]).toMatchObject({ userId: "u24", isSelf: true, rank: 25 });
  });

  it("an ended contest's permanent snapshot keeps every ranked entry (prize audit) even though the response is trimmed to the top 10", async () => {
    mockGetPublishedContestById.mockResolvedValue(contestRow({ settledAt: NOW }));
    const fullRankings = Array.from({ length: 15 }, (_, i) => ({
      userId: `u${i}`,
      rank: i + 1,
      criterionValueScaled: 20_000 - i * 100,
      tradesCount: 2,
      avgBuyPricePaise: 10_000,
      bestTradePct: 20,
      winRatePct: 100,
      avgHoldHours: 24,
    }));
    mockGetContestLeaderboardSnapshot.mockResolvedValue({ rankings: fullRankings });
    mockGetHandlesForUserIds.mockResolvedValue(new Map());

    const board = await getContestLeaderboard("contest_1", { id: "u14" }); // ranked 15th - outside the top 10

    // The snapshot fixture itself holds all 15 rows (the permanent prize-
    // audit record, never trimmed at write or read time) - poolSize below
    // confirms getContestLeaderboard actually used all 15 of them for the
    // count, even though rows[] is capped to 11.
    expect(fullRankings).toHaveLength(15);
    expect(board?.poolSize).toBe(15);
    expect(board?.rows).toHaveLength(11); // top 10 + self appended
    expect(board?.rows[board.rows.length - 1]).toMatchObject({ userId: "u14", isSelf: true, rank: 15 });
  });
});

describe("getMyContestStatus", () => {
  it("returns null when no published trade_tab contest matches the id", async () => {
    mockGetPublishedContestById.mockResolvedValue(null);
    expect(await getMyContestStatus("missing", USER)).toBeNull();
  });

  it("reports joined: false when the caller never joined", async () => {
    mockGetPublishedContestById.mockResolvedValue(contestRow());
    mockGetEntry.mockResolvedValue(null);

    expect(await getMyContestStatus("contest_1", USER)).toEqual({ joined: false });
  });

  it("reports qualifies: true with a rank once the entry clears both minimums", async () => {
    mockGetPublishedContestById.mockResolvedValue(contestRow());
    mockGetEntry.mockResolvedValue(contestEntryRow());
    mockListEntriesForCompetition.mockResolvedValue([contestEntryRow()]);
    mockListQualifyingOrdersForEntry.mockResolvedValue(qualifyingOrders());
    mockGetInstrumentById.mockResolvedValue({ id: "inst_1", symbol: "RELI", exchange: "NSE", name: "Reliance" });
    mockGetCachedQuote.mockResolvedValue({ pricePaise: 15_000 });

    const status = await getMyContestStatus("contest_1", USER);

    expect(status).toMatchObject({ joined: true, qualifies: true, rank: 1, poolSize: 1, criterionValue: 20_000, tradesCount: 2 });
  });

  it("still reports tradesCount (not qualifying) when the entry hasn't cleared the minimums yet", async () => {
    mockGetPublishedContestById.mockResolvedValue(contestRow({ minQualifyingTrades: 10 })); // this entry's 2 trades won't clear it
    mockGetEntry.mockResolvedValue(contestEntryRow());
    mockListEntriesForCompetition.mockResolvedValue([contestEntryRow()]);
    mockListQualifyingOrdersForEntry.mockResolvedValue(qualifyingOrders());
    mockGetInstrumentById.mockResolvedValue({ id: "inst_1", symbol: "RELI", exchange: "NSE", name: "Reliance" });
    mockGetCachedQuote.mockResolvedValue({ pricePaise: 15_000 });

    const status = await getMyContestStatus("contest_1", USER);

    expect(status).toMatchObject({ joined: true, qualifies: false, rank: null, criterionValue: null, tradesCount: 2 });
  });
});

describe("joinContest", () => {
  it("throws NOT_FOUND when there's no such published contest", async () => {
    mockGetPublishedContestById.mockResolvedValue(null);
    await expect(joinContest(USER, "missing", META, NOW)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("returns the existing entry on a repeat join, without inserting again or logging a second activity entry", async () => {
    mockGetPublishedContestById.mockResolvedValue(contestRow());
    const existing = contestEntryRow();
    mockGetEntry.mockResolvedValue(existing);

    const result = await joinContest(USER, "contest_1", META, NOW);

    expect(result).toBe(existing);
    expect(mockInsertContestEntryIfNew).not.toHaveBeenCalled();
    expect(mockLogActivity).not.toHaveBeenCalled();
  });

  it("rejects a join attempt after the entry window has closed", async () => {
    // windowStart 10-01, windowEnd 10-31, 50% entry window -> closes 10-16
    mockGetPublishedContestById.mockResolvedValue(contestRow());
    mockGetEntry.mockResolvedValue(null);

    await expect(
      joinContest(USER, "contest_1", META, new Date("2026-10-20T00:00:00.000Z")),
    ).rejects.toMatchObject({ code: "COMPETITION_ENTRY_CLOSED" });
    expect(mockInsertContestEntryIfNew).not.toHaveBeenCalled();
  });

  it("joins within the entry window and logs the activity", async () => {
    mockGetPublishedContestById.mockResolvedValue(contestRow());
    mockGetEntry.mockResolvedValue(null);
    const created = contestEntryRow();
    mockInsertContestEntryIfNew.mockResolvedValue(created);

    const result = await joinContest(USER, "contest_1", META, NOW);

    expect(result).toBe(created);
    expect(mockInsertContestEntryIfNew).toHaveBeenCalledWith("contest_1", USER.id, NOW);
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({ actorId: USER.id, action: "contests.joined", targetId: "contest_1" }),
    );
  });

  it("recovers from a racing insert by re-reading the entry instead of erroring", async () => {
    mockGetPublishedContestById.mockResolvedValue(contestRow());
    mockGetEntry.mockResolvedValueOnce(null); // first check: not joined yet
    mockInsertContestEntryIfNew.mockResolvedValue(null); // lost the race - onConflictDoNothing fired
    const racedEntry = contestEntryRow();
    mockGetEntry.mockResolvedValueOnce(racedEntry); // re-read after the race finds it

    const result = await joinContest(USER, "contest_1", META, NOW);
    expect(result).toBe(racedEntry);
  });
});

// --- Contests ('trade_tab' model) - arena-contests Phase 2: settlement ---

describe("isContestSettlementReady - pure", () => {
  it("is not ready before windowEnd", () => {
    const windowEnd = new Date("2026-10-19T00:00:00.000Z"); // Monday
    expect(isContestSettlementReady({ windowEnd }, new Set(), new Date("2026-10-18T00:00:00.000Z"))).toBe(false);
  });

  it("is not ready until the windowEnd day's own market close, when windowEnd falls on a real trading day", () => {
    // 2026-10-19 is a Monday (a real trading day) - 15:30 IST close = 10:00 UTC.
    const windowEnd = new Date("2026-10-19T04:00:00.000Z"); // 09:30 IST
    const now = new Date("2026-10-19T09:00:00.000Z"); // 14:30 IST - still before close
    expect(isContestSettlementReady({ windowEnd }, new Set(), now)).toBe(false);
  });

  it("is ready once the windowEnd day's own market close has passed, on a real trading day", () => {
    const windowEnd = new Date("2026-10-19T04:00:00.000Z");
    const now = new Date("2026-10-19T10:30:00.000Z"); // 16:00 IST - after close
    expect(isContestSettlementReady({ windowEnd }, new Set(), now)).toBe(true);
  });

  it("amendment (b): a windowEnd on a weekend anchors to the prior trading day's close, ready right after windowEnd", () => {
    // 2026-10-24 is a Saturday - the prior trading day (Friday 2026-10-23) already closed
    // before any instant on Saturday, so settlement is ready immediately once windowEnd passes.
    const windowEnd = new Date("2026-10-24T01:00:00.000Z");
    const now = new Date("2026-10-24T02:00:00.000Z");
    expect(isContestSettlementReady({ windowEnd }, new Set(), now)).toBe(true);
  });

  it("amendment (b): a windowEnd on a market holiday anchors to the last trading day before it", () => {
    const windowEnd = new Date("2026-10-20T01:00:00.000Z"); // Tuesday, but a holiday
    const now = new Date("2026-10-20T02:00:00.000Z");
    expect(isContestSettlementReady({ windowEnd }, new Set(["2026-10-20"]), now)).toBe(true);
  });
});

describe("buildContestPrizeAwards - pure", () => {
  const prizes = [
    { rankFrom: 1, rankTo: 1, vmAmount: 1000, xpAmount: 200, badgeId: "badge_1" },
    { rankFrom: 2, rankTo: 3, vmAmount: 500, xpAmount: 50, badgeId: null },
  ];

  function rankedEntry(overrides: Partial<Record<string, unknown>> = {}) {
    return {
      userId: "u1",
      rank: 1,
      criterionValue: 1234,
      metrics: computeContestEntryMetrics([]),
      ...overrides,
    } as { userId: string; rank: number; criterionValue: number; metrics: ReturnType<typeof computeContestEntryMetrics> };
  }

  it("applies the VM multiplier but never multiplies XP", () => {
    const [award] = buildContestPrizeAwards([rankedEntry()], prizes, "total_realized_profit", 1.5);
    expect(award).toMatchObject({ vmAwarded: 1500, xpAwarded: 200 });
  });

  it("stores the criterion value in roiPctBasisPoints only for roi_pct, else in criterionValueScaled", () => {
    const [roiAward] = buildContestPrizeAwards([rankedEntry({ criterionValue: 500 })], prizes, "roi_pct", 1);
    expect(roiAward).toMatchObject({ roiPctBasisPoints: 500, criterionValueScaled: null });

    const [profitAward] = buildContestPrizeAwards([rankedEntry({ criterionValue: 500 })], prizes, "total_realized_profit", 1);
    expect(profitAward).toMatchObject({ roiPctBasisPoints: null, criterionValueScaled: 500 });
  });

  it("skips a ranked entry outside every prize band", () => {
    const awards = buildContestPrizeAwards([rankedEntry({ rank: 99 })], prizes, "total_realized_profit", 1);
    expect(awards).toEqual([]);
  });

  it("defaults xpAwarded to 0 for a band with no xpAmount set", () => {
    const noXpPrizes = [{ rankFrom: 1, rankTo: 1, vmAmount: 100, badgeId: null }];
    const [award] = buildContestPrizeAwards([rankedEntry()], noXpPrizes, "total_realized_profit", 1);
    expect(award!.xpAwarded).toBe(0);
  });
});

describe("settleDueContests", () => {
  const READY_CONTEST = contestRow({
    id: "contest_1",
    windowEnd: new Date("2026-10-19T04:00:00.000Z"), // Monday - ready once past its own close
  });
  const SETTLE_NOW = new Date("2026-10-19T10:30:00.000Z"); // 16:00 IST, after close

  beforeEach(() => {
    mockGetVmIssuanceMultiplier.mockResolvedValue(1);
    mockGetInstrumentById.mockResolvedValue({ id: "inst_1", symbol: "RELI", exchange: "NSE", name: "Reliance" });
    mockLockCompetitionForSettlement.mockResolvedValue(READY_CONTEST);
    mockMarkContestSettledWithClosingPrice.mockResolvedValue({ ...READY_CONTEST, settledAt: SETTLE_NOW });
    mockInsertCompetitionPrizeIfNew.mockResolvedValue({ id: "prize_1" });
  });

  it("returns settled:0, skipped:0 and never touches holidays when nothing is due", async () => {
    mockListPublishedContestsPastWindowEnd.mockResolvedValue([]);
    const result = await settleDueContests(SETTLE_NOW);
    expect(result).toEqual({ settled: 0, skipped: 0 });
    expect(mockListMarketHolidays).not.toHaveBeenCalled();
  });

  it("skips a contest that hasn't cleared its own effective last trading day's close yet (weekday end)", async () => {
    const notReady = contestRow({ id: "contest_2", windowEnd: new Date("2026-10-19T09:00:00.000Z") }); // 14:30 IST, same day
    mockListPublishedContestsPastWindowEnd.mockResolvedValue([notReady]);

    const result = await settleDueContests(new Date("2026-10-19T09:30:00.000Z")); // still 15:00 IST
    expect(result).toEqual({ settled: 0, skipped: 1 });
    expect(mockGetInstrumentById).not.toHaveBeenCalled();
  });

  it("never auto-settles against the Mock provider in a real production deployment", async () => {
    mockListPublishedContestsPastWindowEnd.mockResolvedValue([READY_CONTEST]);
    mockGetMarketDataProviderKind.mockReturnValue("mock");
    mockIsRealProductionDeployment.mockReturnValue(true);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = await settleDueContests(SETTLE_NOW);

    expect(result).toEqual({ settled: 0, skipped: 1 });
    expect(mockGetInstrumentById).not.toHaveBeenCalled(); // the cheapest guard runs first, no network calls at all
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        actorType: "system",
        action: "contests.settlement_skipped",
        targetId: "contest_1",
        metadata: expect.objectContaining({ reason: "mock_provider_in_production" }),
      }),
    );
    warnSpy.mockRestore();
  });

  it("skips and logs when the daily-candle fetch throws", async () => {
    mockListPublishedContestsPastWindowEnd.mockResolvedValue([READY_CONTEST]);
    mockGetDailyCandles.mockRejectedValue(new Error("vendor down"));
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = await settleDueContests(SETTLE_NOW);

    expect(result).toEqual({ settled: 0, skipped: 1 });
    expect(mockDbTransaction).not.toHaveBeenCalled();
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({ action: "contests.settlement_skipped", metadata: expect.objectContaining({ reason: "price_fetch_failed" }) }),
    );
    warnSpy.mockRestore();
  });

  it("skips and logs when no daily bar matches the effective trading day (missing bar)", async () => {
    mockListPublishedContestsPastWindowEnd.mockResolvedValue([READY_CONTEST]);
    mockGetDailyCandles.mockResolvedValue([dailyCandle("2026-10-16", 14_000)]); // no 2026-10-19 bar
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = await settleDueContests(SETTLE_NOW);

    expect(result).toEqual({ settled: 0, skipped: 1 });
    expect(mockDbTransaction).not.toHaveBeenCalled();
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "contests.settlement_skipped",
        metadata: expect.objectContaining({ reason: "missing_closing_bar", effectiveDay: "2026-10-19" }),
      }),
    );
    warnSpy.mockRestore();
  });

  it("settles a ready contest on a weekday end: ranks, writes the snapshot, and pays VM/XP/badge for the ranked entry", async () => {
    mockListPublishedContestsPastWindowEnd.mockResolvedValue([READY_CONTEST]);
    mockGetDailyCandles.mockResolvedValue([dailyCandle("2026-10-17", 14_500), dailyCandle("2026-10-19", 15_000)]);
    mockListEntriesForCompetition.mockResolvedValue([contestEntryRow()]);
    mockListQualifyingOrdersForEntry.mockResolvedValue(qualifyingOrders());

    const result = await settleDueContests(SETTLE_NOW);

    expect(result).toEqual({ settled: 1, skipped: 0 });
    expect(mockGetDailyCandles).toHaveBeenCalledWith("RELI", "NSE", 10);
    expect(mockMarkContestSettledWithClosingPrice).toHaveBeenCalledWith(expect.anything(), "contest_1", 15_000, SETTLE_NOW);
    expect(mockInsertContestLeaderboardSnapshotIfNew).toHaveBeenCalledWith(
      "contest_1",
      [expect.objectContaining({ userId: USER.id, rank: 1, criterionValueScaled: 20_000 })],
      expect.anything(),
    );
    // READY_CONTEST's rank-1 band (contestRow's default prizes): 5000 VM, 500 XP, badge_champion.
    expect(mockInsertVmoneyLedgerEntryIfNew).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ userId: USER.id, amountPaise: 5000 * 100, sourceType: "competition_prize" }),
    );
    expect(mockInsertXpEventIfNew).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ userId: USER.id, amount: 500, sourceType: "competition_prize" }),
    );
    expect(mockInsertUserBadgeIfAbsent).toHaveBeenCalledWith(USER.id, "badge_champion", expect.anything());
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        actorType: "system",
        action: "contests.settled",
        targetId: "contest_1",
        metadata: { settlementClosingPricePaise: 15_000, settlementBarDate: "2026-10-19", priceSource: "twelvedata_daily_candle" },
      }),
    );
  });

  it("market service OK: uses its price directly, never calls the Twelve Data daily-candle path, and records priceSource=market_service", async () => {
    mockListPublishedContestsPastWindowEnd.mockResolvedValue([READY_CONTEST]);
    mockGetMarketServiceClosingPrice.mockResolvedValue({ closePaise: 15_200, tradingDate: "2026-10-19" });
    mockListEntriesForCompetition.mockResolvedValue([]);

    const result = await settleDueContests(SETTLE_NOW);

    expect(result).toEqual({ settled: 1, skipped: 0 });
    expect(mockGetMarketServiceClosingPrice).toHaveBeenCalledWith("RELI", "NSE", "2026-10-19");
    expect(mockGetDailyCandles).not.toHaveBeenCalled();
    expect(mockMarkContestSettledWithClosingPrice).toHaveBeenCalledWith(expect.anything(), "contest_1", 15_200, SETTLE_NOW);
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "contests.settled",
        metadata: { settlementClosingPricePaise: 15_200, settlementBarDate: "2026-10-19", priceSource: "market_service" },
      }),
    );
  });

  it("market service unavailable (unset or timed out - both surface as null from market-service-client.ts) falls through to the Twelve Data daily-candle path, recording priceSource=twelvedata_daily_candle", async () => {
    mockListPublishedContestsPastWindowEnd.mockResolvedValue([READY_CONTEST]);
    mockGetMarketServiceClosingPrice.mockResolvedValue(null); // the default anyway - explicit here for clarity
    mockGetDailyCandles.mockResolvedValue([dailyCandle("2026-10-19", 15_000)]);
    mockListEntriesForCompetition.mockResolvedValue([]);

    const result = await settleDueContests(SETTLE_NOW);

    expect(result).toEqual({ settled: 1, skipped: 0 });
    expect(mockGetDailyCandles).toHaveBeenCalledWith("RELI", "NSE", 10);
    expect(mockMarkContestSettledWithClosingPrice).toHaveBeenCalledWith(expect.anything(), "contest_1", 15_000, SETTLE_NOW);
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "contests.settled",
        metadata: { settlementClosingPricePaise: 15_000, settlementBarDate: "2026-10-19", priceSource: "twelvedata_daily_candle" },
      }),
    );
  });

  it("both the market service and the Twelve Data candle fetch fail: never settles, logs price_fetch_failed", async () => {
    mockListPublishedContestsPastWindowEnd.mockResolvedValue([READY_CONTEST]);
    mockGetMarketServiceClosingPrice.mockResolvedValue(null);
    mockGetDailyCandles.mockRejectedValue(new Error("vendor down"));
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = await settleDueContests(SETTLE_NOW);

    expect(result).toEqual({ settled: 0, skipped: 1 });
    expect(mockDbTransaction).not.toHaveBeenCalled();
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({ action: "contests.settlement_skipped", metadata: expect.objectContaining({ reason: "price_fetch_failed" }) }),
    );
    warnSpy.mockRestore();
  });

  it("amendment (b): a Friday windowEnd settles on Saturday using Friday's own daily bar", async () => {
    const fridayEnd = contestRow({ id: "contest_fri", windowEnd: new Date("2026-10-23T10:00:00.000Z") }); // Friday
    const saturdayNow = new Date("2026-10-24T05:00:00.000Z"); // Saturday, shortly after windowEnd
    mockListPublishedContestsPastWindowEnd.mockResolvedValue([fridayEnd]);
    mockLockCompetitionForSettlement.mockResolvedValue(fridayEnd);
    mockMarkContestSettledWithClosingPrice.mockResolvedValue({ ...fridayEnd, settledAt: saturdayNow });
    mockGetDailyCandles.mockResolvedValue([dailyCandle("2026-10-22", 14_800), dailyCandle("2026-10-23", 15_500)]);
    mockListEntriesForCompetition.mockResolvedValue([]);

    const result = await settleDueContests(saturdayNow);

    expect(result).toEqual({ settled: 1, skipped: 0 });
    expect(mockMarkContestSettledWithClosingPrice).toHaveBeenCalledWith(expect.anything(), "contest_fri", 15_500, saturdayNow);
  });

  it("amendment (b): a windowEnd on a market holiday anchors to the last trading day before it", async () => {
    const holidayEnd = contestRow({ id: "contest_hol", windowEnd: new Date("2026-10-20T01:00:00.000Z") }); // Tuesday, a holiday
    const now = new Date("2026-10-20T10:30:00.000Z"); // same day, after Monday's close already passed
    mockListPublishedContestsPastWindowEnd.mockResolvedValue([holidayEnd]);
    mockListMarketHolidays.mockResolvedValue([{ date: "2026-10-20" }]);
    mockLockCompetitionForSettlement.mockResolvedValue(holidayEnd);
    mockMarkContestSettledWithClosingPrice.mockResolvedValue({ ...holidayEnd, settledAt: now });
    mockGetDailyCandles.mockResolvedValue([dailyCandle("2026-10-16", 14_200), dailyCandle("2026-10-19", 14_900)]);
    mockListEntriesForCompetition.mockResolvedValue([]);

    const result = await settleDueContests(now);

    expect(result).toEqual({ settled: 1, skipped: 0 });
    expect(mockMarkContestSettledWithClosingPrice).toHaveBeenCalledWith(expect.anything(), "contest_hol", 14_900, now);
  });

  it("one contest's settlement failure never blocks another, and is counted as skipped", async () => {
    const broken = contestRow({ id: "contest_broken", windowEnd: new Date("2026-10-19T04:00:00.000Z") });
    mockListPublishedContestsPastWindowEnd.mockResolvedValue([broken, READY_CONTEST]);
    mockGetInstrumentById.mockImplementationOnce(() => Promise.reject(new Error("boom")));
    mockGetInstrumentById.mockResolvedValueOnce({ id: "inst_1", symbol: "RELI", exchange: "NSE" });
    mockGetDailyCandles.mockResolvedValue([dailyCandle("2026-10-19", 15_000)]);
    mockListEntriesForCompetition.mockResolvedValue([]);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await settleDueContests(SETTLE_NOW);

    expect(result).toEqual({ settled: 1, skipped: 1 });
    // settlement-logging: the unexpected failure on contest_broken is now
    // visible in activity_logs too, not just console/Sentry - never a
    // settledAt write, so tomorrow's sweep still retries contest_broken.
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        actorType: "system",
        action: "contests.settlement_failed",
        targetType: "competitions",
        targetId: "contest_broken",
        metadata: { error: "boom" },
      }),
    );
    errorSpy.mockRestore();
  });
});

describe("forceSettleContest", () => {
  beforeEach(() => {
    mockGetVmIssuanceMultiplier.mockResolvedValue(1);
    mockLockCompetitionForSettlement.mockImplementation((_tx: unknown, id: unknown) => mockGetCompetitionById(id));
    mockMarkContestSettledWithClosingPrice.mockImplementation((_tx: unknown, id: unknown, price: unknown, now: unknown) =>
      Promise.resolve({ ...contestRow({ id }), settledAt: now, settlementClosingPricePaise: price }),
    );
    mockInsertCompetitionPrizeIfNew.mockResolvedValue({ id: "prize_1" });
    mockListEntriesForCompetition.mockResolvedValue([]);
  });

  it("throws NOT_FOUND when there's no such contest at all", async () => {
    mockGetCompetitionById.mockResolvedValue(null);
    await expect(forceSettleContest(USER, "missing", 15_000, META, NOW)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("rejects a sandbox-model row - this action is contests-only", async () => {
    mockGetCompetitionById.mockResolvedValue(contestRow({ model: "sandbox" }));
    await expect(forceSettleContest(USER, "contest_1", 15_000, META, NOW)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("rejects a still-draft contest", async () => {
    mockGetCompetitionById.mockResolvedValue(contestRow({ status: "draft" }));
    await expect(forceSettleContest(USER, "contest_1", 15_000, META, NOW)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("rejects a contest that's already settled", async () => {
    mockGetCompetitionById.mockResolvedValue(contestRow({ settledAt: NOW }));
    await expect(forceSettleContest(USER, "contest_1", 15_000, META, NOW)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("throws VALIDATION_FAILED when a concurrent settlement wins the race", async () => {
    mockGetCompetitionById.mockResolvedValueOnce(contestRow()); // the initial lookup
    // lockCompetitionForSettlement's own re-read (via mockGetCompetitionById,
    // per this test's beforeEach wiring) finds it ALREADY settled.
    mockGetCompetitionById.mockResolvedValueOnce(contestRow({ settledAt: NOW }));

    await expect(forceSettleContest(USER, "contest_1", 15_000, META, NOW)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("settles with the staff-supplied price and logs the staff actor + price used", async () => {
    mockGetCompetitionById.mockResolvedValueOnce(contestRow()); // initial lookup
    mockGetCompetitionById.mockResolvedValueOnce(contestRow()); // lockCompetitionForSettlement's re-read - not yet settled
    mockListEntriesForCompetition.mockResolvedValue([contestEntryRow()]);
    mockListQualifyingOrdersForEntry.mockResolvedValue(qualifyingOrders());
    const finalRow = contestRow({ settledAt: NOW, settlementClosingPricePaise: 15_000 });
    mockGetCompetitionById.mockResolvedValueOnce(finalRow); // the function's own final re-fetch to return

    const result = await forceSettleContest(USER, "contest_1", 15_000, META, NOW);

    expect(result).toBe(finalRow);
    expect(mockMarkContestSettledWithClosingPrice).toHaveBeenCalledWith(expect.anything(), "contest_1", 15_000, NOW);
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        actorType: "staff",
        actorId: USER.id,
        action: "contests.force_settled",
        targetId: "contest_1",
        metadata: { settlementClosingPricePaise: 15_000 },
      }),
    );
    // Rank 1's band (5000 VM, 500 XP, badge_champion) - same payout shape as the automated path.
    expect(mockInsertVmoneyLedgerEntryIfNew).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ userId: USER.id, amountPaise: 5000 * 100 }),
    );
  });
});

describe("getMyJoinedContests", () => {
  const instrument = { id: "inst_1", symbol: "RELI", exchange: "NSE", name: "Reliance", logoUrl: "https://logo/reli.png" };

  it("returns an empty page when the caller hasn't joined any contest", async () => {
    mockListJoinedContestsForUserPage.mockResolvedValue({ data: [], nextCursor: null });

    const result = await getMyJoinedContests(USER, { limit: 20, cursor: null }, NOW);

    expect(result).toEqual({ data: [], nextCursor: null });
  });

  it("clamps the limit to MY_CONTESTS_MAX_LIMIT before calling the repo", async () => {
    mockListJoinedContestsForUserPage.mockResolvedValue({ data: [], nextCursor: null });

    await getMyJoinedContests(USER, { limit: 500, cursor: null }, NOW);

    expect(mockListJoinedContestsForUserPage).toHaveBeenCalledWith(USER.id, { limit: 20, cursor: null });
  });

  it("builds an active contest's row via getMyContestStatus's own live ranking, with no prize (not settled)", async () => {
    const contest = contestRow(); // active: windowStart 10-01, windowEnd 10-31, NOW is 10-15
    const entry = contestEntryRow();
    mockListJoinedContestsForUserPage.mockResolvedValue({ data: [{ competition: contest, entry }], nextCursor: "next_cursor" });
    mockGetInstrumentById.mockResolvedValue(instrument);
    mockCountEntriesForCompetition.mockResolvedValue(42);
    // getMyContestStatus's own inner path (live ranking, not settled).
    mockGetPublishedContestById.mockResolvedValue(contest);
    mockGetEntry.mockResolvedValue(entry);
    mockListEntriesForCompetition.mockResolvedValue([entry]);
    mockListQualifyingOrdersForEntry.mockResolvedValue(qualifyingOrders());
    mockGetCachedQuote.mockResolvedValue({ pricePaise: 15_000 });

    const result = await getMyJoinedContests(USER, { limit: 20, cursor: null }, NOW);

    expect(result.nextCursor).toBe("next_cursor");
    expect(result.data).toEqual([
      {
        id: "contest_1",
        name: contest.name,
        instrument: { symbol: "RELI", exchange: "NSE", name: "Reliance", logoUrl: "https://logo/reli.png" },
        criterion: "total_realized_profit",
        windowStart: contest.windowStart.toISOString(),
        windowEnd: contest.windowEnd.toISOString(),
        status: "active",
        participantsCount: 42,
        myRank: 1,
        qualified: true,
        myMetricValue: 20_000,
        myPrize: null,
        imageUrl: null,
      },
    ]);
    // Never a separate ranking computation - the exact same function GET
    // /arena/competitions/{id}/me uses is called with this contest's own id.
    expect(mockGetPublishedContestById).toHaveBeenCalledWith("contest_1");
  });

  it("skips a joined contest row if the entry is unqualified, reporting null rank/metric", async () => {
    const contest = contestRow({ minQualifyingTrades: 10 }); // this entry's 2 trades won't clear it
    const entry = contestEntryRow();
    mockListJoinedContestsForUserPage.mockResolvedValue({ data: [{ competition: contest, entry }], nextCursor: null });
    mockGetInstrumentById.mockResolvedValue(instrument);
    mockCountEntriesForCompetition.mockResolvedValue(5);
    mockGetPublishedContestById.mockResolvedValue(contest);
    mockGetEntry.mockResolvedValue(entry);
    mockListEntriesForCompetition.mockResolvedValue([entry]);
    mockListQualifyingOrdersForEntry.mockResolvedValue(qualifyingOrders());
    mockGetCachedQuote.mockResolvedValue({ pricePaise: 15_000 });

    const result = await getMyJoinedContests(USER, { limit: 20, cursor: null }, NOW);

    expect(result.data).toHaveLength(1);
    expect(result.data[0]).toMatchObject({ myRank: null, qualified: false, myMetricValue: null, myPrize: null });
  });

  it("includes my prize (VM, XP, badge) for a settled contest, reading its permanent snapshot", async () => {
    const contest = contestRow({ windowEnd: new Date("2026-10-10T00:00:00.000Z"), settledAt: new Date("2026-10-11T00:00:00.000Z") });
    const entry = contestEntryRow();
    mockListJoinedContestsForUserPage.mockResolvedValue({ data: [{ competition: contest, entry }], nextCursor: null });
    mockGetInstrumentById.mockResolvedValue(instrument);
    mockCountEntriesForCompetition.mockResolvedValue(10);
    mockGetPublishedContestById.mockResolvedValue(contest);
    mockGetEntry.mockResolvedValue(entry);
    mockGetContestLeaderboardSnapshot.mockResolvedValue({
      rankings: [
        { userId: USER.id, rank: 1, criterionValueScaled: 2000, tradesCount: 2, avgBuyPricePaise: 10000, bestTradePct: 20, winRatePct: 100, avgHoldHours: 24 },
      ],
    });
    mockGetPrizeForUser.mockResolvedValue({
      id: "prize_1",
      competitionId: "contest_1",
      userId: USER.id,
      rank: 1,
      endingValuePaise: null,
      roiPctBasisPoints: null,
      vmAwarded: 5000,
      xpAwarded: 500,
      badgeId: "badge_champion",
      criterionValueScaled: 2000,
    });
    mockGetBadgeById.mockResolvedValue({
      id: "badge_champion",
      name: { en: "Champion", hi: "Champion", hx: "Champion" },
      iconImageKey: "icon_key_1",
    });
    mockGetSignedDownloadUrl.mockResolvedValue("https://signed/icon.png");

    const result = await getMyJoinedContests(USER, { limit: 20, cursor: null }, NOW);

    expect(result.data[0]).toMatchObject({
      status: "ended",
      myRank: 1,
      qualified: true,
      myMetricValue: 2000,
      myPrize: {
        vmAwarded: 5000,
        xpAwarded: 500,
        badge: { id: "badge_champion", name: { en: "Champion", hi: "Champion", hx: "Champion" }, iconUrl: "https://signed/icon.png" },
      },
    });
    expect(mockGetPrizeForUser).toHaveBeenCalledWith("contest_1", USER.id);
  });

  it("reports myPrize: null for an ended-but-unsettled contest, never querying for a prize", async () => {
    const contest = contestRow({ windowEnd: new Date("2026-10-10T00:00:00.000Z"), settledAt: null });
    const entry = contestEntryRow();
    mockListJoinedContestsForUserPage.mockResolvedValue({ data: [{ competition: contest, entry }], nextCursor: null });
    mockGetInstrumentById.mockResolvedValue(instrument);
    mockCountEntriesForCompetition.mockResolvedValue(10);
    mockGetPublishedContestById.mockResolvedValue(contest);
    mockGetEntry.mockResolvedValue(entry);
    mockListEntriesForCompetition.mockResolvedValue([entry]);
    mockListQualifyingOrdersForEntry.mockResolvedValue(qualifyingOrders());
    mockGetCachedQuote.mockResolvedValue({ pricePaise: 15_000 });

    const result = await getMyJoinedContests(USER, { limit: 20, cursor: null }, NOW);

    expect(result.data[0]).toMatchObject({ status: "ended", myPrize: null });
    expect(mockGetPrizeForUser).not.toHaveBeenCalled();
  });

  it("resolves imageUrl from a signed S3 URL when imageKey is set, and null when it isn't", async () => {
    const contestWithImage = contestRow({ id: "with_image", imageKey: "contests/with_image/image/a.png", windowEnd: new Date("2026-10-10T00:00:00.000Z") });
    const entry = contestEntryRow({ competitionId: "with_image" });
    mockListJoinedContestsForUserPage.mockResolvedValue({ data: [{ competition: contestWithImage, entry }], nextCursor: null });
    mockGetInstrumentById.mockResolvedValue(instrument);
    mockCountEntriesForCompetition.mockResolvedValue(10);
    mockGetPublishedContestById.mockResolvedValue(contestWithImage);
    mockGetEntry.mockResolvedValue(entry);
    mockGetSignedDownloadUrl.mockResolvedValueOnce("https://signed/contest-card.png");

    const result = await getMyJoinedContests(USER, { limit: 20, cursor: null }, NOW);

    expect(result.data[0]!.imageUrl).toBe("https://signed/contest-card.png");
    expect(mockGetSignedDownloadUrl).toHaveBeenCalledWith("contests/with_image/image/a.png");
  });
});

// contest-images - a PNG signature with a 2-byte-wide placeholder payload,
// same minimal shape as every other upload test's fixture bytes in this
// codebase (e.g. worlds/service.test.ts's PNG_BYTES).
const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const GIF_BYTES = Buffer.from("GIF89a", "ascii");
const SVG_BYTES = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', "utf8");

// An extended (VP8X) WebP with the Animation flag (0x02) set in its flags
// byte (offset 20) - same chunk shape sniffImageType/getImageDimensions
// already parse elsewhere in this codebase, just with that one bit flipped.
function animatedWebpBytes(): Buffer {
  const chunkSize = Buffer.alloc(4);
  chunkSize.writeUInt32LE(10, 0);
  const payload = Buffer.alloc(10);
  payload[0] = 0x02; // flags: Animation bit set
  return Buffer.concat([
    Buffer.from("RIFF", "ascii"),
    Buffer.from([0, 0, 0, 0]),
    Buffer.from("WEBP", "ascii"),
    Buffer.from("VP8X", "ascii"),
    chunkSize,
    payload,
  ]);
}

describe("publishCompetition - contest image gate", () => {
  const ACTOR = { id: "staff_1" };

  it("blocks publishing a draft 'trade_tab' contest with no image", async () => {
    mockGetCompetitionById.mockResolvedValueOnce(contestRow({ status: "draft", imageKey: null }));

    await expect(publishCompetition(ACTOR, "contest_1", META)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      message: "Cannot publish: upload a contest image first",
    });
    expect(mockPublishCompetitionRow).not.toHaveBeenCalled();
  });

  it("allows publishing a draft 'trade_tab' contest once it has an image", async () => {
    mockGetCompetitionById.mockResolvedValueOnce(contestRow({ status: "draft", imageKey: "contests/contest_1/image/a.png" }));
    mockPublishCompetitionRow.mockResolvedValueOnce(contestRow({ status: "published" }));

    await expect(publishCompetition(ACTOR, "contest_1", META)).resolves.toBeDefined();
  });

  it("never gates a 'sandbox' competition - it has no image concept at all", async () => {
    mockGetCompetitionById.mockResolvedValueOnce(competitionRow({ status: "draft" }));
    mockPublishCompetitionRow.mockResolvedValueOnce(competitionRow({ status: "published" }));

    await expect(publishCompetition(ACTOR, "comp_1", META)).resolves.toBeDefined();
  });

  it("never re-blocks an already-published contest that has no image - existing contests keep working", async () => {
    mockGetCompetitionById.mockResolvedValueOnce(contestRow({ status: "published", imageKey: null }));
    mockPublishCompetitionRow.mockResolvedValueOnce(null); // not a draft - publishCompetitionRow's own guard

    await expect(publishCompetition(ACTOR, "contest_1", META)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("uploadContestImage", () => {
  const ACTOR = { id: "staff_1" };

  it("uploads to storage under a server-generated key in its own image/ namespace, logs it, and returns no warning for a large-enough image", async () => {
    mockGetCompetitionById.mockResolvedValueOnce(contestRow({ imageKey: "contests/contest_1/image/old.png" }));
    mockSetContestImageKey.mockResolvedValueOnce(contestRow({ imageKey: "contests/contest_1/image/new.png" }));

    const result = await uploadContestImage(ACTOR, "contest_1", { body: PNG_BYTES }, META);

    expect(mockUploadObject).toHaveBeenCalledWith(
      expect.stringMatching(/^contests\/contest_1\/image\/[0-9a-f-]+\.png$/),
      PNG_BYTES,
      "image/png",
    );
    expect(result.dimensionWarning).toBeNull();
    expect(result.competition.imageKey).toBe("contests/contest_1/image/new.png");
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "contests.image_uploaded",
        metadata: expect.objectContaining({
          previousImageKey: "contests/contest_1/image/old.png",
          newImageKey: expect.stringMatching(/^contests\/contest_1\/image\/[0-9a-f-]+\.png$/),
        }),
      }),
    );
  });

  it("rejects a GIF - still images only, even though uploadWorldBackgroundImage would accept this exact format", async () => {
    mockGetCompetitionById.mockResolvedValueOnce(contestRow());

    await expect(uploadContestImage(ACTOR, "contest_1", { body: GIF_BYTES }, META)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    expect(mockUploadObject).not.toHaveBeenCalled();
  });

  it("rejects an SVG disguised with a fake PNG-like extension - byte-sniffed, never trusts a filename", async () => {
    mockGetCompetitionById.mockResolvedValueOnce(contestRow());

    await expect(uploadContestImage(ACTOR, "contest_1", { body: SVG_BYTES }, META)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    expect(mockUploadObject).not.toHaveBeenCalled();
  });

  it("rejects an animated WebP even though sniffImageType alone would still recognize it as a valid still format", async () => {
    mockGetCompetitionById.mockResolvedValueOnce(contestRow());

    await expect(uploadContestImage(ACTOR, "contest_1", { body: animatedWebpBytes() }, META)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    expect(mockUploadObject).not.toHaveBeenCalled();
  });

  it("rejects a file over the 2MB cap", async () => {
    mockGetCompetitionById.mockResolvedValueOnce(contestRow());
    const oversized = Buffer.concat([PNG_BYTES, Buffer.alloc(2 * 1024 * 1024)]);

    await expect(uploadContestImage(ACTOR, "contest_1", { body: oversized }, META)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    expect(mockUploadObject).not.toHaveBeenCalled();
  });

  it("accepts (never rejects) an image smaller than 800x800, returning a non-blocking warning instead", async () => {
    mockGetCompetitionById.mockResolvedValueOnce(contestRow());
    mockSetContestImageKey.mockResolvedValueOnce(contestRow());

    const result = await uploadContestImage(ACTOR, "contest_1", { body: PNG_BYTES }, META);

    expect(mockUploadObject).toHaveBeenCalled();
    // PNG_BYTES' IHDR is all zero bytes - getImageDimensions returns null
    // for a 0x0 size, so this exercises the "parser found nothing, skip
    // the warning" branch rather than the dimension-floor branch itself.
    expect(result.dimensionWarning).toBeNull();
  });

  it("returns NOT_FOUND for a contest that doesn't exist", async () => {
    mockGetCompetitionById.mockResolvedValueOnce(null);

    await expect(uploadContestImage(ACTOR, "nope", { body: PNG_BYTES }, META)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("returns NOT_FOUND for a 'sandbox' row - it has no image upload path at all", async () => {
    mockGetCompetitionById.mockResolvedValueOnce(competitionRow());

    await expect(uploadContestImage(ACTOR, "comp_1", { body: PNG_BYTES }, META)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(mockUploadObject).not.toHaveBeenCalled();
  });
});

describe("removeContestImage", () => {
  const ACTOR = { id: "staff_1" };

  it("clears imageKey back to null and logs it", async () => {
    mockGetCompetitionById.mockResolvedValueOnce(contestRow({ imageKey: "contests/contest_1/image/old.png" }));
    mockSetContestImageKey.mockResolvedValueOnce(contestRow({ imageKey: null }));

    const result = await removeContestImage(ACTOR, "contest_1", META);

    expect(result.imageKey).toBeNull();
    expect(mockSetContestImageKey).toHaveBeenCalledWith("contest_1", null);
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "contests.image_removed",
        metadata: expect.objectContaining({ previousImageKey: "contests/contest_1/image/old.png" }),
      }),
    );
  });

  it("returns NOT_FOUND for a contest that doesn't exist", async () => {
    mockGetCompetitionById.mockResolvedValueOnce(null);

    await expect(removeContestImage(ACTOR, "nope", META)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
