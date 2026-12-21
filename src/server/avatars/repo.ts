import { and, asc, eq, gt, gte, inArray, lt, lte, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { avatars, users } from "@/db/schema";
import type { LocalizedText } from "@/server/shared/schemas";

export async function listAllAvatarsForAdmin() {
  return db.select().from(avatars).orderBy(asc(avatars.sortOrder));
}

export async function listActiveAvatarsOrdered() {
  return db
    .select()
    .from(avatars)
    .where(eq(avatars.active, true))
    .orderBy(asc(avatars.sortOrder));
}

export async function getAvatarById(id: string) {
  const [row] = await db.select().from(avatars).where(eq(avatars.id, id)).limit(1);
  return row ?? null;
}

export async function getDefaultAvatar() {
  const [row] = await db.select().from(avatars).where(eq(avatars.isDefault, true)).limit(1);
  return row ?? null;
}

// Next free position at the end of the catalog - safe to read-then-insert
// outside a transaction (same reasoning worlds/mentors' own create paths
// rely on): a genuine concurrent create race just hits the unique index on
// sortOrder and surfaces as isUniqueViolation, which the service layer maps
// to a retryable CONFLICT, same as every other unique-column create path in
// this codebase.
export async function getNextSortOrder(): Promise<number> {
  const [row] = await db
    .select({ max: sql<number | null>`max(${avatars.sortOrder})` })
    .from(avatars);
  return (row?.max ?? 0) + 1;
}

export async function insertAvatar(input: { name: LocalizedText; imageKey: string; sortOrder: number }) {
  const [row] = await db.insert(avatars).values({ ...input, active: true }).returning();
  return row;
}

export async function updateAvatarRow(id: string, input: { name: LocalizedText; active: boolean }) {
  const [row] = await db.update(avatars).set(input).where(eq(avatars.id, id)).returning();
  return row ?? null;
}

export async function setAvatarImageKey(id: string, imageKey: string) {
  const [row] = await db.update(avatars).set({ imageKey }).where(eq(avatars.id, id)).returning();
  return row ?? null;
}

// Unsets whichever avatar currently holds isDefault (at most one, enforced
// by the avatars_single_default_idx partial unique index) and sets it on
// `id`, inside one transaction so a reader can never observe either "zero
// defaults" or "two defaults" mid-operation. The service layer is
// responsible for confirming `id` is active first (src/server/avatars/
// service.ts setDefaultAvatar) - this function trusts that's already true.
export async function setDefaultAvatarRow(id: string) {
  return db.transaction(async (tx) => {
    const [target] = await tx.select().from(avatars).where(eq(avatars.id, id)).limit(1);
    if (!target) return null;
    if (target.isDefault) return target;

    await tx
      .update(avatars)
      .set({ isDefault: false })
      .where(eq(avatars.isDefault, true));
    const [updated] = await tx
      .update(avatars)
      .set({ isDefault: true })
      .where(eq(avatars.id, id))
      .returning();
    return updated ?? null;
  });
}

// Moves an avatar to a new sortOrder position, shifting every avatar
// strictly between its old and new position by one to make room - identical
// two-phase negative-sentinel technique as src/server/worlds/repo.ts's
// moveWorldToPosition (see that function's own comment for why: this
// project's Drizzle version has no `.deferrable()` on a unique constraint,
// so a DEFERRABLE INITIALLY DEFERRED unique constraint - the textbook
// Postgres answer - isn't available here). Within one transaction, every
// affected avatar is first parked at a distinct negative sentinel (no real
// avatar is ever negative), then each is written to its real final value -
// the unique index on sortOrder is never violated mid-operation.
export async function moveAvatarToPosition(id: string, newOrder: number) {
  return db.transaction(async (tx) => {
    const [target] = await tx.select().from(avatars).where(eq(avatars.id, id)).limit(1);
    if (!target) return null;
    if (target.sortOrder === newOrder) return target;

    const movingEarlier = newOrder < target.sortOrder;
    const affected = await tx
      .select()
      .from(avatars)
      .where(
        movingEarlier
          ? and(gte(avatars.sortOrder, newOrder), lt(avatars.sortOrder, target.sortOrder))
          : and(gt(avatars.sortOrder, target.sortOrder), lte(avatars.sortOrder, newOrder)),
      );

    const involved = [target, ...affected];
    for (let i = 0; i < involved.length; i++) {
      await tx
        .update(avatars)
        .set({ sortOrder: -(i + 1) })
        .where(eq(avatars.id, involved[i]!.id));
    }

    await tx.update(avatars).set({ sortOrder: newOrder }).where(eq(avatars.id, target.id));
    for (const row of affected) {
      await tx
        .update(avatars)
        .set({ sortOrder: movingEarlier ? row.sortOrder + 1 : row.sortOrder - 1 })
        .where(eq(avatars.id, row.id));
    }

    const [updated] = await tx.select().from(avatars).where(eq(avatars.id, id)).limit(1);
    return updated ?? null;
  });
}

// Thrown by deleteAvatarRow when a row it read at the start of the
// transaction no longer matches that same (id, sortOrder) pair by the time
// the gap-closing shift tries to write it - i.e. a genuinely concurrent
// write (another delete, a reorder) touched the same row in between. Mirrors
// src/server/worlds/repo.ts's WorldOrderConflictError exactly.
export class AvatarOrderConflictError extends Error {
  constructor() {
    super("Avatar order changed concurrently during delete");
  }
}

// Deletes an avatar and closes the resulting gap in sortOrder, same
// single-transaction ascending-shift technique as
// src/server/worlds/repo.ts's deleteWorldRow (safe without the negative-
// sentinel trick here because each write lands in the slot the previous
// write just vacated). The service layer is responsible for confirming this
// avatar isn't the current default first (src/server/avatars/service.ts
// deleteAvatar) - this function trusts that's already true.
export async function deleteAvatarRow(id: string) {
  return db.transaction(async (tx) => {
    const [deleted] = await tx.delete(avatars).where(eq(avatars.id, id)).returning();
    if (!deleted) return null;

    const after = await tx
      .select()
      .from(avatars)
      .where(gt(avatars.sortOrder, deleted.sortOrder))
      .orderBy(asc(avatars.sortOrder));
    for (const row of after) {
      const [updated] = await tx
        .update(avatars)
        .set({ sortOrder: row.sortOrder - 1 })
        .where(and(eq(avatars.id, row.id), eq(avatars.sortOrder, row.sortOrder)))
        .returning();
      if (!updated) throw new AvatarOrderConflictError();
    }

    return deleted;
  });
}

export async function countUsersWithAvatarId(id: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)` })
    .from(users)
    .where(eq(users.avatarId, id));
  return Number(row?.n ?? 0);
}

// One grouped COUNT for however many avatarIds the admin list is about to
// render - never a round trip per row (rule 15). An avatarId with zero
// users is simply absent from the map; callers default a missing key to 0,
// same convention src/server/arena/repo.ts's countBadgesForUserIds follows.
export async function countUsersForAvatarIds(ids: string[]): Promise<Map<string, number>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({ avatarId: users.avatarId, n: sql<number>`count(*)` })
    .from(users)
    .where(inArray(users.avatarId, ids))
    .groupBy(users.avatarId);
  return new Map(rows.filter((r) => r.avatarId !== null).map((r) => [r.avatarId as string, Number(r.n)]));
}

// --- App-facing avatar resolution (src/server/avatars/service.ts) ---

// Cross-domain write on `users` - same convention as
// src/server/peer-handles/repo.ts's setUserHandle, which also lives in the
// catalog domain's own repo rather than users/repo.ts. `avatarId: null` is
// a real, valid value here (src/server/avatars/service.ts's
// setUserAvatarByAdmin lets staff explicitly revert a learner to "use the
// default avatar") - setMyAvatar (self-service) just never passes it.
export async function setUserAvatarId(userId: string, avatarId: string | null) {
  const [row] = await db.update(users).set({ avatarId }).where(eq(users.id, userId)).returning();
  return row ?? null;
}

export type AvatarSelection = { avatarId: string | null; imageKey: string | null };

// One batched left join for however many userIds the caller needs - never a
// per-user round trip. A user with no avatarId (or whose chosen avatar was
// deleted, `ON DELETE SET NULL`) simply gets { avatarId: null, imageKey:
// null } here; the service layer resolves that down to the current default.
export async function getAvatarSelectionForUserIds(
  userIds: string[],
): Promise<Map<string, AvatarSelection>> {
  if (userIds.length === 0) return new Map();
  const rows = await db
    .select({
      userId: users.id,
      avatarId: avatars.id,
      imageKey: avatars.imageKey,
    })
    .from(users)
    .leftJoin(avatars, eq(avatars.id, users.avatarId))
    .where(inArray(users.id, userIds));
  return new Map(
    rows.map((r) => [r.userId, { avatarId: r.avatarId ?? null, imageKey: r.imageKey ?? null }]),
  );
}
