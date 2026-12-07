import { db } from "@/db/client";
import type { LocalizedText } from "@/db/schema/_helpers";
import { AppError } from "@/lib/errors";
import { logActivity } from "@/lib/activity-log";
import { decodeCursor, logInternalError, type requestMeta } from "@/lib/http";
import { DB_CONCURRENCY_LIMIT, runWithConcurrencyLimit } from "@/lib/concurrency-limit";
import { checkRateLimit, TRADE_ORDER_RATE_LIMIT } from "@/lib/redis";
import { getSettingNumber, setSettingJson } from "@/lib/settings";
import { getHandlesForUserIds } from "@/server/peer-handles/service";
import { insertVmoneyLedgerEntryIfNew } from "@/server/economy/repo";
import { VM_TO_LEDGER_PAISE } from "@/server/economy/schemas";
import { getVmIssuanceMultiplier } from "@/server/economy/service";
import { insertUserBadgeIfAbsent } from "@/server/badges/repo";
import { getInstrumentById } from "@/server/trading/repo";
import { getRelayPrice } from "@/server/trading/relay-price";
import { isTradingUnlocked } from "@/server/worlds/service";
import {
  countTradesForEntries,
  countTradesForEntry,
  getCompetitionById,
  getCurrentCompetition,
  getEntry,
  getPrizeForUser,
  insertCompetitionPrizeIfNew,
  insertDraftCompetition,
  insertEntryIfNew,
  listCompetitionsForAdmin,
  listCompetitionTradesForEntryPage,
  listEntriesForCompetition,
  listPublishedCompetitionsPastWindowEnd,
  listTradesForEntries,
  lockCompetitionForSettlement,
  markCompetitionSettled,
  placeCompetitionTradeTx,
  publishCompetitionRow,
  updateCompetitionNameAndRules,
  updateDraftCompetition,
  updatePublishedCompetitionBeforeStart,
  type CompetitionDraftInput,
  type CompetitionEntryRow,
  type CompetitionRow,
  type CompetitionTradeListCursor,
  type CompetitionTradeRow,
} from "./repo";

type RequestMeta = ReturnType<typeof requestMeta>;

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
    roiPctBasisPoints: r.roiPctBasisPoints,
    isSelf: r.userId === user.id,
    ...statsFor(r.entryId),
  }));

  if (mine && !selfInTop) {
    rows.push({
      rank: mine.rank,
      userId: mine.userId,
      handle: handles.get(mine.userId) ?? null,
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
      logInternalError(
        "competitions.settlement_failed",
        new Error(`competitionId=${competition.id}: ${err instanceof Error ? err.message : String(err)}`),
      );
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

  return db.transaction(async (tx) => {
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
}

// --- Admin CRUD ---

export async function listCompetitionsForAdminService() {
  return listCompetitionsForAdmin();
}

export async function createCompetitionDraft(actor: { id: string }, input: CompetitionDraftInput, meta: RequestMeta) {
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
function structuralFieldsChanged(current: CompetitionRow, input: CompetitionDraftInput): boolean {
  return (
    current.instrumentId !== input.instrumentId ||
    current.virtualCapitalPaise !== input.virtualCapitalPaise ||
    current.windowStart.getTime() !== input.windowStart.getTime() ||
    current.windowEnd.getTime() !== input.windowEnd.getTime() ||
    JSON.stringify(current.prizes) !== JSON.stringify(input.prizes)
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
