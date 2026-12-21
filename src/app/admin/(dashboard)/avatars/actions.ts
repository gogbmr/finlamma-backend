"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { ZodError } from "zod";
import { requireStaff } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { requestMeta } from "@/lib/http";
import {
  AvatarIdSchema,
  CreateAvatarSchema,
  ReorderAvatarSchema,
  UpdateAvatarSchema,
} from "@/server/avatars/schemas";
import {
  createAvatar,
  deleteAvatar,
  replaceAvatarImage,
  reorderAvatar,
  setDefaultAvatar,
  updateAvatar,
} from "@/server/avatars/service";

type ActionResult = { ok: true } | { ok: false; error: string };

// Same runAction/permission-gate pattern as
// src/app/admin/(dashboard)/mentors/actions.ts - every action independently
// re-checks the caller's permission here, never trusting the page's
// canCreate/canEdit/canDelete props (those only control which buttons render).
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

// No Content-Type/extension/size check here on purpose - same reasoning as
// uploadMentorArtAction: a client-supplied File.type/filename is not
// evidence of anything. createAvatar's own byte-level sniff, size cap and
// square check (src/server/avatars/service.ts) are the only real checks.
export async function createAvatarAction(formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("avatar.create");
    const parsed = CreateAvatarSchema.parse({
      name: {
        en: formData.get("name.en"),
        hi: formData.get("name.hi"),
        hx: formData.get("name.hx"),
      },
    });
    const file = formData.get("file");
    if (!(file instanceof File)) {
      throw new AppError("VALIDATION_FAILED", "No image provided");
    }
    const body = Buffer.from(await file.arrayBuffer());
    await createAvatar(actor, parsed, { body }, requestMeta(await headers()));
    revalidatePath("/admin/avatars");
  });
}

export async function updateAvatarAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("avatar.edit");
    const parsed = UpdateAvatarSchema.parse(input);
    await updateAvatar(actor, parsed, requestMeta(await headers()));
    revalidatePath("/admin/avatars");
  });
}

export async function replaceAvatarImageAction(formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("avatar.edit");
    const id = AvatarIdSchema.parse({ id: formData.get("id") }).id;
    const file = formData.get("file");
    if (!(file instanceof File)) {
      throw new AppError("VALIDATION_FAILED", "No image provided");
    }
    const body = Buffer.from(await file.arrayBuffer());
    await replaceAvatarImage(actor, id, { body }, requestMeta(await headers()));
    revalidatePath("/admin/avatars");
  });
}

export async function setDefaultAvatarAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("avatar.edit");
    const { id } = AvatarIdSchema.parse(input);
    await setDefaultAvatar(actor, id, requestMeta(await headers()));
    revalidatePath("/admin/avatars");
  });
}

// Gated on avatar.delete, not avatar.edit - deletion is permanent, same
// reasoning as every other "delete needs the stronger permission" action in
// this codebase (mentors/worlds' delete tier).
export async function deleteAvatarAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("avatar.delete");
    const { id } = AvatarIdSchema.parse(input);
    await deleteAvatar(actor, id, requestMeta(await headers()));
    revalidatePath("/admin/avatars");
  });
}

export async function reorderAvatarAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("avatar.edit");
    const parsed = ReorderAvatarSchema.parse(input);
    await reorderAvatar(actor, parsed.id, parsed.newOrder, requestMeta(await headers()));
    revalidatePath("/admin/avatars");
  });
}
