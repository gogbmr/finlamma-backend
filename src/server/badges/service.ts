import { randomUUID } from "node:crypto";
import { logActivity } from "@/lib/activity-log";
import { AppError } from "@/lib/errors";
import { logInternalError } from "@/lib/http";
import type { requestMeta } from "@/lib/http";
import { imageContentType, imageExtension, MAX_IMAGE_BYTES, sniffImageType } from "@/lib/image";
import { inngest } from "@/lib/inngest";
import { getSignedDownloadUrl, uploadObject } from "@/lib/s3";
import { VM_TO_LEDGER_PAISE } from "@/server/economy/schemas";
import { getVmIssuanceMultiplier } from "@/server/economy/service";
import type { LocalizedText } from "@/server/shared/schemas";
import { evaluateConditions, type ConditionProgress } from "./evaluators";
import {
  awardBadgeAndCreditVmoney,
  getBadgeById,
  insertDraftBadge,
  listActiveUserIds,
  listAllBadges,
  listPublishedBadges,
  listUnlockedBadgeIdsForUser,
  listUserBadgesForUser,
  publishBadgeRow,
  setBadgeIconImageKey,
  unpublishBadgeRow,
  updateDraftBadge,
} from "./repo";
import { normalizeBadgeCriteria, type BadgeMetric, type CreateBadgeDraftInput, type UpdateBadgeDraftInput } from "./schemas";

type RequestMeta = ReturnType<typeof requestMeta>;
type BadgeRow = NonNullable<Awaited<ReturnType<typeof getBadgeById>>>;

// badge-conditions: the per-trigger relevant-metric lists CLAUDE.md's
// approved plan calls for - "evaluate only badges whose conditions use a
// metric relevant to that trigger." Under-inclusion here is safe, never a
// missed award forever: the daily job and the publish-time backfill both
// evaluate every metric regardless, so a metric left off one of these lists
// is caught within at most a day, not lost. Over-inclusion just costs an
// extra query, never a wrong result. xp_total is attached to the two
// triggers that actually award XP (lesson/quiz completion, a received
// cheer) - trading and Pulse Check don't award XP, so it's left off those.
export const LESSON_COMPLETION_METRICS: BadgeMetric[] = ["lessons_completed", "active_days"];
export const QUIZ_COMPLETION_METRICS: BadgeMetric[] = [
  "lessons_completed",
  "active_days",
  "worlds_cleared",
  "quiz_accuracy_pct",
  "quizzes_taken",
  "xp_total",
];
export const ORDER_FILL_METRICS: BadgeMetric[] = ["trades_filled"];
export const CHEER_SENT_METRICS: BadgeMetric[] = ["cheers_sent"];
export const CHEER_RECEIVED_METRICS: BadgeMetric[] = ["cheers_received", "xp_total"];
export const PULSE_CHECK_COMPLETION_METRICS: BadgeMetric[] = ["pulse_checks_completed", "active_days"];
export const CONTEST_SETTLEMENT_METRICS: BadgeMetric[] = ["contest_top_n_finishes", "xp_total"];

// Publish is blocked until every trilingual text leaf has en/hi/hx all
// filled - same pattern as mentors/worlds/questions.
function validateBadgeForPublish(badge: BadgeRow): void {
  const missing: string[] = [];
  const checkLocalized = (fieldName: string, value: LocalizedText) => {
    for (const lang of ["en", "hi", "hx"] as const) {
      if (!value[lang]?.trim()) missing.push(`${fieldName}.${lang}`);
    }
  };
  checkLocalized("name", badge.name);
  checkLocalized("description", badge.description);

  if (missing.length > 0) {
    throw new AppError("VALIDATION_FAILED", `Cannot publish: missing ${missing.join(", ")}`, {
      missingFields: missing,
    });
  }
}

// App asks batch, item A10: iconUrl merged in for the admin preview too -
// toPublicMentor's "only calls getSignedDownloadUrl (S3), never Postgres"
// reasoning applies here the same way. badge-conditions: `criteria` is
// always normalized to the new {kind,...} shape before it reaches the
// admin editor, regardless of whether a given row is still the
// pre-badge-conditions {type,threshold} shape (the one-off rewrite script
// hasn't necessarily run yet) - the editor only ever has to understand one
// shape. Saving any badge through the editor (createBadgeDraft/
// updateBadgeDraft, both typed to the new shape only) naturally rewrites
// that one row to the new shape too, ahead of the bulk script.
export async function getBadgeEditorData() {
  const rows = await listAllBadges();
  // promise-all-db-concurrency-ok: S3-backed, not a Postgres query
  return Promise.all(
    rows.map(async (row) => ({
      ...row,
      criteria: normalizeBadgeCriteria(row.criteria),
      iconUrl: row.iconImageKey ? await getSignedDownloadUrl(row.iconImageKey) : null,
    })),
  );
}

export async function createBadgeDraft(actor: { id: string }, input: CreateBadgeDraftInput, meta: RequestMeta) {
  const created = await insertDraftBadge(input);
  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "badge.created",
    targetType: "badge",
    targetId: created.id,
    metadata: { name: created.name.en, criteria: created.criteria, vmReward: created.vmReward },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return created;
}

export async function updateBadgeDraft(actor: { id: string }, input: UpdateBadgeDraftInput, meta: RequestMeta) {
  const updated = await updateDraftBadge(input);
  if (!updated) throw new AppError("NOT_FOUND", "Badge not found");

  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "badge.draft_saved",
    targetType: "badge",
    targetId: updated.id,
    metadata: { name: updated.name.en, criteria: updated.criteria, vmReward: updated.vmReward },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return updated;
}

export async function publishBadge(actor: { id: string }, id: string, meta: RequestMeta) {
  const badge = await getBadgeById(id);
  if (!badge) throw new AppError("NOT_FOUND", "Badge not found");
  if (badge.status !== "draft") throw new AppError("CONFLICT", "Badge is not a draft");
  validateBadgeForPublish(badge);

  const published = await publishBadgeRow(id, actor.id);
  if (!published) throw new AppError("CONFLICT", "Badge is not a draft");

  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "badge.published",
    targetType: "badge",
    targetId: published.id,
    metadata: { name: published.name.en },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });

  // badge-conditions: backfill every ALREADY-qualifying user the moment a
  // badge goes live, so publishing a badge someone already satisfies today
  // doesn't make them wait for their next trigger or the next daily sweep.
  // Best-effort - publishing itself already committed above, so a failed
  // event send must never surface as a failed publish (same reasoning as
  // beginAccountDeletion's own inngest.send, src/server/users/service.ts).
  try {
    await inngest.send({ name: "badges/published", data: { badgeId: published.id } });
  } catch (err) {
    logInternalError("badges.publish_backfill_send_failed", err);
  }

  return published;
}

export async function unpublishBadge(actor: { id: string }, id: string, meta: RequestMeta) {
  const unpublished = await unpublishBadgeRow(id);
  if (!unpublished) throw new AppError("CONFLICT", "Badge not found, or it's not published");

  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "badge.unpublished",
    targetType: "badge",
    targetId: unpublished.id,
    metadata: { name: unpublished.name.en },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return unpublished;
}

// App asks batch, item A10 - mirrors mentors/service.ts's uploadMentorArt
// exactly (size cap, byte-sniffed format, unique key per upload so a bad
// upload to live content can be reverted). Unlike mentor art, badges have
// only one permission tier (badge.edit) regardless of draft/published
// status, so there's no edit-vs-delete split to re-check here.
export async function uploadBadgeIcon(
  actor: { id: string },
  id: string,
  file: { body: Buffer },
  meta: RequestMeta,
) {
  const badge = await getBadgeById(id);
  if (!badge) throw new AppError("NOT_FOUND", "Badge not found");

  if (file.body.byteLength > MAX_IMAGE_BYTES) {
    throw new AppError("VALIDATION_FAILED", "Icon must be 2MB or smaller");
  }

  const detectedType = sniffImageType(file.body);
  if (!detectedType) {
    throw new AppError("VALIDATION_FAILED", "Icon must be a valid PNG, JPEG or WebP image");
  }

  const iconImageKey = `badges/${id}/${randomUUID()}.${imageExtension(detectedType)}`;
  await uploadObject(iconImageKey, file.body, imageContentType(detectedType));
  const updated = await setBadgeIconImageKey(id, iconImageKey);
  if (!updated) throw new AppError("NOT_FOUND", "Badge not found");

  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "badge.icon_uploaded",
    targetType: "badge",
    targetId: id,
    metadata: { previousIconImageKey: badge.iconImageKey, newIconImageKey: iconImageKey },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return { ...updated, iconUrl: await getSignedDownloadUrl(iconImageKey) };
}

// The one entry point that decides "does this user now qualify for any
// badge they don't already have". Idempotent by construction:
// awardBadgeAndCreditVmoney's unique constraint means re-running this for a
// user who already holds a badge is always a silent no-op for that badge,
// never a second award or a second VM credit - and the award + the VM
// credit commit together in one transaction (a security audit found these
// were previously two separate writes, so a credit failure after a
// successful award could permanently strand a badge with no VM ever paid,
// see src/server/badges/repo.ts's comment). Never throws for a single
// badge's own evaluation failure - one bad criteria/evaluator must not stop
// every other badge from being checked; the caller
// (src/server/quiz-attempts/service.ts) also wraps the whole call so this
// can never break lesson crediting.
// badge-conditions: true iff `criteria` has at least one condition using a
// metric in `relevantMetrics` - the per-trigger filter LESSON_COMPLETION_
// METRICS etc. above feed in. `relevantMetrics` undefined (the daily job,
// the publish backfill) means "don't filter, consider every badge."
function hasRelevantCondition(
  criteria: ReturnType<typeof normalizeBadgeCriteria>,
  relevantMetrics: BadgeMetric[] | undefined,
): boolean {
  if (!relevantMetrics) return true;
  if (criteria.kind === "external") return false; // never auto-evaluated, regardless of trigger
  return criteria.conditions.some((c) => relevantMetrics.includes(c.metric));
}

// The one entry point that decides "does this user now qualify for any
// badge they don't already have". Idempotent by construction:
// awardBadgeAndCreditVmoney's unique constraint means re-running this for a
// user who already holds a badge is always a silent no-op for that badge,
// never a second award or a second VM credit - and the award + the VM
// credit commit together in one transaction (a security audit found these
// were previously two separate writes, so a credit failure after a
// successful award could permanently strand a badge with no VM ever paid,
// see src/server/badges/repo.ts's comment). Never throws for a single
// badge's own evaluation failure - one bad criteria/evaluator must not stop
// every other badge from being checked; every caller also wraps the whole
// call so this can never break its own trigger's main response.
//
// `relevantMetrics` (badge-conditions): callers triggered by one specific
// activity (an order fill, a cheer, ...) pass the small set of metrics that
// activity could possibly have moved, so a badge with no condition on any
// of them is skipped without evaluating it at all - see the exported
// *_METRICS lists above for what each trigger passes. The daily sweep and
// the publish-time backfill both call this with no `relevantMetrics` at
// all, so nothing is ever permanently missed by under-scoping a trigger.
export async function evaluateBadgesForUser(
  user: { id: string },
  meta: RequestMeta,
  opts: { relevantMetrics?: BadgeMetric[] } = {},
) {
  const [published, unlockedIds] = await Promise.all([
    listPublishedBadges(),
    listUnlockedBadgeIdsForUser(user.id),
  ]);
  const locked = published.filter((b) => !unlockedIds.has(b.id));

  const newlyUnlocked: BadgeRow[] = [];
  for (const badge of locked) {
    try {
      const criteria = normalizeBadgeCriteria(badge.criteria);
      if (criteria.kind === "external") continue; // never auto-evaluated (D55)
      if (!hasRelevantCondition(criteria, opts.relevantMetrics)) continue;

      const { passed } = await evaluateConditions(user.id, criteria.conditions);
      if (!passed) continue;

      const multiplier = await getVmIssuanceMultiplier();
      // D37: rounds at paise scale, not whole-VM scale - see
      // src/server/economy/service.ts's creditLessonCompletion comment.
      const amountPaise = Math.round(badge.vmReward * VM_TO_LEDGER_PAISE * multiplier);
      const result = await awardBadgeAndCreditVmoney(user.id, badge.id, {
        sourceType: "badge_unlock",
        sourceId: badge.id,
        ruleId: null,
        reason: `Badge unlocked: ${badge.name.en}`,
        amountPaise,
        multiplierApplied: multiplier,
      });
      if (!result) continue; // lost a race - another concurrent call already awarded it

      await logActivity({
        actorType: "user",
        actorId: user.id,
        action: "badge.unlocked",
        targetType: "badge",
        targetId: badge.id,
        metadata: { name: badge.name.en, vmAwardedPaise: amountPaise },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      newlyUnlocked.push(badge);
    } catch (err) {
      logInternalError("badges.evaluate_failed", err);
    }
  }
  return newlyUnlocked;
}

// badge-conditions: the publish-time backfill and the admin dry-run
// preview share this - "would every currently-active user qualify for this
// one badge right now." `dryRun: true` (the preview) never calls
// evaluateBadgesForUser at all, so it can never write anything; `dryRun:
// false` (the real backfill, triggered by the "badges/published" event)
// does the real award+credit through the exact same evaluateBadgesForUser
// every other trigger uses, one user at a time - never a bare Promise.all
// over many users' worth of DB-querying work (rule 15).
async function evaluateBadgeForAllActiveUsers(
  badge: BadgeRow,
  criteria: Extract<ReturnType<typeof normalizeBadgeCriteria>, { kind: "conditions" }>,
  opts: { dryRun: true } | { dryRun: false; meta: RequestMeta },
): Promise<{ wouldAwardUserCount: number; totalVmAwardedPaise: number }> {
  const userIds = await listActiveUserIds();
  const multiplier = opts.dryRun ? await getVmIssuanceMultiplier() : null;

  let wouldAwardUserCount = 0;
  let totalVmAwardedPaise = 0;
  for (const userId of userIds) {
    try {
      if (opts.dryRun) {
        const { passed } = await evaluateConditions(userId, criteria.conditions);
        if (!passed) continue;
        wouldAwardUserCount++;
        totalVmAwardedPaise += Math.round(badge.vmReward * VM_TO_LEDGER_PAISE * (multiplier ?? 1));
      } else {
        const unlocked = await evaluateBadgesForUser({ id: userId }, opts.meta);
        if (unlocked.some((b) => b.id === badge.id)) wouldAwardUserCount++;
      }
    } catch (err) {
      logInternalError("badges.backfill_user_failed", err);
    }
  }
  return { wouldAwardUserCount, totalVmAwardedPaise };
}

// Admin editor's "Preview impact" action - read-only, never writes
// anything. Reports in WHOLE V Money (not paise) since that's the unit
// staff set vmReward in and think in.
export async function previewBadgeAward(badgeId: string): Promise<{ wouldAwardUserCount: number; totalVm: number }> {
  const badge = await getBadgeById(badgeId);
  if (!badge) throw new AppError("NOT_FOUND", "Badge not found");

  const criteria = normalizeBadgeCriteria(badge.criteria);
  if (criteria.kind === "external") return { wouldAwardUserCount: 0, totalVm: 0 };

  const { wouldAwardUserCount, totalVmAwardedPaise } = await evaluateBadgeForAllActiveUsers(badge, criteria, {
    dryRun: true,
  });
  return { wouldAwardUserCount, totalVm: Math.round(totalVmAwardedPaise / VM_TO_LEDGER_PAISE) };
}

// src/inngest/functions/badge-publish-backfill.ts's real handler - awards
// every already-qualifying active user the moment a badge is published.
export async function backfillBadgeForAllActiveUsers(badgeId: string, meta: RequestMeta): Promise<{ awarded: number }> {
  const badge = await getBadgeById(badgeId);
  if (!badge) return { awarded: 0 };

  const criteria = normalizeBadgeCriteria(badge.criteria);
  if (criteria.kind === "external") return { awarded: 0 };

  const { wouldAwardUserCount } = await evaluateBadgeForAllActiveUsers(badge, criteria, { dryRun: false, meta });
  return { awarded: wouldAwardUserCount };
}

// src/inngest/functions/badge-daily-evaluation.ts's real handler - every
// metric, for one (typically recently-active) user, same as any other
// no-`relevantMetrics` call.
export async function evaluateAllBadgesForUser(userId: string, meta: RequestMeta) {
  return evaluateBadgesForUser({ id: userId }, meta);
}

// badge-conditions: picks the condition a multi-condition badge's top-level
// target/progress should report - whichever is furthest from done (lowest
// current/value ratio) - so `progress >= target` always matches `unlocked`,
// for both a single-condition (every migrated) badge and a genuinely
// multi-condition one.
function pickBottleneckCondition(conditions: ConditionProgress[]): ConditionProgress {
  return conditions.reduce((worst, c) => (c.current / c.value < worst.current / worst.value ? c : worst));
}

// PR-16/17/18/19/20: every published badge, with the caller's own progress
// and unlock state - locked badges show real progress (not just 0), so the
// app can render "7/10" rings. badge-conditions, additive: `conditions`
// (per-condition breakdown) plus `seriesKey`/`tierOrder`; `target`/
// `progress` stay backward-compatible (see pickBottleneckCondition).
// Processes badges one at a time, deliberately NOT Promise.all over the
// published list - each badge's own condition evaluation can already issue
// several DB-querying calls (runWithConcurrencyLimit-bounded internally),
// and running several badges' worth of those concurrently on top of that
// would reintroduce the exact pool-exhaustion shape D13/D72 already caused
// once (rule 15).
export async function getMyBadges(userId: string) {
  const [published, userBadgeRows] = await Promise.all([
    listPublishedBadges(),
    listUserBadgesForUser(userId),
  ]);
  const unlockedByBadgeId = new Map(userBadgeRows.map((r) => [r.badgeId, r.createdAt]));

  const result = [];
  for (const badge of published) {
    const unlockedAt = unlockedByBadgeId.get(badge.id) ?? null;
    const criteria = normalizeBadgeCriteria(badge.criteria);
    // App asks batch, item A10 - toPublicMentor's own "S3, never Postgres"
    // reasoning applies here too.
    const iconUrl = badge.iconImageKey ? await getSignedDownloadUrl(badge.iconImageKey) : null;
    const base = {
      id: badge.id,
      name: badge.name,
      description: badge.description,
      category: badge.category,
      vmReward: badge.vmReward,
      iconKey: badge.iconKey,
      iconUrl,
      unlocked: unlockedAt !== null,
      unlockedAt,
      seriesKey: badge.seriesKey,
      tierOrder: badge.tierOrder,
    };

    if (criteria.kind === "external") {
      // Nothing is ever computed toward an external badge - same
      // "meaningless placeholder" target the pre-badge-conditions code used.
      result.push({ ...base, target: 1, progress: unlockedAt ? 1 : 0, conditions: [] });
      continue;
    }

    // Already unlocked - every condition is satisfied by definition, so
    // skip re-querying evaluators for a badge this user already has (same
    // optimization the old single-criteria code made).
    const conditionsProgress: ConditionProgress[] = unlockedAt
      ? criteria.conditions.map((c) => ({
          metric: c.metric,
          window: c.window,
          windowDays: c.windowDays ?? null,
          value: c.value,
          current: c.value,
          passed: true,
        }))
      : (await evaluateConditions(userId, criteria.conditions)).conditions;

    const bottleneck = pickBottleneckCondition(conditionsProgress);
    result.push({
      ...base,
      target: bottleneck.value,
      progress: Math.min(bottleneck.current, bottleneck.value),
      conditions: conditionsProgress.map((c) => ({
        metric: c.metric,
        window: c.window,
        windowDays: c.windowDays,
        value: c.value,
        current: c.current,
      })),
    });
  }
  return result;
}
