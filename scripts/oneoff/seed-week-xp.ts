// Re-creates THIS ISO week's Arena weekly-XP activity on the test DB, the
// same honest way scripts/oneoff/seed-arena-contests.ts originally did it:
// real cheers (src/server/arena/service.ts's sendCheer - a real xp_events
// row with sourceType "cheer", sourceId = a real cheers row), never a direct
// xp_events insert. Split out into its own script (unlike the original,
// which bundled this with contest creation) so it can be re-run on its own
// for a fresh week without touching contests/settlement at all.
//
// Pool: every non-deleted account whose clerkUserId is 'seed_clerk_%' (the
// original dev-seed population) or 'arenaseed_%' (synthetic users the
// earlier seed-arena-contests.ts run created) - EXCLUDING the founder's own
// real account, by id and (defense in depth, same as the original script)
// by email, so it can never accidentally get swept in by a filter change.
//
// World/state pool shortfalls are computed live (via the same
// currentWorldIdByUser/STATES-distribution approach as the original script,
// scoped to just this eligible pool) - if the existing pool already clears
// the floor (it does today: 161 eligible users, every world and all 4
// seeded states already >= the 20 minimum), zero new users are created.
// Only a genuine shortfall creates new synthetic users, via the original
// script's own exported createNewUsers - same identity shape
// ("arenaseed_" prefix, "@arenaseed.invalid" email, realistic first
// name/handle, no "seed"/"demo"/"test" anywhere display-facing), numbered to
// continue after the highest existing "arenaseed_NNNN" key so it can never
// collide with the earlier run's users.
//
// Idempotency: sendCheer is idempotent per (sender, receiver, IST day) -
// re-running this script again THE SAME DAY is a safe no-op for any
// (sender, receiver) pair it already credited (no double XP). Re-running it
// on a LATER day creates a genuinely new day's worth of real cheers, which
// is exactly the desired "keep this week topped up" behavior. New-user
// creation is NOT idempotent by itself (no dedupe check against a crashed
// partial run) - but since this run's own shortfall is computed live and is
// expected to be 0, that risk doesn't apply here; a future run that
// genuinely needs new users should double check nothing already claimed
// that key range first.
//
// Adds every id it creates (cheers, and any new users) to the SAME gitignored
// manifest scripts/oneoff/.arena-contests-seed-manifest.json that
// cleanup-arena-contests.ts already knows how to read and reverse -
// unmodified, so no separate cleanup path is needed.
//
// SAFE BY DEFAULT: dry run only (prints the live shortfall check and exact
// plan) unless run with `--confirm`. Even with --confirm, refuses to run at
// all unless ALLOW_DEV_SEED=true is set (docs/ARCHITECTURE.md D80).
//
// Run via `tsx scripts/oneoff/seed-week-xp.ts` (dry run) or
// `tsx scripts/oneoff/seed-week-xp.ts --confirm` (real writes).
import "../../envConfig";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { and, eq, isNull, like, ne, sql } from "drizzle-orm";
import { db } from "../../src/db/client";
import { cheers, users } from "../../src/db/schema";
import { istDateString, istWeekStartUtc } from "../../src/lib/ist-date";
import { getSettingNumber } from "../../src/lib/settings";
import {
  ARENA_MIN_LEADERBOARD_POOL_SIZE_KEY,
  DEFAULT_ARENA_MIN_LEADERBOARD_POOL_SIZE,
  CHEER_XP_AMOUNT_KEY,
  DEFAULT_CHEER_XP_AMOUNT,
  CHEER_DAILY_XP_CAP_KEY,
  DEFAULT_CHEER_DAILY_XP_CAP,
  sendCheer,
  getLeaderboard,
  getWorldsLeaderboard,
} from "../../src/server/arena/service";
import { currentWorldIdByUser, weeklyXpByScope } from "../../src/server/arena/repo";
import { assignRandomHandleIfMissing } from "../../src/server/peer-handles/service";
import {
  loadWorlds,
  getPublishedLegalDocTypes,
  createNewUsers,
  FIRST_NAMES,
  LAST_INITIALS,
  STATES,
  MANIFEST_PATH,
  type NewUserSpec,
  type WorldRef,
} from "./seed-arena-contests";

const CONFIRM = process.argv.includes("--confirm");
const META = { ip: null, userAgent: "seed-week-xp.ts" };

// Same account this codebase already treats as "never synthetic data" -
// the founder's own real, continuing account.
const OWNER_USER_ID = "c2d51380-27eb-4d0f-86f6-73e79898ef03";
const OWNER_EMAIL = "deepakbmr07@gmail.com";

const NEW_USER_CLERK_PREFIX = "arenaseed_";

function assertDevSeedAllowed(): void {
  if (process.env.ALLOW_DEV_SEED !== "true") {
    console.error(
      'Refusing to run: ALLOW_DEV_SEED is not "true". This script creates/credits synthetic seed ' +
        "data and must never run against a real production database. Set ALLOW_DEV_SEED=true in " +
        ".env.local (never in a production environment) to run it anyway.",
    );
    process.exit(1);
  }
}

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

type EligibleUser = { id: string; clerkUserId: string; state: string | null };

async function getEligiblePool(): Promise<EligibleUser[]> {
  return db
    .select({ id: users.id, clerkUserId: users.clerkUserId, state: users.state })
    .from(users)
    .where(
      and(
        sql`(${users.clerkUserId} like 'seed_clerk_%' or ${users.clerkUserId} like 'arenaseed_%')`,
        isNull(users.deletedAt),
        ne(users.id, OWNER_USER_ID),
        ne(users.email, OWNER_EMAIL),
      ),
    );
}

async function highestExistingArenaseedKey(): Promise<number> {
  const rows = await db
    .select({ clerkUserId: users.clerkUserId })
    .from(users)
    .where(like(users.clerkUserId, `${NEW_USER_CLERK_PREFIX}%`));
  let max = 0;
  for (const r of rows) {
    const n = Number(r.clerkUserId.slice(NEW_USER_CLERK_PREFIX.length));
    if (Number.isFinite(n) && n > max) max = n;
  }
  return max;
}

type WorldPoolPlan = { world: WorldRef; existingMemberIds: string[]; shortfall: number };

async function planWorldShortfalls(
  worldsRef: WorldRef[],
  eligibleIds: Set<string>,
  minPoolSize: number,
): Promise<WorldPoolPlan[]> {
  const memberMap = await currentWorldIdByUser();
  const byWorld = new Map<string, string[]>();
  for (const [userId, worldId] of memberMap) {
    if (!eligibleIds.has(userId)) continue; // scope to our seed pool only
    byWorld.set(worldId, [...(byWorld.get(worldId) ?? []), userId]);
  }
  return worldsRef.map((w) => {
    const existingMemberIds = byWorld.get(w.id) ?? [];
    return { world: w, existingMemberIds, shortfall: Math.max(0, minPoolSize - existingMemberIds.length) };
  });
}

function planStateShortfalls(eligible: EligibleUser[], minPoolSize: number): Map<string, number> {
  const counts = new Map<string, number>();
  for (const s of STATES) counts.set(s, 0);
  for (const u of eligible) if (u.state && counts.has(u.state)) counts.set(u.state, counts.get(u.state)! + 1);
  const shortfalls = new Map<string, number>();
  for (const [state, count] of counts) shortfalls.set(state, Math.max(0, minPoolSize - count));
  return shortfalls;
}

function buildNewUserSpecs(
  worldPlans: WorldPoolPlan[],
  stateShortfalls: Map<string, number>,
  startKey: number,
): NewUserSpec[] {
  const rng = makeRng(2026 + startKey);
  const specs: NewUserSpec[] = [];
  let stateIdx = 0;
  const remainingStateShortfall = new Map(stateShortfalls);
  for (const plan of worldPlans) {
    for (let i = 0; i < plan.shortfall; i++) {
      let state: string = STATES[stateIdx % STATES.length]!;
      const short = [...remainingStateShortfall.entries()].find(([, n]) => n > 0);
      if (short) state = short[0];
      remainingStateShortfall.set(state, Math.max(0, (remainingStateShortfall.get(state) ?? 0) - 1));
      stateIdx++;

      specs.push({
        key: String(startKey + specs.length + 1).padStart(4, "0"),
        firstName: FIRST_NAMES[Math.floor(rng() * FIRST_NAMES.length)]!,
        lastInitial: LAST_INITIALS[Math.floor(rng() * LAST_INITIALS.length)]!,
        state,
        targetWorldOrder: plan.world.order,
      });
    }
  }
  return specs;
}

// Same mechanism as seed-arena-contests.ts's own runWeeklyCheers (not
// exported there, so reproduced here rather than reaching into that file's
// private internals) - every receiver gets 1-3 REAL cheers (sendCheer) from
// distinct senders drawn from the same pool, dated "now" (sendCheer always
// stamps the real current instant - it has no backdating parameter, so
// every event this produces lands on today's IST date, which is within the
// Dec 14 -> now window by construction since "now" never leaves that range).
async function runWeeklyCheers(pool: { id: string; label: string }[]): Promise<string[]> {
  const rng = makeRng(777);
  const todayIst = istDateString();
  const cheerIds: string[] = [];
  for (let i = 0; i < pool.length; i++) {
    const receiver = pool[i]!;
    const cheerCount = 1 + Math.floor(rng() * 3);
    for (let c = 0; c < cheerCount; c++) {
      const sender = pool[(i + c + 1) % pool.length]!;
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
        // Caps/opt-out/etc. - never fatal to the overall run.
      }
    }
  }
  return cheerIds;
}

type Manifest = {
  createdAt: string;
  newUserIds: string[];
  existingUserHandleAssignments: { userId: string; handleId: string }[];
  cheerIds: string[];
  badgeAwards: { userId: string; badgeId: string }[];
  contests: unknown[];
  weeklyXpRuns?: { at: string; newUserIds: string[]; cheerIds: string[] }[];
};

function loadOrInitManifest(): Manifest {
  if (existsSync(MANIFEST_PATH)) {
    return JSON.parse(readFileSync(MANIFEST_PATH, "utf8")) as Manifest;
  }
  return {
    createdAt: new Date().toISOString(),
    newUserIds: [],
    existingUserHandleAssignments: [],
    cheerIds: [],
    badgeAwards: [],
    contests: [],
  };
}

async function printPoolReport(worldsRef: WorldRef[], minPoolSize: number): Promise<void> {
  const weekStartUtc = istWeekStartUtc(new Date());
  console.log(`\n--- Current-week pool sizes (week starting ${istWeekStartUtc(new Date()).toISOString()}) ---`);

  const india = await weeklyXpByScope({ kind: "india" }, weekStartUtc);
  const global = await weeklyXpByScope({ kind: "global" }, weekStartUtc);
  console.log(`  india: ${india.length} ${india.length >= minPoolSize ? "[clears " + minPoolSize + "]" : "[SHORT]"}`);
  console.log(`  global: ${global.length} ${global.length >= minPoolSize ? "[clears " + minPoolSize + "]" : "[SHORT]"}`);

  for (const state of STATES) {
    const rows = await weeklyXpByScope({ kind: "state", state }, weekStartUtc);
    console.log(`  state:${state}: ${rows.length} ${rows.length >= minPoolSize ? "[clears " + minPoolSize + "]" : "[SHORT]"}`);
  }
  for (const w of worldsRef) {
    const rows = await weeklyXpByScope({ kind: "world", worldId: w.id }, weekStartUtc);
    console.log(`  world:${w.title}: ${rows.length} ${rows.length >= minPoolSize ? "[clears " + minPoolSize + "]" : "[SHORT]"}`);
  }
}

async function main() {
  assertDevSeedAllowed();

  const minPoolSize = await getSettingNumber(ARENA_MIN_LEADERBOARD_POOL_SIZE_KEY, DEFAULT_ARENA_MIN_LEADERBOARD_POOL_SIZE);
  const cheerXpAmount = await getSettingNumber(CHEER_XP_AMOUNT_KEY, DEFAULT_CHEER_XP_AMOUNT);
  const dailyCap = await getSettingNumber(CHEER_DAILY_XP_CAP_KEY, DEFAULT_CHEER_DAILY_XP_CAP);

  const worldsRef = await loadWorlds();
  const eligible = await getEligiblePool();
  const eligibleIds = new Set(eligible.map((u) => u.id));

  console.log(`${CONFIRM ? "APPLYING" : "DRY RUN (pass --confirm to write for real)"}`);
  console.log(`\nEligible pool (seed_clerk_* + arenaseed_*, founder excluded): ${eligible.length}`);
  console.log(`Live settings: minPoolSize=${minPoolSize}, ${cheerXpAmount} XP/cheer, ${dailyCap} XP/day cap per receiver.`);

  const worldPlans = await planWorldShortfalls(worldsRef, eligibleIds, minPoolSize);
  const stateShortfalls = planStateShortfalls(eligible, minPoolSize);
  const startKey = await highestExistingArenaseedKey();
  const newUserSpecs = buildNewUserSpecs(worldPlans, stateShortfalls, startKey);

  console.log("\n--- World/state shortfall (scoped to the eligible pool only) ---");
  for (const plan of worldPlans) {
    console.log(
      `  "${plan.world.title}": ${plan.existingMemberIds.length} existing -> shortfall ${plan.shortfall}` +
        (plan.shortfall > 0 ? ` (will create ${plan.shortfall} new synthetic users)` : " [already clears the floor]"),
    );
  }
  for (const [state, shortfall] of stateShortfalls) {
    console.log(`  state:${state}: shortfall ${shortfall}`);
  }
  console.log(
    `  Total new synthetic users needed: ${newUserSpecs.length}` +
      (newUserSpecs.length > 0 ? ` (keys ${startKey + 1}..${startKey + newUserSpecs.length})` : ""),
  );

  console.log(
    `\nWeekly cheers plan: every one of the ${eligible.length + newUserSpecs.length} eligible+new users receives 1-3 real cheers ` +
      `(sendCheer) from distinct senders drawn from that same pool, dated today (${istDateString()}) - the only honest option, ` +
      "since sendCheer always stamps the real current instant and cannot be backdated.",
  );

  if (!CONFIRM) {
    await printPoolReport(worldsRef, minPoolSize);
    console.log("\nNothing written - this was a dry run.");
    return;
  }

  const legalDocTypes = newUserSpecs.length > 0 ? await getPublishedLegalDocTypes() : [];
  const createdUsers = newUserSpecs.length > 0 ? await createNewUsers(newUserSpecs, worldsRef, legalDocTypes) : [];

  // Assign a peer handle to any existing eligible user who still doesn't
  // have one (assignRandomHandleIfMissing is a real, idempotent no-op for
  // anyone who already has one).
  const existingHandleAssignments: { userId: string; handleId: string }[] = [];
  for (const u of eligible) {
    const wasAssigned = await assignRandomHandleIfMissing(u.id);
    if (wasAssigned) {
      const [row] = await db.select({ handleId: users.handleId }).from(users).where(eq(users.id, u.id)).limit(1);
      if (row?.handleId) existingHandleAssignments.push({ userId: u.id, handleId: row.handleId });
    }
  }

  const fullPool = [
    ...eligible.map((u) => ({ id: u.id, label: u.clerkUserId })),
    ...createdUsers.map((u) => ({ id: u.id, label: u.clerkUserId })),
  ];
  const cheerIds = await runWeeklyCheers(fullPool);

  const manifest = loadOrInitManifest();
  manifest.newUserIds = [...new Set([...manifest.newUserIds, ...createdUsers.map((u) => u.id)])];
  manifest.existingUserHandleAssignments = [...manifest.existingUserHandleAssignments, ...existingHandleAssignments];
  manifest.cheerIds = [...new Set([...manifest.cheerIds, ...cheerIds])];
  manifest.weeklyXpRuns = [
    ...(manifest.weeklyXpRuns ?? []),
    { at: new Date().toISOString(), newUserIds: createdUsers.map((u) => u.id), cheerIds },
  ];
  writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2));

  console.log(`\nCreated ${createdUsers.length} new synthetic users, assigned ${existingHandleAssignments.length} missing handles, sent ${cheerIds.length} real cheers.`);
  console.log(`Manifest updated at ${MANIFEST_PATH} (cleanup-arena-contests.ts --confirm will reverse this run too, unmodified).`);

  await printPoolReport(worldsRef, minPoolSize);

  console.log("\n--- Live GET /arena/leaderboard + Worlds leaderboard check (via the real service functions) ---");
  const sampleCaller = eligible[0]!;
  for (const kind of ["india", "global"] as const) {
    const view = await getLeaderboard({ id: sampleCaller.id, state: sampleCaller.state }, kind);
    console.log(`  ${kind}: poolSize=${view.poolSize}, notEnoughPlayers=${view.notEnoughPlayers}`);
  }
  const worldsView = await getWorldsLeaderboard({ id: sampleCaller.id });
  console.log(`  worlds: ${worldsView.worlds.length} worlds listed, total members ${worldsView.worlds.reduce((n, w) => n + w.memberCount, 0)}`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
