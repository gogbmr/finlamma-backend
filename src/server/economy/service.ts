import { logActivity } from "@/lib/activity-log";
import { AppError } from "@/lib/errors";
import type { requestMeta } from "@/lib/http";
import { decodeCursor } from "@/lib/http";
import { istMonthStartUtc } from "@/lib/ist-date";
import { getSettingNumber, setSettingJson } from "@/lib/settings";
import type { DbOrTx } from "@/server/economy/repo";
import { recordLearningActivity } from "@/server/streaks/service";
import {
  creditLessonCompletionRow,
  getRewardRule,
  listRewardRules,
  listVmoneyLedgerForUser,
  sumVmoneyBalance,
  sumVmoneyEarnedSince,
  sumVmoneyEarnedSinceBySource,
  sumVmoneySpentSince,
  updateRewardRule,
  type VmoneyLedgerCursor,
  type RewardActivityKind,
} from "./repo";
import {
  DEFAULT_VM_ISSUANCE_MULTIPLIER,
  VM_ISSUANCE_MULTIPLIER_SETTINGS_KEY,
  VM_TO_LEDGER_PAISE,
  type RewardRuleUpdateInput,
} from "./schemas";

type RequestMeta = ReturnType<typeof requestMeta>;

// docs/ECONOMY.md's activity taxonomy differs from lessons.lessonKindEnum in
// exactly one place: "doubt_zone" (the lesson kind) is "ai_chat" (the
// economy/reward name) - see docs/ECONOMY.md's per-lesson-kind rewards
// table. Every other kind's name matches directly. story/doubt_zone don't
// go through quiz_attempts at all (Checkpoint 3's own completion endpoint
// calls this the same way once built), but the mapping lives here so every
// caller (quiz-attempts service now, the story/doubt_zone endpoint later)
// uses the same source of truth.
export function activityKindForLessonKind(lessonKind: string): RewardActivityKind {
  if (lessonKind === "doubt_zone") return "ai_chat";
  if (
    lessonKind === "video" ||
    lessonKind === "story" ||
    lessonKind === "role_play" ||
    lessonKind === "quiz" ||
    lessonKind === "boss_quiz"
  ) {
    return lessonKind;
  }
  throw new AppError("VALIDATION_FAILED", `No reward activity kind for lesson kind "${lessonKind}"`);
}

// txDb is optional (not defaulted to the real db singleton here) so this
// file never has to import @/db/client just for a default-parameter
// expression - getSettingNumber's own default already covers the no-tx
// case, and importing @/db/client directly into this file (rather than
// only through already-mocked-in-tests modules like @/lib/settings) would
// make every existing test here eagerly load the real env-validated client.
export async function getVmIssuanceMultiplier(txDb?: DbOrTx): Promise<number> {
  return txDb
    ? getSettingNumber(VM_ISSUANCE_MULTIPLIER_SETTINGS_KEY, DEFAULT_VM_ISSUANCE_MULTIPLIER, txDb)
    : getSettingNumber(VM_ISSUANCE_MULTIPLIER_SETTINGS_KEY, DEFAULT_VM_ISSUANCE_MULTIPLIER);
}

// Gated on economy.edit (super_admin only, like settings.edit) - changes
// the VM every learner earns from this moment on, so it gets the same
// narrow trust bar as Lesson Flow's scoring constants.
export async function updateVmIssuanceMultiplier(
  actor: { id: string },
  value: number,
  meta: RequestMeta,
): Promise<number> {
  const previous = await getVmIssuanceMultiplier();
  await setSettingJson(
    VM_ISSUANCE_MULTIPLIER_SETTINGS_KEY,
    value,
    "Global V Money issuance multiplier - scales every reward_rules VM award at credit time. " +
      "See docs/PRODUCT_SPEC.md §2.",
  );
  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "economy.vm_multiplier_updated",
    targetType: "settings_kv",
    targetId: VM_ISSUANCE_MULTIPLIER_SETTINGS_KEY,
    metadata: { previous, next: value },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return value;
}

export async function listRewardRulesForAdmin() {
  return listRewardRules();
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

// WH-03's V Money tile. All amounts in paise (D37) - see
// VmoneyStatsResponseSchema's comment.
export async function getVmoneyStats(userId: string, at: Date = new Date()) {
  const since = new Date(at.getTime() - SEVEN_DAYS_MS);
  const [balancePaise, weeklyEarnedPaise, weeklySpentPaise] = await Promise.all([
    sumVmoneyBalance(userId),
    sumVmoneyEarnedSince(userId, since),
    sumVmoneySpentSince(userId, since),
  ]);
  return { balancePaise, weeklyEarnedPaise, weeklySpentPaise };
}

export async function updateRewardRuleForAdmin(
  actor: { id: string },
  activityKind: RewardActivityKind,
  input: RewardRuleUpdateInput,
  meta: RequestMeta,
) {
  const previous = await getRewardRule(activityKind);
  if (!previous) throw new AppError("NOT_FOUND", `No reward rule for activity kind "${activityKind}"`);

  const updated = await updateRewardRule(activityKind, input);
  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "economy.reward_rule_updated",
    targetType: "reward_rules",
    targetId: activityKind,
    metadata: {
      previous: { defaultXp: previous.defaultXp, defaultVm: previous.defaultVm, active: previous.active },
      next: input,
    },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return updated;
}

type LessonRewardInput = { kind: string; xpOverride: number | null; vmOverride: number | null };
type RewardRule = { id: string; defaultXp: number; defaultVm: number; active: boolean };

// The ONE place that turns a lesson + its reward_rules row + the current VM
// multiplier into the actual XP/VM amounts - creditLessonCompletion (the
// real credit) and previewLessonReward (the app asks batch item A5 "what
// WOULD this lesson pay" field) both call exactly this, so a preview can
// never drift from what a real completion would actually credit. Pure/sync
// on purpose: every DB/settings read already happened by the time this runs.
function computeLessonReward(
  lesson: Pick<LessonRewardInput, "xpOverride" | "vmOverride">,
  rule: Pick<RewardRule, "defaultXp" | "defaultVm">,
  multiplier: number,
): { xpAmount: number; vmAmountPaise: number } {
  const xpAmount = lesson.xpOverride ?? rule.defaultXp;
  const vmBaseAmount = lesson.vmOverride ?? rule.defaultVm;
  // Rounds at paise scale (D37), not whole-VM scale - a 100x finer grid
  // means a fractional multiplier (e.g. 1.5) essentially never needs to
  // round at all in practice, unlike rounding a whole-VM amount first.
  const vmAmountPaise = Math.round(vmBaseAmount * VM_TO_LEDGER_PAISE * multiplier);
  return { xpAmount, vmAmountPaise };
}

// Lesson-meta fields (GET /worlds/{id}/lessons, GET /lessons/{id}): the
// reward a learner WOULD get on first successful completion of this lesson,
// or null if there's no active reward rule for its kind - same "no rule, no
// reward" fallthrough creditLessonCompletion itself uses, never a thrown
// error. Deliberately takes the caller's own already-fetched rule/multiplier
// instead of re-querying them per lesson - a world's lesson list calls this
// once per lesson with values fetched ONCE for the whole list (listRewardRules
// + getVmIssuanceMultiplier), not N+1 queries.
export function previewLessonReward(
  lesson: LessonRewardInput,
  ruleByActivityKind: Map<string, RewardRule>,
  multiplier: number,
): { xpReward: number; vmRewardPaise: number } | null {
  const activityKind = activityKindForLessonKind(lesson.kind);
  const rule = ruleByActivityKind.get(activityKind);
  if (!rule || !rule.active) return null;

  const { xpAmount, vmAmountPaise } = computeLessonReward(lesson, rule, multiplier);
  return { xpReward: xpAmount, vmRewardPaise: vmAmountPaise };
}

// The one entry point every "did a learner just finish something rewardable"
// call site uses (today: quiz-attempts service's attempt-completion path;
// Checkpoint 3 adds the story/doubt_zone completion endpoint). Credits
// nothing when `successful` is false (docs/ECONOMY.md's per-lesson-kind
// "successful completion" rule - e.g. a completed-but-failed Boss Quiz
// attempt) - the learner can simply retry, and the NEXT successful attempt
// is what credits, since idempotency is keyed on (user, lesson), never on a
// specific attempt (docs/DATA_MODEL.md, the money-ledger skill). Silently
// no-ops (not an error) if this lesson has no active reward_rules row -
// crediting must never block a learner's completion because of a content/
// ops gap; it's just nothing to credit.
export async function creditLessonCompletion(
  user: { id: string },
  lesson: { id: string; kind: string; xpOverride: number | null; vmOverride: number | null },
  successful: boolean,
  meta: RequestMeta,
): Promise<{ credited: boolean; vmAwardedPaise: number | null }> {
  if (!successful) return { credited: false, vmAwardedPaise: null };

  const activityKind = activityKindForLessonKind(lesson.kind);
  const rule = await getRewardRule(activityKind);
  if (!rule || !rule.active) return { credited: false, vmAwardedPaise: null };

  const multiplier = await getVmIssuanceMultiplier();
  const { xpAmount, vmAmountPaise } = computeLessonReward(lesson, rule, multiplier);

  const shared = {
    userId: user.id,
    sourceType: "lesson_completion",
    sourceId: lesson.id,
    ruleId: rule.id,
    reason: `Lesson completed (${activityKind})`,
  };
  const { xpRow, vmRow } = await creditLessonCompletionRow(
    { ...shared, amount: xpAmount },
    { ...shared, amountPaise: vmAmountPaise, multiplierApplied: multiplier },
  );

  // Both inserts share the same (userId, sourceType, sourceId) idempotency
  // key, so they always both hit or both conflict together - this is just a
  // sanity guard against that assumption ever drifting, not a real branch
  // expected to fire.
  const credited = xpRow !== null && vmRow !== null;
  if (credited) {
    await logActivity({
      actorType: "user",
      actorId: user.id,
      action: "economy.lesson_credited",
      targetType: "lesson",
      targetId: lesson.id,
      metadata: { activityKind, xpAmount, vmAmountPaise, multiplierApplied: multiplier, ruleId: rule.id },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    // docs/ECONOMY.md decision 5: a real, first-time credit is exactly what
    // "activity" means for the learning streak - a replay or a below-pass-
    // mark attempt never reaches this branch at all.
    await recordLearningActivity(user.id);
  }
  // App asks batch, item A5: a read-only preview of what was (or would
  // have been) credited this call - never a second source of truth, the
  // real credit already happened above via creditLessonCompletionRow.
  // null whenever nothing was actually credited this call (already
  // credited by an earlier attempt, no active reward rule, etc.) - never
  // the amount a retry WOULD have earned, since that never happened.
  return { credited, vmAwardedPaise: credited ? vmAmountPaise : null };
}

// PR-21 (Profile - Wallet): balance, VM earned this (IST) calendar month,
// and an earn-source breakdown - see sumVmoneyEarnedSinceBySource's comment
// on why the breakdown only ever shows sourceTypes that actually exist yet.
// All amounts in paise (D37).
export async function getMyWallet(userId: string, at: Date = new Date()) {
  const monthStart = istMonthStartUtc(at);
  const [balancePaise, earnedThisMonthPaise, earnedBySource] = await Promise.all([
    sumVmoneyBalance(userId),
    sumVmoneyEarnedSince(userId, monthStart),
    sumVmoneyEarnedSinceBySource(userId, monthStart),
  ]);
  return { balancePaise, earnedThisMonthPaise, earnedBySource };
}

// PR-24 (Profile - Wallet): the caller's full ledger history, newest first.
export async function getMyWalletHistory(userId: string, opts: { limit: number; cursor: string | null }) {
  const cursor = decodeCursor<VmoneyLedgerCursor>(opts.cursor);
  return listVmoneyLedgerForUser(userId, { limit: opts.limit, cursor });
}
