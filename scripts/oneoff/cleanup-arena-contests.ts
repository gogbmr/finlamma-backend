// Removes exactly what scripts/oneoff/seed-arena-contests.ts --confirm
// created, and nothing else - reads the manifest that script wrote
// (scripts/oneoff/.arena-contests-seed-manifest.json, gitignored, local-
// machine state) rather than guessing by a WHERE clause, same "scope by
// construction, not just by query" philosophy scripts/teardown-dev-users.ts
// already established for synthetic seed_clerk_ accounts.
//
// SAFE BY DEFAULT: only WRITES when run with `--confirm`. Without it, prints
// exactly what a real run would delete and touches nothing.
//
// Covers everything seed-arena-contests.ts --confirm can write, not just
// contest rows:
//   1. Contest trading: orders (by idempotency_key prefix, re-verified in
//      JS), their trade-sourced vmoney_ledger rows, competition_prizes and
//      their competition_prize-sourced vmoney_ledger AND xp_events rows
//      (the latter was a real gap in this script's first version - prize
//      XP was never cleaned up), competition_entries, competitions
//      (contest_leaderboard_snapshots cascades - onDelete: "cascade").
//   2. Badge awards this run actually granted (tracked in the manifest -
//      never a badge the winner already legitimately held, which
//      insertUserBadgeIfAbsent would have left untouched in the first place).
//   3. Cheers this run created (+ their cheer-sourced xp_events) - needed
//      explicitly because a cheer between two EXISTING users doesn't
//      cascade from anything (neither side's `users` row is deleted).
//   4. The existing seed_clerk_* users' peer-handle assignment, reset back
//      to null - but ONLY if their handleId still equals what this run
//      assigned (never clobber a reroll that happened since).
//   5. The new synthetic ("arenaseed_*") users themselves - deleting their
//      `users` row cascades away everything else this run gave them
//      (legal_acceptances, streaks, lesson_progress, xp_events,
//      vmoney_ledger, user_about_me_chips, and any of their own cheers) for
//      free, so nothing further is needed for them specifically.
//
// This is the same category of exception to D27 ("real learner ledger
// history cannot be cleaned up, only reversed") that teardown-dev-users.ts
// already relies on: every row this script ever touches is synthetic,
// freshly created by seed-arena-contests.ts, and traceable by its own
// idempotency_key prefix or the manifest's own tracked ids - never a real
// learner's own trading/ledger history, even though the learner ACCOUNTS
// themselves (unlike teardown-dev-users.ts's own scope) are real, continuing
// seed_clerk_ users whose other history is left completely untouched.
//
// Run via `tsx scripts/oneoff/cleanup-arena-contests.ts` (dry run) or
// `tsx scripts/oneoff/cleanup-arena-contests.ts --confirm` (real delete).
import "../../envConfig";
import { readFileSync, existsSync, unlinkSync } from "node:fs";
import path from "node:path";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "../../src/db/client";
import { cheers, competitionEntries, competitionPrizes, competitions, orders, userBadges, users, vmoneyLedger, xpEvents } from "../../src/db/schema";

const CONFIRM = process.argv.includes("--confirm");
const MANIFEST_PATH = path.join(__dirname, ".arena-contests-seed-manifest.json");
const ORDER_IDEMPOTENCY_PREFIX = "seed-contest-";
const NEW_USER_CLERK_PREFIX = "arenaseed_";

type Manifest = {
  createdAt: string;
  newUserIds: string[];
  existingUserHandleAssignments: { userId: string; handleId: string }[];
  cheerIds: string[];
  badgeAwards: { userId: string; badgeId: string }[];
  contests: {
    slot: number;
    competitionId: string;
    entryIds: string[];
    orderIds: string[];
    settlement: { settledAt: string; closingPricePaise: number } | null;
  }[];
};

function loadManifest(): Manifest {
  if (!existsSync(MANIFEST_PATH)) {
    console.error(`No manifest found at ${MANIFEST_PATH} - nothing to clean up (seed-arena-contests.ts --confirm hasn't run).`);
    process.exit(1);
  }
  return JSON.parse(readFileSync(MANIFEST_PATH, "utf8")) as Manifest;
}

async function main() {
  const manifest = loadManifest();
  const competitionIds = manifest.contests.map((c) => c.competitionId);
  const allOrderIds = manifest.contests.flatMap((c) => c.orderIds);
  const allEntryIds = manifest.contests.flatMap((c) => c.entryIds);
  const newUserIds = manifest.newUserIds ?? [];
  const existingUserHandleAssignments = manifest.existingUserHandleAssignments ?? [];
  const cheerIds = manifest.cheerIds ?? [];
  const badgeAwards = manifest.badgeAwards ?? [];

  // Re-verify scope in JS, same as teardown-dev-users.ts: only ever touch
  // orders whose idempotencyKey actually carries this script's own prefix -
  // never trust the manifest's ids blindly, even though they came from this
  // same pipeline.
  const realOrders = allOrderIds.length
    ? await db
        .select({ id: orders.id, idempotencyKey: orders.idempotencyKey })
        .from(orders)
        .where(inArray(orders.id, allOrderIds))
    : [];
  const scopedOrderIds = realOrders.filter((o) => o.idempotencyKey.startsWith(ORDER_IDEMPOTENCY_PREFIX)).map((o) => o.id);
  const outOfScope = realOrders.filter((o) => !o.idempotencyKey.startsWith(ORDER_IDEMPOTENCY_PREFIX));
  if (outOfScope.length > 0) {
    console.error(
      `Refusing to continue: ${outOfScope.length} order id(s) from the manifest don't carry the expected ` +
        `"${ORDER_IDEMPOTENCY_PREFIX}" idempotency key prefix - the manifest may be stale or tampered with.`,
    );
    process.exit(1);
  }

  // Same re-verify-in-JS belt-and-braces for the new synthetic users - only
  // ever delete a `users` row whose clerkUserId actually carries this
  // script's own "arenaseed_" prefix.
  const realNewUsers = newUserIds.length
    ? await db.select({ id: users.id, clerkUserId: users.clerkUserId }).from(users).where(inArray(users.id, newUserIds))
    : [];
  const scopedNewUserIds = realNewUsers.filter((u) => u.clerkUserId.startsWith(NEW_USER_CLERK_PREFIX)).map((u) => u.id);
  const outOfScopeUsers = realNewUsers.filter((u) => !u.clerkUserId.startsWith(NEW_USER_CLERK_PREFIX));
  if (outOfScopeUsers.length > 0) {
    console.error(
      `Refusing to continue: ${outOfScopeUsers.length} user id(s) from the manifest don't carry the expected ` +
        `"${NEW_USER_CLERK_PREFIX}" clerkUserId prefix - the manifest may be stale or tampered with.`,
    );
    process.exit(1);
  }

  const ledgerRows = scopedOrderIds.length
    ? await db.select({ id: vmoneyLedger.id }).from(vmoneyLedger).where(inArray(vmoneyLedger.sourceId, scopedOrderIds))
    : [];

  // Prize rows tied to one of OUR competitions - a prize's vmoney_ledger/
  // xp_events sourceId points at the competition_prizes row's own id, not
  // the competition directly, so this goes through that join.
  const ourPrizeRows = competitionIds.length
    ? await db.select({ id: competitionPrizes.id }).from(competitionPrizes).where(inArray(competitionPrizes.competitionId, competitionIds))
    : [];
  const ourPrizeIds = ourPrizeRows.map((r) => r.id);
  const prizeLedgerRows = ourPrizeIds.length
    ? await db
        .select({ id: vmoneyLedger.id })
        .from(vmoneyLedger)
        .where(and(eq(vmoneyLedger.sourceType, "competition_prize"), inArray(vmoneyLedger.sourceId, ourPrizeIds)))
    : [];
  const prizeXpRows = ourPrizeIds.length
    ? await db
        .select({ id: xpEvents.id })
        .from(xpEvents)
        .where(and(eq(xpEvents.sourceType, "competition_prize"), inArray(xpEvents.sourceId, ourPrizeIds)))
    : [];

  const cheerXpRows = cheerIds.length
    ? await db.select({ id: xpEvents.id }).from(xpEvents).where(and(eq(xpEvents.sourceType, "cheer"), inArray(xpEvents.sourceId, cheerIds)))
    : [];

  // Only count a handle assignment as "still reversible" if the user's
  // CURRENT handleId still matches what this run assigned - a reroll since
  // then means it's no longer this run's row to touch.
  const liveHandleRows = existingUserHandleAssignments.length
    ? await db
        .select({ id: users.id, handleId: users.handleId })
        .from(users)
        .where(inArray(users.id, existingUserHandleAssignments.map((h) => h.userId)))
    : [];
  const liveHandleById = new Map(liveHandleRows.map((r) => [r.id, r.handleId]));
  const reversibleHandleAssignments = existingUserHandleAssignments.filter((h) => liveHandleById.get(h.userId) === h.handleId);

  console.log(`${CONFIRM ? "DELETING" : "DRY RUN (pass --confirm to delete for real)"}`);
  console.log(`\nManifest created: ${manifest.createdAt}`);
  console.log(`Contests: ${competitionIds.length}`);
  console.log(`Orders in scope: ${scopedOrderIds.length} (of ${allOrderIds.length} listed in the manifest)`);
  console.log(`Trade-sourced vmoney_ledger rows: ${ledgerRows.length}`);
  console.log(`Entries: ${allEntryIds.length}`);
  console.log(`Prizes tied to these contests: ${ourPrizeIds.length}`);
  console.log(`Prize-sourced vmoney_ledger rows: ${prizeLedgerRows.length}`);
  console.log(`Prize-sourced xp_events rows: ${prizeXpRows.length}`);
  console.log(`Badge awards this run granted: ${badgeAwards.length}`);
  console.log(`Cheers in scope: ${cheerIds.length}, their xp_events rows: ${cheerXpRows.length}`);
  console.log(
    `Existing users' handle assignment to reset: ${reversibleHandleAssignments.length} ` +
      `(of ${existingUserHandleAssignments.length} listed - the rest were already changed since, e.g. a reroll, and are left alone)`,
  );
  console.log(`New synthetic users to delete (cascades their own legal_acceptances/streaks/lesson_progress/xp_events/vmoney_ledger/chips/cheers): ${scopedNewUserIds.length} (of ${newUserIds.length} listed)`);

  if (!CONFIRM) {
    console.log("\nNothing deleted - this was a dry run.");
    return;
  }

  await db.transaction(async (tx) => {
    if (scopedOrderIds.length > 0) {
      await tx.delete(vmoneyLedger).where(inArray(vmoneyLedger.sourceId, scopedOrderIds));
      await tx.delete(orders).where(inArray(orders.id, scopedOrderIds));
    }
    if (ourPrizeIds.length > 0) {
      await tx.delete(vmoneyLedger).where(and(eq(vmoneyLedger.sourceType, "competition_prize"), inArray(vmoneyLedger.sourceId, ourPrizeIds)));
      await tx.delete(xpEvents).where(and(eq(xpEvents.sourceType, "competition_prize"), inArray(xpEvents.sourceId, ourPrizeIds)));
      await tx.delete(competitionPrizes).where(inArray(competitionPrizes.id, ourPrizeIds));
    }
    if (allEntryIds.length > 0) {
      await tx.delete(competitionEntries).where(inArray(competitionEntries.id, allEntryIds));
    }
    if (competitionIds.length > 0) {
      await tx.delete(competitions).where(inArray(competitions.id, competitionIds));
    }
    for (const award of badgeAwards) {
      await tx.delete(userBadges).where(and(eq(userBadges.userId, award.userId), eq(userBadges.badgeId, award.badgeId)));
    }
    if (cheerIds.length > 0) {
      await tx.delete(xpEvents).where(and(eq(xpEvents.sourceType, "cheer"), inArray(xpEvents.sourceId, cheerIds)));
      await tx.delete(cheers).where(inArray(cheers.id, cheerIds));
    }
    for (const h of reversibleHandleAssignments) {
      await tx.update(users).set({ handleId: null }).where(and(eq(users.id, h.userId), eq(users.handleId, h.handleId)));
    }
    if (scopedNewUserIds.length > 0) {
      await tx.delete(users).where(inArray(users.id, scopedNewUserIds));
    }
  });

  unlinkSync(MANIFEST_PATH);
  console.log("\nDeleted all rows and removed the manifest.");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
