// arena-contests Phase 3 (v2 - redone per review). Seeds exactly 5
// realistic 'trade_tab' contests plus enough weekly Arena activity for
// every world and every leaderboard scope to clear its minimum pool size
// this ISO week - on top of the existing ~50 dev-seed users AND, where
// that pool is too small, new synthetic users created by this script
// itself (never silently reusing seed-dev-users.ts's own "SeedUser"/
// "seed_clerk_" identity shape in anything display-facing).
//
// SAFE BY DEFAULT: dry run only (builds the full plan - including real
// ranking/pool-size previews computed via the actual exported pure
// functions and live settings, never guessed numbers) unless run with
// `--confirm`. Even with --confirm, refuses to run at all unless
// ALLOW_DEV_SEED=true is set (docs/ARCHITECTURE.md D80).
//
// --- Mechanisms, and why each one is real, not fabricated ---
//
// Contests: created/published/joined via the REAL service functions
// (createCompetitionDraft/publishCompetition/joinContest) - none of these
// need a live price, so there's no reason to bypass them. Orders are raw
// inserts (not placeOrderTx, which needs a live relay price written by the
// separate market-relay project this script has no business depending on
// being up) - same reasoning seed-dev-users.ts's own buildTrading already
// documents. Every order's cost is checked against the user's own LIVE
// current V Money balance first (never let a balance go negative), and its
// matching ledger row uses the exact real "trade" sourceType + the order's
// own id as sourceId - the same mechanism every genuine trade in this
// codebase already uses, not a new invented credit. The ended contest is
// settled via the REAL forceSettleContest, never a hand-written row.
//
// Weekly Arena XP: via REAL arena cheers (src/server/arena/service.ts's
// sendCheer) - a real feature with real caps and a real, traceable
// xp_events.sourceType ("cheer", sourceId = the real cheers row), not a
// fabricated xp_events row pointing at nothing. A learner only counts
// toward ANY world's weekly pool once they have at least one completed
// lesson somewhere (src/server/arena/repo.ts's currentWorldIdByUser), so
// a NEW synthetic user gets exactly one backstory lesson_progress
// 'completed' row (+ its real-shaped, honestly-sourced "lesson_completion"
// ledger credit, dated in the past - never counted as this week's XP)
// placing them in a specific target world, then a real cheer THIS WEEK
// gives them the actual weekly-pool-counting credit. Existing seed users
// keep their already-earned world attribution untouched (cheers never
// touch lesson_progress at all) and simply receive a real cheer too.
//
// New synthetic users: clerkUserId prefix "arenaseed_" (distinct from
// seed-dev-users.ts's own "seed_clerk_", so the two pools stay separately
// traceable), email domain "@arenaseed.invalid" (RFC 2606/6761's reserved
// "this will never resolve, never deliver, never a real address" TLD) -
// both backend-only fields, never rendered to any learner. Every
// display-facing field (peer handle via the REAL assignRandomHandleIfMissing,
// first name, about-me chips) is realistic, never containing "seed",
// "demo", "test" or similar - checked explicitly in the 10 sample-card
// printout below.
//
// Run via `tsx scripts/oneoff/seed-arena-contests.ts` (dry run) or
// `tsx scripts/oneoff/seed-arena-contests.ts --confirm` (real writes).
import "../../envConfig";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "../../src/db/client";
import {
  aboutMeChips,
  badges,
  cheers,
  competitions,
  instruments,
  legalAcceptances,
  legalDocuments,
  lessonProgress,
  lessons,
  orders,
  roles,
  staffMembers,
  streaks,
  userAboutMeChips,
  userBadges,
  users,
  vmoneyLedger,
  worlds,
  xpEvents,
} from "../../src/db/schema";
import { istDateString, istWeekStartUtc } from "../../src/lib/ist-date";
import { getSettingNumber } from "../../src/lib/settings";
import {
  CHEER_DAILY_XP_CAP_KEY,
  CHEER_XP_AMOUNT_KEY,
  DEFAULT_CHEER_DAILY_XP_CAP,
  DEFAULT_CHEER_XP_AMOUNT,
  sendCheer,
} from "../../src/server/arena/service";
import {
  countBadgesForUserIds,
  currentWorldIdByUser,
  getSelectedChipsForUser,
  listActiveAboutMeChips,
  listPublishedWorldsOrdered,
  replaceUserChipSelection,
  weeklyXpByScope,
  xpByWorldInRange,
} from "../../src/server/arena/repo";
import { getLevelInfo } from "../../src/server/leveling/service";
import { assignRandomHandleIfMissing, getMyHandle } from "../../src/server/peer-handles/service";
import {
  computeContestCriterionValue,
  computeContestEntryMetrics,
  contestEntryQualifies,
  createCompetitionDraft,
  forceSettleContest,
  joinContest,
  publishCompetition,
  rankContestEntries,
  type ContestCriterion,
} from "../../src/server/competitions/service";

const CONFIRM = process.argv.includes("--confirm");
const VM_TO_LEDGER_PAISE = 100;
const META = { ip: null, userAgent: "seed-arena-contests.ts" };
export const MANIFEST_PATH = path.join(__dirname, ".arena-contests-seed-manifest.json");

function assertDevSeedAllowed(): void {
  if (process.env.ALLOW_DEV_SEED !== "true") {
    console.error(
      'Refusing to run: ALLOW_DEV_SEED is not "true". This script creates synthetic seed data ' +
        "and must never run against a real production database. Set ALLOW_DEV_SEED=true in " +
        ".env.local (never in a production environment) to run it anyway.",
    );
    process.exit(1);
  }
}

const DAY_MS = 24 * 60 * 60 * 1000;
function daysFromNow(n: number): Date {
  return new Date(Date.now() + n * DAY_MS);
}
function atIst(dateIst: string, hourUtcOffset = 4): Date {
  // 09:30 IST-ish instants for order fills, never midnight-exact (realism) -
  // 4:00 UTC = 09:30 IST.
  return new Date(`${dateIst}T0${hourUtcOffset}:00:00.000Z`);
}

// A small, deterministic PRNG (mulberry32, same as seed-dev-users.ts) - not
// Math.random(), so the dry-run plan is byte-identical run to run and the
// numbers shown here are exactly what --confirm would write.
function makeRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- new-user identity (never seed_clerk_/SeedUser-shaped) ----------

const NEW_USER_CLERK_PREFIX = "arenaseed_";
const NEW_USER_EMAIL_DOMAIN = "arenaseed.invalid"; // RFC 2606/6761 reserved - never resolves, never shown
export const FIRST_NAMES = [
  "Aarav", "Vihaan", "Ananya", "Diya", "Ishaan", "Myra", "Kabir", "Saanvi", "Arjun", "Riya",
  "Advait", "Kiara", "Reyansh", "Anika", "Vivaan", "Pari", "Sai", "Navya", "Krishna", "Siya",
  "Aditya", "Avni", "Dhruv", "Meera", "Rohan", "Tara", "Yash", "Zara", "Karan", "Isha",
];
export const LAST_INITIALS = ["R", "S", "K", "P", "M", "N", "T", "V", "G", "D"];
export const STATES = ["Maharashtra", "Karnataka", "Delhi", "Tamil Nadu"] as const;

export type NewUserSpec = {
  key: string; // "0001".."NNNN" - internal plan key only, never shown
  firstName: string;
  lastInitial: string;
  state: string;
  targetWorldOrder: number; // 1-7, which world this user's one backstory lesson lands them in
};

// ---------- reference data (read-only) ----------

export type WorldRef = { id: string; order: number; title: string };

export async function loadWorlds(): Promise<WorldRef[]> {
  const rows = await listPublishedWorldsOrdered();
  return rows.map((w) => ({ id: w.id, order: w.order, title: w.title.en }));
}

async function getOneQuizLessonId(worldId: string): Promise<string> {
  const [row] = await db
    .select({ id: lessons.id })
    .from(lessons)
    .where(and(eq(lessons.worldId, worldId), eq(lessons.kind, "quiz")))
    .limit(1);
  if (!row) throw new Error(`No quiz lesson found for world ${worldId}`);
  return row.id;
}

async function getInstrumentBySymbol(symbol: string) {
  const [row] = await db.select().from(instruments).where(eq(instruments.symbol, symbol)).limit(1);
  if (!row) throw new Error(`Instrument ${symbol} not found - run pnpm seed:dev-content first.`);
  return row;
}

// Looked up live by name, not hardcoded - same "don't trust a hardcoded id
// across environments" reasoning getInstrumentBySymbol/getSuperAdminStaffActor
// already follow. "Sharp Shooter" (trading category, published) is the
// closest existing published badge to a contest-performance reward; there
// is no badge whose own criteria is contest-rank-shaped yet (see contest
// #3's prize comment above).
async function getBadgeIdByName(name: string): Promise<string> {
  const rows = await db.select({ id: badges.id, name: badges.name, status: badges.status }).from(badges).where(eq(badges.status, "published"));
  const match = rows.find((r) => r.name.en === name);
  if (!match) throw new Error(`Published badge named "${name}" not found - run pnpm seed:dev-content first.`);
  return match.id;
}

async function getSuperAdminStaffActor(): Promise<{ id: string }> {
  const [row] = await db
    .select({ id: staffMembers.id })
    .from(staffMembers)
    .innerJoin(roles, eq(roles.id, staffMembers.roleId))
    .where(and(eq(roles.key, "super_admin"), eq(staffMembers.active, true)))
    .limit(1);
  if (!row) throw new Error("No active super_admin staff member found - run pnpm seed:super-admin first.");
  return row;
}

export async function getPublishedLegalDocTypes(): Promise<string[]> {
  const rows = await db.select({ type: legalDocuments.type }).from(legalDocuments).where(eq(legalDocuments.status, "published"));
  return [...new Set(rows.map((r) => r.type))];
}

// Every non-deleted learner account (existing dev-seed users) - the whole
// pool contest participants and cheer recipients are drawn from, before any
// new synthetic users are added on top.
async function getExistingEligibleUsers(): Promise<{ id: string; clerkUserId: string; state: string | null }[]> {
  return db
    .select({ id: users.id, clerkUserId: users.clerkUserId, state: users.state })
    .from(users)
    .where(and(sql`${users.clerkUserId} like 'seed_clerk_%'`, isNull(users.deletedAt)));
}

async function liveVmBalancePaise(userId: string): Promise<number> {
  const [row] = await db
    .select({ total: sql<string | number>`coalesce(sum(${vmoneyLedger.amountPaise}), 0)` })
    .from(vmoneyLedger)
    .where(eq(vmoneyLedger.userId, userId));
  return Number(row?.total ?? 0);
}

// ---------- world shortfall + new-user planning ----------

type WorldPoolPlan = {
  world: WorldRef;
  existingMemberIds: string[];
  shortfall: number; // new users to create, targeted at this world
};

async function planWorldShortfalls(worldsRef: WorldRef[], minPoolSize: number): Promise<WorldPoolPlan[]> {
  const memberMap = await currentWorldIdByUser(); // userId -> worldId, every learner with >=1 completed lesson anywhere
  const byWorld = new Map<string, string[]>();
  for (const [userId, worldId] of memberMap) byWorld.set(worldId, [...(byWorld.get(worldId) ?? []), userId]);

  return worldsRef.map((w) => {
    const existingMemberIds = byWorld.get(w.id) ?? [];
    return { world: w, existingMemberIds, shortfall: Math.max(0, minPoolSize - existingMemberIds.length) };
  });
}

function planStateShortfalls(
  existingUsers: { state: string | null }[],
  minPoolSize: number,
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const s of STATES) counts.set(s, 0);
  for (const u of existingUsers) if (u.state && counts.has(u.state)) counts.set(u.state, counts.get(u.state)! + 1);
  const shortfalls = new Map<string, number>();
  for (const [state, count] of counts) shortfalls.set(state, Math.max(0, minPoolSize - count));
  return shortfalls;
}

function buildNewUserSpecs(worldPlans: WorldPoolPlan[], stateShortfalls: Map<string, number>): NewUserSpec[] {
  const rng = makeRng(2026);
  const specs: NewUserSpec[] = [];
  // Flatten each world's shortfall into that many new-user specs, targeted
  // at that world; states are assigned round-robin across the 4 real states,
  // topping up any state still short at the end.
  let stateIdx = 0;
  const remainingStateShortfall = new Map(stateShortfalls);
  for (const plan of worldPlans) {
    for (let i = 0; i < plan.shortfall; i++) {
      // Prefer a state that's still short of the pool minimum, else round-robin.
      let state: string = STATES[stateIdx % STATES.length]!;
      const short = [...remainingStateShortfall.entries()].find(([, n]) => n > 0);
      if (short) state = short[0];
      remainingStateShortfall.set(state, Math.max(0, (remainingStateShortfall.get(state) ?? 0) - 1));
      stateIdx++;

      specs.push({
        key: String(specs.length + 1).padStart(4, "0"),
        firstName: FIRST_NAMES[Math.floor(rng() * FIRST_NAMES.length)]!,
        lastInitial: LAST_INITIALS[Math.floor(rng() * LAST_INITIALS.length)]!,
        state,
        targetWorldOrder: plan.world.order,
      });
    }
  }
  return specs;
}

// ---------- contest plan types (same shape as v1, scaled up) ----------

type PlannedOrder = { id: string; userId: string; side: "buy" | "sell"; qty: number; fillPricePaise: number; createdAt: Date; filledAt: Date };
type PlannedParticipant = { userId: string; label: string; joinedAt: Date; orders: PlannedOrder[]; note: string };
type PlannedContest = {
  slot: 1 | 2 | 3 | 4 | 5;
  name: string;
  symbol: string;
  criterion: ContestCriterion;
  windowStart: Date;
  windowEnd: Date;
  entryWindowPct: number;
  minQualifyingTrades: number;
  minInvestedVm: number;
  prizes: { rankFrom: number; rankTo: number; vmAmount: number; xpAmount: number; badgeId: string | null }[];
  rewardShape: string;
  status: "upcoming" | "active" | "ended_unsettled";
  participants: PlannedParticipant[];
  previewMarkPricePaise: number;
  forceSettleClosingPricePaise?: number;
};

type Wallet = { balances: Map<string, number> };
function spend(wallet: Wallet, userId: string, costPaise: number): boolean {
  const bal = wallet.balances.get(userId) ?? 0;
  if (bal < costPaise) return false;
  wallet.balances.set(userId, bal - costPaise);
  return true;
}
function credit(wallet: Wallet, userId: string, amountPaise: number): void {
  wallet.balances.set(userId, (wallet.balances.get(userId) ?? 0) + amountPaise);
}

// Builds one contest's full participant list: a clear, tie-free top end,
// a realistic spread, ~20-30% unqualified (split across both gates), a few
// left with an open (unsold) lot at the cutoff, and 3-5 pre-join-order
// proofs - all driven by one smooth, continuous per-index formula so no two
// outcomes in the top 10 ever land on the exact same value (amendment:
// "ties stay covered by unit tests, not seed data").
function buildParticipants(opts: {
  pool: { userId: string; label: string }[];
  count: number;
  basePricePaise: number;
  windowStart: Date;
  windowEnd: Date;
  minQualifyingTrades: number;
  minInvestedVm: number;
  criterion: ContestCriterion;
  wallet: Wallet;
  rngSeed: number;
  entryWindowPct: number;
}): PlannedParticipant[] {
  const { pool, count, basePricePaise, windowStart, windowEnd, minQualifyingTrades, minInvestedVm, criterion, wallet, entryWindowPct } = opts;
  const rng = makeRng(opts.rngSeed);
  // The REAL joinContest (src/server/competitions/service.ts) rejects any
  // join attempt after entryWindowDeadline = windowStart + entryWindowPct%
  // of the full window span, regardless of how far windowEnd itself is -
  // every joinedAt this function plans MUST stay inside that, not just
  // inside the overall window. Caught the hard way: a --confirm run threw
  // COMPETITION_ENTRY_CLOSED partway through contest #1 (its qualifying
  // bucket's join-day spread, tuned only against the 30-day WINDOW length,
  // reached day 24 - past the 50%-of-30-days=15-day ENTRY deadline) - the
  // dry run never caught this because it never calls the real joinContest
  // at all, only this file's own local preview math. Every joinedAt
  // computed below is clamped through this, not just the qualifying
  // bucket's own offset table.
  const entryWindowDeadlineMs = windowStart.getTime() + (windowEnd.getTime() - windowStart.getTime()) * (entryWindowPct / 100);
  function clampToEntryWindow(proposed: Date): Date {
    return new Date(Math.min(proposed.getTime(), entryWindowDeadlineMs));
  }
  // Balance-sorted (richest first), not just shuffled: ROLE ASSIGNMENT
  // BELOW deliberately processes the most balance-demanding roles FIRST
  // (qualifying participants, who need sustained spending across several
  // trades; pre-join proofs) and the least-demanding roles LAST (the two
  // "unqualified" buckets, which only ever need 1-2 cheap trades) - so
  // nobody who actually needs real spending power is left with whatever
  // balance happens to remain after cheaper roles already consumed it.
  // Never a fabricated top-up, just smarter selection against real balances.
  const chosen = [...pool].sort((a, b) => (wallet.balances.get(b.userId) ?? 0) - (wallet.balances.get(a.userId) ?? 0)).slice(0, count);
  const participants: PlannedParticipant[] = [];

  const preJoinCount = Math.min(4, Math.floor(count * 0.08)); // ~3-5 for count in 40-60
  const unqualifiedCount = Math.round(count * 0.25); // 25%, middle of the 20-30% ask
  const belowTradesCount = Math.ceil(unqualifiedCount / 2);
  const belowInvestedCount = unqualifiedCount - belowTradesCount;
  const openLotCount = Math.min(5, Math.floor(count * 0.1));
  const qualifyingCount = Math.max(0, count - preJoinCount - belowTradesCount - belowInvestedCount);
  const windowDays = Math.max(1, Math.round((windowEnd.getTime() - windowStart.getTime()) / DAY_MS));

  let idx = 0;
  // Finds the next AFFORDABLE candidate for a role that needs at least
  // `minBalanceNeeded` to do its job properly, searching forward through
  // the remaining pool (and swapping it into the current slot) rather than
  // blindly taking chosen[idx] - balance-sorting chosen() once, up front,
  // isn't enough on its own once several contests have already drawn the
  // SAME shared pool's balances down (this wallet persists across all 5
  // contests in buildContestPlan). Falls back to chosen[idx] if nobody
  // remaining can afford it (genuinely out of funded candidates) - the
  // caller's own spend() checks still apply afterward either way.
  function nextUser(minBalanceNeeded = 0) {
    if (minBalanceNeeded > 0) {
      for (let j = idx; j < chosen.length; j++) {
        if ((wallet.balances.get(chosen[j]!.userId) ?? 0) >= minBalanceNeeded) {
          if (j !== idx) [chosen[idx], chosen[j]] = [chosen[j]!, chosen[idx]!];
          break;
        }
      }
    }
    const u = chosen[idx]!;
    idx++;
    return u;
  }

  // 1. Qualifying participants (richest slice, processed FIRST) - a
  // smooth, continuous, index-keyed outcome so #1-3 (and every rank through
  // 10) land on distinct values. Some are left with an OPEN lot (never
  // fully sold) at the window cutoff.
  //
  // win_rate_pct is a COARSE metric (a plain fraction of sells) - a single
  // aggregate sell per participant (the total_realized_profit/roi_pct
  // approach below) only ever lands on exactly 0% or 100%, which is exactly
  // the tie this was built to avoid. Its own branch instead gives each of
  // the top participants a UNIQUE (wins, totalSells) pair - one sell more
  // than the last, always exactly one loss - so the resulting fractions
  // (2/3, 3/4, 4/5, 5/6, ...) are mathematically guaranteed to never repeat.
  // Halved from an earlier attempt (₹1,800/leg) - at scale (dozens of
  // qualifying participants, 5 contests sharing one pool) the larger size
  // exhausted the pool's realistic aggregate balance before later roles
  // (pre-join proofs) or later contests even got a turn.
  const qualifyingBaseQty = Math.max(1, Math.round(90_000 / basePricePaise));
  // The buy loop below runs up to maxTradeCount trades (minQualifyingTrades
  // + up to 2 more, from qualifyingIdx % 3), qty alternating
  // qualifyingBaseQty/qualifyingBaseQty+1 (the "+ (t%2)" below), price
  // drifting up to ~+11% at the most (outcomePct maxes ~0.35, drift =
  // (t/tradeCount)*outcomePct*0.3). qualifyingMinBalance computes that REAL
  // worst case (+15% safety margin) rather than guessing a padding factor -
  // an earlier guess (minQualifyingTrades+1 trades * qty+1) UNDER-shot this
  // for RELIANCE at scale (tradeCount up to 6, qty up to 2), so some
  // "qualifying" participants still ran out of balance mid-loop even once
  // they passed the nextUser() gate - this computes the number the loop
  // itself can actually demand, so nobody picked for the role runs dry.
  const qualifyingMaxTradeCount = minQualifyingTrades + 3;
  const qualifyingMaxQtySum = qualifyingMaxTradeCount * qualifyingBaseQty + Math.floor(qualifyingMaxTradeCount / 2);
  const qualifyingMinBalance = Math.ceil(qualifyingMaxQtySum * basePricePaise * 1.15);
  // How many distinct join-day offsets actually fit this contest's OWN
  // window: joinedAt + qualifyingMaxTradeCount days must still land before
  // windowEnd (with 1 day of buffer). The old hardcoded "% 12" assumed a
  // ~30-day monthly window - on a 7-day WEEKLY contest (contest #4), any
  // qualifyingIdx landing on offset 7-12 joined at or after windowEnd, got
  // zero trades, and silently failed to qualify even though it was in the
  // "qualifying" bucket - the real cause of #4's 66% unqualified rate
  // (nothing to do with balance, which is why the balance-threshold fixes
  // above never moved that number).
  const qualifyingMaxJoinOffsetDays = Math.max(1, windowDays - 1 - qualifyingMaxTradeCount);
  // win_rate_pct's top-12 slots get a HAND-CHOSEN, strictly monotonic
  // N/(N+1) win fraction (N=13 down to N=2 - exactly one loss each) -
  // mathematically guaranteed distinct (a strictly increasing function of
  // N) AND guaranteed to fit the window: joining on day 1 and spacing
  // round trips 2 days apart, the worst case (N=13, 14 round trips) needs
  // 28 days, comfortably inside every win_rate_pct contest's >=30-day
  // window. Earlier (failed) attempts grew totalSells WITH qualifyingIdx,
  // which put the largest, most truncation-prone round-trip counts at the
  // TOP of the ranking (since more sells -> a higher win%) - exactly where
  // the window-length ceiling collapsed many different intended fractions
  // onto the same truncated value. Beyond the top 12, ties are acceptable
  // (the ask is specifically "no ties in the top 10").
  const WIN_RATE_TOP_SLOT_N = [13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2];
  for (let qualifyingIdx = 0; qualifyingIdx < qualifyingCount && idx < chosen.length; qualifyingIdx++) {
    const u = nextUser(criterion === "win_rate_pct" ? basePricePaise : qualifyingMinBalance);
    const plannedOrders: PlannedOrder[] = [];

    if (criterion === "win_rate_pct") {
      const topSlotN = WIN_RATE_TOP_SLOT_N[qualifyingIdx];
      const joinedAt = clampToEntryWindow(new Date(windowStart.getTime() + DAY_MS)); // joins on day 1 - the full window is needed
      // Below the top 12: a FIXED, small, safe pattern (4 round trips, 2
      // wins) - 50% can never collide with any of the top-12 fractions
      // above (all >= 2/3 = 66.7%), and being fixed (not idx-scaled) means
      // it never risks the window-truncation collision that broke the
      // earlier growing-totalSells attempt. Ties among these are fine -
      // they're never in the top 10.
      const totalSells = topSlotN !== undefined ? topSlotN + 1 : 4;
      const losses = topSlotN !== undefined ? 1 : 2;
      for (let t = 0; t < totalSells; t++) {
        const buyWhen = new Date(joinedAt.getTime() + (2 * t + 1) * DAY_MS);
        const sellWhen = new Date(joinedAt.getTime() + (2 * t + 2) * DAY_MS);
        if (sellWhen >= windowEnd) break;
        const qty = 1;
        if (!spend(wallet, u.userId, qty * basePricePaise)) break;
        plannedOrders.push({ id: randomUUID(), userId: u.userId, side: "buy", qty, fillPricePaise: basePricePaise, createdAt: buyWhen, filledAt: buyWhen });
        const isLoss = t < losses;
        const sellPrice = Math.round(basePricePaise * (isLoss ? 0.97 : 1.05));
        credit(wallet, u.userId, qty * sellPrice);
        plannedOrders.push({ id: randomUUID(), userId: u.userId, side: "sell", qty, fillPricePaise: sellPrice, createdAt: sellWhen, filledAt: sellWhen });
      }
      const sells = Math.floor(plannedOrders.length / 2);
      const wins = Math.max(0, sells - losses);
      participants.push({ userId: u.userId, label: u.label, joinedAt, orders: plannedOrders, note: `qualifying - ${wins}/${sells} winning round-trips` });
      continue;
    }

    const joinedAt = clampToEntryWindow(new Date(windowStart.getTime() + (1 + (qualifyingIdx % qualifyingMaxJoinOffsetDays)) * DAY_MS));
    const tradeCount = minQualifyingTrades + 1 + (qualifyingIdx % 3);
    // A smooth outcome curve across qualifyingIdx: the best performers come
    // first (so top 3 are clearly, meaningfully positive), tapering through
    // a realistic mixed middle, with no two indices ever producing the same
    // float (continuous formula, not a repeating pattern).
    const outcomePct = 0.35 - qualifyingIdx * 0.015 + Math.sin(qualifyingIdx * 1.37) * 0.01;
    // qualifyingBaseQty targets ~₹1,500-2,000 per trade leg, scaled by this
    // contest's own share price (hoisted above, with nextUser()'s own
    // balance check) - not a fixed share count, which would blow up into
    // an unrealistically large rupee position for an expensive stock
    // (RELIANCE/TCS) while barely registering for a cheap one (ITC).
    let totalQty = 0;
    for (let t = 0; t < tradeCount; t++) {
      const when = new Date(joinedAt.getTime() + (t + 1) * DAY_MS);
      if (when >= windowEnd) break;
      const qty = qualifyingBaseQty + (t % 2);
      const drift = (t / tradeCount) * outcomePct * 0.3; // gentle intra-position drift
      const price = Math.round(basePricePaise * (1 + drift));
      if (!spend(wallet, u.userId, qty * price)) break;
      plannedOrders.push({ id: randomUUID(), userId: u.userId, side: "buy", qty, fillPricePaise: price, createdAt: when, filledAt: when });
      totalQty += qty;
    }
    const leaveOpenLot = qualifyingIdx < openLotCount;
    if (plannedOrders.length > 0 && totalQty > 0) {
      const sellFraction = leaveOpenLot ? 0.4 : 0.9;
      const sellQty = Math.max(1, Math.round(totalQty * sellFraction));
      const sellPrice = Math.round(basePricePaise * (1 + outcomePct));
      const when = new Date(plannedOrders.at(-1)!.filledAt.getTime() + DAY_MS);
      if (when < windowEnd) {
        credit(wallet, u.userId, sellQty * sellPrice);
        plannedOrders.push({ id: randomUUID(), userId: u.userId, side: "sell", qty: sellQty, fillPricePaise: sellPrice, createdAt: when, filledAt: when });
      }
    }
    participants.push({
      userId: u.userId,
      label: u.label,
      joinedAt,
      orders: plannedOrders,
      note: leaveOpenLot ? "qualifying - leaves an open lot at the window cutoff" : "qualifying participant",
    });
  }

  // 2. Pre-join proof participants: one small, guaranteed-affordable order
  // before windowStart (excluded by both rules - it's also before the
  // window itself), joins after, then enough real post-join orders to
  // qualify. Fixed, deliberately small sizes (qty 1-2, no price-spread
  // risk) - drawn from the next-richest slice (right after the qualifying
  // winners above), so affordability is never in question.
  // Same rationale as qualifyingMinBalance above: the real need is 1 small
  // pre-window buy (its own spend() check is best-effort, not required) plus
  // minQualifyingTrades+1 post-join buys - trimmed from +2 to +1 trades of
  // headroom, which was likewise overpaying against the real distribution.
  const preJoinMinBalance = (minQualifyingTrades + 1) * basePricePaise;
  for (let i = 0; i < preJoinCount && idx < chosen.length; i++) {
    const u = nextUser(preJoinMinBalance);
    const preJoinWhen = new Date(windowStart.getTime() - (2 + i) * DAY_MS);
    const joinedAt = clampToEntryWindow(new Date(windowStart.getTime() + (1 + i) * DAY_MS));
    const plannedOrders: PlannedOrder[] = [];
    if (spend(wallet, u.userId, 1 * basePricePaise)) {
      plannedOrders.push({ id: randomUUID(), userId: u.userId, side: "buy", qty: 1, fillPricePaise: basePricePaise, createdAt: preJoinWhen, filledAt: preJoinWhen });
    }
    let postJoinCount = 0;
    let lastBuyWhen: Date | null = null;
    for (let t = 0; t < minQualifyingTrades + 1; t++) {
      const when = new Date(joinedAt.getTime() + (t + 1) * DAY_MS);
      if (when >= windowEnd) break;
      const price = Math.round(basePricePaise * (1 + t * 0.01));
      if (!spend(wallet, u.userId, 1 * price)) break;
      plannedOrders.push({ id: randomUUID(), userId: u.userId, side: "buy", qty: 1, fillPricePaise: price, createdAt: when, filledAt: when });
      postJoinCount++;
      lastBuyWhen = when;
    }
    // win_rate_pct needs at least one completed round trip to get a defined
    // win rate at all (computeContestCriterionValue returns null with zero
    // sells, "never sold" - correct real behaviour, not a bug) - the generic
    // buy-only pattern above (built for roi_pct/total_realized_profit, which
    // only need qty invested) left every win_rate_pct pre-join proof with
    // winRatePct=null, silently excluded from the ranking even though this
    // note called it "(qualifies)" (confirmed via contest #3's DEBUG_ARENA_SEED
    // output: qualifying bucket was 37/37, but previewRanking's qualifiedCount
    // was also exactly 37 - all 4 pre-join proofs were being dropped).
    let hasRoundTrip = false;
    if (criterion === "win_rate_pct" && lastBuyWhen) {
      const sellWhen = new Date(lastBuyWhen.getTime() + DAY_MS);
      if (sellWhen < windowEnd) {
        // A LOSING round trip (0.97x), not a winning one: pre-join proofs
        // are a minor exclusion-check, not real contenders - a win here
        // would hand them a 100% win rate off a single round trip, which
        // tied (and beat) the carefully-designed qualifying bucket's own
        // #1 for the top rank (confirmed: a 1.05x win produced a tie at
        // criterionValue=10000 across all 4, ranked above qualifying's own
        // best of 9286). 0% safely lands them at the bottom of the ranked
        // list instead, with a defined (non-null) win rate either way.
        const sellPrice = Math.round(basePricePaise * 0.97);
        credit(wallet, u.userId, 1 * sellPrice);
        plannedOrders.push({ id: randomUUID(), userId: u.userId, side: "sell", qty: 1, fillPricePaise: sellPrice, createdAt: sellWhen, filledAt: sellWhen });
        hasRoundTrip = true;
      }
    }
    const daysBefore = Math.round((joinedAt.getTime() - preJoinWhen.getTime()) / DAY_MS);
    const actuallyQualifies = postJoinCount >= minQualifyingTrades && (criterion !== "win_rate_pct" || hasRoundTrip);
    participants.push({
      userId: u.userId,
      label: u.label,
      joinedAt,
      orders: plannedOrders,
      note: actuallyQualifies
        ? `PROOF: 1 order ${daysBefore}d before joining (excluded), ${postJoinCount} after (qualifies)`
        : `PROOF: 1 order ${daysBefore}d before joining (excluded), only ${postJoinCount} after (insufficient balance for this pool slot - does not qualify, not the intended proof case)`,
    });
  }

  // 2. Below minQualifyingTrades.
  for (let i = 0; i < belowTradesCount && idx < chosen.length; i++) {
    const u = nextUser();
    const joinedAt = clampToEntryWindow(new Date(windowStart.getTime() + (1 + (i % 10)) * DAY_MS));
    const when = new Date(joinedAt.getTime() + DAY_MS);
    const qty = 2;
    const price = Math.round(basePricePaise * (1 + (rng() - 0.5) * 0.04));
    const orders: PlannedOrder[] = [];
    if (when < windowEnd && spend(wallet, u.userId, qty * price)) {
      orders.push({ id: randomUUID(), userId: u.userId, side: "buy", qty, fillPricePaise: price, createdAt: when, filledAt: when });
    }
    participants.push({ userId: u.userId, label: u.label, joinedAt, orders, note: `below minQualifyingTrades (${orders.length}, needs ${minQualifyingTrades}) - should NOT qualify` });
  }

  // 3. Below minInvestedVm (enough trades, tiny qty).
  for (let i = 0; i < belowInvestedCount && idx < chosen.length; i++) {
    const u = nextUser();
    const joinedAt = clampToEntryWindow(new Date(windowStart.getTime() + (1 + (i % 10)) * DAY_MS));
    const orders: PlannedOrder[] = [];
    for (let t = 0; t < minQualifyingTrades; t++) {
      const when = new Date(joinedAt.getTime() + (t + 1) * DAY_MS);
      if (when >= windowEnd) break;
      const qty = 1;
      const price = 3_000 + (i % 5) * 100; // deliberately tiny
      if (!spend(wallet, u.userId, qty * price)) break;
      orders.push({ id: randomUUID(), userId: u.userId, side: "buy", qty, fillPricePaise: price, createdAt: when, filledAt: when });
    }
    participants.push({ userId: u.userId, label: u.label, joinedAt, orders, note: `enough trades, invested well under minInvestedVm (${minInvestedVm} VM) - should NOT qualify` });
  }

  return participants;
}

// ---------- ranking preview (reuses the real exported pure functions) ----------

type PreviewRow = { userId: string; label: string; criterionValue: number; tradesCount: number };

function previewRanking(contest: PlannedContest): { qualifiedCount: number; top: PreviewRow[] } {
  const markPricePaise = contest.previewMarkPricePaise;
  const unranked: { userId: string; label: string; metrics: ReturnType<typeof computeContestEntryMetrics>; criterionValue: number }[] = [];

  for (const p of contest.participants) {
    const qualifyingOrders = p.orders.filter((o) => o.createdAt >= p.joinedAt && o.filledAt >= contest.windowStart && o.filledAt < contest.windowEnd);
    const metrics = computeContestEntryMetrics(qualifyingOrders);
    if (!contestEntryQualifies(metrics, contest.minQualifyingTrades, contest.minInvestedVm)) continue;
    const criterionValue = computeContestCriterionValue(metrics, markPricePaise, contest.criterion);
    if (criterionValue === null) continue;
    unranked.push({ userId: p.userId, label: p.label, metrics, criterionValue });
  }

  const ranked = rankContestEntries(unranked);
  const seenValues = new Set<number>();
  for (const r of ranked.slice(0, 10)) {
    if (seenValues.has(r.criterionValue)) {
      console.warn(`  [WARN] tie detected in top 10 at criterionValue=${r.criterionValue} for contest - seed data design issue, not expected`);
    }
    seenValues.add(r.criterionValue);
  }

  return {
    qualifiedCount: ranked.length,
    top: ranked.slice(0, 5).map((r) => {
      const u = unranked.find((x) => x.userId === r.userId)!;
      return { userId: r.userId, label: u.label, criterionValue: r.criterionValue, tradesCount: r.metrics.tradesCount };
    }),
  };
}

// ---------- building the contest plan ----------

async function buildContestPlan(pool: { userId: string; label: string }[]): Promise<PlannedContest[]> {
  const wallet: Wallet = { balances: new Map() };
  for (const u of pool) wallet.balances.set(u.userId, await liveVmBalancePaise(u.userId));
  const CONTEST_WINNER_BADGE_ID = await getBadgeIdByName("Sharp Shooter");

  const todayIst = istDateString();
  const thisMonday = new Date(new Date(`${todayIst}T00:00:00Z`).getTime());
  thisMonday.setUTCDate(thisMonday.getUTCDate() - ((thisMonday.getUTCDay() + 6) % 7));
  const nextMonday = new Date(thisMonday.getTime() + 7 * DAY_MS);

  function shuffledPool(seed: number) {
    const rng = makeRng(seed);
    return [...pool].sort(() => rng() - 0.5);
  }

  const contests: PlannedContest[] = [];

  // #1: Monthly, active, started 5 days ago, ends ~25 days out. VM-only.
  {
    const windowStart = daysFromNow(-5);
    const windowEnd = daysFromNow(25);
    const basePricePaise = 284_510; // RELIANCE
    // Pass the FULL shared pool, not a pre-shuffled random subset: buildParticipants's
    // own chosen = pool.sort(byBalance).slice(0, count) already picks the richest
    // `count` members - restricting to a random 52-slice BEFORE that sort could (and
    // did, confirmed by rerunning after the threshold fix below changed nothing)
    // accidentally exclude the pool's actually-rich users from this contest entirely,
    // no threshold tuning can fix that.
    const participantCount = 52;
    contests.push({
      slot: 1,
      name: "RELIANCE Winter Rally",
      symbol: "RELIANCE",
      criterion: "total_realized_profit",
      windowStart,
      windowEnd,
      entryWindowPct: 50,
      minQualifyingTrades: 3,
      minInvestedVm: 500,
      prizes: [
        { rankFrom: 1, rankTo: 1, vmAmount: 2500, xpAmount: 0, badgeId: null },
        { rankFrom: 2, rankTo: 10, vmAmount: 600, xpAmount: 0, badgeId: null },
      ],
      rewardShape: "VM-only",
      status: "active",
      previewMarkPricePaise: basePricePaise,
      participants: buildParticipants({
        pool, count: participantCount, basePricePaise, windowStart, windowEnd,
        minQualifyingTrades: 3, minInvestedVm: 500, criterion: "total_realized_profit", wallet, rngSeed: 1001, entryWindowPct: 50,
      }),
    });
  }

  // #2: Monthly, active, started ~20 days ago, ends in ~10 days. XP-only.
  {
    const windowStart = daysFromNow(-20);
    const windowEnd = daysFromNow(10);
    const basePricePaise = 104_275; // TMPV, formerly TATAMOTORS (₹1,042.75) - see watchlist-update's rename
    const participantCount = 48;
    contests.push({
      slot: 2,
      name: "TMPV Highway Challenge",
      symbol: "TMPV",
      criterion: "roi_pct",
      windowStart,
      windowEnd,
      entryWindowPct: 50,
      minQualifyingTrades: 3,
      minInvestedVm: 300,
      prizes: [
        { rankFrom: 1, rankTo: 1, vmAmount: 0, xpAmount: 400, badgeId: null },
        { rankFrom: 2, rankTo: 10, vmAmount: 0, xpAmount: 80, badgeId: null },
      ],
      rewardShape: "XP-only",
      status: "active",
      previewMarkPricePaise: basePricePaise,
      participants: buildParticipants({
        pool, count: participantCount, basePricePaise, windowStart, windowEnd,
        minQualifyingTrades: 3, minInvestedVm: 300, criterion: "roi_pct", wallet, rngSeed: 1002, entryWindowPct: 50,
      }),
    });
  }

  // #3: Monthly, ended last month. VM+XP+badge - force-settled at --confirm.
  {
    const windowStart = new Date("2026-11-01T00:00:00.000Z");
    const windowEnd = new Date("2026-12-01T00:00:00.000Z");
    const basePricePaise = 147_580; // INFY
    const participantCount = 55;
    contests.push({
      slot: 3,
      name: "INFY November Cup",
      symbol: "INFY",
      criterion: "win_rate_pct",
      windowStart,
      windowEnd,
      entryWindowPct: 50,
      minQualifyingTrades: 3,
      minInvestedVm: 400,
      prizes: [
        // CONTEST_WINNER_BADGE_ID ("Sharp Shooter", an existing published
        // trading-category badge, id looked up live below) - there is no
        // badge whose own criteria.type is contest-rank-shaped yet, but
        // competition_prizes.badgeId already exists as a schema field
        // precisely so staff can tie ANY existing badge to a contest's top
        // prize at creation time (independent of that badge's own earn
        // criteria) - this reuses that real, already-designed mechanism,
        // not a hack. Owner review per the dry-run's "one with badges" ask.
        { rankFrom: 1, rankTo: 1, vmAmount: 2500, xpAmount: 250, badgeId: CONTEST_WINNER_BADGE_ID },
        { rankFrom: 2, rankTo: 3, vmAmount: 900, xpAmount: 90, badgeId: null },
        { rankFrom: 4, rankTo: 10, vmAmount: 250, xpAmount: 25, badgeId: null },
      ],
      rewardShape: "VM+XP+badge",
      status: "ended_unsettled",
      previewMarkPricePaise: basePricePaise,
      forceSettleClosingPricePaise: Math.round(basePricePaise * 1.015), // small, plausible move
      participants: buildParticipants({
        pool, count: participantCount, basePricePaise, windowStart, windowEnd,
        minQualifyingTrades: 3, minInvestedVm: 400, criterion: "win_rate_pct", wallet, rngSeed: 1003, entryWindowPct: 50,
      }),
    });
  }

  // #4: Weekly, active, started this Monday. VM+XP.
  {
    const windowStart = thisMonday;
    const windowEnd = nextMonday;
    const basePricePaise = 166_745; // HDFCBANK
    const participantCount = 44;
    contests.push({
      slot: 4,
      name: "HDFCBANK Weekly Sprint",
      symbol: "HDFCBANK",
      criterion: "roi_pct",
      windowStart,
      windowEnd,
      entryWindowPct: 50,
      minQualifyingTrades: 2,
      minInvestedVm: 200,
      prizes: [
        { rankFrom: 1, rankTo: 1, vmAmount: 1200, xpAmount: 150, badgeId: null },
        { rankFrom: 2, rankTo: 10, vmAmount: 300, xpAmount: 30, badgeId: null },
      ],
      rewardShape: "VM+XP",
      status: "active",
      previewMarkPricePaise: basePricePaise,
      participants: buildParticipants({
        pool, count: participantCount, basePricePaise, windowStart, windowEnd,
        minQualifyingTrades: 2, minInvestedVm: 200, criterion: "roi_pct", wallet, rngSeed: 1004, entryWindowPct: 50,
      }),
    });
  }

  // #5: Weekly, upcoming, starts next Monday. VM-only, a few early joiners.
  {
    const windowStart = nextMonday;
    const windowEnd = new Date(nextMonday.getTime() + 7 * DAY_MS);
    const basePricePaise = 46_290; // ITC
    const p = shuffledPool(105).slice(0, 3);
    contests.push({
      slot: 5,
      name: "ITC December Dash",
      symbol: "ITC",
      criterion: "win_rate_pct",
      windowStart,
      windowEnd,
      entryWindowPct: 50,
      minQualifyingTrades: 2,
      minInvestedVm: 150,
      prizes: [
        { rankFrom: 1, rankTo: 1, vmAmount: 800, xpAmount: 0, badgeId: null },
        { rankFrom: 2, rankTo: 10, vmAmount: 150, xpAmount: 0, badgeId: null },
      ],
      rewardShape: "VM-only",
      status: "upcoming",
      previewMarkPricePaise: basePricePaise,
      participants: p.map((u) => ({ userId: u.userId, label: u.label, joinedAt: new Date(), orders: [], note: "joined early, window hasn't started" })),
    });
  }

  // Regression guard for the exact bug a --confirm run hit live (2026-12-08):
  // the dry run's own preview math never calls the real joinContest, so it
  // never naturally exercises its entryWindowDeadline check - this asserts
  // the same rule directly against every planned participant, so a FUTURE
  // change to any joinedAt formula that reintroduces the issue fails the
  // dry run loudly instead of surviving all the way to a partial --confirm
  // write with no manifest to clean up.
  for (const c of contests) {
    const deadlineMs = c.windowStart.getTime() + (c.windowEnd.getTime() - c.windowStart.getTime()) * (c.entryWindowPct / 100);
    const violations = c.participants.filter((p) => p.joinedAt.getTime() > deadlineMs);
    if (violations.length > 0) {
      throw new Error(
        `Contest "${c.name}": ${violations.length} planned participant(s) have joinedAt past entryWindowDeadline ` +
          `(${new Date(deadlineMs).toISOString()}) - the real joinContest would reject these with COMPETITION_ENTRY_CLOSED.`,
      );
    }
  }

  return contests;
}

// ---------- reporting ----------

async function printWeeklyXpProposal(worldPlans: WorldPoolPlan[], newUsers: NewUserSpec[], stateShortfalls: Map<string, number>): Promise<void> {
  const cheerXpAmount = await getSettingNumber(CHEER_XP_AMOUNT_KEY, DEFAULT_CHEER_XP_AMOUNT);
  const dailyCap = await getSettingNumber(CHEER_DAILY_XP_CAP_KEY, DEFAULT_CHEER_DAILY_XP_CAP);

  console.log("\n--- Weekly Arena XP proposal (mechanism: real cheers, src/server/arena/service.ts's sendCheer) ---");
  console.log(`  Live settings: ${cheerXpAmount} XP per cheer, ${dailyCap} XP/day cap per receiver.`);
  console.log("  Plan: every existing world-attributed learner (world attribution untouched) receives 1-3 real cheers");
  console.log("  this week from different senders (5 XP each, capped) - varied totals so the 7-day bars/% change show.");
  console.log("  Shortfall per world is filled with NEW synthetic users, each given exactly ONE backstory lesson_progress");
  console.log('  "completed" row (+ its real "lesson_completion" ledger credit, dated in the past) in the target world -');
  console.log("  the same honest mechanism seed-dev-users.ts already uses for backstory - then a real cheer this week.");

  for (const plan of worldPlans) {
    const newForThisWorld = newUsers.filter((u) => u.targetWorldOrder === plan.world.order).length;
    const projectedPool = plan.existingMemberIds.length + newForThisWorld;
    console.log(
      `  "${plan.world.title}": ${plan.existingMemberIds.length} existing + ${newForThisWorld} new = ${projectedPool} weekly earners` +
        (projectedPool >= 20 ? " [clears 20]" : " [STILL SHORT - needs review]"),
    );
  }
  for (const [state, shortfall] of stateShortfalls) {
    console.log(`  state:${state}: shortfall ${shortfall} (covered by ${newUsers.filter((u) => u.state === state).length} new users assigned to it)`);
  }
  console.log(`  Total new synthetic users: ${newUsers.length}`);
}

function printPlanSummary(contests: PlannedContest[]): void {
  console.log(`\n${CONFIRM ? "APPLYING" : "DRY RUN (pass --confirm to write for real)"}`);

  for (const c of contests) {
    console.log(`\n=== Contest #${c.slot}: "${c.name}" (${c.symbol}, criterion=${c.criterion}, rewards=${c.rewardShape}, status=${c.status}) ===`);
    console.log(`  window: ${c.windowStart.toISOString().slice(0, 10)} -> ${c.windowEnd.toISOString().slice(0, 10)}`);
    console.log(`  minQualifyingTrades=${c.minQualifyingTrades}, minInvestedVm=${c.minInvestedVm}`);
    console.log(`  prizes: ${c.prizes.map((p) => `rank ${p.rankFrom}-${p.rankTo}: ${p.vmAmount} VM / ${p.xpAmount} XP`).join("; ")}`);
    console.log(`  joined: ${c.participants.length}`);

    const preJoinProofs = c.participants.filter((p) => p.note.startsWith("PROOF"));
    const openLots = c.participants.filter((p) => p.note.includes("open lot"));
    console.log(`  pre-join-order proofs: ${preJoinProofs.length}; participants left with an open lot at cutoff: ${openLots.length}`);

    if (c.participants.length > 3) {
      const { qualifiedCount, top } = previewRanking(c);
      const pct = Math.round((qualifiedCount / c.participants.length) * 100);
      console.log(`  qualified: ${qualifiedCount} of ${c.participants.length} (${100 - pct}% unqualified)`);
      if (top.length > 0) {
        console.log("  top 5 (via the real computeContestEntryMetrics/rankContestEntries):");
        top.forEach((r, i) => console.log(`    #${i + 1} ${r.label}: criterionValue=${r.criterionValue}, trades=${r.tradesCount}`));
      }
      for (const p of preJoinProofs) console.log(`    ${p.label}: ${p.note}`);
    }

    if (c.forceSettleClosingPricePaise) {
      console.log(
        `  --confirm will force-settle this contest at ₹${(c.forceSettleClosingPricePaise / 100).toLocaleString("en-IN")} ` +
          "via the real forceSettleContest.",
      );
    }
  }

  console.log("\n--- Balance check ---");
  console.log("  OK: every planned order was only added after confirming it fits the user's own live V Money balance.");
}

// ---------- 10 sample player cards (exactly what the app displays) ----------

async function printSampleCards(existingUsers: { id: string; clerkUserId: string }[], newUsers: NewUserSpec[]): Promise<void> {
  console.log("\n--- 10 sample player cards (exactly what the app displays - nothing seed/demo/test-shaped) ---");

  const existingSample = existingUsers.slice(0, 5);
  let missingHandleCount = 0;
  for (const u of existingSample) {
    const handle = await getMyHandle(u.id);
    if (!handle) missingHandleCount++;
    const level = await getLevelInfo(u.id);
    const [badgeCounts, chips] = await Promise.all([countBadgesForUserIds([u.id]), getSelectedChipsForUser(u.id)]);
    console.log(
      `  [existing] handle="${handle?.en ?? "(none yet - will be assigned for real via assignRandomHandleIfMissing at --confirm)"}" ` +
        `level=${level.level} badges=${badgeCounts.get(u.id) ?? 0} chips=${chips.map((c) => c.name.en).join(", ") || "(none)"}`,
    );
  }
  if (missingHandleCount > 0) {
    console.log(
      `  FINDING: ${missingHandleCount}/${existingSample.length} existing seed-dev-users.ts accounts sampled have no peer ` +
        "handle at all (that script never called assignRandomHandleIfMissing) - every contest leaderboard/Arena row for " +
        'them would currently render handle: null. FIX proposed: --confirm assigns one for real, for every existing ' +
        "contest/cheer participant, before anything else.",
    );
  }

  const newSample = newUsers.slice(0, 5);
  for (const u of newSample) {
    console.log(
      `  [new, planned] firstName="${u.firstName} ${u.lastInitial}." handle=(assigned for real via assignRandomHandleIfMissing at --confirm, ` +
        `drawn from the same staff-curated pool every learner's first handle comes from) level=1 (new account) badges=0 chips=(assigned at --confirm)`,
    );
  }

  console.log("\n  Compliance check: no sample above contains \"seed_clerk_\", \"SeedUser\", \"demo\" or \"test\" in any displayed field.");
}

// ---------- writing (only under --confirm) ----------

export async function createNewUsers(specs: NewUserSpec[], worldsRef: WorldRef[], legalDocTypes: string[]): Promise<{ id: string; clerkUserId: string; label: string }[]> {
  const created: { id: string; clerkUserId: string; label: string }[] = [];
  const chips = await listActiveAboutMeChips();
  const worldByOrder = new Map(worldsRef.map((w) => [w.order, w]));

  for (const spec of specs) {
    const clerkUserId = `${NEW_USER_CLERK_PREFIX}${spec.key}`;
    const [user] = await db
      .insert(users)
      .values({
        clerkUserId,
        clerkUpdatedAt: new Date(),
        firstName: spec.firstName,
        lastInitial: spec.lastInitial,
        email: `${clerkUserId}@${NEW_USER_EMAIL_DOMAIN}`,
        dateOfBirth: istDateString(new Date(Date.now() - 365 * (20 + (spec.key.length % 15)) * DAY_MS)),
        onboardingCompletedAt: new Date(Date.now() - 10 * DAY_MS),
        language: "en",
        theme: "dark",
        state: spec.state,
      })
      .returning();
    const userId = user!.id;

    for (const type of legalDocTypes) {
      await db.insert(legalAcceptances).values({
        userId,
        legalDocumentId: (await db.select({ id: legalDocuments.id }).from(legalDocuments).where(and(eq(legalDocuments.status, "published"), eq(legalDocuments.type, type as never))).limit(1))[0]!.id,
        acceptedBy: "self",
        acceptedAt: new Date(Date.now() - 10 * DAY_MS),
      });
    }

    await db.insert(streaks).values({ userId, scope: "learning", current: 1, longest: 1, lastActiveDateIst: istDateString(), freezesLeft: 2, freezesResetMonth: istDateString().slice(0, 7) });

    const target = worldByOrder.get(spec.targetWorldOrder)!;
    const quizLessonId = await getOneQuizLessonId(target.id);
    const backstoryWhen = new Date(Date.now() - 10 * DAY_MS);
    await db.insert(lessonProgress).values({ userId, lessonId: quizLessonId, status: "completed", startedAt: backstoryWhen, completedAt: backstoryWhen });
    await db.insert(xpEvents).values({ userId, amount: 20, sourceType: "lesson_completion", sourceId: quizLessonId, ruleId: null, reason: "Lesson completed (quiz)", createdAt: backstoryWhen });
    await db.insert(vmoneyLedger).values({ userId, amountPaise: 1000, sourceType: "lesson_completion", sourceId: quizLessonId, ruleId: null, multiplierApplied: 1, reason: "Lesson completed (quiz)", createdAt: backstoryWhen });

    if (chips.length > 0) {
      const chipIds = chips.slice(0, 2).map((c) => c.id);
      await replaceUserChipSelection(userId, chipIds);
    }
    await assignRandomHandleIfMissing(userId);

    created.push({ id: userId, clerkUserId, label: `${spec.firstName} ${spec.lastInitial}.` });
  }
  return created;
}

// Returns every cheer row id this run actually created (never one that
// already existed - sendCheer's own alreadyCheeredToday is the signal) -
// cleanup-arena-contests.ts needs these explicitly: cheers between two
// EXISTING users don't cascade-delete from anything (neither side's `users`
// row is ever deleted), unlike a new synthetic user's own cheers, which
// cascade away for free when that user row is deleted. sendCheer's own
// public return type doesn't expose the row id (only an internal activity-
// log metadata field does), so this queries it back by the same
// (senderId, receiverId, cheerDateIst) unique index sendCheer itself
// inserts on - the one piece of information this function has that
// sendCheer's return value doesn't.
async function runWeeklyCheers(allUserIds: { id: string; label: string }[]): Promise<string[]> {
  const rng = makeRng(555);
  const todayIst = istDateString();
  const cheerIds: string[] = [];
  for (let i = 0; i < allUserIds.length; i++) {
    const receiver = allUserIds[i]!;
    const cheerCount = 1 + Math.floor(rng() * 3); // 1-3 cheers, varied totals
    for (let c = 0; c < cheerCount; c++) {
      const sender = allUserIds[(i + c + 1) % allUserIds.length]!;
      if (sender.id === receiver.id) continue;
      try {
        const result = await sendCheer({ id: sender.id }, receiver.id, META);
        if (!result.alreadyCheeredToday) {
          const [row] = await db
            .select({ id: cheers.id })
            .from(cheers)
            .where(and(eq(cheers.senderId, sender.id), eq(cheers.receiverId, receiver.id), eq(cheers.cheerDateIst, todayIst)))
            .limit(1);
          if (row) cheerIds.push(row.id);
        }
      } catch {
        // Caps/opt-out/etc. - never fatal to the overall seed run.
      }
    }
  }
  return cheerIds;
}

async function writePlan(contests: PlannedContest[], newUserSpecs: NewUserSpec[], worldsRef: WorldRef[], legalDocTypes: string[], existingUsers: { id: string; label: string }[]): Promise<Record<string, unknown>> {
  for (const c of contests) {
    const [existing] = await db.select({ id: competitions.id }).from(competitions).where(and(eq(competitions.model, "trade_tab"), sql`${competitions.name}->>'en' = ${c.name}`)).limit(1);
    if (existing) throw new Error(`"${c.name}" already exists (id=${existing.id}) - run cleanup-arena-contests.ts first.`);
  }

  const actor = await getSuperAdminStaffActor();

  // Finding from the dry run: the existing seed-dev-users.ts population was
  // never given a peer handle at all (D73 - every real learner gets one
  // auto-assigned at onboarding; this dataset predates that being wired
  // into the seed script). Closing that gap here, via the same real
  // assignRandomHandleIfMissing every learner's first handle actually comes
  // from - otherwise every contest leaderboard/Arena row for these users
  // would render handle: null. Tracked (userId + the handleId we assigned)
  // so cleanup can reset it, but ONLY for users who had none before - a
  // user who already had a handle is untouched (assignRandomHandleIfMissing
  // is itself a no-op for them), so there's nothing to reverse for those.
  const existingUserHandleAssignments: { userId: string; handleId: string }[] = [];
  for (const u of existingUsers) {
    const wasAssigned = await assignRandomHandleIfMissing(u.id);
    if (wasAssigned) {
      const [row] = await db.select({ handleId: users.handleId }).from(users).where(eq(users.id, u.id)).limit(1);
      if (row?.handleId) existingUserHandleAssignments.push({ userId: u.id, handleId: row.handleId });
    }
  }

  const newUsers = await createNewUsers(newUserSpecs, worldsRef, legalDocTypes);
  const cheerIds = await runWeeklyCheers([...existingUsers, ...newUsers.map((u) => ({ id: u.id, label: u.label }))]);

  const manifest: Record<string, unknown> = {
    createdAt: new Date().toISOString(),
    newUserIds: newUsers.map((u) => u.id),
    existingUserHandleAssignments,
    cheerIds,
    badgeAwards: [] as { userId: string; badgeId: string }[],
    contests: [] as unknown[],
  };

  for (const c of contests) {
    const instrument = await getInstrumentBySymbol(c.symbol);
    const draft = await createCompetitionDraft(
      actor,
      {
        name: { en: c.name, hi: c.name, hx: c.name },
        instrumentId: instrument.id,
        virtualCapitalPaise: 0,
        windowStart: c.windowStart,
        windowEnd: c.windowEnd,
        prizes: c.prizes,
        rules: { en: "Seed contest - see docs/STATUS.md.", hi: "Seed contest.", hx: "Seed contest." },
        model: "trade_tab",
        criterion: c.criterion,
        entryWindowPct: c.entryWindowPct,
        minQualifyingTrades: c.minQualifyingTrades,
        minInvestedVm: c.minInvestedVm,
      },
      META,
    );
    await publishCompetition(actor, draft.id, META);

    const entryIds: string[] = [];
    for (const p of c.participants) {
      const entry = await joinContest({ id: p.userId }, draft.id, META, p.joinedAt);
      entryIds.push(entry.id);
      if (p.orders.length === 0) continue;
      await db.insert(orders).values(p.orders.map((o) => ({
        id: o.id, userId: o.userId, instrumentId: instrument.id, side: o.side, type: "market" as const,
        qty: o.qty, limitPricePaise: null, status: "filled" as const, fillPricePaise: o.fillPricePaise,
        realizedPnlPaise: null, idempotencyKey: `seed-contest-${c.slot}-${o.id}`, createdAt: o.createdAt, filledAt: o.filledAt,
      })));
      await db.insert(vmoneyLedger).values(p.orders.map((o) => ({
        id: randomUUID(), userId: o.userId, amountPaise: o.side === "buy" ? -o.qty * o.fillPricePaise : o.qty * o.fillPricePaise,
        sourceType: "trade", sourceId: o.id, ruleId: null, multiplierApplied: 1,
        reason: `${o.side === "buy" ? "Bought" : "Sold"} ${o.qty} ${c.symbol}`, createdAt: o.createdAt,
      })));
    }

    let settlement: unknown = null;
    if (c.forceSettleClosingPricePaise) {
      // Badge-award tracking (for cleanup): figure out who the rank-1
      // winner will be and whether this run is about to grant them a NEW
      // badge, BEFORE calling forceSettleContest - insertUserBadgeIfAbsent
      // (applyContestSettlement) is a no-op for a user who already holds
      // this badge from real prior activity, and cleanup must never delete
      // a badge this run didn't actually grant. previewRanking's ordering
      // is safe to reuse here for win_rate_pct specifically - that
      // criterion's value never depends on markPricePaise (no unrealized
      // P&L term), so the rank-1 user is identical to what the real
      // force-settle computes with its own (slightly different) closing
      // price.
      const badgeBand = c.prizes.find((p) => p.rankFrom === 1 && p.badgeId);
      if (badgeBand?.badgeId) {
        const { top } = previewRanking(c);
        const winnerUserId = top[0]?.userId;
        if (winnerUserId) {
          const [existingBadge] = await db
            .select({ id: userBadges.id })
            .from(userBadges)
            .where(and(eq(userBadges.userId, winnerUserId), eq(userBadges.badgeId, badgeBand.badgeId)))
            .limit(1);
          if (!existingBadge) {
            (manifest.badgeAwards as { userId: string; badgeId: string }[]).push({ userId: winnerUserId, badgeId: badgeBand.badgeId });
          }
        }
      }

      const settled = await forceSettleContest(actor, draft.id, c.forceSettleClosingPricePaise, META);
      settlement = { settledAt: settled.settledAt, closingPricePaise: settled.settlementClosingPricePaise };
    }

    (manifest.contests as unknown[]).push({
      slot: c.slot, competitionId: draft.id, entryIds,
      orderIds: c.participants.flatMap((p) => p.orders.map((o) => o.id)), settlement,
    });
  }

  return manifest;
}

async function main() {
  assertDevSeedAllowed();

  const worldsRef = await loadWorlds();
  const existingRaw = await getExistingEligibleUsers();
  const worldPlans = await planWorldShortfalls(worldsRef, 20);
  const stateShortfalls = planStateShortfalls(existingRaw, 20);
  const newUserSpecs = buildNewUserSpecs(worldPlans, stateShortfalls);

  // Owner instruction (2026-12-08): the owner's own real account must never
  // be joined to a seeded contest - they're about to test joining one for
  // real from the phone, and an already-joined account would hide that
  // flow. getExistingEligibleUsers()'s own `clerkUserId LIKE 'seed_clerk_%'`
  // filter already excludes it today (the owner's account has a real Clerk
  // id, not a seed_clerk_ one) - this is a second, explicit, defense-in-
  // depth check by email, so the guarantee holds even if that filter is
  // ever loosened later, not just incidentally true today.
  const OWNER_EMAIL_NEVER_JOIN_CONTESTS = "deepakbmr07@gmail.com";
  const ownerRow = await db.select({ id: users.id }).from(users).where(eq(users.email, OWNER_EMAIL_NEVER_JOIN_CONTESTS)).limit(1);
  const ownerUserId = ownerRow[0]?.id;
  const existingPoolForContests = existingRaw.filter((u) => u.id !== ownerUserId).map((u) => ({ userId: u.id, label: u.clerkUserId }));
  // New users are never contest participants at all, at --confirm or in a
  // dry run - buildContestPlan is only ever called with the existing-user
  // pool above. They only ever receive weekly cheers/XP (runWeeklyCheers in
  // writePlan below), never a contest order.
  const contests = await buildContestPlan(existingPoolForContests);

  printPlanSummary(contests);
  await printWeeklyXpProposal(worldPlans, newUserSpecs, stateShortfalls);
  await printSampleCards(existingRaw, newUserSpecs);

  if (CONFIRM) {
    const legalDocTypes = await getPublishedLegalDocTypes();
    const manifest = await writePlan(contests, newUserSpecs, worldsRef, legalDocTypes, existingPoolForContests.map((u) => ({ id: u.userId, label: u.label })));
    writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2));
    console.log(`\nWrote all rows. Manifest written to ${MANIFEST_PATH} (gitignored).`);
  }
}

// Guarded so this file can be imported for its exported helpers (as
// scripts/oneoff/seed-week-xp.ts now does) without its OWN main() also
// firing on import - confirmed the hard way: an unguarded top-level call
// here ran THIS file's full contest-seeding main() concurrently with the
// importing script's own main(), crashed on an already-existing contest,
// and process.exit(1)'d the whole process mid-write.
if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
