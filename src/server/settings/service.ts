import { logActivity } from "@/lib/activity-log";
import type { requestMeta } from "@/lib/http";
import { getSettingJson, setSettingJson } from "@/lib/settings";
import {
  DEFAULT_LESSON_DEFAULT_DURATION_SECONDS,
  DEFAULT_LESSON_FLOW_SCORING,
  DEFAULT_TRADING_UNLOCK_OVERRIDE,
  LESSON_DEFAULT_DURATION_SECONDS_KEY,
  LESSON_FLOW_SCORING_SETTINGS_KEY,
  LessonDefaultDurationSchema,
  LessonFlowScoringSchema,
  TRADING_UNLOCK_OVERRIDE_SETTINGS_KEY,
  TradingUnlockOverrideSchema,
  type LessonDefaultDuration,
  type LessonFlowScoring,
  type TradingUnlockOverride,
} from "./schemas";

type RequestMeta = ReturnType<typeof requestMeta>;

// Falls back to DEFAULT_LESSON_FLOW_SCORING if the row hasn't been seeded,
// or if a stored value somehow no longer matches the current shape (e.g.
// after a field was added/renamed) - scoring must never hard-fail a
// learner's quiz because of a settings_kv shape drift.
export async function getLessonFlowScoringSettings(): Promise<LessonFlowScoring> {
  const raw = await getSettingJson(LESSON_FLOW_SCORING_SETTINGS_KEY);
  if (raw === null) return DEFAULT_LESSON_FLOW_SCORING;
  const parsed = LessonFlowScoringSchema.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_LESSON_FLOW_SCORING;
}

// Lesson-meta `durationSeconds` fallback for quiz/boss_quiz/role_play/
// doubt_zone lessons (video/story always use their own content.lengthSeconds
// instead - see src/server/lessons/schemas.ts). Same "never hard-fail on a
// settings_kv shape drift" fallback as getLessonFlowScoringSettings above.
export async function getLessonDefaultDurationSettings(): Promise<LessonDefaultDuration> {
  const raw = await getSettingJson(LESSON_DEFAULT_DURATION_SECONDS_KEY);
  if (raw === null) return DEFAULT_LESSON_DEFAULT_DURATION_SECONDS;
  const parsed = LessonDefaultDurationSchema.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_LESSON_DEFAULT_DURATION_SECONDS;
}

// Gated on settings.edit, seeded (scripts/seed-roles.ts) ONLY to
// super_admin - no other role gets it, unlike every content permission
// which content_publisher/quiz_maker/etc. also hold. Changing a scoring
// constant changes XP for every learner immediately, so this is
// deliberately a narrower trust bar than publishing content.
export async function updateLessonFlowScoringSettings(
  actor: { id: string },
  input: LessonFlowScoring,
  meta: RequestMeta,
): Promise<LessonFlowScoring> {
  const previous = await getLessonFlowScoringSettings();
  await setSettingJson(
    LESSON_FLOW_SCORING_SETTINGS_KEY,
    input,
    "Lesson Flow scoring constants (speed bonus, combo, fever mode, base XP) - see docs/PRODUCT_SPEC.md §1.",
  );

  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "settings.lesson_flow_scoring_updated",
    targetType: "settings_kv",
    targetId: LESSON_FLOW_SCORING_SETTINGS_KEY,
    metadata: { previous, next: input },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return input;
}

// Falls back to an empty list (current, un-overridden behavior) on a
// missing row or a shape that no longer parses - same "never hard-fail,
// never silently widen access on a shape drift" reasoning as every other
// fallback in this file, just in the opposite direction: here the SAFE
// default is the empty list, not a populated one.
export async function getTradingUnlockOverrideSettings(): Promise<TradingUnlockOverride> {
  const raw = await getSettingJson(TRADING_UNLOCK_OVERRIDE_SETTINGS_KEY);
  if (raw === null) return DEFAULT_TRADING_UNLOCK_OVERRIDE;
  const parsed = TradingUnlockOverrideSchema.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_TRADING_UNLOCK_OVERRIDE;
}

// Gated on settings.edit (super_admin only), same trust bar as every other
// lever in this file - this one grants a specific user id trading access
// without the normal world-progress gate, so it deserves exactly that bar,
// not a lighter one.
export async function updateTradingUnlockOverrideSettings(
  actor: { id: string },
  input: TradingUnlockOverride,
  meta: RequestMeta,
): Promise<TradingUnlockOverride> {
  const previous = await getTradingUnlockOverrideSettings();
  await setSettingJson(
    TRADING_UNLOCK_OVERRIDE_SETTINGS_KEY,
    input,
    "User ids exempted from the isTradingUnlocked world-progress gate - internal/support use " +
      "only (e.g. a tester account). Must be empty before beta/launch.",
  );

  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "settings.trading_unlock_override_updated",
    targetType: "settings_kv",
    targetId: TRADING_UNLOCK_OVERRIDE_SETTINGS_KEY,
    metadata: { previous, next: input },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return input;
}
