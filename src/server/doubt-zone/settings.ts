import { logActivity } from "@/lib/activity-log";
import { AppError } from "@/lib/errors";
import type { requestMeta } from "@/lib/http";
import { getSettingJson, setSettingJson } from "@/lib/settings";
import { isActiveStaffEmail } from "./repo";
import {
  DEFAULT_DOUBT_ZONE_ACCESS_SETTINGS,
  DEFAULT_DOUBT_ZONE_SAFETY_SETTINGS,
  DOUBT_ZONE_ACCESS_SETTINGS_KEY,
  DOUBT_ZONE_SAFETY_SETTINGS_KEY,
  DoubtZoneAccessSettingsSchema,
  DoubtZoneSafetySettingsSchema,
  type DoubtZoneAccessSettings,
  type DoubtZoneSafetySettings,
} from "./schemas";

type RequestMeta = ReturnType<typeof requestMeta>;

// Falls back to DEFAULT_DOUBT_ZONE_SAFETY_SETTINGS if the row hasn't been
// seeded, or a stored value no longer matches the current shape (e.g. after
// a field was added) - a settings_kv shape drift must never silently
// disable the safety redirect or loosen the flag threshold, so an invalid
// stored value falls back to the safe default rather than throwing.
export async function getDoubtZoneSafetySettings(): Promise<DoubtZoneSafetySettings> {
  const raw = await getSettingJson(DOUBT_ZONE_SAFETY_SETTINGS_KEY);
  if (raw === null) return DEFAULT_DOUBT_ZONE_SAFETY_SETTINGS;
  const parsed = DoubtZoneSafetySettingsSchema.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_DOUBT_ZONE_SAFETY_SETTINGS;
}

// Gated on settings.edit, same narrow super_admin-only trust bar as
// lesson-flow scoring and every other founder-only constant - this one
// controls crisis-redirect wording and safety-classifier sensitivity, so
// it's at least as sensitive as a money constant.
export async function updateDoubtZoneSafetySettings(
  actor: { id: string },
  input: DoubtZoneSafetySettings,
  meta: RequestMeta,
): Promise<DoubtZoneSafetySettings> {
  const previous = await getDoubtZoneSafetySettings();
  await setSettingJson(
    DOUBT_ZONE_SAFETY_SETTINGS_KEY,
    input,
    "Doubt Zone AI safety settings: crisis helpline redirect text, advice-language fallback, " +
      "thread disclosure copy, safety-classifier sensitivity, and daily message caps. See " +
      "docs/ARCHITECTURE.md's Phase 7 kickoff decisions. Editable only by super_admin " +
      "(settings.edit), logged.",
  );

  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "settings.doubt_zone_safety_updated",
    targetType: "settings_kv",
    targetId: DOUBT_ZONE_SAFETY_SETTINGS_KEY,
    metadata: { previous, next: input },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return input;
}

// Falls back to DEFAULT_DOUBT_ZONE_ACCESS_SETTINGS (both OFF/empty) on an
// unseeded or shape-drifted row - same fail-closed posture as the safety
// settings above.
export async function getDoubtZoneAccessSettings(): Promise<DoubtZoneAccessSettings> {
  const raw = await getSettingJson(DOUBT_ZONE_ACCESS_SETTINGS_KEY);
  if (raw === null) return DEFAULT_DOUBT_ZONE_ACCESS_SETTINGS;
  const parsed = DoubtZoneAccessSettingsSchema.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_DOUBT_ZONE_ACCESS_SETTINGS;
}

export async function updateDoubtZoneAccessSettings(
  actor: { id: string },
  input: DoubtZoneAccessSettings,
  meta: RequestMeta,
): Promise<DoubtZoneAccessSettings> {
  const previous = await getDoubtZoneAccessSettings();
  await setSettingJson(
    DOUBT_ZONE_ACCESS_SETTINGS_KEY,
    input,
    "Doubt Zone access: enabledForEveryone (global on/off, default false) and allowlistEmails " +
      "(consumer accounts let in before a global rollout). A staff member's own test account is " +
      "always allowed too, checked separately by email against staff_members. Editable only by " +
      "settings.edit, logged.",
  );

  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "settings.doubt_zone_access_updated",
    targetType: "settings_kv",
    targetId: DOUBT_ZONE_ACCESS_SETTINGS_KEY,
    metadata: { previous, next: input },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return input;
}

// App asks batch, item C4 (free-llm-groq: per-user, not a single global
// flag): true when enabledForEveryone is on, OR this user's email is on
// the allowlist, OR this user's email matches an active staff_members row.
// Exposed to the app via GET /me/entitlements's doubtZoneEnabled field -
// requireDoubtZoneEnabled below enforces the exact same check server-side,
// reading the same settings_kv key, so the two can never disagree.
export async function isDoubtZoneEnabledForUser(email: string | null): Promise<boolean> {
  const settings = await getDoubtZoneAccessSettings();
  if (settings.enabledForEveryone) return true;
  if (email && settings.allowlistEmails.includes(email)) return true;
  return isActiveStaffEmail(email);
}

// The actual server-side enforcement of the kill switch above - unlike
// isDoubtZoneEnabledForUser (a plain read, used by GET /me/entitlements to
// tell the app whether to show the feature at all), this throws. Called
// first thing, before any other work, in every learner-facing Doubt Zone
// service function (src/server/doubt-zone/service.ts: createOrGetThread,
// listThreadMessages, prepareMessage, reportMessage) so a not-yet-allowed
// user can't reach the feature by calling the API directly even though the
// app hides the UI for it - no AI call, no DB read/write, nothing.
export async function requireDoubtZoneEnabled(email: string | null): Promise<void> {
  if (!(await isDoubtZoneEnabledForUser(email))) {
    throw new AppError("DOUBT_ZONE_DISABLED", "Doubt Zone is not available right now");
  }
}
