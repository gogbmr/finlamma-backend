import { randomUUID } from "node:crypto";
import { db } from "@/db/client";
import type { LocalizedText } from "@/db/schema/_helpers";
import { AppError } from "@/lib/errors";
import { logActivity } from "@/lib/activity-log";
import { decodeCursor, logInternalError, type requestMeta } from "@/lib/http";
import { DB_CONCURRENCY_LIMIT, runWithConcurrencyLimit } from "@/lib/concurrency-limit";
import { checkRateLimit, getOrSetJsonCache, TRADE_ORDER_RATE_LIMIT } from "@/lib/redis";
import { getSettingNumber, setSettingJson } from "@/lib/settings";
import { istDateStartUtc, istDateString } from "@/lib/ist-date";
import { isRealProductionDeployment } from "@/lib/email";
import {
  getImageDimensions,
  imageContentType,
  imageExtension,
  isAnimatedImage,
  MAX_IMAGE_BYTES,
  sniffImageType,
} from "@/lib/image";
import { resolveAvatarUrlsForUserIds } from "@/server/avatars/service";
import { getHandlesForUserIds } from "@/server/peer-handles/service";
import { insertVmoneyLedgerEntryIfNew, insertXpEventIfNew } from "@/server/economy/repo";
import { VM_TO_LEDGER_PAISE } from "@/server/economy/schemas";
import { getVmIssuanceMultiplier } from "@/server/economy/service";
import { getBadgeById, insertUserBadgeIfAbsent } from "@/server/badges/repo";
import { normalizeBadgeCriteria } from "@/server/badges/schemas";
import { CONTEST_SETTLEMENT_METRICS, evaluateBadgesForUser } from "@/server/badges/service";
import {
  CONTEST_JOIN_HOME_POPUP_METRICS,
  CONTEST_SETTLEMENT_HOME_POPUP_METRICS,
  evaluateHomePopupsForUser,
  syncBadgeEarnedPopupsForUser,
} from "@/server/home-popups/service";
import { getSignedDownloadUrl, uploadObject } from "@/lib/s3";
import { ARENA_TOP_N } from "@/server/arena/constants";
import { getCachedQuote } from "@/server/market/cache";
import { getMarketServiceClosingPrice } from "@/server/market/market-service-client";
import { getMarketDataProvider, getMarketDataProviderKind } from "@/server/market/provider";
import type { Candle } from "@/server/market/types";
import { getInstrumentById, listMarketHolidays } from "@/server/trading/repo";
import { getRelayPrice } from "@/server/trading/relay-price";
import { isTradingUnlocked } from "@/server/worlds/service";
import {
  countEntriesForCompetition,
  countTradesForEntries,
  countTradesForEntry,
  getCompetitionById,
  getContestLeaderboardSnapshot,
  getCurrentCompetition,
  getEntry,
  getPrizeForUser,
  getPublishedContestById,
  insertCompetitionPrizeIfNew,
  insertContestEntryIfNew,
  getLatestContestSettlementSkipReason,
  insertContestLeaderboardSnapshotIfNew,
  insertDraftCompetition,
  insertEntryIfNew,
  listCompetitionsForAdmin,
  listCompetitionTradesForEntryPage,
  listEntriesForCompetition,
  listJoinedContestsForUserPage,
  listPublishedCompetitionsPastWindowEnd,
  listPublishedContests,
  listPublishedContestsPastWindowEnd,
  listQualifyingOrdersForEntry,
  listTradesForEntries,
  lockCompetitionForSettlement,
  markCompetitionSettled,
  markContestSettledWithClosingPrice,
  placeCompetitionTradeTx,
  publishCompetitionRow,
  setContestImageKey,
  updateCompetitionNameAndRules,
  updateDraftCompetition,
  updatePublishedCompetitionBeforeStart,
  type CompetitionDraftInput,
  type CompetitionEntryRow,
  type CompetitionRow,
  type CompetitionTradeListCursor,
  type CompetitionTradeRow,
  type ContestLeaderboardSnapshotRanking,
  type JoinedContestCursor,
  type QualifyingOrderRow,
} from "./repo";

type RequestMeta = ReturnType<typeof requestMeta>;

// Settlement is system-triggered (an Inngest sweep), never a real request -
// same convention src/server/users/service.ts's reconcileAccountDeletion
// calls already use.
const SYSTEM_META = { ip: null, userAgent: null };

// --- Settings (docs/ARCHITECTURE.md D58/D59) ---

export const COMPETITION_MIN_QUALIFYING_TRADES_KEY = "competition_min_qualifying_trades";
export const DEFAULT_COMPETITION_MIN_QUALIFYING_TRADES = 5;
export const COMPETITION_MAX_TRADES_KEY = "competition_max_trades";
export const DEFAULT_COMPETITION_MAX_TRADES = 10;
export const COMPETITION_ENTRY_WINDOW_PCT_KEY = "competition_entry_window_pct";
export const DEFAULT_COMPETITION_ENTRY_WINDOW_PCT = 50;

export async function getCompetitionSettingsForAdmin() {
  const [minQualifyingTrades, maxTrades, entryWindowPct] = await Promise.all([
    getSettingNumber(COMPETITION_MIN_QUALIFYING_TRADES_KEY, DEFAULT_COMPETITION_MIN_QUALIFYING_TRADES),
    getSettingNumber(COMPETITION_MAX_TRADES_KEY, DEFAULT_COMPETITION_MAX_TRADES),
    getSettingNumber(COMPETITION_ENTRY_WINDOW_PCT_KEY, DEFAULT_COMPETITION_ENTRY_WINDOW_PCT),
  ]);
  return { minQualifyingTrades, maxTrades, entryWindowPct };
}

export async function updateCompetitionSettingsForAdmin(
  actor: { id: string },
  input: { minQualifyingTrades: number; maxTrades: number; entryWindowPct: number },
  meta: RequestMeta,
) {
  const previous = await getCompetitionSettingsForAdmin();
  await Promise.all([
    setSettingJson(
      COMPETITION_MIN_QUALIFYING_TRADES_KEY,
      input.minQualifyingTrades,
      "Competition: minimum trades to qualify for ranking/prizes (D59)",
    ),
    setSettingJson(COMPETITION_MAX_TRADES_KEY, input.maxTrades, "Competition: maximum trades allowed per entry"),
    setSettingJson(
      COMPETITION_ENTRY_WINDOW_PCT_KEY,
      input.entryWindowPct,
      "Competition: entries only accepted within the first N% of the window (D59)",
    ),
  ]);
  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "competitions.settings_updated",
    targetType: "settings_kv",
    targetId: "competition_settings",
    metadata: { previous, next: input },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return input;
}

// --- Ranking (shared by live views and settlement) ---

export type RankedEntry = {
  userId: string;
  entryId: string;
  rank: number;
  endingValuePaise: number;
  roiPctBasisPoints: number;
};

// Pure - the SAME formula for a live "You" card, a live leaderboard, and a
// final settlement, just fed a different `currentPricePaise` (a live relay
// tick vs. the last known price at settlement). ROI is computed against the
// FULL starting capital, never the cost basis of whatever was actually
// deployed (docs/ARCHITECTURE.md D59's anti-gaming note) - a learner who
// buys one cheap share with a sliver of their capital and it doubles only
// moves the needle by a tiny fraction, since the rest of the capital sat in
// cash earning exactly 0%. Sorted by endingValuePaise descending, which is
// equivalent to sorting by ROI% since every entry shares the same starting
// capital.
export function rankEntriesByRoi(
  entries: { userId: string; id: string; cashPaise: number; qtyHeld: number }[],
  currentPricePaise: number,
  virtualCapitalPaise: number,
): RankedEntry[] {
  return entries
    .map((e) => {
      const endingValuePaise = e.cashPaise + e.qtyHeld * currentPricePaise;
      const roiPctBasisPoints = Math.round(((endingValuePaise - virtualCapitalPaise) / virtualCapitalPaise) * 10000);
      return { userId: e.userId, entryId: e.id, endingValuePaise, roiPctBasisPoints };
    })
    .sort((a, b) => b.endingValuePaise - a.endingValuePaise)
    .map((e, i) => ({ ...e, rank: i + 1 }));
}

// arena-update Phase 1 item 1: the documented "row expansion" gap on GET
// /arena/competitions/current/leaderboard. Pure and exported for direct
// testing, same reasoning as rankEntriesByRoi above - fed a plain trade
// list, no DB/Redis.
//
// Deliberately FIFO, not the weighted-average cost basis
// competition_entries.avgPricePaise/competition_trades.realizedPnlPaise
// actually use (D43-style) - this is a separate, display-only computation
// for "best trade / win rate / avg hold time", which only make sense
// against a specific matched buy lot (a weighted average has no single
// "this is the trade that was held N hours" to point at). It never writes
// anywhere or feeds ROI/ranking/settlement - those keep using the real
// weighted-average fields untouched. maxTrades is admin-tunable but small
// (default 10) by design (COMPETITION_MAX_TRADES_KEY), so replaying every
// trade for one entry in memory is cheap.
export type EntryTradeStats = {
  tradesCount: number;
  avgBuyPricePaise: number | null;
  bestTradePct: number | null;
  winRatePct: number | null;
  avgHoldHours: number | null;
};

const NO_TRADE_STATS: EntryTradeStats = {
  tradesCount: 0,
  avgBuyPricePaise: null,
  bestTradePct: null,
  winRatePct: null,
  avgHoldHours: null,
};

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function computeTradeStatsForEntry(
  trades: Pick<CompetitionTradeRow, "side" | "qty" | "fillPricePaise" | "filledAt">[],
): EntryTradeStats {
  if (trades.length === 0) return NO_TRADE_STATS;
  const sorted = [...trades].sort((a, b) => a.filledAt.getTime() - b.filledAt.getTime());

  // A FIFO queue of still-open buy lots, oldest first - each sell below
  // consumes from the front, same matching order a real FIFO cost-basis
  // system uses (unlike this entry's actual weighted-average accounting).
  const openLots: { qty: number; pricePaise: number; filledAt: Date }[] = [];
  let totalBuyQty = 0;
  let totalBuyCostPaise = 0;
  let sellCount = 0;
  let winCount = 0;
  let bestPct: number | null = null;
  let holdHoursWeightedSum = 0;
  let holdQtyMatched = 0;

  for (const t of sorted) {
    if (t.side === "buy") {
      openLots.push({ qty: t.qty, pricePaise: t.fillPricePaise, filledAt: t.filledAt });
      totalBuyQty += t.qty;
      totalBuyCostPaise += t.qty * t.fillPricePaise;
      continue;
    }

    // Sell: match FIFO against open lots. `remaining` should reach 0 for any
    // well-formed entry (a sell can never exceed held qty, enforced at
    // placeCompetitionTradeTx) - a nonzero remainder here would only mean
    // this specific sell had no earlier buy to match, which simply isn't
    // counted as a "trade" for best%/win-rate purposes below.
    let remaining = t.qty;
    let matchedCostPaise = 0;
    let matchedQty = 0;
    while (remaining > 0 && openLots.length > 0) {
      const lot = openLots[0]!;
      const take = Math.min(remaining, lot.qty);
      matchedCostPaise += take * lot.pricePaise;
      matchedQty += take;
      const holdHours = (t.filledAt.getTime() - lot.filledAt.getTime()) / (60 * 60 * 1000);
      holdHoursWeightedSum += take * holdHours;
      holdQtyMatched += take;
      lot.qty -= take;
      remaining -= take;
      if (lot.qty === 0) openLots.shift();
    }

    if (matchedQty > 0 && matchedCostPaise > 0) {
      sellCount++;
      const pct = ((t.fillPricePaise * matchedQty - matchedCostPaise) / matchedCostPaise) * 100;
      if (pct > 0) winCount++;
      if (bestPct === null || pct > bestPct) bestPct = pct;
    }
  }

  return {
    tradesCount: sorted.length,
    avgBuyPricePaise: totalBuyQty > 0 ? Math.round(totalBuyCostPaise / totalBuyQty) : null,
    bestTradePct: bestPct !== null ? round2(bestPct) : null,
    winRatePct: sellCount > 0 ? round2((winCount / sellCount) * 100) : null,
    avgHoldHours: holdQtyMatched > 0 ? round2(holdHoursWeightedSum / holdQtyMatched) : null,
  };
}

// --- Learner-facing views ---

export type CompetitionInstrumentSummary = { symbol: string; exchange: string; name: string };

export type CurrentCompetitionView = {
  id: string;
  name: { en: string; hi: string; hx: string };
  instrumentId: string;
  instrument: CompetitionInstrumentSummary;
  virtualCapitalPaise: number;
  windowStart: string;
  windowEnd: string;
  daysLeft: number;
  prizes: CompetitionRow["prizes"];
  // arena-update Phase 1 item 2: sum of each prize band's vmAmount x band
  // size (rankTo - rankFrom + 1) - e.g. the seeded bands {1:5000, 2-3:2000,
  // 4-10:500} sum to 5000 + 2*2000 + 7*500 = 12500. Virtual V Money ONLY,
  // before the global vm_issuance_multiplier (same "nominal, pre-multiplier"
  // convention the Arena league settings preview already uses) - never a
  // real-currency figure, since prizes here are vmAmount, not rupees.
  prizePoolVm: number;
  rules: { en: string; hi: string; hx: string };
  playersCount: number;
  maxTrades: number;
  minQualifyingTrades: number;
  entryClosesAt: string;
  // arena-update Phase 1 item 8: lets the app compute a drift-free
  // days:hours:minutes:seconds countdown against `windowEnd` using its own
  // clock's offset from this timestamp, rather than trusting the device
  // clock outright.
  serverNow: string;
};

// AR-14's hero card, minus live LTP/%-change - the app already has a
// dedicated instrument-quote endpoint (GET /trade/instruments/{symbol}) for
// that, so this doesn't duplicate a live market-data fetch just for display;
// `instrument.symbol` is what the app passes to that endpoint. maxTrades/
// minQualifyingTrades/entryClosesAt read the exact same settings_kv keys (and
// the same entryWindowDeadline formula) that placeCompetitionTrade,
// settleOneCompetition and enterCurrentCompetition actually enforce below -
// single source of truth, not a second copy of the limits that could drift.
export async function getCurrentCompetitionView(now: Date = new Date()): Promise<CurrentCompetitionView | null> {
  const competition = await getCurrentCompetition(now);
  if (!competition) return null;

  const [entries, instrument, maxTrades, minQualifyingTrades, entryWindowPct] = await runWithConcurrencyLimit(
    [
      () => listEntriesForCompetition(competition.id),
      () => getInstrumentById(competition.instrumentId),
      () => getSettingNumber(COMPETITION_MAX_TRADES_KEY, DEFAULT_COMPETITION_MAX_TRADES),
      () => getSettingNumber(COMPETITION_MIN_QUALIFYING_TRADES_KEY, DEFAULT_COMPETITION_MIN_QUALIFYING_TRADES),
      () => getSettingNumber(COMPETITION_ENTRY_WINDOW_PCT_KEY, DEFAULT_COMPETITION_ENTRY_WINDOW_PCT),
    ],
    DB_CONCURRENCY_LIMIT,
  );
  if (!instrument) throw new AppError("NOT_FOUND", "Competition instrument not found");

  return {
    id: competition.id,
    name: competition.name,
    instrumentId: competition.instrumentId,
    instrument: { symbol: instrument.symbol, exchange: instrument.exchange, name: instrument.name },
    virtualCapitalPaise: competition.virtualCapitalPaise,
    windowStart: competition.windowStart.toISOString(),
    windowEnd: competition.windowEnd.toISOString(),
    daysLeft: Math.max(0, Math.ceil((competition.windowEnd.getTime() - now.getTime()) / (24 * 60 * 60 * 1000))),
    prizes: competition.prizes,
    prizePoolVm: competition.prizes.reduce((sum, band) => sum + band.vmAmount * (band.rankTo - band.rankFrom + 1), 0),
    rules: competition.rules,
    playersCount: entries.length,
    maxTrades,
    minQualifyingTrades,
    entryClosesAt: entryWindowDeadline(competition, entryWindowPct).toISOString(),
    serverNow: now.toISOString(),
  };
}

function entryWindowDeadline(competition: CompetitionRow, entryWindowPct: number): Date {
  const spanMs = competition.windowEnd.getTime() - competition.windowStart.getTime();
  return new Date(competition.windowStart.getTime() + spanMs * (entryWindowPct / 100));
}

// AR-14's entry action. Idempotent-ish rather than an error on a repeat call
// (docs/ARCHITECTURE.md D59's entry-window check only matters the FIRST
// time) - a learner who's already entered just gets their existing entry
// back, never a second one (competition_entries' own unique index is what
// actually prevents a second entry, not this check).
export async function enterCurrentCompetition(
  user: { id: string },
  meta: RequestMeta,
  now: Date = new Date(),
): Promise<CompetitionEntryRow> {
  const competition = await getCurrentCompetition(now);
  if (!competition) throw new AppError("NOT_FOUND", "No active competition right now");

  const existing = await getEntry(competition.id, user.id);
  if (existing) return existing;

  if (!(await isTradingUnlocked(user.id))) {
    throw new AppError("FORBIDDEN", "Trading is locked until you clear more worlds");
  }

  const entryWindowPct = await getSettingNumber(COMPETITION_ENTRY_WINDOW_PCT_KEY, DEFAULT_COMPETITION_ENTRY_WINDOW_PCT);
  if (now > entryWindowDeadline(competition, entryWindowPct)) {
    throw new AppError("COMPETITION_ENTRY_CLOSED", "Entry for this competition has closed");
  }

  const entry = await insertEntryIfNew(competition.id, user.id, competition.virtualCapitalPaise);
  if (!entry) {
    // Lost a create race against a concurrent request - the other request's
    // row is the real one, this is a safe re-read, not an error.
    const raced = await getEntry(competition.id, user.id);
    if (raced) return raced;
    throw new AppError("COMPETITION_ENTRY_CLOSED", "Could not enter this competition");
  }

  await logActivity({
    actorType: "user",
    actorId: user.id,
    action: "competitions.entered",
    targetType: "competitions",
    targetId: competition.id,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return entry;
}

export type CompetitionTradeInput = { side: "buy" | "sell"; qty: number };

// AR-14's order action, inside the isolated sandbox. Rate-limited the same
// way real orders are (D49's own reasoning: this "spends" a balance, even
// though it's never real VM) - failOpen: false, same as TRADE_ORDER_RATE_LIMIT's
// existing real-money usage.
export async function placeCompetitionTrade(
  user: { id: string },
  input: CompetitionTradeInput,
  idempotencyKey: string,
  meta: RequestMeta,
  now: Date = new Date(),
) {
  const { allowed } = await checkRateLimit(user.id, TRADE_ORDER_RATE_LIMIT, false);
  if (!allowed) {
    throw new AppError("RATE_LIMITED", "Too many order attempts - slow down and try again shortly");
  }

  const competition = await getCurrentCompetition(now);
  if (!competition) throw new AppError("NOT_FOUND", "No active competition right now");

  const entry = await getEntry(competition.id, user.id);
  if (!entry) throw new AppError("FORBIDDEN", "Enter the competition before trading in it");

  const instrument = await getInstrumentById(competition.instrumentId);
  if (!instrument) throw new AppError("NOT_FOUND", "Competition instrument not found");

  const maxTrades = await getSettingNumber(COMPETITION_MAX_TRADES_KEY, DEFAULT_COMPETITION_MAX_TRADES);
  const result = await placeCompetitionTradeTx(entry.id, instrument, input, idempotencyKey, maxTrades, now);

  switch (result.status) {
    case "idempotency_conflict":
      throw new AppError("IDEMPOTENCY_REPLAY", "This Idempotency-Key was already used for a different request");
    case "market_halted":
      throw new AppError("MARKET_HALTED", "Trading is halted right now");
    case "symbol_halted":
      throw new AppError("SYMBOL_HALTED", "This stock is halted right now");
    case "market_paused":
      throw new AppError("MARKET_PAUSED", "The market feed is paused right now");
    case "market_closed":
      throw new AppError("MARKET_CLOSED", "The market is closed right now");
    case "max_trades_reached":
      throw new AppError("COMPETITION_MAX_TRADES_REACHED", `You've reached the ${maxTrades}-trade limit for this competition`);
    case "price_unavailable":
      throw new AppError("PRICE_UNAVAILABLE", "No price data available right now");
    case "price_stale":
      throw new AppError("PRICE_STALE", "The price is too old right now - try again shortly");
    case "insufficient_cash":
      throw new AppError("INSUFFICIENT_MARGIN", "Not enough competition cash for this order", {
        cashPaise: result.cashPaise,
        requiredPaise: result.requiredPaise,
      });
    case "insufficient_holdings":
      throw new AppError("INSUFFICIENT_HOLDINGS", "You don't hold enough shares for this sale", {
        heldQty: result.heldQty,
        requestedQty: result.requestedQty,
      });
    case "replayed":
      return { ...result.trade, replayed: true };
    case "filled":
      await logActivity({
        actorType: "user",
        actorId: user.id,
        action: "competitions.trade_filled",
        targetType: "competition_trades",
        targetId: result.trade.id,
        metadata: { side: input.side, qty: input.qty, fillPricePaise: result.trade.fillPricePaise },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return { ...result.trade, replayed: false };
  }
}

// App asks batch, item A11 - same semantics as GET /trade/orders
// (listMyOrders): self-only by construction (the entry is resolved from
// the caller's own userId, never accepted as a param), cursor-paginated,
// idempotencyKey lets the app resolve an "outcome unknown" trade attempt.
export async function listMyCompetitionTrades(
  user: { id: string },
  opts: { idempotencyKey?: string; limit: number; cursor: string | null },
  now: Date = new Date(),
) {
  const competition = await getCurrentCompetition(now);
  if (!competition) throw new AppError("NOT_FOUND", "No active competition right now");

  const entry = await getEntry(competition.id, user.id);
  if (!entry) throw new AppError("FORBIDDEN", "Enter the competition before trading in it");

  const decodedCursor = decodeCursor<CompetitionTradeListCursor>(opts.cursor);
  const { data, nextCursor } = await listCompetitionTradesForEntryPage(entry.id, {
    limit: opts.limit,
    cursor: decodedCursor,
    idempotencyKey: opts.idempotencyKey,
  });

  return {
    data: data.map((trade) => ({
      id: trade.id,
      side: trade.side,
      qty: trade.qty,
      fillPricePaise: trade.fillPricePaise,
      realizedPnlPaise: trade.realizedPnlPaise,
      filledAt: trade.filledAt.toISOString(),
    })),
    nextCursor,
  };
}

export type MyCompetitionStatus =
  | { entered: false }
  | {
      entered: true;
      rank: number;
      poolSize: number;
      roiPctBasisPoints: number;
      tradeCount: number;
      cashPaise: number;
      qtyHeld: number;
    };

// AR-15's "You" rank card - live, computed the instant it's requested, never
// cached against a snapshot (unlike Arena's weekly-settled percentile,
// docs/ARCHITECTURE.md D55's snapshot design) since a competition is a
// single ongoing event, not a recurring weekly cycle.
export async function getMyCompetitionStatus(user: { id: string }, now: Date = new Date()): Promise<MyCompetitionStatus | null> {
  const competition = await getCurrentCompetition(now);
  if (!competition) return null;

  const entry = await getEntry(competition.id, user.id);
  if (!entry) return { entered: false };

  const instrument = await getInstrumentById(competition.instrumentId);
  const price = instrument ? await getRelayPrice(instrument.symbol, instrument.exchange) : null;
  const currentPricePaise = price?.pricePaise ?? entry.avgPricePaise; // last-known fallback if the relay has nothing right now

  const allEntries = await listEntriesForCompetition(competition.id);
  const ranked = rankEntriesByRoi(allEntries, currentPricePaise, competition.virtualCapitalPaise);
  const mine = ranked.find((r) => r.userId === user.id)!;
  const tradeCount = await countTradesForEntry(entry.id);

  return {
    entered: true,
    rank: mine.rank,
    poolSize: ranked.length,
    roiPctBasisPoints: mine.roiPctBasisPoints,
    tradeCount,
    cashPaise: entry.cashPaise,
    qtyHeld: entry.qtyHeld,
  };
}

export type CompetitionLeaderboardRow = {
  rank: number;
  userId: string;
  handle: LocalizedText | null;
  avatarUrl: string | null;
  roiPctBasisPoints: number;
  isSelf: boolean;
} & EntryTradeStats;

const COMPETITION_LEADERBOARD_LIMIT = 50;

// AR-16's ranked board - same top-N + self-outside-the-window shape Arena's
// own leaderboard already established (src/server/arena/service.ts).
// arena-update Phase 1 item 1: row expansion (best trade, win rate, avg
// hold time, trades count, avg buy price) via computeTradeStatsForEntry,
// fed only the trades belonging to the rows actually returned (top 50 +
// the caller's own row) - never every entrant's trades.
export async function getCompetitionLeaderboard(
  user: { id: string },
  now: Date = new Date(),
): Promise<{ rows: CompetitionLeaderboardRow[]; poolSize: number } | null> {
  const competition = await getCurrentCompetition(now);
  if (!competition) return null;

  const instrument = await getInstrumentById(competition.instrumentId);
  const price = instrument ? await getRelayPrice(instrument.symbol, instrument.exchange) : null;

  const allEntries = await listEntriesForCompetition(competition.id);
  if (allEntries.length === 0) return { rows: [], poolSize: 0 };

  const currentPricePaise = price?.pricePaise ?? allEntries[0]!.avgPricePaise;
  const ranked = rankEntriesByRoi(allEntries, currentPricePaise, competition.virtualCapitalPaise);
  const handles = await getHandlesForUserIds(ranked.map((r) => r.userId));
  // Same batched set as handles immediately above - never a per-row sign
  // call either.
  const avatarUrls = await resolveAvatarUrlsForUserIds(ranked.map((r) => r.userId));

  const top = ranked.slice(0, COMPETITION_LEADERBOARD_LIMIT);
  const selfInTop = top.some((r) => r.userId === user.id);
  const mine = ranked.find((r) => r.userId === user.id);

  const returned = mine && !selfInTop ? [...top, mine] : top;
  const tradesByEntryId = new Map<string, CompetitionTradeRow[]>();
  for (const t of await listTradesForEntries(returned.map((r) => r.entryId))) {
    const list = tradesByEntryId.get(t.entryId) ?? [];
    list.push(t);
    tradesByEntryId.set(t.entryId, list);
  }
  const statsFor = (entryId: string) => computeTradeStatsForEntry(tradesByEntryId.get(entryId) ?? []);

  const rows: CompetitionLeaderboardRow[] = top.map((r) => ({
    rank: r.rank,
    userId: r.userId,
    handle: handles.get(r.userId) ?? null,
    avatarUrl: avatarUrls.get(r.userId) ?? null,
    roiPctBasisPoints: r.roiPctBasisPoints,
    isSelf: r.userId === user.id,
    ...statsFor(r.entryId),
  }));

  if (mine && !selfInTop) {
    rows.push({
      rank: mine.rank,
      userId: mine.userId,
      handle: handles.get(mine.userId) ?? null,
      avatarUrl: avatarUrls.get(mine.userId) ?? null,
      roiPctBasisPoints: mine.roiPctBasisPoints,
      isSelf: true,
      ...statsFor(mine.entryId),
    });
  }

  return { rows, poolSize: ranked.length };
}

// --- Settlement ---

// Runs daily (src/inngest/functions/competition-settlement.ts): finds every
// published competition whose window ended in the past and hasn't settled
// yet, and settles each independently - one competition's failure (e.g. no
// price data available at all, or settleOneCompetition throwing outright)
// never blocks another's, and genuinely retries on the next day's sweep
// (settleOneCompetition only ever marks a competition settled once it has
// actually confirmed settlement can proceed - see its own comment). Fix
// (fix-cron-bugs): a thrown error used to propagate straight out of this
// loop, abandoning every remaining due competition for the rest of this
// run - contradicting this function's own "never blocks another" claim,
// which was only ever true for the non-throwing "no price" case. Each
// competition's settlement is now caught independently and logged with
// its own id, so one bad competition can never take the rest down with it.
export async function settleDueCompetitions(now: Date = new Date()): Promise<{ settled: number; skipped: number }> {
  const due = await listPublishedCompetitionsPastWindowEnd(now);
  let settled = 0;
  let skipped = 0;
  for (const competition of due) {
    try {
      const didSettle = await settleOneCompetition(competition.id, now);
      if (didSettle) settled++;
      else skipped++;
    } catch (err) {
      // One clear, greppable line with the competition id always present,
      // regardless of what settleOneCompetition actually threw - same
      // "construct a fresh Error with the id baked into the message"
      // idiom runAccountDeletionReconciliationSweep's own escalation log
      // already uses, for the same reason (logInternalError has no
      // separate metadata field to attach an id to).
      const message = err instanceof Error ? err.message : String(err);
      logInternalError("competitions.settlement_failed", new Error(`competitionId=${competition.id}: ${message}`));
      // settlement-logging fix: an unexpected error here (anything other
      // than the two known, always-DB-logged "no price" paths) used to be
      // visible ONLY in console/Sentry - a competition could sit unsettled
      // indefinitely with zero trace in activity_logs, making it
      // indistinguishable from "the sweep simply never ran" when diagnosing
      // after the fact. This is a plain append-only insert, never a
      // settlement decision - settledAt is untouched, so tomorrow's sweep
      // still retries exactly as before.
      await logActivity({
        actorType: "system",
        action: "competitions.settlement_failed",
        targetType: "competitions",
        targetId: competition.id,
        metadata: { error: message },
      });
      skipped++;
    }
  }
  return { settled, skipped };
}

// A hard ceiling on the one-time settlement price lookup below - see its
// own comment for why this exists. Generous relative to redis.ts's 300ms
// (that one guards a live, latency-sensitive user request; this guards a
// background daily sweep, where a slow-but-genuine response is tolerable
// and only a true hang needs to be cut off).
const SETTLEMENT_PRICE_FETCH_TIMEOUT_MS = 2_000;

function withSettlementPriceTimeout<T>(promise: PromiseLike<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`competition settlement price fetch timed out after ${SETTLEMENT_PRICE_FETCH_TIMEOUT_MS}ms`)),
      SETTLEMENT_PRICE_FETCH_TIMEOUT_MS,
    );
    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

// Locks the competition row and checks for a live relay price BEFORE ever
// marking it settled - fixing a real bug in the previous design, where
// claimCompetitionForSettlement set settledAt in the same step as the
// claim, so a missing price left the competition permanently claimed with
// nobody paid (no code path ever unset settledAt again). Now: resolve the
// price first, lock + recheck second, and only settle if a price was
// actually found - if not, no transaction is ever opened, settledAt stays
// NULL, and tomorrow's sweep (listPublishedCompetitionsPastWindowEnd)
// picks it up again, exactly like this function's comment always claimed
// it would.
async function settleOneCompetition(competitionId: string, now: Date): Promise<boolean> {
  // Resolve the instrument + price BEFORE opening any transaction.
  // getRelayPrice (trading/relay-price.ts) -> getRedisJsonValue (lib/
  // redis.ts) issues a real network request to Upstash's REST API
  // (@upstash/redis's plain fetch()-based client, lib/redis.ts:16-18) with
  // NO built-in timeout - unlike getOrSetJsonCache in that same file,
  // which already got a withTimeout() fix after a near-identical hang
  // caused a real production incident (docs/STATUS.md, 2026-11-28,
  // GET /api/v1/worlds timing out after Vercel's 300s limit). A hang here
  // must never hold open one of this app's 4 pooled Postgres connections
  // while waiting on an unrelated external service, so price resolution
  // is fully finished (or timed out) before any transaction starts.
  //
  // Reading the competition unlocked here is safe: every field but
  // settledAt is immutable once published (updateDraftCompetition's own
  // WHERE status='draft' guard, repo.ts, means nothing can edit a
  // published row's instrumentId/prizes/virtualCapitalPaise) - only
  // settledAt can change concurrently, which is exactly what gets
  // rechecked inside the lock below.
  const competition = await getCompetitionById(competitionId);
  if (!competition) return false; // shouldn't happen - the caller just listed it

  const instrument = await getInstrumentById(competition.instrumentId);
  if (!instrument) return false; // shouldn't happen - the FK guarantees it exists

  // The final valuation price (AR-18: "square-off deadline, last price used
  // after") - deliberately NOT staleness-checked the way a live trade is;
  // this is a one-time snapshot of whatever the last real tick was, not a
  // new trade being priced. If genuinely no price has ever been written for
  // this instrument (or the lookup times out), settlement simply doesn't
  // happen this run - a real operational gap that needs a person to look
  // at the relay, not something to paper over with a fabricated price -
  // and tomorrow's sweep tries again, since settledAt was never touched.
  let price: Awaited<ReturnType<typeof getRelayPrice>>;
  try {
    price = await withSettlementPriceTimeout(getRelayPrice(instrument.symbol, instrument.exchange));
  } catch {
    price = null;
  }
  if (!price) {
    // arena-update Phase 3 item 2: this used to return silently - a
    // competition could sit unsettled indefinitely with zero visibility
    // (confirmed in practice, STEP 0's Arena diagnosis). A warning, not
    // logInternalError (console.error) - this is an expected, retried-
    // tomorrow condition (the relay hasn't written a price), not a code
    // defect - same console.warn + bracketed-tag convention src/lib/redis.ts
    // already uses for its own non-fatal, expected-but-worth-knowing cases.
    const daysSinceWindowEnd = Math.floor((now.getTime() - competition.windowEnd.getTime()) / (24 * 60 * 60 * 1000));
    console.warn(
      `[competitions.settlement_no_price] competitionId=${competitionId} symbol=${instrument.symbol}:${instrument.exchange} daysSinceWindowEnd=${daysSinceWindowEnd}`,
    );
    return false;
  }

  const minQualifyingTrades = await getSettingNumber(COMPETITION_MIN_QUALIFYING_TRADES_KEY, DEFAULT_COMPETITION_MIN_QUALIFYING_TRADES);
  const multiplier = await getVmIssuanceMultiplier();

  // badge-conditions: contest_top_n_finishes needs every RANKED entrant,
  // not just the ones who got a prize band - populated inside the
  // transaction below, read only after it commits (CLAUDE.md's "runs after
  // the caller's transaction commits" rule).
  let rankedUserIds: string[] = [];

  const settled = await db.transaction(async (tx) => {
    const locked = await lockCompetitionForSettlement(tx, competitionId);
    if (!locked || locked.settledAt) return false; // already settled by a prior/concurrent run since the unlocked read above

    const claimed = await markCompetitionSettled(tx, competitionId, now);
    if (!claimed) return false; // lost a race between the lock above and here - shouldn't happen, kept as a guard

    const allEntries = await listEntriesForCompetition(competitionId, tx);
    if (allEntries.length === 0) return true; // nothing to rank, competition still counts as settled

    const tradeCounts = await countTradesForEntries(allEntries.map((e) => e.id), tx);
    // D59: an entry with fewer than the minimum qualifying trades is excluded
    // from ranking and prizes entirely - same as never having entered.
    const qualifying = allEntries.filter((e) => (tradeCounts.get(e.id) ?? 0) >= minQualifyingTrades);
    if (qualifying.length === 0) return true;

    const ranked = rankEntriesByRoi(qualifying, price.pricePaise, claimed.virtualCapitalPaise);
    rankedUserIds = ranked.map((r) => r.userId);

    for (const r of ranked) {
      const band = claimed.prizes.find((p) => r.rank >= p.rankFrom && r.rank <= p.rankTo);
      if (!band) continue; // outside every prize band - ranked, but nothing to pay

      const vmAwarded = Math.round(band.vmAmount * multiplier);

      const prize = await insertCompetitionPrizeIfNew(tx, {
        competitionId,
        userId: r.userId,
        rank: r.rank,
        endingValuePaise: r.endingValuePaise,
        roiPctBasisPoints: r.roiPctBasisPoints,
        vmAwarded,
        badgeId: band.badgeId,
      });
      if (!prize) continue; // already paid (inner idempotency gate)

      if (vmAwarded > 0) {
        await insertVmoneyLedgerEntryIfNew(tx, {
          userId: r.userId,
          amountPaise: vmAwarded * VM_TO_LEDGER_PAISE,
          sourceType: "competition_prize",
          sourceId: prize.id,
          ruleId: null,
          multiplierApplied: multiplier,
          reason: `Competition rank #${r.rank} prize`,
        });
      }
      if (band.badgeId) {
        await insertUserBadgeIfAbsent(r.userId, band.badgeId, tx);
      }
    }

    return true;
  });

  // badge-conditions: one user at a time (never a bare Promise.all, rule
  // 15), runs after the settlement transaction above has already
  // committed - a badge-evaluation failure for one entrant must never
  // affect another's, and never un-settle a competition that already
  // committed.
  for (const userId of rankedUserIds) {
    let newlyUnlockedBadges: Awaited<ReturnType<typeof evaluateBadgesForUser>> = [];
    try {
      newlyUnlockedBadges = await evaluateBadgesForUser({ id: userId }, SYSTEM_META, {
        relevantMetrics: CONTEST_SETTLEMENT_METRICS,
      });
    } catch (err) {
      logInternalError("badges.evaluate_failed", err);
    }
    try {
      await evaluateHomePopupsForUser({ id: userId }, { relevantMetrics: CONTEST_SETTLEMENT_HOME_POPUP_METRICS });
      await syncBadgeEarnedPopupsForUser(userId, newlyUnlockedBadges);
    } catch (err) {
      logInternalError("home_popups.evaluate_failed", err);
    }
  }

  return settled;
}

// --- Admin CRUD ---

export async function listCompetitionsForAdminService() {
  return listCompetitionsForAdmin();
}

// badge-conditions rule: a badge referenced by a competition's prize bands
// is only ever awarded directly by settlement calling insertUserBadgeIfAbsent
// (above) - never through that badge's own condition evaluation. A
// conditions-kind badge attached here would just never unlock through this
// path while ALSO being eligible to unlock through its own conditions,
// which is confusing at best - so every badgeId a prize band names must be
// an "external" badge, checked before the draft is written, not discovered
// later at settlement.
async function validatePrizeBadgesAreExternal(prizes: ReadonlyArray<{ badgeId: string | null }>): Promise<void> {
  const badgeIds = [...new Set(prizes.map((p) => p.badgeId).filter((id): id is string => id !== null))];
  for (const badgeId of badgeIds) {
    const badge = await getBadgeById(badgeId);
    if (!badge) throw new AppError("NOT_FOUND", `Prize badge ${badgeId} not found`);
    if (normalizeBadgeCriteria(badge.criteria).kind !== "external") {
      throw new AppError(
        "VALIDATION_FAILED",
        `Prize badge "${badge.name.en}" must be an external badge - it's awarded by this contest's settlement, not its own conditions`,
      );
    }
  }
}

export async function createCompetitionDraft(actor: { id: string }, input: CompetitionDraftInput, meta: RequestMeta) {
  await validatePrizeBadgesAreExternal(input.prizes);
  const created = await insertDraftCompetition(input);
  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "competitions.created",
    targetType: "competitions",
    targetId: created.id,
    metadata: input,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return created;
}

// arena-update Phase 2 item 11: instrument/virtual capital/window/prize
// bands are what real entries and trades already depend on (D57/D59) -
// once a published competition's window has actually started, those stay
// fixed; name and rules text (pure display copy, never money) stay
// editable forever. A still-draft row, or a published one whose window
// hasn't started yet, can still have every field edited (same as today).
//
// arena-contests Phase 2: criterion/entryWindowPct/minQualifyingTrades/
// minInvestedVm are the contest-model equivalent of "structural" - changing
// a contest's ranking rule or qualification bar after entrants have already
// joined and started trading against it would be exactly as unfair as
// moving the prize bands. A 'sandbox' row never sets these (both sides read
// as null via `?? null`), so this never flags a false change for that
// model.
function structuralFieldsChanged(current: CompetitionRow, input: CompetitionDraftInput): boolean {
  return (
    current.instrumentId !== input.instrumentId ||
    current.virtualCapitalPaise !== input.virtualCapitalPaise ||
    current.windowStart.getTime() !== input.windowStart.getTime() ||
    current.windowEnd.getTime() !== input.windowEnd.getTime() ||
    JSON.stringify(current.prizes) !== JSON.stringify(input.prizes) ||
    (current.criterion ?? null) !== (input.criterion ?? null) ||
    (current.entryWindowPct ?? null) !== (input.entryWindowPct ?? null) ||
    (current.minQualifyingTrades ?? null) !== (input.minQualifyingTrades ?? null) ||
    (current.minInvestedVm ?? null) !== (input.minInvestedVm ?? null)
  );
}

export async function updateCompetitionDraft(
  actor: { id: string },
  id: string,
  input: CompetitionDraftInput,
  meta: RequestMeta,
  now: Date = new Date(),
) {
  async function logAndReturn(updated: CompetitionRow) {
    await logActivity({
      actorType: "staff",
      actorId: actor.id,
      action: "competitions.updated",
      targetType: "competitions",
      targetId: id,
      metadata: input,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return updated;
  }

  await validatePrizeBadgesAreExternal(input.prizes);

  const draftUpdated = await updateDraftCompetition(id, input);
  if (draftUpdated) return logAndReturn(draftUpdated);

  const current = await getCompetitionById(id);
  if (!current) throw new AppError("NOT_FOUND", "Competition not found");

  if (current.status === "published" && now < current.windowStart) {
    const updated = await updatePublishedCompetitionBeforeStart(id, input, now);
    // A null here (rather than falling through) would only mean the window
    // started in the instant between the read above and this write - the
    // locked path below is still the correct fallback for that race.
    if (updated) return logAndReturn(updated);
  }

  if (structuralFieldsChanged(current, input)) {
    throw new AppError(
      "VALIDATION_FAILED",
      "This competition has started - only its name and rules text can still be edited",
    );
  }

  const updated = await updateCompetitionNameAndRules(id, { name: input.name, rules: input.rules });
  if (!updated) throw new AppError("NOT_FOUND", "Competition not found");
  return logAndReturn(updated);
}

export async function publishCompetition(actor: { id: string }, id: string, meta: RequestMeta) {
  // contest-images: a NEW 'trade_tab' contest can't publish without a card
  // image - checked only here, at the draft-to-published transition, never
  // retroactively against a contest that's already published (so an
  // existing published contest with no image keeps working exactly as
  // before). 'sandbox' rows (no card, no image concept) are untouched. Read
  // before the actual claim below so staff get a clear VALIDATION_FAILED
  // instead of the generic NOT_FOUND a stale/already-published id would
  // also produce from publishCompetitionRow.
  const existing = await getCompetitionById(id);
  if (existing && existing.status === "draft" && existing.model === "trade_tab" && !existing.imageKey) {
    throw new AppError("VALIDATION_FAILED", "Cannot publish: upload a contest image first");
  }

  const published = await publishCompetitionRow(id, actor.id);
  if (!published) throw new AppError("NOT_FOUND", "Draft competition not found (or already published)");
  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "competitions.published",
    targetType: "competitions",
    targetId: id,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return published;
}

export async function getCompetitionPrizeForUser(competitionId: string, userId: string) {
  return getPrizeForUser(competitionId, userId);
}

export async function getCompetitionByIdForAdmin(id: string) {
  return getCompetitionById(id);
}

// arena-update Phase 2, Part B: a read-only display helper for the admin
// competitions list's "unsettled since <date>" warning badge - no
// settlement button, no write path. Reused from existing data only: no new
// table, and no live Redis read (the actual "is a price available right
// now" question needs a live relay check, which an admin LIST page render
// shouldn't be doing per-row) - so "likely_no_price" is a plausible,
// non-committal label when entries exist and qualify, not a confirmed
// diagnosis the way STEP 0's one-off script could make it for a single
// competition.
export type UnsettledReason = "no_entries" | "no_qualifying_entries" | "likely_no_price";

export async function getUnsettledCompetitionReasons(competitionIds: string[]): Promise<Map<string, UnsettledReason>> {
  if (competitionIds.length === 0) return new Map();
  const minQualifyingTrades = await getSettingNumber(
    COMPETITION_MIN_QUALIFYING_TRADES_KEY,
    DEFAULT_COMPETITION_MIN_QUALIFYING_TRADES,
  );

  const result = new Map<string, UnsettledReason>();
  for (const id of competitionIds) {
    const entries = await listEntriesForCompetition(id);
    if (entries.length === 0) {
      result.set(id, "no_entries");
      continue;
    }
    const tradeCounts = await countTradesForEntries(entries.map((e) => e.id));
    const qualifying = entries.filter((e) => (tradeCounts.get(e.id) ?? 0) >= minQualifyingTrades);
    result.set(id, qualifying.length === 0 ? "no_qualifying_entries" : "likely_no_price");
  }
  return result;
}

// ============================================================================
// --- Contests ('trade_tab' model) - arena-contests Phase 1 ---
//
// Measured on the learner's OWN real Trade-tab orders (src/server/orders) -
// never an isolated sandbox. No cash/position is ever stored on the entry;
// joining is free (owner decision). Ranking is a pure FIFO replay of each
// entry's own qualifying orders (see listQualifyingOrdersForEntry, repo.ts,
// for the exact "placed after joining, filled inside the window" filter),
// computed fresh for an active/upcoming contest (cached - see
// getContestRanking below) and read from a permanent snapshot once a
// contest has actually settled (Phase 2 builds settlement itself).
// ============================================================================

// contest-images (founder decision, 2026-12-26): the app's contest-card
// image. Reuses the world-backgrounds upload pattern almost exactly (S3 key
// under a per-contest namespace, byte-sniffed format check, never trust a
// client Content-Type/filename, "never delete the previous object" policy,
// a non-blocking dimension warning rather than a hard floor) - differs in
// three ways, all owner decisions for this feature: a smaller 2MB cap
// (reuses the shared MAX_IMAGE_BYTES constant rather than a new one), still
// images ONLY (PNG/JPEG/WebP, never GIF - sniffImageType's default
// `allowGif: false` already rejects GIF/SVG; isAnimatedImage additionally
// rejects an animated WebP or APNG, which sniffImageType alone would still
// recognize as a valid still format), and a single flat permission
// (competition.edit) rather than worlds' draft/published tiering - contests
// have no "stronger" permission tier at all (no competition.delete exists),
// so every contest edit, published or not, already goes through
// competition.edit today (createContestDraftAction/updateContestDraftAction/
// publishContestAction). Uploading or removing the image never touches any
// other field (joining/ranking/settlement/prizes/XP/VM are all untouched),
// and works at any contest status - draft, published-upcoming,
// published-active or published-ended.
const CONTEST_IMAGE_MIN_WIDTH = 800;
const CONTEST_IMAGE_MIN_HEIGHT = 800;

export type UploadContestImageResult = { competition: CompetitionRow; dimensionWarning: string | null };

export async function uploadContestImage(
  actor: { id: string },
  id: string,
  file: { body: Buffer },
  meta: RequestMeta,
): Promise<UploadContestImageResult> {
  const competition = await getCompetitionById(id);
  if (!competition || competition.model !== "trade_tab") throw new AppError("NOT_FOUND", "Contest not found");

  if (file.body.byteLength > MAX_IMAGE_BYTES) {
    throw new AppError("VALIDATION_FAILED", "Image must be 2MB or smaller");
  }

  // Never trusts a client-supplied Content-Type or filename extension - see
  // src/lib/image.ts. SVG and GIF are never in sniffImageType's default
  // recognized set, so both are rejected here the same way any other
  // unrecognized format is.
  const detectedType = sniffImageType(file.body);
  if (!detectedType) {
    throw new AppError(
      "VALIDATION_FAILED",
      "Image must be a valid PNG, JPG or WebP image - GIF and SVG aren't accepted",
    );
  }
  if (isAnimatedImage(file.body, detectedType)) {
    throw new AppError("VALIDATION_FAILED", "Animated images aren't accepted - upload a still PNG, JPG or WebP");
  }

  // Best-effort only - a format this parser can't fully read just skips the
  // warning rather than blocking the upload, per "accept any size" above.
  const dimensions = getImageDimensions(file.body, detectedType);
  const dimensionWarning =
    dimensions && (dimensions.width < CONTEST_IMAGE_MIN_WIDTH || dimensions.height < CONTEST_IMAGE_MIN_HEIGHT)
      ? `This image is ${dimensions.width}x${dimensions.height} - smaller than the recommended ` +
        `${CONTEST_IMAGE_MIN_WIDTH}x${CONTEST_IMAGE_MIN_HEIGHT} and may look blurry on some phones.`
      : null;

  // A unique key per upload, not a fixed per-contest path - same
  // revertable-without-deleting-the-previous-object reasoning as
  // uploadWorldBackgroundImage.
  const imageKey = `contests/${id}/image/${randomUUID()}.${imageExtension(detectedType)}`;
  await uploadObject(imageKey, file.body, imageContentType(detectedType));
  const updated = await setContestImageKey(id, imageKey);
  if (!updated) throw new AppError("NOT_FOUND", "Contest not found");

  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "contests.image_uploaded",
    targetType: "competitions",
    targetId: id,
    metadata: {
      name: competition.name.en,
      previousImageKey: competition.imageKey,
      newImageKey: imageKey,
      dimensions,
    },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return { competition: updated, dimensionWarning };
}

// Clears imageKey back to null - same "never delete the S3 object" policy
// as the upload above (a revertible no-op in storage terms, cheap to leave
// orphaned). Same permission as the upload (competition.edit, checked at
// the action layer) - never re-checked here, matching every other contest
// mutation in this file.
export async function removeContestImage(
  actor: { id: string },
  id: string,
  meta: RequestMeta,
): Promise<CompetitionRow> {
  const competition = await getCompetitionById(id);
  if (!competition || competition.model !== "trade_tab") throw new AppError("NOT_FOUND", "Contest not found");

  const updated = await setContestImageKey(id, null);
  if (!updated) throw new AppError("NOT_FOUND", "Contest not found");

  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "contests.image_removed",
    targetType: "competitions",
    targetId: id,
    metadata: { name: competition.name.en, previousImageKey: competition.imageKey },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return updated;
}

export type ContestCriterion = "roi_pct" | "win_rate_pct" | "total_realized_profit";
// round2 (whole-number-safe 2-decimal rounding) already exists above, from
// computeTradeStatsForEntry's own FIFO work - reused as-is here.

export type ContestEntryMetrics = {
  tradesCount: number;
  avgBuyPricePaise: number | null;
  bestTradePct: number | null;
  winRatePct: number | null;
  avgHoldHours: number | null;
  // FIFO buy cost of every qualifying BUY (not just the ones a sell later
  // matched against) - the minInvestedVm gate and the roi_pct denominator.
  totalBuyCostPaise: number;
  // Sum of every FIFO-matched sell's realized gain (signed, paise).
  realizedProfitPaise: number;
  remainingQty: number;
  // FIFO cost of whatever's still held at the end of the replay - paired
  // with a mark price (closing price for an ended contest, a live cached
  // quote for an active one) to value the unrealized side of roi_pct/
  // total_realized_profit.
  remainingLotsCostPaise: number;
  // The last qualifying order's fill instant - tie-break input only
  // (rankContestEntries below), not part of any public response shape.
  lastFilledAt: Date | null;
};

const NO_ENTRY_METRICS: ContestEntryMetrics = {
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
};

// Pure, exported for direct testing (same reasoning as computeTradeStatsForEntry
// above - fed a plain order list, no DB). Deliberately FIFO (owner's explicit
// instruction), not the weighted-average cost basis `orders`/`holdings`
// actually use for the learner's real portfolio (D41/D43) - this is a
// separate, display/ranking-only computation that never writes anywhere and
// never feeds the real realizedPnlPaise/holdings figures.
//
// A sell that can't be fully FIFO-matched against this contest's own open
// lots (because it's drawing down pre-join holdings) only counts whatever
// portion DOES match - the unmatched remainder is silently dropped, which is
// the actual mechanism behind "lots bought before joining never count, so
// they can't inflate results" (owner decision).
export function computeContestEntryMetrics(qualifyingOrders: QualifyingOrderRow[]): ContestEntryMetrics {
  const usable = qualifyingOrders.filter(
    (o): o is QualifyingOrderRow & { fillPricePaise: number; filledAt: Date } =>
      o.fillPricePaise !== null && o.filledAt !== null,
  );
  if (usable.length === 0) return NO_ENTRY_METRICS;

  const sorted = [...usable].sort((a, b) => a.filledAt.getTime() - b.filledAt.getTime());
  const openLots: { qty: number; pricePaise: number; filledAt: Date }[] = [];
  let totalBuyQty = 0;
  let totalBuyCostPaise = 0;
  let realizedProfitPaise = 0;
  let sellCount = 0;
  let winCount = 0;
  let bestPct: number | null = null;
  let holdHoursWeightedSum = 0;
  let holdQtyMatched = 0;

  for (const o of sorted) {
    if (o.side === "buy") {
      openLots.push({ qty: o.qty, pricePaise: o.fillPricePaise, filledAt: o.filledAt });
      totalBuyQty += o.qty;
      totalBuyCostPaise += o.qty * o.fillPricePaise;
      continue;
    }

    let remaining = o.qty;
    let matchedCostPaise = 0;
    let matchedQty = 0;
    while (remaining > 0 && openLots.length > 0) {
      const lot = openLots[0]!;
      const take = Math.min(remaining, lot.qty);
      matchedCostPaise += take * lot.pricePaise;
      matchedQty += take;
      const holdHours = (o.filledAt.getTime() - lot.filledAt.getTime()) / (60 * 60 * 1000);
      holdHoursWeightedSum += take * holdHours;
      holdQtyMatched += take;
      lot.qty -= take;
      remaining -= take;
      if (lot.qty === 0) openLots.shift();
    }

    if (matchedQty > 0 && matchedCostPaise > 0) {
      sellCount++;
      const gainPaise = matchedQty * o.fillPricePaise - matchedCostPaise;
      realizedProfitPaise += gainPaise;
      const pct = (gainPaise / matchedCostPaise) * 100;
      if (pct > 0) winCount++;
      if (bestPct === null || pct > bestPct) bestPct = pct;
    }
  }

  const remainingQty = openLots.reduce((sum, l) => sum + l.qty, 0);
  const remainingLotsCostPaise = openLots.reduce((sum, l) => sum + l.qty * l.pricePaise, 0);

  return {
    tradesCount: sorted.length,
    avgBuyPricePaise: totalBuyQty > 0 ? Math.round(totalBuyCostPaise / totalBuyQty) : null,
    bestTradePct: bestPct !== null ? round2(bestPct) : null,
    winRatePct: sellCount > 0 ? round2((winCount / sellCount) * 100) : null,
    avgHoldHours: holdQtyMatched > 0 ? round2(holdHoursWeightedSum / holdQtyMatched) : null,
    totalBuyCostPaise,
    realizedProfitPaise,
    remainingQty,
    remainingLotsCostPaise,
    lastFilledAt: sorted[sorted.length - 1]!.filledAt,
  };
}

// Owner decision (Phase 3 amendment): an entry qualifies only if it meets
// BOTH gates - trade count alone isn't enough, closing the "many tiny
// trades just to clear the count" gap.
export function contestEntryQualifies(
  metrics: ContestEntryMetrics,
  minQualifyingTrades: number,
  minInvestedVm: number,
): boolean {
  if (metrics.tradesCount < minQualifyingTrades) return false;
  const investedVm = metrics.totalBuyCostPaise / VM_TO_LEDGER_PAISE;
  return investedVm >= minInvestedVm;
}

// Pure. Null means "can't be computed for this entry at all" (only ever
// win_rate_pct with zero FIFO-matched sells) - distinct from not qualifying,
// which the caller already filtered out via contestEntryQualifies.
// roi_pct/win_rate_pct are both scaled x100 (bps-style, matching the
// existing roiPctBasisPoints convention); total_realized_profit stays plain
// paise, same scale callers already read competition_prizes.endingValuePaise
// at.
export function computeContestCriterionValue(
  metrics: ContestEntryMetrics,
  markPricePaise: number,
  criterion: ContestCriterion,
): number | null {
  const unrealizedPnlPaise = metrics.remainingQty * markPricePaise - metrics.remainingLotsCostPaise;
  const totalPnlPaise = metrics.realizedProfitPaise + unrealizedPnlPaise;

  if (criterion === "total_realized_profit") return totalPnlPaise;
  if (criterion === "roi_pct") {
    if (metrics.totalBuyCostPaise <= 0) return null;
    return Math.round((totalPnlPaise / metrics.totalBuyCostPaise) * 10000);
  }
  if (metrics.winRatePct === null) return null; // win_rate_pct, never sold
  return Math.round(metrics.winRatePct * 100);
}

export type RankedContestEntry = {
  userId: string;
  rank: number;
  criterionValue: number;
  metrics: ContestEntryMetrics;
};

type UnrankedContestEntry = {
  userId: string;
  metrics: ContestEntryMetrics;
  criterionValue: number;
};

// Pure. Tie-break ladder (owner-specified): more qualifying trades wins,
// then an earlier last-qualifying-fill wins (rewards not padding at the
// last second), then entryId/userId as a final deterministic fallback - no
// two entries can ever tie all the way down.
export function rankContestEntries(entries: UnrankedContestEntry[]): RankedContestEntry[] {
  const sorted = [...entries].sort((a, b) => {
    if (b.criterionValue !== a.criterionValue) return b.criterionValue - a.criterionValue;
    if (b.metrics.tradesCount !== a.metrics.tradesCount) return b.metrics.tradesCount - a.metrics.tradesCount;
    const aTime = a.metrics.lastFilledAt?.getTime() ?? 0;
    const bTime = b.metrics.lastFilledAt?.getTime() ?? 0;
    if (aTime !== bTime) return aTime - bTime;
    return a.userId.localeCompare(b.userId);
  });
  return sorted.map((e, i) => ({ userId: e.userId, rank: i + 1, criterionValue: e.criterionValue, metrics: e.metrics }));
}

// The one place that turns a contest's current entries + their own orders
// into a ranked list - shared by the live (cached) path and settlement
// (Phase 2). `markPricePaise` is the caller's call: a live cached quote for
// an active contest, the captured settlementClosingPricePaise for settlement.
// Sequential per entry (never a bare Promise.all of 3+ DB-querying calls,
// CLAUDE.md rule 15) - fine in practice since this whole function only ever
// runs once per CONTEST_RANKING_CACHE_TTL_SECONDS window for an active
// contest (see getContestRanking), or once, ever, at settlement.
export async function computeContestRanking(
  competition: Pick<CompetitionRow, "id" | "instrumentId" | "windowStart" | "windowEnd" | "criterion" | "minQualifyingTrades" | "minInvestedVm">,
  markPricePaise: number,
): Promise<RankedContestEntry[]> {
  const criterion = competition.criterion as ContestCriterion | null;
  if (!criterion) return []; // defensive - every trade_tab contest requires one at create time
  const minQualifyingTrades = competition.minQualifyingTrades ?? 0;
  const minInvestedVm = competition.minInvestedVm ?? 0;

  const entries = await listEntriesForCompetition(competition.id);
  const unranked: UnrankedContestEntry[] = [];
  for (const entry of entries) {
    if (!entry.joinedAt) continue; // defensive - every contest join sets this
    const qualifyingOrders = await listQualifyingOrdersForEntry(
      entry.userId,
      competition.instrumentId,
      entry.joinedAt,
      competition.windowStart,
      competition.windowEnd,
    );
    const metrics = computeContestEntryMetrics(qualifyingOrders);
    if (!contestEntryQualifies(metrics, minQualifyingTrades, minInvestedVm)) continue;
    const criterionValue = computeContestCriterionValue(metrics, markPricePaise, criterion);
    if (criterionValue === null) continue;
    unranked.push({ userId: entry.userId, metrics, criterionValue });
  }

  return rankContestEntries(unranked);
}

function contestRankingCacheKey(competitionId: string): string {
  return `contest:ranking:${competitionId}`;
}

const CONTEST_RANKING_CACHE_TTL_SECONDS = 60;

// Owner decision (amendment d): cache the computed ranking per contest,
// ~60s TTL, fail open to a direct compute (getOrSetJsonCache's own
// documented behavior - a cache is a performance optimization here, not a
// safety control, same reasoning src/server/market/cache.ts's quote cache
// already follows). Never consulted for an ENDED, settled contest - that
// path reads the permanent snapshot instead (getContestLeaderboard/
// getMyContestStatus below), so this cache only ever exists for an
// active/upcoming contest's live view.
async function getLiveContestRanking(competition: CompetitionRow): Promise<RankedContestEntry[]> {
  const instrument = await getInstrumentById(competition.instrumentId);
  let markPricePaise = 0;
  if (instrument) {
    try {
      const quote = await getCachedQuote(instrument.symbol, instrument.exchange);
      if (quote) markPricePaise = quote.pricePaise;
    } catch (err) {
      // A live mark price is a display/ranking concern only (owner decision
      // 1 - never wired into order execution) - never let a vendor hiccup
      // break the leaderboard; it falls back to valuing open lots at 0
      // unrealized, same "still ranked, just conservatively" posture a
      // missing quote already has elsewhere in this codebase.
      logInternalError("contests.live_mark_price_failed", err);
    }
  }
  return getOrSetJsonCache(contestRankingCacheKey(competition.id), CONTEST_RANKING_CACHE_TTL_SECONDS, () =>
    computeContestRanking(competition, markPricePaise),
  );
}

export type ContestDisplayEntry = {
  userId: string;
  rank: number;
  criterionValue: number;
  tradesCount: number;
  avgBuyPricePaise: number | null;
  bestTradePct: number | null;
  winRatePct: number | null;
  avgHoldHours: number | null;
};

function toDisplayEntry(r: RankedContestEntry): ContestDisplayEntry {
  return {
    userId: r.userId,
    rank: r.rank,
    criterionValue: r.criterionValue,
    tradesCount: r.metrics.tradesCount,
    avgBuyPricePaise: r.metrics.avgBuyPricePaise,
    bestTradePct: r.metrics.bestTradePct,
    winRatePct: r.metrics.winRatePct,
    avgHoldHours: r.metrics.avgHoldHours,
  };
}

// The one place every public contest view (list/detail/leaderboard/me)
// resolves a ranking from - an ENDED, settled contest always reads its
// permanent snapshot (never recomputed, never re-replays orders); anything
// else (active, upcoming, or ended-but-not-yet-settled) computes live via
// the 60s cache above.
async function getContestRankingForDisplay(competition: CompetitionRow): Promise<ContestDisplayEntry[]> {
  if (competition.settledAt) {
    const snapshot = await getContestLeaderboardSnapshot(competition.id);
    if (!snapshot) return []; // settled but snapshot missing - shouldn't happen, defensive
    return snapshot.rankings.map((r) => ({
      userId: r.userId,
      rank: r.rank,
      criterionValue: r.criterionValueScaled,
      tradesCount: r.tradesCount,
      avgBuyPricePaise: r.avgBuyPricePaise,
      bestTradePct: r.bestTradePct,
      winRatePct: r.winRatePct,
      avgHoldHours: r.avgHoldHours,
    }));
  }
  const ranking = await getLiveContestRanking(competition);
  return ranking.map(toDisplayEntry);
}

export type ContestStatus = "active" | "upcoming" | "ended";

function contestStatusFor(competition: Pick<CompetitionRow, "windowStart" | "windowEnd">, now: Date): ContestStatus {
  if (now < competition.windowStart) return "upcoming";
  if (now < competition.windowEnd) return "active";
  return "ended";
}

export type ContestRewardsSummary = {
  bandCount: number;
  topBandVmAmount: number;
  topBandXpAmount: number;
};

function rewardsSummaryFor(prizes: CompetitionRow["prizes"]): ContestRewardsSummary {
  const top = prizes.find((p) => p.rankFrom === 1) ?? prizes[0];
  return {
    bandCount: prizes.length,
    topBandVmAmount: top?.vmAmount ?? 0,
    topBandXpAmount: top?.xpAmount ?? 0,
  };
}

export type ContestListItem = {
  id: string;
  name: LocalizedText;
  instrument: CompetitionInstrumentSummary;
  status: ContestStatus;
  windowStart: string;
  windowEnd: string;
  endsAt: string;
  serverNow: string;
  criterion: ContestCriterion;
  entriesCount: number;
  rewards: ContestRewardsSummary;
  joined: boolean;
  myRank: number | null;
  myCriterionValue: number | null;
  imageUrl: string | null;
};

// Shared by getContestsList (one per row) and getContestDetail (the same
// shape, plus detail-only fields) - "my rank" only ever costs a ranking
// lookup when the caller has actually joined (never ranks on behalf of a
// request that doesn't need it).
async function buildContestListItem(
  competition: CompetitionRow,
  user: { id: string },
  now: Date,
): Promise<ContestListItem | null> {
  const [instrument, entriesCount, myEntry] = await runWithConcurrencyLimit(
    [
      () => getInstrumentById(competition.instrumentId),
      () => countEntriesForCompetition(competition.id),
      () => getEntry(competition.id, user.id),
    ],
    DB_CONCURRENCY_LIMIT,
  );
  if (!instrument) return null; // shouldn't happen - the FK guarantees it exists

  let myRank: number | null = null;
  let myCriterionValue: number | null = null;
  if (myEntry) {
    const ranking = await getContestRankingForDisplay(competition);
    const mine = ranking.find((r) => r.userId === user.id);
    if (mine) {
      myRank = mine.rank;
      myCriterionValue = mine.criterionValue;
    }
  }

  return {
    id: competition.id,
    name: competition.name,
    instrument: { symbol: instrument.symbol, exchange: instrument.exchange, name: instrument.name },
    status: contestStatusFor(competition, now),
    windowStart: competition.windowStart.toISOString(),
    windowEnd: competition.windowEnd.toISOString(),
    endsAt: competition.windowEnd.toISOString(),
    serverNow: now.toISOString(),
    criterion: competition.criterion as ContestCriterion,
    entriesCount,
    rewards: rewardsSummaryFor(competition.prizes),
    joined: myEntry !== null,
    myRank,
    myCriterionValue,
    // contest-images: a signed S3 URL, same stable-until-replaced contract
    // as worlds.backgroundImageUrl - null until staff upload one.
    imageUrl: competition.imageKey ? await getSignedDownloadUrl(competition.imageKey) : null,
  };
}

// GET /arena/competitions (app ask, arena-contests). Viewable by anyone,
// joined or not (owner decision). `statusFilter` null returns every
// published 'trade_tab' contest, regardless of status - no separate
// "soonest-ending" endpoint (the app sorts this list by endsAt itself).
export async function getContestsList(
  user: { id: string },
  statusFilter: ContestStatus | null,
  now: Date = new Date(),
): Promise<ContestListItem[]> {
  const all = await listPublishedContests();
  const filtered = statusFilter ? all.filter((c) => contestStatusFor(c, now) === statusFilter) : all;

  const items: ContestListItem[] = [];
  for (const competition of filtered) {
    const item = await buildContestListItem(competition, user, now);
    if (item) items.push(item);
  }
  return items;
}

export type ContestDetail = ContestListItem & {
  prizes: CompetitionRow["prizes"];
  rules: LocalizedText;
  minQualifyingTrades: number;
  minInvestedVm: number;
  entryWindowPct: number;
  entryClosesAt: string;
  settlementClosingPricePaise: number | null;
};

// GET /arena/competitions/{id}. Same visibility rule as the list - anyone,
// joined or not.
export async function getContestDetail(
  id: string,
  user: { id: string },
  now: Date = new Date(),
): Promise<ContestDetail | null> {
  const competition = await getPublishedContestById(id);
  if (!competition) return null;
  const listItem = await buildContestListItem(competition, user, now);
  if (!listItem) return null;

  const entryWindowPct = competition.entryWindowPct ?? 100;
  return {
    ...listItem,
    prizes: competition.prizes,
    rules: competition.rules,
    minQualifyingTrades: competition.minQualifyingTrades ?? 0,
    minInvestedVm: competition.minInvestedVm ?? 0,
    entryWindowPct,
    entryClosesAt: entryWindowDeadline(competition, entryWindowPct).toISOString(),
    settlementClosingPricePaise: competition.settlementClosingPricePaise,
  };
}

export type ContestLeaderboardRow = ContestDisplayEntry & {
  handle: LocalizedText | null;
  avatarUrl: string | null;
  isSelf: boolean;
};

// Owner decision: every Arena player list sends at most ARENA_TOP_N (10)
// ranked rows - was 50, the cap, the 60s ranking cache, the permanent
// settlement snapshot and poolSize are all untouched, only this
// response-facing slice changed. Imported from src/server/arena/constants.ts
// directly (not from arena/service.ts, which already imports FROM this
// file - getMyCompetitionStatus - so importing the other way round would
// be a real circular import).
const CONTEST_LEADERBOARD_LIMIT = ARENA_TOP_N;

// GET /arena/competitions/{id}/leaderboard - public, no join required, same
// top-N + self-outside-the-window shape every other leaderboard in this
// codebase already uses.
export async function getContestLeaderboard(
  id: string,
  user: { id: string },
): Promise<{ rows: ContestLeaderboardRow[]; poolSize: number } | null> {
  const competition = await getPublishedContestById(id);
  if (!competition) return null;

  const ranked = await getContestRankingForDisplay(competition);
  const handles = await getHandlesForUserIds(ranked.map((r) => r.userId));
  // Same batched set as handles immediately above - never a per-row sign
  // call either.
  const avatarUrls = await resolveAvatarUrlsForUserIds(ranked.map((r) => r.userId));

  const top = ranked.slice(0, CONTEST_LEADERBOARD_LIMIT);
  const selfInTop = top.some((r) => r.userId === user.id);
  const mine = ranked.find((r) => r.userId === user.id);
  const returned = mine && !selfInTop ? [...top, mine] : top;

  const rows: ContestLeaderboardRow[] = returned.map((r) => ({
    ...r,
    handle: handles.get(r.userId) ?? null,
    avatarUrl: avatarUrls.get(r.userId) ?? null,
    isSelf: r.userId === user.id,
  }));

  return { rows, poolSize: ranked.length };
}

export type MyContestStatus =
  | { joined: false }
  | {
      joined: true;
      qualifies: boolean;
      rank: number | null;
      poolSize: number;
      criterionValue: number | null;
      tradesCount: number;
    };

// GET /arena/competitions/{id}/me.
export async function getMyContestStatus(id: string, user: { id: string }): Promise<MyContestStatus | null> {
  const competition = await getPublishedContestById(id);
  if (!competition) return null;

  const entry = await getEntry(competition.id, user.id);
  if (!entry) return { joined: false };

  const ranked = await getContestRankingForDisplay(competition);
  const mine = ranked.find((r) => r.userId === user.id);
  if (mine) {
    return {
      joined: true,
      qualifies: true,
      rank: mine.rank,
      poolSize: ranked.length,
      criterionValue: mine.criterionValue,
      tradesCount: mine.tradesCount,
    };
  }

  // Joined, but not in the ranked list at all - doesn't meet
  // minQualifyingTrades/minInvestedVm yet. Still reports their raw trade
  // count so the app can show "3 of 5 trades needed", not a bare zero.
  const qualifyingOrders = entry.joinedAt
    ? await listQualifyingOrdersForEntry(
        user.id,
        competition.instrumentId,
        entry.joinedAt,
        competition.windowStart,
        competition.windowEnd,
      )
    : [];
  const metrics = computeContestEntryMetrics(qualifyingOrders);
  return {
    joined: true,
    qualifies: false,
    rank: null,
    poolSize: ranked.length,
    criterionValue: null,
    tradesCount: metrics.tradesCount,
  };
}

// POST /arena/competitions/{id}/join - free (owner decision): no cash/
// ledger write at all, just a joinedAt stamp. Idempotent-ish the same way
// enterCurrentCompetition is - a repeat call just returns the existing
// entry, never an error; competition_entries' own unique index is the real
// idempotency guarantee, not this check.
export async function joinContest(
  user: { id: string },
  contestId: string,
  meta: RequestMeta,
  now: Date = new Date(),
): Promise<CompetitionEntryRow> {
  const competition = await getPublishedContestById(contestId);
  if (!competition) throw new AppError("NOT_FOUND", "No such contest right now");

  const existing = await getEntry(competition.id, user.id);
  if (existing) return existing;

  const entryWindowPct = competition.entryWindowPct ?? 100;
  if (now > entryWindowDeadline(competition, entryWindowPct)) {
    throw new AppError("COMPETITION_ENTRY_CLOSED", "Entry for this contest has closed");
  }

  const entry = await insertContestEntryIfNew(competition.id, user.id, now);
  if (!entry) {
    const raced = await getEntry(competition.id, user.id);
    if (raced) return raced;
    throw new AppError("COMPETITION_ENTRY_CLOSED", "Could not join this contest");
  }

  await logActivity({
    actorType: "user",
    actorId: user.id,
    action: "contests.joined",
    targetType: "competitions",
    targetId: competition.id,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  // Home popups: same best-effort/isolated reasoning as every other
  // evaluateHomePopupsForUser call site - a popup-evaluation failure must
  // never surface as a failed contest join.
  try {
    await evaluateHomePopupsForUser(user, { relevantMetrics: CONTEST_JOIN_HOME_POPUP_METRICS });
  } catch (err) {
    logInternalError("home_popups.evaluate_failed", err);
  }
  return entry;
}

// ============================================================================
// --- Contests ('trade_tab' model) - arena-contests Phase 2: settlement ---
//
// Writes a contest's permanent leaderboard snapshot and pays VM/XP/badge
// prizes exactly once (D26/D55 idempotency, same as every other settlement
// in this codebase) - shared by an automated daily sweep (settleDueContests)
// and a manual staff action (forceSettleContest), so the two paths can never
// compute a different answer for the same contest.

// Pure. IST date string -> the latest date on or before it that's a real
// trading day (Mon-Fri, not a market_holidays row) - amendment (b): if a
// contest's windowEnd falls on a weekend/holiday, settlement is anchored to
// THAT prior day's close instead of (nonexistent) same-day data.
//
// Known, accepted limitation: no historical daily-close table exists
// anywhere in this codebase, and Twelve Data's own candle endpoint has no
// date-range parameter besides being display-only by owner decision 1 - so
// "that day's close" is operationally the relay's live price, captured once
// the sweep actually runs on/after that day's market close (see
// isContestSettlementReady below). If the sweep is ever delayed past the
// intended day, the captured price drifts from the true historical close -
// the exact same limitation the sandbox model's settleOneCompetition already
// accepts (see its own comment, above).
function lastTradingDayIstDate(dateIst: string, holidayDates: ReadonlySet<string>): string {
  let d = new Date(`${dateIst}T00:00:00Z`);
  for (;;) {
    const dayOfWeek = d.getUTCDay();
    const dateStr = d.toISOString().slice(0, 10);
    if (dayOfWeek !== 0 && dayOfWeek !== 6 && !holidayDates.has(dateStr)) return dateStr;
    d = new Date(d.getTime() - 24 * 60 * 60 * 1000);
  }
}

// Same 15:30 IST close src/server/market/hours.ts's MARKET_CLOSE_MINUTES
// uses - not imported from there (that constant is private to the module)
// to avoid exporting a market-hours internal just for this one read-only use.
const MARKET_CLOSE_MINUTES_FROM_MIDNIGHT = 15 * 60 + 30;

// Pure. The UTC instant of 15:30 IST on the given IST calendar date.
function marketCloseUtcForIstDate(dateIst: string): Date {
  return new Date(
    istDateStartUtc(new Date(`${dateIst}T00:00:00Z`)).getTime() + MARKET_CLOSE_MINUTES_FROM_MIDNIGHT * 60_000,
  );
}

// Pure (given now/holidayDates). A contest already past its windowEnd (the
// caller's own filter, listPublishedContestsPastWindowEnd) is only actually
// ready once the effective last trading day's market close has passed -
// guards the edge case where windowEnd itself falls during trading hours on
// a real trading day, which would otherwise capture an intraday price as
// the "closing" one.
export function isContestSettlementReady(
  competition: Pick<CompetitionRow, "windowEnd">,
  holidayDates: ReadonlySet<string>,
  now: Date,
): boolean {
  if (now < competition.windowEnd) return false;
  const effectiveDay = lastTradingDayIstDate(istDateString(competition.windowEnd), holidayDates);
  return now >= marketCloseUtcForIstDate(effectiveDay);
}

export type ContestPrizeAward = {
  userId: string;
  rank: number;
  vmAwarded: number;
  xpAwarded: number;
  badgeId: string | null;
  roiPctBasisPoints: number | null;
  criterionValueScaled: number | null;
};

// Pure. criterionValue is guaranteed non-null for every entry
// computeContestRanking ever returns (it filters out a null-criterion entry
// before ranking - see that function's own comment above), so every award
// built here always has a real number to store.
export function buildContestPrizeAwards(
  ranked: RankedContestEntry[],
  prizes: CompetitionRow["prizes"],
  criterion: ContestCriterion,
  vmMultiplier: number,
): ContestPrizeAward[] {
  const awards: ContestPrizeAward[] = [];
  for (const r of ranked) {
    const band = prizes.find((p) => r.rank >= p.rankFrom && r.rank <= p.rankTo);
    if (!band) continue; // ranked, but outside every prize band - nothing to pay
    awards.push({
      userId: r.userId,
      rank: r.rank,
      vmAwarded: Math.round(band.vmAmount * vmMultiplier),
      xpAwarded: band.xpAmount ?? 0, // never multiplied - the VM issuance multiplier is VM-only
      badgeId: band.badgeId,
      roiPctBasisPoints: criterion === "roi_pct" ? r.criterionValue : null,
      criterionValueScaled: criterion === "roi_pct" ? null : r.criterionValue,
    });
  }
  return awards;
}

// The shared settlement core - writes the permanent snapshot, pays every
// ranked+prized entry (VM, XP, badge), and marks the contest settled with
// the price actually used, all inside one transaction with the same
// lock-then-check-settledAt idempotency guard every settlement in this
// codebase uses (never a bare optimistic UPDATE - see
// lockCompetitionForSettlement's own comment, repo.ts). Returns false if a
// concurrent/prior run already settled this contest - the caller treats
// that as "nothing to do", never an error.
async function applyContestSettlement(
  competition: CompetitionRow,
  ranked: RankedContestEntry[],
  markPricePaise: number,
  now: Date,
): Promise<boolean> {
  const criterion = competition.criterion as ContestCriterion;
  const multiplier = await getVmIssuanceMultiplier();
  const awards = buildContestPrizeAwards(ranked, competition.prizes, criterion, multiplier);

  return db.transaction(async (tx) => {
    const locked = await lockCompetitionForSettlement(tx, competition.id);
    if (!locked || locked.settledAt) return false;

    const claimed = await markContestSettledWithClosingPrice(tx, competition.id, markPricePaise, now);
    if (!claimed) return false; // lost a race between the lock above and here

    const rankings: ContestLeaderboardSnapshotRanking[] = ranked.map((r) => ({
      userId: r.userId,
      rank: r.rank,
      criterionValueScaled: r.criterionValue,
      tradesCount: r.metrics.tradesCount,
      avgBuyPricePaise: r.metrics.avgBuyPricePaise,
      bestTradePct: r.metrics.bestTradePct,
      winRatePct: r.metrics.winRatePct,
      avgHoldHours: r.metrics.avgHoldHours,
    }));
    await insertContestLeaderboardSnapshotIfNew(competition.id, rankings, tx);

    for (const award of awards) {
      const prize = await insertCompetitionPrizeIfNew(tx, {
        competitionId: competition.id,
        userId: award.userId,
        rank: award.rank,
        endingValuePaise: null,
        roiPctBasisPoints: award.roiPctBasisPoints,
        vmAwarded: award.vmAwarded,
        badgeId: award.badgeId,
        xpAwarded: award.xpAwarded,
        criterionValueScaled: award.criterionValueScaled,
      });
      if (!prize) continue; // already paid (inner idempotency gate)

      if (award.vmAwarded > 0) {
        await insertVmoneyLedgerEntryIfNew(tx, {
          userId: award.userId,
          amountPaise: award.vmAwarded * VM_TO_LEDGER_PAISE,
          sourceType: "competition_prize",
          sourceId: prize.id,
          ruleId: null,
          multiplierApplied: multiplier,
          reason: `Contest rank #${award.rank} prize`,
        });
      }
      if (award.xpAwarded > 0) {
        await insertXpEventIfNew(tx, {
          userId: award.userId,
          sourceType: "competition_prize",
          sourceId: prize.id,
          ruleId: null,
          reason: `Contest rank #${award.rank} prize`,
          amount: award.xpAwarded,
        });
      }
      if (award.badgeId) {
        await insertUserBadgeIfAbsent(award.userId, award.badgeId, tx);
      }
    }
    return true;
  });
}

// Owner decision (arena-contests Phase 2 fix): the relay was never built,
// and even once it is, its keys expire after 120s (D40) - a contest's
// settlement price can never come from it (unlike a live order's execution
// price, which still must, trading-rules skill). The earlier "no Twelve
// Data in money paths" decision (owner decision 1) covered ORDER EXECUTION
// only; a one-time closing price at settlement is the owner's explicit,
// narrow exception - via a direct provider call that bypasses the display
// cache entirely (never getCachedQuote/getCachedCandles, src/server/
// market/cache.ts).
const SETTLEMENT_DAILY_CANDLE_LOOKBACK = 10;

// Pure. Twelve Data's 1day bars come back with a plain calendar date
// (no intraday time), so istDateString(c.timestamp) reads back the exact
// trading day the bar represents - the same technique isContestSettlementReady
// already uses to compare `now` against a trading day.
function findDailyCloseForTradingDay(candles: Candle[], tradingDayIstDate: string): Candle | null {
  return candles.find((c) => istDateString(c.timestamp) === tradingDayIstDate) ?? null;
}

type ContestSettlementSkipReason = "mock_provider_in_production" | "price_fetch_failed" | "missing_closing_bar";

// A permanent, queryable record of WHY an auto-settlement attempt didn't
// happen - console.warn alone (the sandbox model's own pattern) isn't
// enough here, since the admin Contests page needs to show staff the actual
// reason, not just "unsettled since <date>" (owner's explicit ask). Read
// back by getLatestContestSettlementSkipReason (repo.ts) for that badge.
async function logContestSettlementSkipped(
  competitionId: string,
  reason: ContestSettlementSkipReason,
  detail: Record<string, unknown>,
): Promise<void> {
  console.warn(`[contests.settlement_skipped] competitionId=${competitionId} reason=${reason} ${JSON.stringify(detail)}`);
  await logActivity({
    actorType: "system",
    action: "contests.settlement_skipped",
    targetType: "competitions",
    targetId: competitionId,
    metadata: { reason, ...detail },
  });
}

// Auto path. Ranking is computed OUTSIDE the transaction: safe because
// nothing that feeds it can still change by this point (joining closes
// at/before windowEnd, and any order's filledAt must be < windowEnd to
// qualify - see listQualifyingOrdersForEntry) - only settledAt itself can
// race, which the lock inside applyContestSettlement already guards.
async function settleOneContest(
  competition: CompetitionRow,
  now: Date,
  holidayDates: ReadonlySet<string>,
): Promise<boolean> {
  if (!isContestSettlementReady(competition, holidayDates, now)) return false;

  // A real production deployment must never settle real money/XP against
  // the Mock provider's fabricated prices - this is the one guard that
  // doesn't need a network call to evaluate, so it runs before the
  // instrument lookup/candle fetch.
  if (getMarketDataProviderKind() === "mock" && isRealProductionDeployment()) {
    await logContestSettlementSkipped(competition.id, "mock_provider_in_production", {});
    return false;
  }

  const instrument = await getInstrumentById(competition.instrumentId);
  if (!instrument) return false; // shouldn't happen - the FK guarantees it exists

  const effectiveDay = lastTradingDayIstDate(istDateString(competition.windowEnd), holidayDates);

  // ClosingPriceProvider chain (arena-contests Phase 3, owner-approved):
  // (1) our own future market service, tried first - returns null on ANY
  // failure (unset, timeout, non-200, bad schema; see
  // market-service-client.ts), never throws, so it can only ever help, not
  // introduce a new way to skip settlement; (2) the existing Twelve Data
  // daily-candle path below, UNCHANGED from the Phase 2 fix - same two
  // logged skip reasons, same detail shape; (3) neither: already handled by
  // those same two logContestSettlementSkipped calls (console.warn, a
  // permanent activity_logs row, the admin "Unsettled" badge + reason, and
  // manual force-settle) - there is no separate "none" branch to add.
  let closePaise: number;
  let priceSource: "market_service" | "twelvedata_daily_candle";

  const fromService = await getMarketServiceClosingPrice(instrument.symbol, instrument.exchange, effectiveDay);
  if (fromService) {
    closePaise = fromService.closePaise;
    priceSource = "market_service";
  } else {
    let candles: Candle[];
    try {
      candles = await getMarketDataProvider().getDailyCandles(
        instrument.symbol,
        instrument.exchange,
        SETTLEMENT_DAILY_CANDLE_LOOKBACK,
      );
    } catch (err) {
      await logContestSettlementSkipped(competition.id, "price_fetch_failed", {
        symbol: instrument.symbol,
        exchange: instrument.exchange,
        error: err instanceof Error ? err.message : String(err),
      });
      return false;
    }

    const bar = findDailyCloseForTradingDay(candles, effectiveDay);
    if (!bar) {
      await logContestSettlementSkipped(competition.id, "missing_closing_bar", {
        symbol: instrument.symbol,
        exchange: instrument.exchange,
        effectiveDay,
      });
      return false;
    }
    closePaise = bar.closePaise;
    priceSource = "twelvedata_daily_candle";
  }

  const ranked = await computeContestRanking(competition, closePaise);
  const didSettle = await applyContestSettlement(competition, ranked, closePaise, now);
  if (didSettle) {
    await logActivity({
      actorType: "system",
      action: "contests.settled",
      targetType: "competitions",
      targetId: competition.id,
      // priceSource records which leg of the chain actually supplied the
      // price - existing readers of settlementClosingPricePaise/
      // settlementBarDate are unaffected, this is an additive metadata key.
      metadata: { settlementClosingPricePaise: closePaise, settlementBarDate: effectiveDay, priceSource },
    });

    // badge-conditions: runs AFTER applyContestSettlement's own transaction
    // already committed - one entrant at a time (rule 15), a failure for
    // one never affects another's or un-settles this contest.
    for (const r of ranked) {
      let newlyUnlockedBadges: Awaited<ReturnType<typeof evaluateBadgesForUser>> = [];
      try {
        newlyUnlockedBadges = await evaluateBadgesForUser({ id: r.userId }, SYSTEM_META, {
          relevantMetrics: CONTEST_SETTLEMENT_METRICS,
        });
      } catch (err) {
        logInternalError("badges.evaluate_failed", err);
      }
      try {
        await evaluateHomePopupsForUser({ id: r.userId }, { relevantMetrics: CONTEST_SETTLEMENT_HOME_POPUP_METRICS });
        await syncBadgeEarnedPopupsForUser(r.userId, newlyUnlockedBadges);
      } catch (err) {
        logInternalError("home_popups.evaluate_failed", err);
      }
    }
  }
  return didSettle;
}

// The daily sweep's entry point (Inngest, same cadence as
// settleDueCompetitions) - lists every due, unsettled trade_tab contest and
// settles whichever have actually cleared their own effective last trading
// day's close; the rest are skipped and retried on the next run.
export async function settleDueContests(now: Date = new Date()): Promise<{ settled: number; skipped: number }> {
  const due = await listPublishedContestsPastWindowEnd(now);
  if (due.length === 0) return { settled: 0, skipped: 0 };

  const holidayRows = await listMarketHolidays();
  const holidayDates = new Set(holidayRows.map((h) => h.date));

  let settled = 0;
  let skipped = 0;
  for (const competition of due) {
    try {
      const didSettle = await settleOneContest(competition, now, holidayDates);
      if (didSettle) settled++;
      else skipped++;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logInternalError("contests.settlement_failed", new Error(`competitionId=${competition.id}: ${message}`));
      // settlement-logging fix: same reasoning as settleDueCompetitions'
      // own catch above - an unexpected error here (distinct from the
      // three known reasons logContestSettlementSkipped already writes to
      // activity_logs) used to leave no DB trace at all. Append-only, no
      // settlement decision made - settledAt stays untouched either way.
      await logActivity({
        actorType: "system",
        action: "contests.settlement_failed",
        targetType: "competitions",
        targetId: competition.id,
        metadata: { error: message },
      });
      skipped++;
    }
  }
  return { settled, skipped };
}

// Manual force-settle (admin, competition.edit) - staff supplies the closing
// price directly (e.g. the relay never had one, or staff needs to settle
// ahead of the sweep). Reuses the exact same ranking/payout path as the
// automated sweep (applyContestSettlement) - the only difference is where
// the price comes from, and that this path logs the staff actor + the price
// used (owner decision, Phase 1 plan item 5).
export async function forceSettleContest(
  actor: { id: string },
  contestId: string,
  settlementClosingPricePaise: number,
  meta: RequestMeta,
  now: Date = new Date(),
): Promise<CompetitionRow> {
  const competition = await getCompetitionById(contestId);
  if (!competition) throw new AppError("NOT_FOUND", "Contest not found");
  if (competition.model !== "trade_tab") throw new AppError("VALIDATION_FAILED", "Not a trade_tab contest");
  if (competition.status !== "published") throw new AppError("VALIDATION_FAILED", "Contest is not published yet");
  if (competition.settledAt) throw new AppError("VALIDATION_FAILED", "Contest is already settled");

  const ranked = await computeContestRanking(competition, settlementClosingPricePaise);
  const didSettle = await applyContestSettlement(competition, ranked, settlementClosingPricePaise, now);
  if (!didSettle) throw new AppError("VALIDATION_FAILED", "Contest was already settled by a concurrent request");

  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "contests.force_settled",
    targetType: "competitions",
    targetId: contestId,
    metadata: { settlementClosingPricePaise },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });

  const updated = await getCompetitionById(contestId);
  return updated!;
}

// arena-contests Phase 2 fix: the admin Contests page's "unsettled" badge
// reason - read-only, no live network/price check (same non-committal-at-
// render-time posture as the sandbox model's getUnsettledCompetitionReasons
// above). "pending" means no settlement attempt has been logged yet (e.g.
// today's sweep hasn't run, or the contest isn't settlement-ready yet) -
// distinct from an actual logged failure reason.
export type ContestUnsettledReason =
  | "mock_provider_in_production"
  | "price_fetch_failed"
  | "missing_closing_bar"
  | "pending";

export async function getUnsettledContestReasons(contestIds: string[]): Promise<Map<string, ContestUnsettledReason>> {
  const result = new Map<string, ContestUnsettledReason>();
  for (const id of contestIds) {
    const latest = await getLatestContestSettlementSkipReason(id);
    result.set(id, (latest?.reason as ContestUnsettledReason | undefined) ?? "pending");
  }
  return result;
}

// ============================================================================
// --- My contests (profile-contests): GET /me/arena/contests ---
//
// Every 'trade_tab' contest the caller has JOINED, newest-joined first.
// Deliberately reuses getMyContestStatus (this file, above) for rank/
// qualifies/criterionValue - the SAME live-cached/settled-snapshot ranking
// path GET /arena/competitions/{id}/me already uses, so a learner's profile
// list can never show a different rank than the contest's own detail screen
// would. No new ranking or money logic lives here at all.
// ============================================================================

export type MyContestPrize = {
  vmAwarded: number;
  xpAwarded: number;
  badge: { id: string; name: LocalizedText; iconUrl: string | null } | null;
};

export type MyContestRow = {
  id: string;
  name: LocalizedText;
  instrument: CompetitionInstrumentSummary & { logoUrl: string | null };
  criterion: ContestCriterion;
  windowStart: string;
  windowEnd: string;
  status: ContestStatus;
  participantsCount: number;
  myRank: number | null;
  qualified: boolean;
  myMetricValue: number | null;
  myPrize: MyContestPrize | null;
  imageUrl: string | null;
};

async function buildMyContestPrize(competitionId: string, userId: string): Promise<MyContestPrize | null> {
  const prizeRow = await getPrizeForUser(competitionId, userId);
  if (!prizeRow) return null;

  let badge: MyContestPrize["badge"] = null;
  if (prizeRow.badgeId) {
    const badgeRow = await getBadgeById(prizeRow.badgeId);
    if (badgeRow) {
      badge = {
        id: badgeRow.id,
        name: badgeRow.name,
        iconUrl: badgeRow.iconImageKey ? await getSignedDownloadUrl(badgeRow.iconImageKey) : null,
      };
    }
  }
  return { vmAwarded: prizeRow.vmAwarded, xpAwarded: prizeRow.xpAwarded ?? 0, badge };
}

async function buildMyContestRow(
  competition: CompetitionRow,
  user: { id: string },
  now: Date,
): Promise<MyContestRow | null> {
  const [instrument, participantsCount, status] = await runWithConcurrencyLimit(
    [
      () => getInstrumentById(competition.instrumentId),
      () => countEntriesForCompetition(competition.id),
      () => getMyContestStatus(competition.id, user),
    ],
    DB_CONCURRENCY_LIMIT,
  );
  if (!instrument || !status || !status.joined) return null; // shouldn't happen - defensive

  const contestStatus = contestStatusFor(competition, now);
  const myPrize =
    contestStatus === "ended" && competition.settledAt ? await buildMyContestPrize(competition.id, user.id) : null;

  return {
    id: competition.id,
    name: competition.name,
    instrument: { symbol: instrument.symbol, exchange: instrument.exchange, name: instrument.name, logoUrl: instrument.logoUrl },
    criterion: competition.criterion as ContestCriterion,
    windowStart: competition.windowStart.toISOString(),
    windowEnd: competition.windowEnd.toISOString(),
    status: contestStatus,
    participantsCount,
    myRank: status.rank,
    qualified: status.qualifies,
    myMetricValue: status.criterionValue,
    myPrize,
    imageUrl: competition.imageKey ? await getSignedDownloadUrl(competition.imageKey) : null,
  };
}

export const MY_CONTESTS_MAX_LIMIT = 20;

export async function getMyJoinedContests(
  user: { id: string },
  opts: { limit: number; cursor: string | null },
  now: Date = new Date(),
): Promise<{ data: MyContestRow[]; nextCursor: string | null }> {
  const limit = Math.min(opts.limit, MY_CONTESTS_MAX_LIMIT);
  const decodedCursor = decodeCursor<JoinedContestCursor>(opts.cursor);
  const { data: joined, nextCursor } = await listJoinedContestsForUserPage(user.id, { limit, cursor: decodedCursor });

  const rows: MyContestRow[] = [];
  for (const { competition } of joined) {
    const row = await buildMyContestRow(competition, user, now);
    if (row) rows.push(row);
  }
  return { data: rows, nextCursor };
}
