"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { ZodError } from "zod";
import { requireStaff } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { requestMeta } from "@/lib/http";
import {
  NewsCategorySchema,
  NewsQualityGradeSchema,
  NewsQuizGeneratorSettingsSchema,
  NewsStoryStatusSchema,
} from "@/server/news/schemas";
import {
  removeNewsCategoryDefaultImage,
  removeNewsGenericDefaultImage,
  updateNewsQuizGeneratorSettings,
  updateNewsStoryQualityOverrideForAdmin,
  updateNewsStoryStatusForAdmin,
  updateNewsStoryTopicForAdmin,
  updateUsePublisherPhotos,
  uploadNewsCategoryDefaultImage,
  uploadNewsGenericDefaultImage,
} from "@/server/news/service";
import { PulseCheckScoringSchema } from "@/server/pulse-check/schemas";
import { updatePulseCheckScoring } from "@/server/pulse-check/service";

type ActionResult = { ok: true } | { ok: false; error: string };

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

// news.delete - the instant publish/hidden toggle (NW-37), the only thing
// that makes a story visible to (or pulls it from) the feed.
export async function updateNewsStoryStatusAction(id: string, status: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("news.delete");
    const parsedStatus = NewsStoryStatusSchema.parse(status);
    await updateNewsStoryStatusForAdmin(actor, id, parsedStatus, requestMeta(await headers()));
    revalidatePath("/admin/news");
  });
}

// news.edit - editing a draft's fields (quality override, topic tag).
export async function updateNewsStoryQualityOverrideAction(
  id: string,
  qualityGradeOverride: unknown,
): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("news.edit");
    const parsed = qualityGradeOverride === null ? null : NewsQualityGradeSchema.parse(qualityGradeOverride);
    await updateNewsStoryQualityOverrideForAdmin(actor, id, parsed, requestMeta(await headers()));
    revalidatePath("/admin/news");
  });
}

export async function updateNewsStoryTopicAction(id: string, topicId: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("news.edit");
    const parsed = topicId === null ? null : String(topicId);
    await updateNewsStoryTopicForAdmin(actor, id, parsed, requestMeta(await headers()));
    revalidatePath("/admin/news");
  });
}

// settings.edit, not news.edit - a global Pulse Check knob (question
// count, timer, base VM), same trust bar as lesson_flow_scoring /
// vm_issuance_multiplier, not a per-story content edit.
export async function updateNewsQuizGeneratorSettingsAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("settings.edit");
    const parsed = NewsQuizGeneratorSettingsSchema.parse(input);
    await updateNewsQuizGeneratorSettings(actor, parsed, requestMeta(await headers()));
    revalidatePath("/admin/news");
  });
}

// settings.edit - D51 (docs/ARCHITECTURE.md): the daily VM cap in
// particular bounds every learner's Pulse Check earnings, same narrow
// trust bar as every other economy-wide constant.
export async function updatePulseCheckScoringAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("settings.edit");
    const parsed = PulseCheckScoringSchema.parse(input);
    await updatePulseCheckScoring(actor, parsed, requestMeta(await headers()));
    revalidatePath("/admin/news");
  });
}

// news-images: settings.edit - same global trust bar as the quiz generator
// settings above, since this changes what every learner's feed looks like,
// not a single story's content.
export async function updateUsePublisherPhotosAction(usePublisherPhotos: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("settings.edit");
    if (typeof usePublisherPhotos !== "boolean") throw new AppError("VALIDATION_FAILED", "Expected a boolean");
    await updateUsePublisherPhotos(actor, usePublisherPhotos, requestMeta(await headers()));
    revalidatePath("/admin/news");
  });
}

// No Content-Type/extension/size check here on purpose - see
// src/app/admin/(dashboard)/worlds/actions.ts's uploadWorldArtAction,
// which this mirrors exactly. The real checks (byte-level format sniff,
// 1MB cap) are uploadNewsCategoryDefaultImage's own (src/server/news/
// service.ts).
export async function uploadNewsCategoryDefaultImageAction(formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("settings.edit");
    const category = NewsCategorySchema.parse(formData.get("category"));
    const file = formData.get("file");
    if (!(file instanceof File)) throw new AppError("VALIDATION_FAILED", "No file provided");
    const body = Buffer.from(await file.arrayBuffer());
    await uploadNewsCategoryDefaultImage(actor, category, { body }, requestMeta(await headers()));
    revalidatePath("/admin/news");
  });
}

export async function removeNewsCategoryDefaultImageAction(category: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("settings.edit");
    const parsed = NewsCategorySchema.parse(category);
    await removeNewsCategoryDefaultImage(actor, parsed, requestMeta(await headers()));
    revalidatePath("/admin/news");
  });
}

export async function uploadNewsGenericDefaultImageAction(formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("settings.edit");
    const file = formData.get("file");
    if (!(file instanceof File)) throw new AppError("VALIDATION_FAILED", "No file provided");
    const body = Buffer.from(await file.arrayBuffer());
    await uploadNewsGenericDefaultImage(actor, { body }, requestMeta(await headers()));
    revalidatePath("/admin/news");
  });
}

export async function removeNewsGenericDefaultImageAction(): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("settings.edit");
    await removeNewsGenericDefaultImage(actor, requestMeta(await headers()));
    revalidatePath("/admin/news");
  });
}
