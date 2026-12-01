"use server";

import { headers } from "next/headers";
import { requireStaff } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { requestMeta } from "@/lib/http";
import { updateDoubtZoneAccessSettings } from "@/server/doubt-zone/settings";
import type { DoubtZoneAccessSettings } from "@/server/doubt-zone/schemas";
import { markFlaggedMessageReviewed, revealFlaggedMessageContent } from "@/server/doubt-zone/service";

type RevealResult =
  | { ok: true; content: string; role: "learner" | "assistant"; flaggedReason: string | null }
  | { ok: false; error: string };

// doubt_zone.view - read-only, like the queue's own metadata-only list
// query, even though this is the one action that reveals a flagged
// message's actual content. Every call is logged (inside
// revealFlaggedMessageContent) with the staff member as actor and the
// message as target, same pattern as the Consent page's parent-contact
// reveal (also view-tier, also logged).
export async function revealFlaggedMessageAction(messageId: string): Promise<RevealResult> {
  try {
    const actor = await requireStaff("doubt_zone.view");
    const result = await revealFlaggedMessageContent(actor, messageId, requestMeta(await headers()));
    return { ok: true, ...result };
  } catch (err) {
    if (err instanceof AppError) return { ok: false, error: err.message };
    throw err;
  }
}

type ReviewResult = { ok: true } | { ok: false; error: string };

// Marks a flagged message as reviewed - never un-flags it. flagged/
// flaggedReason stay as the permanent record of what tripped.
export async function markReviewedAction(messageId: string): Promise<ReviewResult> {
  try {
    const actor = await requireStaff("doubt_zone.edit");
    await markFlaggedMessageReviewed(actor, messageId, requestMeta(await headers()));
    return { ok: true };
  } catch (err) {
    if (err instanceof AppError) return { ok: false, error: err.message };
    throw err;
  }
}

type AccessSettingsResult = { ok: true } | { ok: false; error: string };

// free-llm-groq: the staff+allowlist rollout gate. doubt_zone.edit, same
// permission tier as the moderation actions above - this is a narrower
// trust bar than settings.edit (super_admin-only), deliberately, since
// adding a test email to the allowlist is a routine Doubt Zone
// operational action, not a founder-only money/safety-constant change the
// way doubt_zone_safety's crisis-redirect text is.
export async function updateDoubtZoneAccessSettingsAction(
  input: DoubtZoneAccessSettings,
): Promise<AccessSettingsResult> {
  try {
    const actor = await requireStaff("doubt_zone.edit");
    await updateDoubtZoneAccessSettings(actor, input, requestMeta(await headers()));
    return { ok: true };
  } catch (err) {
    if (err instanceof AppError) return { ok: false, error: err.message };
    throw err;
  }
}
