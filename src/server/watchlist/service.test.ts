import { beforeEach, describe, expect, it, vi } from "vitest";

const mockDbTransaction = vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn({}));
vi.mock("@/db/client", () => ({ db: { transaction: (fn: (tx: unknown) => Promise<unknown>) => mockDbTransaction(fn) } }));

const mockGetInstrumentBySymbol = vi.fn();
const mockListInstrumentsBySymbols = vi.fn();
vi.mock("@/server/trading/repo", () => ({
  getInstrumentBySymbol: (symbol: unknown) => mockGetInstrumentBySymbol(symbol),
  listInstrumentsBySymbols: (symbols: unknown) => mockListInstrumentsBySymbols(symbols),
}));

const mockEnrichInstrumentsWithQuotes = vi.fn();
vi.mock("@/server/market/service", () => ({
  enrichInstrumentsWithQuotes: (instruments: unknown) => mockEnrichInstrumentsWithQuotes(instruments),
}));

const mockListWatchlistInstrumentsForUser = vi.fn();
const mockHasBeenSeeded = vi.fn();
const mockMarkSeeded = vi.fn();
const mockInsertWatchlistItemIfAbsent = vi.fn();
const mockFindWatchlistItem = vi.fn();
const mockCountWatchlistItemsForUser = vi.fn();
const mockDeleteWatchlistItem = vi.fn();
vi.mock("./repo", () => ({
  listWatchlistInstrumentsForUser: (userId: unknown) => mockListWatchlistInstrumentsForUser(userId),
  hasBeenSeeded: (userId: unknown) => mockHasBeenSeeded(userId),
  markSeeded: (...args: unknown[]) => mockMarkSeeded(...args),
  insertWatchlistItemIfAbsent: (...args: unknown[]) => mockInsertWatchlistItemIfAbsent(...args),
  findWatchlistItem: (userId: unknown, instrumentId: unknown) => mockFindWatchlistItem(userId, instrumentId),
  countWatchlistItemsForUser: (userId: unknown) => mockCountWatchlistItemsForUser(userId),
  deleteWatchlistItem: (userId: unknown, instrumentId: unknown) => mockDeleteWatchlistItem(userId, instrumentId),
}));

const mockCheckRateLimit = vi.fn();
vi.mock("@/lib/redis", () => ({
  checkRateLimit: (id: unknown, config: unknown, failOpen: unknown) => mockCheckRateLimit(id, config, failOpen),
  WATCHLIST_WRITE_RATE_LIMIT: { requests: 20, window: "60 s", prefix: "ratelimit:watchlist-write" },
}));

const mockLogActivity = vi.fn();
vi.mock("@/lib/activity-log", () => ({
  logActivity: (input: unknown) => mockLogActivity(input),
}));

const { addToWatchlist, getMyWatchlist, removeFromWatchlist } = await import("./service");
const { DEFAULT_WATCHLIST_SYMBOLS, MAX_WATCHLIST_ITEMS } = await import("./schemas");

const USER_ID = "user_1";
const META = { ip: "1.2.3.4", userAgent: "test-agent" };

function instrumentRow(overrides: Partial<Record<string, unknown>> = {}) {
  return { id: "inst_1", symbol: "RELIANCE", exchange: "NSE", active: true, ...overrides };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockCheckRateLimit.mockResolvedValue({ allowed: true, configured: true });
  mockEnrichInstrumentsWithQuotes.mockImplementation(async (instruments: { symbol: string }[]) =>
    instruments.map((i) => ({ ...i, quote: null, sparkline: [] })),
  );
});

describe("getMyWatchlist", () => {
  it("returns the user's current items without seeding when the list already has items", async () => {
    mockListWatchlistInstrumentsForUser.mockResolvedValue([instrumentRow()]);

    const result = await getMyWatchlist(USER_ID);

    expect(result.data).toHaveLength(1);
    expect(mockHasBeenSeeded).not.toHaveBeenCalled();
    expect(mockDbTransaction).not.toHaveBeenCalled();
  });

  it("seeds the 10 defaults on an empty, never-seeded list, inside a transaction", async () => {
    mockListWatchlistInstrumentsForUser
      .mockResolvedValueOnce([]) // before seeding
      .mockResolvedValueOnce(DEFAULT_WATCHLIST_SYMBOLS.map((s) => instrumentRow({ symbol: s, id: s }))); // after
    mockHasBeenSeeded.mockResolvedValue(false);
    mockListInstrumentsBySymbols.mockResolvedValue(DEFAULT_WATCHLIST_SYMBOLS.map((s) => instrumentRow({ symbol: s, id: s })));

    const result = await getMyWatchlist(USER_ID);

    expect(mockDbTransaction).toHaveBeenCalledTimes(1);
    expect(mockInsertWatchlistItemIfAbsent).toHaveBeenCalledTimes(DEFAULT_WATCHLIST_SYMBOLS.length);
    expect(mockMarkSeeded).toHaveBeenCalledWith(USER_ID, expect.anything());
    expect(result.data).toHaveLength(DEFAULT_WATCHLIST_SYMBOLS.length);
  });

  it("never re-seeds an empty list that has already been seeded before (the user removed everything)", async () => {
    mockListWatchlistInstrumentsForUser.mockResolvedValue([]);
    mockHasBeenSeeded.mockResolvedValue(true);

    const result = await getMyWatchlist(USER_ID);

    expect(mockDbTransaction).not.toHaveBeenCalled();
    expect(mockInsertWatchlistItemIfAbsent).not.toHaveBeenCalled();
    expect(result.data).toEqual([]);
  });

  it("skips a default symbol that no longer exists or is inactive, without throwing", async () => {
    mockListWatchlistInstrumentsForUser.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    mockHasBeenSeeded.mockResolvedValue(false);
    mockListInstrumentsBySymbols.mockResolvedValue([
      instrumentRow({ symbol: DEFAULT_WATCHLIST_SYMBOLS[0], id: "a" }),
      instrumentRow({ symbol: DEFAULT_WATCHLIST_SYMBOLS[1], id: "b", active: false }),
      // the rest are simply missing from the returned rows
    ]);

    await getMyWatchlist(USER_ID);

    expect(mockInsertWatchlistItemIfAbsent).toHaveBeenCalledTimes(1);
    expect(mockInsertWatchlistItemIfAbsent).toHaveBeenCalledWith(USER_ID, "a", expect.anything());
  });

  it("includes the trading disclaimer", async () => {
    mockListWatchlistInstrumentsForUser.mockResolvedValue([]);
    mockHasBeenSeeded.mockResolvedValue(true);

    const result = await getMyWatchlist(USER_ID);

    expect(typeof result.disclaimer).toBe("string");
    expect(result.disclaimerLocalized).toMatchObject({ en: expect.any(String) });
  });
});

describe("addToWatchlist", () => {
  beforeEach(() => {
    mockGetInstrumentBySymbol.mockResolvedValue(instrumentRow());
    mockFindWatchlistItem.mockResolvedValue(null);
    mockCountWatchlistItemsForUser.mockResolvedValue(0);
    mockInsertWatchlistItemIfAbsent.mockResolvedValue({ id: "wi_1" });
    mockListWatchlistInstrumentsForUser.mockResolvedValue([instrumentRow()]);
  });

  it("adds a new symbol, logs the activity, and returns alreadyPresent: false", async () => {
    const result = await addToWatchlist(USER_ID, "RELIANCE", META);

    expect(mockInsertWatchlistItemIfAbsent).toHaveBeenCalledWith(USER_ID, "inst_1");
    expect(result.alreadyPresent).toBe(false);
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({ actorType: "user", actorId: USER_ID, action: "watchlist.item_added" }),
    );
  });

  it("is idempotent - adding an already-present symbol is a no-op success, never a duplicate", async () => {
    mockFindWatchlistItem.mockResolvedValue({ id: "wi_existing" });

    const result = await addToWatchlist(USER_ID, "RELIANCE", META);

    expect(mockInsertWatchlistItemIfAbsent).not.toHaveBeenCalled();
    expect(mockCountWatchlistItemsForUser).not.toHaveBeenCalled();
    expect(result.alreadyPresent).toBe(true);
    expect(mockLogActivity).not.toHaveBeenCalled();
  });

  it("throws NOT_FOUND for a symbol with no active instrument", async () => {
    mockGetInstrumentBySymbol.mockResolvedValue(null);

    await expect(addToWatchlist(USER_ID, "NOPE", META)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(mockFindWatchlistItem).not.toHaveBeenCalled();
  });

  it("throws NOT_FOUND for an inactive instrument", async () => {
    mockGetInstrumentBySymbol.mockResolvedValue(instrumentRow({ active: false }));

    await expect(addToWatchlist(USER_ID, "RELIANCE", META)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it(`throws WATCHLIST_LIMIT_REACHED at exactly ${MAX_WATCHLIST_ITEMS} existing items, for a genuinely new symbol`, async () => {
    mockCountWatchlistItemsForUser.mockResolvedValue(MAX_WATCHLIST_ITEMS);

    await expect(addToWatchlist(USER_ID, "RELIANCE", META)).rejects.toMatchObject({ code: "WATCHLIST_LIMIT_REACHED" });
    expect(mockInsertWatchlistItemIfAbsent).not.toHaveBeenCalled();
  });

  it("never checks the cap for an already-present symbol, even if the user is already at the cap", async () => {
    mockFindWatchlistItem.mockResolvedValue({ id: "wi_existing" });
    mockCountWatchlistItemsForUser.mockResolvedValue(MAX_WATCHLIST_ITEMS);

    const result = await addToWatchlist(USER_ID, "RELIANCE", META);

    expect(result.alreadyPresent).toBe(true);
  });

  it("treats a race (insert returns null because a concurrent request added it first) as alreadyPresent, not an error", async () => {
    mockInsertWatchlistItemIfAbsent.mockResolvedValue(null);

    const result = await addToWatchlist(USER_ID, "RELIANCE", META);

    expect(result.alreadyPresent).toBe(true);
    expect(mockLogActivity).not.toHaveBeenCalled();
  });

  it("throws RATE_LIMITED and does nothing else when the rate limit is exceeded", async () => {
    mockCheckRateLimit.mockResolvedValue({ allowed: false, configured: true });

    await expect(addToWatchlist(USER_ID, "RELIANCE", META)).rejects.toMatchObject({ code: "RATE_LIMITED" });
    expect(mockGetInstrumentBySymbol).not.toHaveBeenCalled();
  });
});

describe("removeFromWatchlist", () => {
  beforeEach(() => {
    mockGetInstrumentBySymbol.mockResolvedValue(instrumentRow());
    mockFindWatchlistItem.mockResolvedValue({ id: "wi_1" });
    mockListWatchlistInstrumentsForUser.mockResolvedValue([]);
  });

  it("deletes an existing item and logs the activity", async () => {
    await removeFromWatchlist(USER_ID, "RELIANCE", META);

    expect(mockDeleteWatchlistItem).toHaveBeenCalledWith(USER_ID, "inst_1");
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({ actorType: "user", actorId: USER_ID, action: "watchlist.item_removed" }),
    );
  });

  it("is idempotent - removing an item that isn't in the list succeeds with no log entry", async () => {
    mockFindWatchlistItem.mockResolvedValue(null);

    const result = await removeFromWatchlist(USER_ID, "RELIANCE", META);

    expect(mockDeleteWatchlistItem).toHaveBeenCalledWith(USER_ID, "inst_1");
    expect(mockLogActivity).not.toHaveBeenCalled();
    expect(result.items).toEqual([]);
  });

  it("is idempotent for a symbol that was never a real instrument at all - never a 404", async () => {
    mockGetInstrumentBySymbol.mockResolvedValue(null);

    const result = await removeFromWatchlist(USER_ID, "NOPE", META);

    expect(mockDeleteWatchlistItem).not.toHaveBeenCalled();
    expect(result.items).toEqual([]);
  });

  it("throws RATE_LIMITED and does nothing else when the rate limit is exceeded", async () => {
    mockCheckRateLimit.mockResolvedValue({ allowed: false, configured: true });

    await expect(removeFromWatchlist(USER_ID, "RELIANCE", META)).rejects.toMatchObject({ code: "RATE_LIMITED" });
    expect(mockGetInstrumentBySymbol).not.toHaveBeenCalled();
  });
});
