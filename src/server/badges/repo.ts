import { asc, eq, isNull } from "drizzle-orm";
import { db } from "@/db/client";
import { badges, userBadges, users } from "@/db/schema";
import { insertVmoneyLedgerEntryIfNew, type DbOrTx } from "@/server/economy/repo";
import type { CreateBadgeDraftInput, UpdateBadgeDraftInput } from "./schemas";

export async function listPublishedBadges() {
  return db.select().from(badges).where(eq(badges.status, "published")).orderBy(asc(badges.createdAt));
}

// Admin editor: every badge regardless of status.
export async function listAllBadges() {
  return db.select().from(badges).orderBy(asc(badges.createdAt));
}

export async function getBadgeById(id: string) {
  const [row] = await db.select().from(badges).where(eq(badges.id, id)).limit(1);
  return row ?? null;
}

export async function insertDraftBadge(input: CreateBadgeDraftInput) {
  const [row] = await db.insert(badges).values(input).returning();
  return row;
}

// Only updates a badge that's currently a draft - returns null (not an
// error) otherwise, same "unpublish first to edit" pattern as
// mentors/worlds.
export async function updateDraftBadge(input: UpdateBadgeDraftInput) {
  const { id, ...rest } = input;
  const [row] = await db
    .update(badges)
    .set(rest)
    .where(eq(badges.id, id))
    .returning();
  return row ?? null;
}

export async function publishBadgeRow(id: string, staffId: string) {
  const [row] = await db
    .update(badges)
    .set({ status: "published", publishedAt: new Date(), publishedBy: staffId })
    .where(eq(badges.id, id))
    .returning();
  return row ?? null;
}

export async function unpublishBadgeRow(id: string) {
  const [row] = await db
    .update(badges)
    .set({ status: "draft", publishedAt: null, publishedBy: null })
    .where(eq(badges.id, id))
    .returning();
  return row ?? null;
}

// badge-conditions: the one-off migration script's raw write
// (src/server/badges/migrate-criteria.ts) - rewrites `criteria` regardless
// of draft/published status (a published badge's old-shape row needs the
// same rewrite as a draft's), unlike updateDraftBadge, which is for the
// admin editor's own save path.
export async function setBadgeCriteriaRaw(id: string, criteria: unknown) {
  const [row] = await db.update(badges).set({ criteria }).where(eq(badges.id, id)).returning();
  return row ?? null;
}

// App asks batch, item A10 - same shape as mentors' setMentorArtKey.
export async function setBadgeIconImageKey(id: string, iconImageKey: string) {
  const [row] = await db.update(badges).set({ iconImageKey }).where(eq(badges.id, id)).returning();
  return row ?? null;
}

// badge-conditions: the candidate set for the publish-time backfill and
// the admin dry-run preview - every active (non-deleted) user, since a
// badge can be earned by anyone regardless of when they last did anything.
// The daily evaluation job uses a narrower, recently-active set instead
// (src/inngest/functions/badge-daily-evaluation.ts) - this one is
// deliberately exhaustive because it only runs once per badge (publish) or
// on demand (preview), not every day.
export async function listActiveUserIds(): Promise<string[]> {
  const rows = await db.select({ id: users.id }).from(users).where(isNull(users.deletedAt));
  return rows.map((r) => r.id);
}

// home-popups' badge_earned_count publish-time skip backfill: every
// (user, badge) pair that already exists, with just enough of the badge's
// own data to build that popup's params (name/picture) - never the full
// badges row, and never a Promise.all over per-user queries (this is
// already one query for every pair at once).
type BadgeRow = typeof badges.$inferSelect;

export async function listAllEarnedBadgesForSkipBackfill(): Promise<
  { userId: string; badgeId: string; badgeName: BadgeRow["name"]; badgeIconImageKey: string | null }[]
> {
  return db
    .select({
      userId: userBadges.userId,
      badgeId: userBadges.badgeId,
      badgeName: badges.name,
      badgeIconImageKey: badges.iconImageKey,
    })
    .from(userBadges)
    .innerJoin(badges, eq(badges.id, userBadges.badgeId));
}

export async function listUnlockedBadgeIdsForUser(userId: string): Promise<Set<string>> {
  const rows = await db.select({ badgeId: userBadges.badgeId }).from(userBadges).where(eq(userBadges.userId, userId));
  return new Set(rows.map((r) => r.badgeId));
}

export async function listUserBadgesForUser(userId: string) {
  return db.select().from(userBadges).where(eq(userBadges.userId, userId));
}

// Idempotent, once per (user, badge) ever - the unique index is the actual
// guarantee (D26-style: insert, treat a conflict as "already awarded"), not
// an application-level "already has it?" check, which would be a TOCTOU
// race under concurrent evaluation calls for the same user.
// Accepts an optional transaction handle (D46's "any function reading/writing
// inside a transaction must take a DbOrTx, never silently default to the
// module db" lesson) - Phase 6 Checkpoint 3's league settlement
// (src/server/arena/service.ts) awards the crest badge inside the same
// transaction as its VM credit and settlement-row insert, so this can't be
// a separate, non-atomic write the way the badge-evaluation caller below
// doesn't need to worry about.
export async function insertUserBadgeIfAbsent(userId: string, badgeId: string, txDb: DbOrTx = db) {
  const [row] = await txDb
    .insert(userBadges)
    .values({ userId, badgeId })
    .onConflictDoNothing({ target: [userBadges.userId, userBadges.badgeId] })
    .returning();
  return row ?? null;
}

// Awards a badge and credits its V Money reward in ONE transaction - a
// security audit found these were two separate, non-atomic writes
// (insertUserBadgeIfAbsent, then a standalone VM ledger insert): if the VM
// credit failed after the badge award already committed, the badge showed
// unlocked forever with no VM ever paid, and no retry path (the next
// evaluation run sees the badge as already-unlocked via
// listUnlockedBadgeIdsForUser and skips it entirely). Mirrors
// creditLessonCompletionRow's shape (src/server/economy/repo.ts). Returns
// null if a concurrent call already awarded this badge (lost the race) -
// the transaction then has nothing else to commit, same as before.
export async function awardBadgeAndCreditVmoney(
  userId: string,
  badgeId: string,
  vmoney: {
    sourceType: string;
    sourceId: string;
    ruleId: string | null;
    reason: string;
    amountPaise: number;
    multiplierApplied: number;
  },
) {
  return db.transaction(async (tx) => {
    const [userBadge] = await tx
      .insert(userBadges)
      .values({ userId, badgeId })
      .onConflictDoNothing({ target: [userBadges.userId, userBadges.badgeId] })
      .returning();
    if (!userBadge) return null;

    const vmRow = await insertVmoneyLedgerEntryIfNew(tx, { userId, ...vmoney });
    return { userBadge, vmRow };
  });
}
