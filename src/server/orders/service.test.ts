import { beforeEach, describe, expect, it, vi } from "vitest";

// placeOrder's captureEvent call (docs/ARCHITECTURE.md D69) would otherwise
// pull in the real @/lib/analytics -> @/lib/env unmocked here.
vi.mock("@/lib/analytics", () => ({ captureEvent: vi.fn() }));

const mockGetInstrumentBySymbol = vi.fn();
const mockGetInstrumentById = vi.fn();
vi.mock("@/server/trading/repo", () => ({
  getInstrumentBySymbol: (symbol: unknown) => mockGetInstrumentBySymbol(symbol),
  getInstrumentById: (id: unknown) => mockGetInstrumentById(id),
}));

const mockIsTradingUnlocked = vi.fn();
vi.mock("@/server/worlds/service", () => ({
  isTradingUnlocked: (userId: unknown) => mockIsTradingUnlocked(userId),
}));

const mockPlaceOrderTx = vi.fn();
const mockListOrdersForUserPage = vi.fn();
const mockCancelOrderTx = vi.fn();
vi.mock("./repo", () => ({
  placeOrderTx: (
    userId: unknown,
    instrument: unknown,
    input: unknown,
    idempotencyKey: unknown,
  ) => mockPlaceOrderTx(userId, instrument, input, idempotencyKey),
  listOrdersForUserPage: (userId: unknown, opts: unknown) => mockListOrdersForUserPage(userId, opts),
  cancelOrderTx: (userId: unknown, orderId: unknown) => mockCancelOrderTx(userId, orderId),
}));

// stock-catalog: placeOrder's pre-placeOrderTx on-demand price backfill -
// tested on its own in ensure-fresh-price.test.ts, mocked here as a no-op
// so this file stays about placeOrder's own status-to-AppError mapping.
const mockEnsureFreshRelayPrice = vi.fn();
vi.mock("./ensure-fresh-price", () => ({
  ensureFreshRelayPrice: (symbol: unknown, exchange: unknown, now: unknown) =>
    mockEnsureFreshRelayPrice(symbol, exchange, now),
}));

const mockLogActivity = vi.fn();
vi.mock("@/lib/activity-log", () => ({
  logActivity: (input: unknown) => mockLogActivity(input),
}));

const mockCheckRateLimit = vi.fn();
vi.mock("@/lib/redis", () => ({
  checkRateLimit: (id: unknown, config: unknown, failOpen: unknown) => mockCheckRateLimit(id, config, failOpen),
  TRADE_ORDER_RATE_LIMIT: { requests: 20, window: "60 s", prefix: "ratelimit:trade-order" },
}));

// badge-conditions: placeOrder's post-fill evaluateBadgesForUser call -
// mocked here so this file stays about placeOrder's own status-to-AppError
// mapping, and so the real @/server/badges/service's own @/lib/inngest
// import (publishBadge's backfill event, unrelated to order placement)
// doesn't pull in the real @/lib/env unmocked here.
const mockEvaluateBadgesForUser = vi.fn();
vi.mock("@/server/badges/service", () => ({
  ORDER_FILL_METRICS: ["trades_filled"],
  evaluateBadgesForUser: (user: unknown, meta: unknown, opts: unknown) => mockEvaluateBadgesForUser(user, meta, opts),
}));

const mockEvaluateHomePopupsForUser = vi.fn();
const mockSyncBadgeEarnedPopupsForUser = vi.fn();
vi.mock("@/server/home-popups/service", () => ({
  ORDER_FILL_HOME_POPUP_METRICS: ["trades_filled", "booked_profit_total", "booked_profit_one_sale"],
  evaluateHomePopupsForUser: (user: unknown, opts: unknown) => mockEvaluateHomePopupsForUser(user, opts),
  syncBadgeEarnedPopupsForUser: (userId: unknown, badges: unknown) => mockSyncBadgeEarnedPopupsForUser(userId, badges),
}));

const { placeOrder, listMyOrders, cancelMyOrder } = await import("./service");

const USER = { id: "user_1" };
const META = { ip: "1.2.3.4", userAgent: "test-agent" };
const INSTRUMENT = { id: "inst_1", symbol: "RELIANCE", exchange: "NSE", active: true, halted: false };
const INPUT = { symbol: "RELIANCE", side: "buy" as const, type: "market" as const, qty: 1 };

function orderRow(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "order_1",
    side: "buy",
    type: "market",
    qty: 1,
    limitPricePaise: null,
    status: "filled",
    fillPricePaise: 10000,
    createdAt: new Date("2026-09-21T05:00:00.000Z"),
    filledAt: new Date("2026-09-21T05:00:00.000Z"),
    cancelledAt: null,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockGetInstrumentBySymbol.mockResolvedValue(INSTRUMENT);
  mockIsTradingUnlocked.mockResolvedValue(true);
  mockCheckRateLimit.mockResolvedValue({ allowed: true, configured: true });
});

describe("placeOrder - rate limit", () => {
  it("fails CLOSED (RATE_LIMITED) when the rate limit can't be checked, never reaching the instrument lookup", async () => {
    mockCheckRateLimit.mockResolvedValueOnce({ allowed: false, configured: false });

    await expect(placeOrder(USER, INPUT, "key1", META)).rejects.toMatchObject({ code: "RATE_LIMITED" });
    expect(mockCheckRateLimit).toHaveBeenCalledWith(USER.id, expect.any(Object), false);
    expect(mockGetInstrumentBySymbol).not.toHaveBeenCalled();
  });

  it("rejects with RATE_LIMITED when the caller is over the limit", async () => {
    mockCheckRateLimit.mockResolvedValueOnce({ allowed: false, configured: true });

    await expect(placeOrder(USER, INPUT, "key1", META)).rejects.toMatchObject({ code: "RATE_LIMITED" });
    expect(mockPlaceOrderTx).not.toHaveBeenCalled();
  });
});

describe("placeOrder - pre-checks", () => {
  it("throws NOT_FOUND for an unknown symbol, never reaching placeOrderTx", async () => {
    mockGetInstrumentBySymbol.mockResolvedValueOnce(null);

    await expect(placeOrder(USER, INPUT, "key1", META)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(mockPlaceOrderTx).not.toHaveBeenCalled();
  });

  it("throws NOT_FOUND for an inactive instrument", async () => {
    mockGetInstrumentBySymbol.mockResolvedValueOnce({ ...INSTRUMENT, active: false });

    await expect(placeOrder(USER, INPUT, "key1", META)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("throws FORBIDDEN when trading isn't unlocked, never reaching placeOrderTx", async () => {
    mockIsTradingUnlocked.mockResolvedValueOnce(false);

    await expect(placeOrder(USER, INPUT, "key1", META)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(mockPlaceOrderTx).not.toHaveBeenCalled();
  });
});

describe("placeOrder - status-to-error mapping", () => {
  const cases: [string, string][] = [
    ["idempotency_conflict", "IDEMPOTENCY_REPLAY"],
    ["market_halted", "MARKET_HALTED"],
    ["symbol_halted", "SYMBOL_HALTED"],
    ["market_paused", "MARKET_PAUSED"],
    ["market_closed", "MARKET_CLOSED"],
    ["price_unavailable", "PRICE_UNAVAILABLE"],
    ["price_stale", "PRICE_STALE"],
  ];

  it.each(cases)("maps repo status %s to AppError code %s", async (status, code) => {
    mockPlaceOrderTx.mockResolvedValueOnce({ status });

    await expect(placeOrder(USER, INPUT, "key1", META)).rejects.toMatchObject({ code });
    expect(mockLogActivity).not.toHaveBeenCalled();
  });

  it("maps insufficient_margin with the exact shortfall in details", async () => {
    mockPlaceOrderTx.mockResolvedValueOnce({ status: "insufficient_margin", balancePaise: 5000, requiredPaise: 10000 });

    await expect(placeOrder(USER, INPUT, "key1", META)).rejects.toMatchObject({
      code: "INSUFFICIENT_MARGIN",
      details: { balancePaise: 5000, requiredPaise: 10000 },
    });
  });

  it("maps insufficient_holdings with the exact shortfall in details", async () => {
    mockPlaceOrderTx.mockResolvedValueOnce({ status: "insufficient_holdings", heldQty: 0, requestedQty: 1 });

    await expect(placeOrder(USER, INPUT, "key1", META)).rejects.toMatchObject({
      code: "INSUFFICIENT_HOLDINGS",
      details: { heldQty: 0, requestedQty: 1 },
    });
  });
});

describe("placeOrder - success paths", () => {
  it("shapes a filled order and logs order.filled", async () => {
    mockPlaceOrderTx.mockResolvedValueOnce({ status: "filled", order: orderRow() });

    const result = await placeOrder(USER, INPUT, "key1", META);

    expect(result).toMatchObject({ id: "order_1", symbol: "RELIANCE", status: "filled", replayed: false });
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({ action: "order.filled", targetId: "order_1" }),
    );
  });

  it("shapes a queued order and logs order.queued", async () => {
    mockPlaceOrderTx.mockResolvedValueOnce({
      status: "queued",
      order: orderRow({ status: "open", fillPricePaise: null, filledAt: null }),
    });

    const result = await placeOrder(USER, { ...INPUT, type: "limit", limitPricePaise: 5000 }, "key1", META);

    expect(result).toMatchObject({ status: "open", replayed: false });
    expect(mockLogActivity).toHaveBeenCalledWith(expect.objectContaining({ action: "order.queued" }));
  });

  it("shapes a replayed order and does NOT log activity again", async () => {
    mockPlaceOrderTx.mockResolvedValueOnce({ status: "replayed", order: orderRow() });

    const result = await placeOrder(USER, INPUT, "key1", META);

    expect(result).toMatchObject({ id: "order_1", replayed: true });
    expect(mockLogActivity).not.toHaveBeenCalled();
  });

  it("passes the instrument and idempotency key straight through to placeOrderTx", async () => {
    mockPlaceOrderTx.mockResolvedValueOnce({ status: "filled", order: orderRow() });

    await placeOrder(USER, INPUT, "my-key", META);

    expect(mockPlaceOrderTx).toHaveBeenCalledWith(USER.id, INSTRUMENT, INPUT, "my-key");
  });
});

describe("listMyOrders", () => {
  it("decodes the cursor and forwards status/idempotencyKey/limit to the repo, scoped to the caller's own userId", async () => {
    mockListOrdersForUserPage.mockResolvedValueOnce({
      data: [
        {
          id: "order_1",
          symbol: "RELIANCE",
          side: "buy",
          type: "market",
          qty: 1,
          limitPricePaise: null,
          status: "filled",
          fillPricePaise: 284510,
          createdAt: new Date("2026-09-21T05:00:00.000Z"),
          filledAt: new Date("2026-09-21T05:00:00.000Z"),
          cancelledAt: null,
          cancelReason: null,
        },
      ],
      nextCursor: null,
    });

    const result = await listMyOrders(USER.id, {
      status: "filled",
      idempotencyKey: "key1",
      limit: 20,
      cursor: null,
    });

    expect(mockListOrdersForUserPage).toHaveBeenCalledWith(USER.id, {
      limit: 20,
      cursor: null,
      status: "filled",
      idempotencyKey: "key1",
    });
    expect(result.data[0]).toMatchObject({ id: "order_1", createdAt: "2026-09-21T05:00:00.000Z" });
  });
});

function cancelOrderRow(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "order_1",
    instrumentId: "inst_1",
    side: "buy",
    type: "limit",
    qty: 1,
    limitPricePaise: 5000,
    status: "cancelled",
    fillPricePaise: null,
    createdAt: new Date("2026-09-21T05:00:00.000Z"),
    filledAt: null,
    cancelledAt: new Date("2026-09-21T06:00:00.000Z"),
    cancelReason: "user_requested",
    ...overrides,
  };
}

describe("cancelMyOrder", () => {
  it("not_found maps to NOT_FOUND regardless of why (missing, or another learner's order)", async () => {
    mockCancelOrderTx.mockResolvedValueOnce({ status: "not_found" });

    await expect(cancelMyOrder(USER.id, "order_1", META)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(mockLogActivity).not.toHaveBeenCalled();
  });

  it("not_cancellable (already filled/expired) maps to ORDER_NOT_CANCELLABLE with the current status", async () => {
    mockCancelOrderTx.mockResolvedValueOnce({
      status: "not_cancellable",
      order: cancelOrderRow({ status: "filled", fillPricePaise: 5000, filledAt: new Date(), cancelledAt: null, cancelReason: null }),
    });

    await expect(cancelMyOrder(USER.id, "order_1", META)).rejects.toMatchObject({
      code: "ORDER_NOT_CANCELLABLE",
      details: { status: "filled" },
    });
    expect(mockLogActivity).not.toHaveBeenCalled();
  });

  it("a fresh cancel logs activity and returns the cancelled order", async () => {
    mockCancelOrderTx.mockResolvedValueOnce({ status: "cancelled", order: cancelOrderRow() });
    mockGetInstrumentById.mockResolvedValueOnce(INSTRUMENT);

    const result = await cancelMyOrder(USER.id, "order_1", META);

    expect(result).toMatchObject({ id: "order_1", symbol: "RELIANCE", status: "cancelled", cancelReason: "user_requested" });
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({ action: "order.cancelled", actorId: USER.id, targetId: "order_1" }),
    );
  });

  it("an already-cancelled order is an idempotent success - no second activity log entry", async () => {
    mockCancelOrderTx.mockResolvedValueOnce({ status: "already_cancelled", order: cancelOrderRow() });
    mockGetInstrumentById.mockResolvedValueOnce(INSTRUMENT);

    const result = await cancelMyOrder(USER.id, "order_1", META);

    expect(result).toMatchObject({ id: "order_1", status: "cancelled" });
    expect(mockLogActivity).not.toHaveBeenCalled();
  });
});
