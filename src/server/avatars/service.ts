import { randomUUID } from "node:crypto";
import { logActivity } from "@/lib/activity-log";
import { isTransactionConflict, isUniqueViolation } from "@/lib/db-errors";
import { AppError } from "@/lib/errors";
import type { requestMeta } from "@/lib/http";
import { getImageDimensions, imageContentType, imageExtension, sniffImageType } from "@/lib/image";
import { AVATAR_WRITE_RATE_LIMIT, checkRateLimit } from "@/lib/redis";
import { getCachedSignedDownloadUrl, getSignedDownloadUrl, uploadObject } from "@/lib/s3";
import {
  AvatarOrderConflictError,
  countUsersForAvatarIds,
  countUsersWithAvatarId,
  deleteAvatarRow,
  getAvatarById,
  getAvatarSelectionForUserIds,
  getDefaultAvatar,
  getNextSortOrder,
  insertAvatar,
  listActiveAvatarsOrdered,
  listAllAvatarsForAdmin,
  moveAvatarToPosition,
  setAvatarImageKey,
  setDefaultAvatarRow,
  setUserAvatarId,
  updateAvatarRow,
} from "./repo";
import type {
  AdminSetUserAvatarInput,
  CreateAvatarInput,
  SetMyAvatarInput,
  UpdateAvatarInput,
} from "./schemas";

type RequestMeta = ReturnType<typeof requestMeta>;
type AvatarRow = NonNullable<Awaited<ReturnType<typeof getAvatarById>>>;

// Admin upload cap (founder decision, 2026-12-20) - deliberately tighter than
// src/lib/image.ts's shared MAX_IMAGE_BYTES (2MB, used by mentor/world/staff
// art): an avatar is a small, always-square icon shown at tiny sizes all
// over the app (leaderboards, profile), never a full-bleed art asset.
const AVATAR_MAX_BYTES = 300 * 1024;

// Never trusts a client-supplied Content-Type or filename extension -
// sniffed from the real bytes, same as every other image upload in this
// codebase (src/lib/image.ts). Only PNG/WebP are allowed here (unlike
// mentor/world/staff art, which also allow JPEG) and the image must be
// square - both founder-specified, 2026-12-20.
function validateAvatarImage(body: Buffer): { type: "png" | "webp"; extension: string; contentType: string } {
  if (body.byteLength > AVATAR_MAX_BYTES) {
    throw new AppError("VALIDATION_FAILED", "Avatar image must be 300KB or smaller");
  }
  const detectedType = sniffImageType(body);
  if (detectedType !== "png" && detectedType !== "webp") {
    throw new AppError("VALIDATION_FAILED", "Avatar image must be a valid PNG or WebP image");
  }
  const dimensions = getImageDimensions(body, detectedType);
  if (!dimensions) {
    throw new AppError("VALIDATION_FAILED", "Could not read this image's dimensions - it may be corrupt");
  }
  if (dimensions.width !== dimensions.height) {
    throw new AppError(
      "VALIDATION_FAILED",
      `Avatar image must be square (got ${dimensions.width}x${dimensions.height})`,
    );
  }
  return {
    type: detectedType,
    extension: imageExtension(detectedType),
    contentType: imageContentType(detectedType),
  };
}

// --- App-facing ---

export async function getActiveAvatarsForApp() {
  const [rows, defaultAvatar] = await Promise.all([listActiveAvatarsOrdered(), getDefaultAvatar()]);
  // Every call here is S3-backed (a cached signed-URL sign), never Postgres.
  // promise-all-db-concurrency-ok: no DB query in this Promise.all
  return Promise.all(
    rows.map(async (row) => ({
      id: row.id,
      name: row.name,
      imageUrl: await getCachedSignedDownloadUrl(row.imageKey),
      isDefault: row.id === defaultAvatar?.id,
    })),
  );
}

// The shared batched resolver every other domain's avatarUrl field goes
// through (/me, profile overview, Arena leaderboards/activity/public
// profile, competition leaderboard) - one query for the user->avatar join,
// one for the current default, then one signed-URL per DISTINCT image key
// actually needed (deduped - a leaderboard full of learners who never
// picked an avatar all resolve to the same default image key, so this
// signs it once, not once per row). Never a per-row query (rule 15).
export async function resolveAvatarUrlsForUserIds(userIds: string[]): Promise<Map<string, string | null>> {
  if (userIds.length === 0) return new Map();

  const [selection, defaultAvatar] = await Promise.all([
    getAvatarSelectionForUserIds(userIds),
    getDefaultAvatar(),
  ]);

  const imageKeyByUserId = new Map<string, string | null>();
  for (const userId of userIds) {
    const picked = selection.get(userId);
    imageKeyByUserId.set(userId, picked?.imageKey ?? defaultAvatar?.imageKey ?? null);
  }

  const distinctImageKeys = [...new Set([...imageKeyByUserId.values()].filter((k): k is string => k !== null))];
  // S3-backed signed-URL lookups, never Postgres.
  // promise-all-db-concurrency-ok: no DB query in this Promise.all
  const urlByImageKey = new Map(
    await Promise.all(
      distinctImageKeys.map(async (key) => [key, await getCachedSignedDownloadUrl(key)] as const),
    ),
  );

  const result = new Map<string, string | null>();
  for (const userId of userIds) {
    const imageKey = imageKeyByUserId.get(userId) ?? null;
    result.set(userId, imageKey ? (urlByImageKey.get(imageKey) ?? null) : null);
  }
  return result;
}

// GET /me's own-avatar field - private-ish in the sense that it's the
// caller's own data, same relationship getMyHandle has to
// getHandlesForUserIds.
export async function getMyAvatarUrl(userId: string): Promise<string | null> {
  const map = await resolveAvatarUrlsForUserIds([userId]);
  return map.get(userId) ?? null;
}

export async function setMyAvatar(user: { id: string }, input: SetMyAvatarInput, meta: RequestMeta) {
  const { allowed } = await checkRateLimit(user.id, AVATAR_WRITE_RATE_LIMIT, true);
  if (!allowed) {
    throw new AppError("RATE_LIMITED", "Too many avatar changes - slow down and try again shortly");
  }

  const avatar = await getAvatarById(input.avatarId);
  if (!avatar || !avatar.active) {
    throw new AppError("NOT_FOUND", "No active avatar with this id");
  }

  await setUserAvatarId(user.id, avatar.id);
  await logActivity({
    actorType: "user",
    actorId: user.id,
    action: "user.avatar_set",
    targetType: "user",
    targetId: user.id,
    metadata: { avatarId: avatar.id },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });

  return { avatarId: avatar.id, avatarUrl: await getCachedSignedDownloadUrl(avatar.imageKey) };
}

// --- Staff (admin, avatar.view/create/edit/delete) ---

// /admin/users/[id]'s picker needs the RAW avatarId (null means "this
// learner hasn't picked one - currently shows the default"), never the
// already-resolved-to-default value resolveAvatarUrlsForUserIds returns -
// the picker has to distinguish those two cases to render correctly.
export async function getUserAvatarIdForAdmin(userId: string): Promise<string | null> {
  const selection = await getAvatarSelectionForUserIds([userId]);
  return selection.get(userId)?.avatarId ?? null;
}

// Staff changing a learner's avatar from /admin/users/[id] (avatar.edit) -
// distinct from setMyAvatar (self-service, rate-limited, active-avatars-
// only): this is an audit-logged staff action with its own activity_logs
// action name, never restricted to active avatars (staff can see the whole
// catalog), and explicitly allows `avatarId: null` to revert a learner back
// to "use the current default."
export async function setUserAvatarByAdmin(
  actor: { id: string },
  input: AdminSetUserAvatarInput,
  meta: RequestMeta,
) {
  if (input.avatarId) {
    const avatar = await getAvatarById(input.avatarId);
    if (!avatar) throw new AppError("NOT_FOUND", "Avatar not found");
  }

  const previousAvatarId = await getUserAvatarIdForAdmin(input.userId);
  const updated = await setUserAvatarId(input.userId, input.avatarId);
  if (!updated) throw new AppError("NOT_FOUND", "User not found");

  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "user.avatar_set_by_admin",
    targetType: "user",
    targetId: input.userId,
    metadata: { previousAvatarId, newAvatarId: input.avatarId },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return updated;
}

export async function listAvatarsForAdmin() {
  const rows = await listAllAvatarsForAdmin();
  const usageCounts = await countUsersForAvatarIds(rows.map((r) => r.id));
  // Admin editor view (one-off per page load, not repeatedly fetched by
  // many clients) - plain getSignedDownloadUrl, same as mentors'/worlds'
  // own staff editors, not the cached variant GET /avatars uses.
  // promise-all-db-concurrency-ok: S3-backed, not a Postgres query
  return Promise.all(
    rows.map(async (row) => ({
      ...row,
      imageUrl: await getSignedDownloadUrl(row.imageKey),
      usageCount: usageCounts.get(row.id) ?? 0,
    })),
  );
}

export async function getAvatarUsageCount(id: string): Promise<number> {
  return countUsersWithAvatarId(id);
}

export async function createAvatar(
  actor: { id: string },
  input: CreateAvatarInput,
  file: { body: Buffer },
  meta: RequestMeta,
) {
  const { extension, contentType } = validateAvatarImage(file.body);
  const imageKey = `avatars/${randomUUID()}.${extension}`;
  await uploadObject(imageKey, file.body, contentType);

  const sortOrder = await getNextSortOrder();
  let created;
  try {
    created = await insertAvatar({ name: input.name, imageKey, sortOrder });
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new AppError("CONFLICT", "Another avatar was just created at the same position - try again");
    }
    throw err;
  }

  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "avatar.created",
    targetType: "avatar",
    targetId: created.id,
    metadata: { name: created.name },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return created;
}

// `active: false` is rejected when `id` is the current default - the
// default must always point at something active, never silently hidden
// from GET /avatars while still being what every unassigned learner sees
// (founder decision, 2026-12-20). Staff must set a different avatar as
// default first (setDefaultAvatar below).
export async function updateAvatar(actor: { id: string }, input: UpdateAvatarInput, meta: RequestMeta) {
  const existing = await getAvatarById(input.id);
  if (!existing) throw new AppError("NOT_FOUND", "Avatar not found");

  if (!input.active && existing.isDefault) {
    throw new AppError(
      "CONFLICT",
      "Cannot deactivate the default avatar - make another avatar the default first",
    );
  }

  const updated = await updateAvatarRow(input.id, { name: input.name, active: input.active });
  if (!updated) throw new AppError("NOT_FOUND", "Avatar not found");

  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "avatar.updated",
    targetType: "avatar",
    targetId: updated.id,
    metadata: { previous: { name: existing.name, active: existing.active }, next: { name: input.name, active: input.active } },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return updated;
}

// Never deletes the previous image object (same reasoning as mentors'
// uploadMentorArt: keeps a bad upload revertible without needing the
// original file again) - a 300KB-capped object is cheap to leave orphaned.
export async function replaceAvatarImage(
  actor: { id: string },
  id: string,
  file: { body: Buffer },
  meta: RequestMeta,
) {
  const existing = await getAvatarById(id);
  if (!existing) throw new AppError("NOT_FOUND", "Avatar not found");

  const { extension, contentType } = validateAvatarImage(file.body);
  const imageKey = `avatars/${randomUUID()}.${extension}`;
  await uploadObject(imageKey, file.body, contentType);

  const updated = await setAvatarImageKey(id, imageKey);
  if (!updated) throw new AppError("NOT_FOUND", "Avatar not found");

  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "avatar.image_replaced",
    targetType: "avatar",
    targetId: id,
    metadata: { name: existing.name, previousImageKey: existing.imageKey, newImageKey: imageKey },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return updated;
}

// An inactive avatar can never become the default - it would otherwise be
// shown to every unassigned learner while simultaneously hidden from GET
// /avatars (founder decision, 2026-12-20). setDefaultAvatarRow itself
// handles unsetting whichever avatar previously held it, in one transaction
// with setting this one, so a reader can never observe zero or two
// defaults.
export async function setDefaultAvatar(actor: { id: string }, id: string, meta: RequestMeta) {
  const avatar = await getAvatarById(id);
  if (!avatar) throw new AppError("NOT_FOUND", "Avatar not found");
  if (!avatar.active) {
    throw new AppError("VALIDATION_FAILED", "Activate this avatar before making it the default");
  }

  const updated = await setDefaultAvatarRow(id);
  if (!updated) throw new AppError("NOT_FOUND", "Avatar not found");

  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "avatar.default_set",
    targetType: "avatar",
    targetId: id,
    metadata: { name: avatar.name },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return updated;
}

// The current default can't be deleted (founder spec) - staff must make a
// different avatar the default first. Every other avatar can always be
// deleted regardless of usage count: the admin UI shows that count so staff
// can confirm, but the FK is `ON DELETE SET NULL` (not `restrict`) because
// "these users fall back to the default" is exactly the intended effect,
// never an error to prevent (src/db/schema/users.ts's avatarId comment).
export async function deleteAvatar(actor: { id: string }, id: string, meta: RequestMeta) {
  const avatar = await getAvatarById(id);
  if (!avatar) throw new AppError("NOT_FOUND", "Avatar not found");
  if (avatar.isDefault) {
    throw new AppError(
      "CONFLICT",
      "The default avatar can't be deleted - make another avatar the default first",
    );
  }

  const usageCount = await countUsersWithAvatarId(id);

  let deleted;
  try {
    deleted = await deleteAvatarRow(id);
  } catch (err) {
    if (err instanceof AvatarOrderConflictError) {
      throw new AppError(
        "CONFLICT",
        "Another change to the avatar order was happening at the same time - try again",
      );
    }
    throw err;
  }
  if (!deleted) throw new AppError("NOT_FOUND", "Avatar not found");

  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "avatar.deleted",
    targetType: "avatar",
    targetId: id,
    metadata: { name: avatar.name, usersFellBackToDefault: usageCount },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return deleted;
}

export async function reorderAvatar(actor: { id: string }, id: string, newOrder: number, meta: RequestMeta) {
  const avatarCount = (await listAllAvatarsForAdmin()).length;
  if (newOrder < 1 || newOrder > avatarCount) {
    throw new AppError(
      "VALIDATION_FAILED",
      `newOrder must be between 1 and ${avatarCount} (the current number of avatars)`,
    );
  }

  let moved: AvatarRow | null;
  try {
    moved = await moveAvatarToPosition(id, newOrder);
  } catch (err) {
    if (isTransactionConflict(err)) {
      throw new AppError("CONFLICT", "Another reorder was happening at the same time - try again");
    }
    throw err;
  }
  if (!moved) throw new AppError("NOT_FOUND", "Avatar not found");

  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "avatar.reordered",
    targetType: "avatar",
    targetId: moved.id,
    metadata: { name: moved.name, newOrder },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return moved;
}
