import { randomUUID } from "node:crypto";
import { logActivity } from "@/lib/activity-log";
import { DB_CONCURRENCY_LIMIT, runWithConcurrencyLimit } from "@/lib/concurrency-limit";
import {
  isForeignKeyViolation,
  isTransactionConflict,
  isUniqueViolation,
  uniqueViolationConstraintName,
} from "@/lib/db-errors";
import { AppError } from "@/lib/errors";
import type { requestMeta } from "@/lib/http";
import {
  getImageDimensions,
  imageContentType,
  imageExtension,
  MAX_IMAGE_BYTES,
  sniffImageType,
} from "@/lib/image";
import { getCachedSignedDownloadUrl, uploadObject } from "@/lib/s3";
import { getMentorById, listAllMentors } from "@/server/mentors/repo";
import {
  countPublishedLessonsByWorldId,
  hasBossQuizLesson,
  listAllLessonsForWorld,
  listPublishedLessonsByWorldId,
} from "@/server/lessons/repo";
import { countCompletedLessonsByWorldIdForUser } from "@/server/lesson-progress/repo";
import { getWorldIdsWithPassedBossQuiz } from "@/server/quiz-attempts/repo";
import { getLessonFlowScoringSettings } from "@/server/settings/service";
import type { LocalizedText } from "@/server/shared/schemas";
import { roleHasPermission } from "@/server/staff/repo";
import { getUserTradingAccess } from "@/server/trading/repo";
import {
  deleteWorldRow,
  getWorldById,
  hotfixWorldRow,
  insertDraftWorld,
  listAllWorlds,
  listPublishedWorlds,
  moveWorldToPosition,
  publishWorldRow,
  setWorldArtKey,
  setWorldBackgroundImageKey,
  setWorldCardMediaKey,
  unpublishWorldRow,
  updateDraftWorld,
  WorldOrderConflictError,
} from "./repo";
import type {
  CreateWorldDraftInput,
  HotfixWorldInput,
  UpdateWorldDraftInput,
} from "./schemas";

type RequestMeta = ReturnType<typeof requestMeta>;
type WorldRow = NonNullable<Awaited<ReturnType<typeof getWorldById>>>;

// Staff decide how many worlds/mentors exist (D25, docs/ARCHITECTURE.md) -
// this is a small dataset in practice, not a hard cap, so one query for all
// mentors and an in-memory map is simpler and cheaper than a join or N+1
// per-world lookups; it stays cheap even at dozens of worlds/mentors.
async function mentorKeyById(): Promise<Map<string, string>> {
  const mentors = await listAllMentors();
  return new Map(mentors.map((m) => [m.id, m.key]));
}

async function toPublicWorld(
  row: WorldRow,
  mentorKeysById: Map<string, string>,
  locked: boolean,
  totalLessonsByWorldId: Map<string, number>,
  completedLessonsByWorldId: Map<string, number>,
) {
  return {
    id: row.id,
    order: row.order,
    title: row.title,
    tagline: row.tagline,
    theme: row.theme,
    displayXpTarget: row.displayXpTarget,
    artUrl: row.artKey ? await getCachedSignedDownloadUrl(row.artKey) : null,
    cardMediaUrl: row.cardMediaKey ? await getCachedSignedDownloadUrl(row.cardMediaKey) : null,
    backgroundImageUrl: row.backgroundImageKey
      ? await getCachedSignedDownloadUrl(row.backgroundImageKey)
      : null,
    mentorKey: mentorKeysById.get(row.mentorId) ?? "",
    locked,
    completedLessons: completedLessonsByWorldId.get(row.id) ?? 0,
    totalLessons: totalLessonsByWorldId.get(row.id) ?? 0,
  };
}

// Sequential unlock only (PRODUCT_SPEC.md §1, docs/ARCHITECTURE.md D23/D24):
// the first (lowest-order) published world is always unlocked; every other
// world is unlocked once the PREVIOUS world's Boss Quiz has been PASSED
// (accuracyPct >= the admin-editable bossQuizPassMarkPct, D24) by this user
// - never an XP/level gate, and never based on displayXpTarget (that field
// is a cosmetic progress indicator only, per the worlds table's own
// comment). Worlds are already ordered ascending by `order`
// (listPublishedWorlds), so "previous" is simply the prior element.
export async function getPublicWorlds(userId: string) {
  const settings = await getLessonFlowScoringSettings();
  // 5 DB-querying calls together - over rule 15's bare-Promise.all limit of
  // 3 (docs/ARCHITECTURE.md D13/D72), so this batches through
  // runWithConcurrencyLimit instead, same as every other call site that
  // audit found. WH-07 (World Home per-world progress %) is what pushed
  // this past the old 3-call Promise.all.
  const [rows, keysById, clearedWorldIds, totalLessonsByWorldId, completedLessonsByWorldId] =
    await runWithConcurrencyLimit(
      [
        () => listPublishedWorlds(),
        () => mentorKeyById(),
        () => getWorldIdsWithPassedBossQuiz(userId, settings.bossQuizPassMarkPct),
        () => countPublishedLessonsByWorldId(),
        () => countCompletedLessonsByWorldIdForUser(userId),
      ],
      DB_CONCURRENCY_LIMIT,
    );
  return Promise.all(
    rows.map((row, i) => {
      const locked = i > 0 && !clearedWorldIds.has(rows[i - 1]!.id);
      return toPublicWorld(row, keysById, locked, totalLessonsByWorldId, completedLessonsByWorldId);
    }),
  );
}

// --- Staff (admin) ---

// Publish is blocked until every trilingual text leaf has en/hi/hx all
// filled (non-empty after trimming) - errors name the exact field, same
// pattern as src/server/mentors/service.ts's validateMentorForPublish. `code`
// (a plain field, not a translation) is required from here on too - see
// src/db/schema/worlds.ts's comment on why it's nullable at the column level
// but not at publish time.
function validateWorldForPublish(world: WorldRow): void {
  const missing: string[] = [];
  const checkLocalized = (fieldName: string, value: LocalizedText) => {
    for (const lang of ["en", "hi", "hx"] as const) {
      if (!value[lang]?.trim()) missing.push(`${fieldName}.${lang}`);
    }
  };
  checkLocalized("title", world.title);
  checkLocalized("tagline", world.tagline);
  if (!world.code) missing.push("code");

  if (missing.length > 0) {
    throw new AppError(
      "VALIDATION_FAILED",
      `Cannot publish: missing ${missing.join(", ")}`,
      { missingFields: missing },
    );
  }
}

export async function getWorldEditorData() {
  const rows = await listAllWorlds();
  // The only async work per row is getCachedSignedDownloadUrl (S3/Redis),
  // never Postgres.
  // promise-all-db-concurrency-ok: S3/Redis-backed, not a Postgres query
  return Promise.all(
    rows.map(async (row) => ({
      ...row,
      artUrl: row.artKey ? await getCachedSignedDownloadUrl(row.artKey) : null,
      cardMediaUrl: row.cardMediaKey ? await getCachedSignedDownloadUrl(row.cardMediaKey) : null,
      backgroundImageUrl: row.backgroundImageKey
        ? await getCachedSignedDownloadUrl(row.backgroundImageKey)
        : null,
    })),
  );
}

async function assertMentorExists(mentorId: string): Promise<void> {
  const mentor = await getMentorById(mentorId);
  if (!mentor) throw new AppError("NOT_FOUND", "Mentor not found");
}

// worlds has two independent unique columns (order, code) - names which one
// actually collided rather than a generic "already in use" that could
// misdirect staff at the wrong field.
function worldUniqueViolationMessage(
  err: unknown,
  input: { order: number; code?: string | null },
): string {
  const constraint = uniqueViolationConstraintName(err);
  if (constraint === "worlds_code_unique") {
    return `Code ${input.code} is already in use by another world`;
  }
  return `Order ${input.order} is already in use by another world`;
}

export async function createWorldDraft(
  actor: { id: string },
  input: CreateWorldDraftInput,
  meta: RequestMeta,
) {
  await assertMentorExists(input.mentorId);

  let created;
  try {
    created = await insertDraftWorld(input);
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new AppError("CONFLICT", worldUniqueViolationMessage(err, input));
    }
    throw err;
  }
  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "world.created",
    targetType: "world",
    targetId: created.id,
    metadata: { title: created.title.en, order: created.order },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return created;
}

export async function updateWorldDraft(
  actor: { id: string },
  input: UpdateWorldDraftInput,
  meta: RequestMeta,
) {
  await assertMentorExists(input.mentorId);

  let updated;
  try {
    updated = await updateDraftWorld(input);
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new AppError("CONFLICT", worldUniqueViolationMessage(err, input));
    }
    throw err;
  }
  if (!updated) {
    throw new AppError(
      "CONFLICT",
      "World not found, or it's currently published - unpublish it first to edit",
    );
  }
  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "world.draft_saved",
    targetType: "world",
    targetId: updated.id,
    metadata: { title: updated.title.en, order: updated.order },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return updated;
}

// A real reorder (swap two worlds, move one to a new position) - see
// moveWorldToPosition in repo.ts for how it stays safe under the unique
// order index. Not draft-gated like updateWorldDraft (order is a
// structural sequencing property, not reviewed content, so staff can
// reorder published worlds too, e.g. re-prioritizing after launch, without
// an unpublish/republish cycle) - but the REQUIRED PERMISSION still depends
// on the mover's status: reordering a draft world only needs world.edit,
// while reordering a published one needs world.delete, the same trust bar
// as publish/unpublish/delete. This matters because a published world's
// order drives D25's position-based trading-unlock gate (`isTradingUnlocked`)
// - moving worlds around can change which one sits at that position, so a
// manage-only role shouldn't be able to do that unreviewed. Authoritative
// here, not just at the action layer (see reorderWorldAction's comment).
export async function reorderWorld(
  actor: { id: string; roleId: string },
  id: string,
  newOrder: number,
  meta: RequestMeta,
) {
  const mover = await getWorldById(id);
  if (!mover) throw new AppError("NOT_FOUND", "World not found");

  const requiredPermission =
    mover.status === "published" ? "world.delete" : "world.edit";
  if (!(await roleHasPermission(actor.roleId, requiredPermission))) {
    throw new AppError(
      "FORBIDDEN",
      mover.status === "published"
        ? "Reordering a published world requires world.delete"
        : "Missing permission: world.edit",
    );
  }

  const worldCount = (await listAllWorlds()).length;
  if (newOrder < 1 || newOrder > worldCount) {
    throw new AppError(
      "VALIDATION_FAILED",
      `newOrder must be between 1 and ${worldCount} (the current number of worlds)`,
    );
  }

  // moveWorldToPosition can lose a genuine concurrent race against another
  // reorder touching an overlapping set of worlds - Postgres detects that
  // itself (serialization failure or deadlock) and aborts the losing
  // transaction, which also guarantees it never leaves a sentinel order
  // value behind (the abort rolls back everything the transaction wrote,
  // not just the final values - see repo.test.ts's rollback-safety test).
  // Mapped to a clean, retryable CONFLICT here rather than surfacing as a
  // raw 500.
  let moved;
  try {
    moved = await moveWorldToPosition(id, newOrder);
  } catch (err) {
    if (isTransactionConflict(err)) {
      throw new AppError(
        "CONFLICT",
        "Another reorder was happening at the same time - try again",
      );
    }
    throw err;
  }
  if (!moved) throw new AppError("NOT_FOUND", "World not found");

  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "world.reordered",
    targetType: "world",
    targetId: moved.id,
    metadata: { title: moved.title.en, newOrder },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return moved;
}

// Same live-content trust tier as D20's hotfix mechanism, mirroring
// src/server/mentors/service.ts's uploadMentorArt exactly: a DRAFT world's
// art only needs world.edit, but a PUBLISHED world's art - instantly
// visible to every learner, no review step - needs world.delete, same as
// the title/tagline hotfix path. Authoritative here, not just at the
// action layer.
export async function uploadWorldArt(
  actor: { id: string; roleId: string },
  id: string,
  file: { body: Buffer },
  meta: RequestMeta,
) {
  const world = await getWorldById(id);
  if (!world) throw new AppError("NOT_FOUND", "World not found");

  const requiredPermission =
    world.status === "published" ? "world.delete" : "world.edit";
  if (!(await roleHasPermission(actor.roleId, requiredPermission))) {
    throw new AppError(
      "FORBIDDEN",
      world.status === "published"
        ? "Uploading art for a published world requires world.delete"
        : "Missing permission: world.edit",
    );
  }

  if (file.body.byteLength > MAX_IMAGE_BYTES) {
    throw new AppError("VALIDATION_FAILED", "Art must be 2MB or smaller");
  }

  // Never trusts a client-supplied Content-Type or filename extension - see
  // src/lib/image.ts and src/server/mentors/service.ts's uploadMentorArt,
  // which this mirrors exactly.
  const detectedType = sniffImageType(file.body);
  if (!detectedType) {
    throw new AppError(
      "VALIDATION_FAILED",
      "Art must be a valid PNG, JPEG or WebP image",
    );
  }

  // A unique key per upload, not a fixed per-world path - see
  // uploadMentorArt's comment, same reasoning (revertable without deleting
  // the previous object).
  const artKey = `worlds/${id}/${randomUUID()}.${imageExtension(detectedType)}`;
  await uploadObject(artKey, file.body, imageContentType(detectedType));
  const updated = await setWorldArtKey(id, artKey);
  if (!updated) throw new AppError("NOT_FOUND", "World not found");

  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "world.art_uploaded",
    targetType: "world",
    targetId: id,
    metadata: {
      title: world.title.en,
      previousArtKey: world.artKey,
      newArtKey: artKey,
    },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return updated;
}

// Founder decision (2026-11-27): an animated card background, stored in
// cardMediaKey - a second, independent S3 key from uploadWorldArt's
// artKey above (the static fallback), never a shared slot. Mirrors
// uploadWorldArt almost exactly (same permission tiering, same "unique
// key per upload" reasoning) with two differences: a smaller size cap
// (animated assets this small still render fine on a world card, and a
// hard 1.5MB ceiling keeps the app's download/cache cost bounded), and
// GIF accepted alongside PNG/JPEG/WebP (sniffImageType's `allowGif`,
// opt-in specifically so this doesn't also loosen uploadWorldArt or any
// other image-upload path in the app - see src/lib/image.ts).
const MAX_CARD_MEDIA_BYTES = 1.5 * 1024 * 1024; // 1.5MB

export async function uploadWorldCardMedia(
  actor: { id: string; roleId: string },
  id: string,
  file: { body: Buffer },
  meta: RequestMeta,
) {
  const world = await getWorldById(id);
  if (!world) throw new AppError("NOT_FOUND", "World not found");

  const requiredPermission =
    world.status === "published" ? "world.delete" : "world.edit";
  if (!(await roleHasPermission(actor.roleId, requiredPermission))) {
    throw new AppError(
      "FORBIDDEN",
      world.status === "published"
        ? "Uploading card media for a published world requires world.delete"
        : "Missing permission: world.edit",
    );
  }

  if (file.body.byteLength > MAX_CARD_MEDIA_BYTES) {
    throw new AppError("VALIDATION_FAILED", "Card media must be 1.5MB or smaller");
  }

  const detectedType = sniffImageType(file.body, { allowGif: true });
  if (!detectedType) {
    throw new AppError(
      "VALIDATION_FAILED",
      "Card media must be a valid PNG, JPEG, WebP or GIF image",
    );
  }

  const cardMediaKey = `worlds/${id}/card-media/${randomUUID()}.${imageExtension(detectedType)}`;
  await uploadObject(cardMediaKey, file.body, imageContentType(detectedType));
  const updated = await setWorldCardMediaKey(id, cardMediaKey);
  if (!updated) throw new AppError("NOT_FOUND", "World not found");

  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "world.card_media_uploaded",
    targetType: "world",
    targetId: id,
    metadata: {
      title: world.title.en,
      previousCardMediaKey: world.cardMediaKey,
      newCardMediaKey: cardMediaKey,
    },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return updated;
}

// world-backgrounds (founder decision, 2026-12-25): the full-bleed
// background behind the app's lesson path screen for one world, stored in
// backgroundImageKey - a THIRD, independent S3 key from artKey and
// cardMediaKey above, never a shared slot with either. Same permission
// tiering as uploadWorldArt/uploadWorldCardMedia (draft needs world.edit,
// published needs world.delete - live content instantly visible to every
// learner, no review step), same "never delete the previous object, keep a
// bad upload revertible" policy, and a unique key per upload. Differs in:
// a larger cap (4MB - a full-screen background costs more than a card),
// PNG/JPEG/WebP/GIF all accepted (never SVG), and no dimension floor - any
// size is accepted, with only a non-blocking warning (returned, not
// thrown) below 1080x1920, since staff may intentionally use a smaller
// asset. Never resizes/re-encodes the upload, so an animated GIF/WebP's
// frames are always preserved exactly as uploaded.
const MAX_BACKGROUND_IMAGE_BYTES = 4 * 1024 * 1024; // 4MB
const BACKGROUND_IMAGE_MIN_WIDTH = 1080;
const BACKGROUND_IMAGE_MIN_HEIGHT = 1920;

export type UploadWorldBackgroundResult = {
  world: WorldRow;
  dimensionWarning: string | null;
};

export async function uploadWorldBackgroundImage(
  actor: { id: string; roleId: string },
  id: string,
  file: { body: Buffer },
  meta: RequestMeta,
): Promise<UploadWorldBackgroundResult> {
  const world = await getWorldById(id);
  if (!world) throw new AppError("NOT_FOUND", "World not found");

  const requiredPermission =
    world.status === "published" ? "world.delete" : "world.edit";
  if (!(await roleHasPermission(actor.roleId, requiredPermission))) {
    throw new AppError(
      "FORBIDDEN",
      world.status === "published"
        ? "Uploading a background for a published world requires world.delete"
        : "Missing permission: world.edit",
    );
  }

  if (file.body.byteLength > MAX_BACKGROUND_IMAGE_BYTES) {
    throw new AppError("VALIDATION_FAILED", "Background image must be 4MB or smaller");
  }

  // Never trusts a client-supplied Content-Type or filename extension - see
  // src/lib/image.ts. SVG is never in sniffImageType's recognized set, so
  // it's rejected here the same way any other unrecognized format is -
  // there's no separate "reject SVG" branch to maintain.
  const detectedType = sniffImageType(file.body, { allowGif: true });
  if (!detectedType) {
    throw new AppError(
      "VALIDATION_FAILED",
      "Background image must be a valid PNG, JPEG, WebP or GIF image",
    );
  }

  // Best-effort only - a format this parser can't fully read (an exotic
  // JPEG variant, say) just skips the warning rather than blocking the
  // upload, per "accept any dimensions" above.
  const dimensions = getImageDimensions(file.body, detectedType);
  const dimensionWarning =
    dimensions && (dimensions.width < BACKGROUND_IMAGE_MIN_WIDTH || dimensions.height < BACKGROUND_IMAGE_MIN_HEIGHT)
      ? `This image is ${dimensions.width}x${dimensions.height} - smaller than the recommended ` +
        `${BACKGROUND_IMAGE_MIN_WIDTH}x${BACKGROUND_IMAGE_MIN_HEIGHT} and may look blurry on some phones.`
      : null;

  const backgroundImageKey = `worlds/${id}/background/${randomUUID()}.${imageExtension(detectedType)}`;
  await uploadObject(backgroundImageKey, file.body, imageContentType(detectedType));
  const updated = await setWorldBackgroundImageKey(id, backgroundImageKey);
  if (!updated) throw new AppError("NOT_FOUND", "World not found");

  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "world.background_image_uploaded",
    targetType: "world",
    targetId: id,
    metadata: {
      title: world.title.en,
      previousBackgroundImageKey: world.backgroundImageKey,
      newBackgroundImageKey: backgroundImageKey,
      dimensions,
    },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return { world: updated, dimensionWarning };
}

// Clears backgroundImageKey back to null - same "never delete the S3
// object" policy as the upload path above (a revertible no-op in storage
// terms, cheap to leave orphaned). Same permission tiering as the upload.
export async function removeWorldBackgroundImage(
  actor: { id: string; roleId: string },
  id: string,
  meta: RequestMeta,
): Promise<WorldRow> {
  const world = await getWorldById(id);
  if (!world) throw new AppError("NOT_FOUND", "World not found");

  const requiredPermission =
    world.status === "published" ? "world.delete" : "world.edit";
  if (!(await roleHasPermission(actor.roleId, requiredPermission))) {
    throw new AppError(
      "FORBIDDEN",
      world.status === "published"
        ? "Removing a published world's background requires world.delete"
        : "Missing permission: world.edit",
    );
  }

  const updated = await setWorldBackgroundImageKey(id, null);
  if (!updated) throw new AppError("NOT_FOUND", "World not found");

  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "world.background_image_removed",
    targetType: "world",
    targetId: id,
    metadata: { title: world.title.en, previousBackgroundImageKey: world.backgroundImageKey },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return updated;
}

export async function publishWorld(
  actor: { id: string },
  id: string,
  meta: RequestMeta,
) {
  const world = await getWorldById(id);
  if (!world) throw new AppError("NOT_FOUND", "World not found");
  if (world.status !== "draft") {
    throw new AppError("CONFLICT", "World is not a draft");
  }
  validateWorldForPublish(world);

  // D24 (docs/ARCHITECTURE.md): a world needs at least a DRAFT boss_quiz
  // lesson before it can publish - the lesson itself can't be published
  // until AFTER its world is (see publishLesson's own world-published
  // check), so requiring a published one here would be impossible. Staff
  // publish the boss_quiz lesson right after the world. Applies going
  // forward only - it's checked here at publish time, never retroactively
  // against a world that's already published (see GET /api/v1/health's
  // worldsMissingBossQuiz for those).
  if (!(await hasBossQuizLesson(id))) {
    throw new AppError(
      "CONFLICT",
      "Cannot publish: this world has no Boss Quiz lesson yet (a draft is enough) - " +
        "create one before publishing the world",
    );
  }

  // Publishing a world requires its mentor to already be published - a
  // learner reaching this world must always have a real mentor to meet, per
  // the Phase 2b Checkpoint 3 kickoff discussion.
  const mentor = await getMentorById(world.mentorId);
  if (!mentor) throw new AppError("NOT_FOUND", "Mentor not found");
  if (mentor.status !== "published") {
    throw new AppError(
      "CONFLICT",
      `Cannot publish: mentor "${mentor.name.en || mentor.key}" is not published yet`,
    );
  }

  const published = await publishWorldRow(id, actor.id);
  if (!published) throw new AppError("CONFLICT", "World is not a draft");

  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "world.published",
    targetType: "world",
    targetId: published.id,
    metadata: { title: published.title.en, mentorKey: mentor.key },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return published;
}

// D20 (docs/ARCHITECTURE.md): fixes a typo on an already-PUBLISHED world's
// title/tagline directly, without the unpublish -> edit draft -> republish
// cycle - which is impossible here anyway once any published lesson belongs
// to the world (unpublishWorld above blocks it). Requires world.delete
// (not just world.edit), same trust bar as publishing. Re-runs the same
// translation-completeness gate publish itself uses.
export async function hotfixWorld(
  actor: { id: string },
  input: HotfixWorldInput,
  meta: RequestMeta,
) {
  const existing = await getWorldById(input.id);
  if (!existing) throw new AppError("NOT_FOUND", "World not found");
  if (existing.status !== "published") {
    throw new AppError(
      "CONFLICT",
      "World is not published - edit its draft instead",
    );
  }

  validateWorldForPublish({ ...existing, ...input });

  const updated = await hotfixWorldRow(input);
  if (!updated)
    throw new AppError(
      "CONFLICT",
      "World is not published - edit its draft instead",
    );

  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "world.hotfixed",
    targetType: "world",
    targetId: updated.id,
    metadata: { title: updated.title.en },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return updated;
}

export async function unpublishWorld(
  actor: { id: string },
  id: string,
  meta: RequestMeta,
) {
  // Blocked while any published lesson still belongs to this world - same
  // reasoning and pattern as mentors/service.ts's unpublishMentor being
  // blocked by a published world: checked before the unpublish itself, not
  // a post-hoc rollback.
  const referencingLessons = await listPublishedLessonsByWorldId(id);
  if (referencingLessons.length > 0) {
    const labels = referencingLessons
      .map((l) => `${l.title.en} (ch${l.chapter}/step${l.step})`)
      .join(", ");
    throw new AppError(
      "CONFLICT",
      `Cannot unpublish: still has published lesson(s): ${labels}`,
      { lessonIds: referencingLessons.map((l) => l.id) },
    );
  }

  const unpublished = await unpublishWorldRow(id);
  if (!unpublished)
    throw new AppError("CONFLICT", "World not found, or it's not published");

  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "world.unpublished",
    targetType: "world",
    targetId: unpublished.id,
    metadata: { title: unpublished.title.en },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return unpublished;
}

// D25 (docs/ARCHITECTURE.md): a world can be permanently removed only while
// it has zero lessons (any status - draft or published). This is the only
// check needed: lesson_progress rows are keyed off a lesson, so a world
// with no lessons structurally cannot have any learner progress either.
// Draft or published worlds can both be deleted under this rule (a
// published world with no lessons is empty, not "live" in any meaningful
// sense) - deleteWorldRow itself closes the resulting gap in `order` so
// sequencing stays contiguous for the sequential-unlock rule. Gated on
// world.delete (not world.edit) in the action layer, the same trust bar
// as unpublishing - deletion is a stronger, irreversible action, so it
// shouldn't be reachable by a role that isn't even trusted to unpublish.
export async function deleteWorld(
  actor: { id: string },
  id: string,
  meta: RequestMeta,
) {
  const world = await getWorldById(id);
  if (!world) throw new AppError("NOT_FOUND", "World not found");

  const lessons = await listAllLessonsForWorld(id);
  if (lessons.length > 0) {
    throw new AppError(
      "CONFLICT",
      `Cannot delete: this world still has ${lessons.length} lesson(s) - delete or move them first`,
      { lessonIds: lessons.map((l) => l.id) },
    );
  }

  // The lesson-count check above isn't in the same transaction as the
  // delete itself, so a lesson created for this world in the gap between
  // them (lessons.worldId is onDelete: "restrict") makes the delete fail
  // as a foreign-key violation instead - mapped here to the same kind of
  // clean, retryable CONFLICT rather than a raw 500. A genuinely concurrent
  // write to the order sequence itself (another delete, a reorder) is a
  // separate failure mode, mapped from WorldOrderConflictError below.
  let deleted;
  try {
    deleted = await deleteWorldRow(id);
  } catch (err) {
    if (err instanceof WorldOrderConflictError) {
      throw new AppError(
        "CONFLICT",
        "Another change to the world order was happening at the same time - try again",
      );
    }
    if (isForeignKeyViolation(err)) {
      throw new AppError(
        "CONFLICT",
        "Cannot delete: a lesson was just added to this world - delete or move it first",
      );
    }
    throw err;
  }
  if (!deleted) throw new AppError("NOT_FOUND", "World not found");

  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "world.deleted",
    targetType: "world",
    targetId: id,
    metadata: { title: world.title.en, order: world.order },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return deleted;
}

// D25 (docs/ARCHITECTURE.md): trading unlocks once the learner has passed
// the Boss Quiz of the world at settings_kv position
// `tradingUnlockAfterWorldPosition` (default 3, super_admin-editable) -
// position in the published, ordered world list, never a specific world id
// or name, so trading's unlock point moves automatically if worlds are
// added, removed or reordered ahead of it. Not consumed by any endpoint
// yet (that's Phase 4's trading domain); exported now so Phase 4 can import
// it directly instead of re-deriving this rule. If fewer published worlds
// exist than the configured position, trading stays locked for everyone -
// see GET /api/v1/health's tradingUnlockWorldMissing warning for the
// content-completeness side of this.
// trading-control-charts (owner-approved): the ONE function every write
// path AND every display path must call for trading-lock status -
// src/server/orders/service.ts, fund-orders/service.ts, sip-service.ts,
// competitions/service.ts (monthly entry + contest entry) and
// src/server/market/service.ts's getMarketStatus all derive from this
// single source. This closes a real bug: isTradingUnlocked already checked
// settings_kv's override (watchlist-update) but getTradingUnlockProgress -
// which getMarketStatus called DIRECTLY, bypassing isTradingUnlocked
// entirely - never did, so an overridden user's write paths correctly
// unlocked while the app's own display (GET /trade/market-status's
// tradingUnlocked/worldsToGo) kept showing locked. Never again have two
// call paths compute this independently - everything goes through here.
//
// Checked in order: (1) user_trading_access.mode === "force_disabled" ->
// always locked, regardless of world progress; (2) "force_enabled" ->
// always unlocked, regardless of world progress; (3) "default", or no row
// at all (the common case - see userTradingAccess's own schema comment) ->
// the real world-progress gate below decides. requireFullAccess (DOB,
// parental consent, legal acceptance) is a SEPARATE check, called
// independently by every route handler - no mode here ever bypasses it.
//
// worldsToGo is only ever nonzero when reason is "locked_by_progress" -
// deliberately 0 for both "unlocked" and "disabled_by_admin", so the app
// can treat "worldsToGo > 0" and "reason === locked_by_progress" as the
// same fact, never a contradiction to reconcile.
export type TradingAccessReason = "unlocked" | "locked_by_progress" | "disabled_by_admin";
export type TradingAccessStatus = { unlocked: boolean; reason: TradingAccessReason; worldsToGo: number };

export async function getTradingAccessStatus(userId: string): Promise<TradingAccessStatus> {
  const access = await getUserTradingAccess(userId);

  if (access?.mode === "force_disabled") {
    return { unlocked: false, reason: "disabled_by_admin", worldsToGo: 0 };
  }
  if (access?.mode === "force_enabled") {
    return { unlocked: true, reason: "unlocked", worldsToGo: 0 };
  }

  const progress = await getTradingUnlockProgress(userId);
  if (progress.unlocked) return { unlocked: true, reason: "unlocked", worldsToGo: 0 };
  return { unlocked: false, reason: "locked_by_progress", worldsToGo: progress.worldsToGo };
}

export async function isTradingUnlocked(userId: string): Promise<boolean> {
  return (await getTradingAccessStatus(userId)).unlocked;
}

// Shared by any position-based "N worlds cleared in a row" gate - trading
// unlock (D25) below and Phase 8's ad-eligibility gate
// (src/server/monetisation/service.ts) both reduce to the same question,
// just against a different settings_kv position. Sequential unlock (D23/
// D24) means "worlds cleared toward the gate's position" is just how many
// LEADING worlds (from position 1) have been passed consecutively - the
// first uncleared one is always the next one the learner is working on, so
// counting stops there rather than counting total cleared worlds anywhere
// in the list (which could overcount if unlock rules ever changed).
export async function countLeadingClearedWorlds(
  userId: string,
  position: number,
  bossQuizPassMarkPct: number,
): Promise<{ cleared: number; worldsToGo: number }> {
  const publishedWorlds = await listPublishedWorlds();
  if (publishedWorlds.length < position) {
    // Content gap (see GET /api/v1/health's tradingUnlockWorldMissing) -
    // can never clear this gate yet regardless of the learner's own progress.
    return { cleared: 0, worldsToGo: position };
  }

  const clearedWorldIds = await getWorldIdsWithPassedBossQuiz(
    userId,
    bossQuizPassMarkPct,
  );
  let cleared = 0;
  for (let i = 0; i < position; i++) {
    if (!clearedWorldIds.has(publishedWorlds[i]!.id)) break;
    cleared++;
  }
  return { cleared, worldsToGo: Math.max(0, position - cleared) };
}

// TR-57 (docs/FEATURE_MAP.md): explore mode's order-pad lock shows a
// progress message ("N worlds to go"), not just a bare locked/unlocked flag
// - this is what computes that N.
export async function getTradingUnlockProgress(
  userId: string,
): Promise<{ unlocked: boolean; worldsToGo: number }> {
  const settings = await getLessonFlowScoringSettings();
  const { worldsToGo } = await countLeadingClearedWorlds(
    userId,
    settings.tradingUnlockAfterWorldPosition,
    settings.bossQuizPassMarkPct,
  );
  return { unlocked: worldsToGo === 0, worldsToGo };
}
