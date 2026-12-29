"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { ZodError } from "zod";
import { requireStaff } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { requestMeta } from "@/lib/http";
import {
  createHomePopupRuleDraft,
  deleteHomePopupRuleDraft,
  getHomePopupLimits,
  previewHomePopupRuleAudience,
  publishHomePopupRule,
  turnOffHomePopupRule,
  updateHomePopupLimits,
  updateHomePopupRuleDraft,
  uploadHomePopupRulePicture,
} from "@/server/home-popups/service";
import {
  CreateHomePopupRuleDraftSchema,
  HomePopupLimitsSchema,
  HomePopupRuleIdSchema,
  UpdateHomePopupRuleDraftSchema,
} from "@/server/home-popups/schemas";

type ActionResult = { ok: true } | { ok: false; error: string };
type PreviewActionResult = { ok: true; wouldSeeCount: number } | { ok: false; error: string };
type PublishActionResult = { ok: true; skippedCount: number } | { ok: false; error: string };

// Same runAction/permission-gate pattern as badges' actions.ts - home
// popups have no separate publish/delete tier either (home_popup.edit
// covers edit/publish/turn off), same reasoning badges gives.
async function runAction(fn: () => Promise<void>): Promise<ActionResult> {
  try {
    await fn();
    return { ok: true };
  } catch (err) {
    if (err instanceof AppError) return { ok: false, error: err.message };
    if (err instanceof ZodError) return { ok: false, error: err.issues[0]?.message ?? "Invalid input" };
    throw err;
  }
}

export async function createHomePopupRuleDraftAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("home_popup.create");
    const parsed = CreateHomePopupRuleDraftSchema.parse(input);
    await createHomePopupRuleDraft(actor, parsed, requestMeta(await headers()));
    revalidatePath("/admin/home-popups");
  });
}

export async function updateHomePopupRuleDraftAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("home_popup.edit");
    const parsed = UpdateHomePopupRuleDraftSchema.parse(input);
    await updateHomePopupRuleDraft(actor, parsed, requestMeta(await headers()));
    revalidatePath("/admin/home-popups");
  });
}

export async function deleteHomePopupRuleDraftAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("home_popup.edit");
    const { id } = HomePopupRuleIdSchema.parse(input);
    await deleteHomePopupRuleDraft(actor, id, requestMeta(await headers()));
    revalidatePath("/admin/home-popups");
  });
}

export async function publishHomePopupRuleAction(input: unknown): Promise<PublishActionResult> {
  try {
    const actor = await requireStaff("home_popup.edit");
    const { id } = HomePopupRuleIdSchema.parse(input);
    const { skippedCount } = await publishHomePopupRule(actor, id, requestMeta(await headers()));
    revalidatePath("/admin/home-popups");
    return { ok: true, skippedCount };
  } catch (err) {
    if (err instanceof AppError) return { ok: false, error: err.message };
    if (err instanceof ZodError) return { ok: false, error: err.issues[0]?.message ?? "Invalid input" };
    throw err;
  }
}

export async function turnOffHomePopupRuleAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("home_popup.edit");
    const { id } = HomePopupRuleIdSchema.parse(input);
    await turnOffHomePopupRule(actor, id, requestMeta(await headers()));
    revalidatePath("/admin/home-popups");
  });
}

// Read-only "how many users would see this right now" - gated the same as
// every other mutation here (same shape as badges' previewBadgeAwardAction).
export async function previewHomePopupRuleAudienceAction(input: unknown): Promise<PreviewActionResult> {
  try {
    await requireStaff("home_popup.edit");
    const { id } = HomePopupRuleIdSchema.parse(input);
    const result = await previewHomePopupRuleAudience(id);
    return { ok: true, ...result };
  } catch (err) {
    if (err instanceof AppError) return { ok: false, error: err.message };
    if (err instanceof ZodError) return { ok: false, error: err.issues[0]?.message ?? "Invalid input" };
    throw err;
  }
}

export async function uploadHomePopupRulePictureAction(formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("home_popup.edit");
    const id = HomePopupRuleIdSchema.parse({ id: formData.get("id") }).id;
    const file = formData.get("file");
    if (!(file instanceof File)) throw new AppError("VALIDATION_FAILED", "No file provided");
    const body = Buffer.from(await file.arrayBuffer());
    await uploadHomePopupRulePicture(actor, id, { body }, requestMeta(await headers()));
    revalidatePath("/admin/home-popups");
  });
}

export async function updateHomePopupLimitsAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("home_popup.edit");
    const parsed = HomePopupLimitsSchema.parse(input);
    await updateHomePopupLimits(actor, parsed, requestMeta(await headers()));
    revalidatePath("/admin/home-popups");
  });
}

export async function getHomePopupLimitsAction() {
  return getHomePopupLimits();
}
