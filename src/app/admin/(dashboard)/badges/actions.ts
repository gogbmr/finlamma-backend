"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { ZodError } from "zod";
import { requireStaff } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { requestMeta } from "@/lib/http";
import { BadgeIdSchema, CreateBadgeDraftSchema, UpdateBadgeDraftSchema } from "@/server/badges/schemas";
import {
  createBadgeDraft,
  previewBadgeAward,
  publishBadge,
  unpublishBadge,
  updateBadgeDraft,
  uploadBadgeIcon,
} from "@/server/badges/service";

type ActionResult = { ok: true } | { ok: false; error: string };
type PreviewActionResult =
  | { ok: true; wouldAwardUserCount: number; totalVm: number }
  | { ok: false; error: string };

// Same runAction/permission-gate pattern as every other admin actions.ts -
// gated on badge.create/badge.edit (D81, docs/ARCHITECTURE.md): badges have
// no separate publish tier or delete (publish/unpublish are badge.edit),
// unlike the six two-tier content domains.
async function runAction(fn: () => Promise<void>): Promise<ActionResult> {
  try {
    await fn();
    return { ok: true };
  } catch (err) {
    if (err instanceof AppError) return { ok: false, error: err.message };
    if (err instanceof ZodError) {
      return { ok: false, error: err.issues[0]?.message ?? "Invalid input" };
    }
    throw err;
  }
}

export async function createBadgeDraftAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("badge.create");
    const parsed = CreateBadgeDraftSchema.parse(input);
    await createBadgeDraft(actor, parsed, requestMeta(await headers()));
    revalidatePath("/admin/badges");
  });
}

export async function updateBadgeDraftAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("badge.edit");
    const parsed = UpdateBadgeDraftSchema.parse(input);
    await updateBadgeDraft(actor, parsed, requestMeta(await headers()));
    revalidatePath("/admin/badges");
  });
}

export async function publishBadgeAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("badge.edit");
    const { id } = BadgeIdSchema.parse(input);
    await publishBadge(actor, id, requestMeta(await headers()));
    revalidatePath("/admin/badges");
  });
}

export async function unpublishBadgeAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("badge.edit");
    const { id } = BadgeIdSchema.parse(input);
    await unpublishBadge(actor, id, requestMeta(await headers()));
    revalidatePath("/admin/badges");
  });
}

// badge-conditions: the admin editor's "Preview impact" button - read-only
// (previewBadgeAward never writes), so unlike every other action here it
// has real data to return, not just ok/error. Gated on badge.edit (the same
// permission every other badge mutation here uses, not a separate
// read-only tier - previewing is part of the same publish workflow).
export async function previewBadgeAwardAction(input: unknown): Promise<PreviewActionResult> {
  try {
    await requireStaff("badge.edit");
    const { id } = BadgeIdSchema.parse(input);
    const result = await previewBadgeAward(id);
    return { ok: true, ...result };
  } catch (err) {
    if (err instanceof AppError) return { ok: false, error: err.message };
    if (err instanceof ZodError) {
      return { ok: false, error: err.issues[0]?.message ?? "Invalid input" };
    }
    throw err;
  }
}

// App asks batch, item A10. No Content-Type/extension/size check here on
// purpose - uploadBadgeIcon's own byte-level format sniff and size cap
// (src/lib/image.ts) is the only real check, same reasoning as
// uploadMentorArtAction.
export async function uploadBadgeIconAction(formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("badge.edit");
    const id = BadgeIdSchema.parse({ id: formData.get("id") }).id;
    const file = formData.get("file");
    if (!(file instanceof File)) {
      throw new AppError("VALIDATION_FAILED", "No file provided");
    }
    const body = Buffer.from(await file.arrayBuffer());
    await uploadBadgeIcon(actor, id, { body }, requestMeta(await headers()));
    revalidatePath("/admin/badges");
  });
}
