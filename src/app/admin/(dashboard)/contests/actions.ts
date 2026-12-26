"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { ZodError } from "zod";
import { requireStaff } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { requestMeta } from "@/lib/http";
import {
  createCompetitionDraft,
  forceSettleContest,
  publishCompetition,
  removeContestImage,
  updateCompetitionDraft,
  uploadContestImage,
} from "@/server/competitions/service";
import { ContestDraftInputSchema, ContestIdSchema, ForceSettleContestInputSchema } from "@/server/competitions/schemas";

type ActionResult = { ok: true } | { ok: false; error: string };
type UploadContestImageActionResult = { ok: true; warning: string | null } | { ok: false; error: string };

// Same trust bar as the sandbox model's actions.ts (competition.create/
// competition.edit, D81) - a contest sets real VM/XP prize amounts directly.
// No separate contest-only permission: this is still the `competitions`
// table, just a different `model` value, so reusing the existing
// permission keys is the simpler, correct choice (not a new permission to
// seed/grant).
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

// virtualCapitalPaise is fixed at 0 for every contest - the column exists
// only because `competitions` is one shared table with the 'sandbox' model;
// no contest code path ever reads it (joining is free, owner decision).
const CONTEST_VIRTUAL_CAPITAL_PLACEHOLDER_PAISE = 0;

export async function createContestDraftAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("competition.create");
    const parsed = ContestDraftInputSchema.parse(input);
    await createCompetitionDraft(
      actor,
      { ...parsed, model: "trade_tab", virtualCapitalPaise: CONTEST_VIRTUAL_CAPITAL_PLACEHOLDER_PAISE },
      requestMeta(await headers()),
    );
    revalidatePath("/admin/contests");
  });
}

export async function updateContestDraftAction(id: string, input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("competition.edit");
    const parsed = ContestDraftInputSchema.parse(input);
    await updateCompetitionDraft(
      actor,
      id,
      { ...parsed, model: "trade_tab", virtualCapitalPaise: CONTEST_VIRTUAL_CAPITAL_PLACEHOLDER_PAISE },
      requestMeta(await headers()),
    );
    revalidatePath("/admin/contests");
  });
}

export async function publishContestAction(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("competition.edit");
    await publishCompetition(actor, id, requestMeta(await headers()));
    revalidatePath("/admin/contests");
  });
}

export async function forceSettleContestAction(id: string, input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("competition.edit");
    const parsed = ForceSettleContestInputSchema.parse(input);
    await forceSettleContest(
      actor,
      id,
      parsed.settlementClosingPricePaise,
      requestMeta(await headers()),
    );
    revalidatePath("/admin/contests");
  });
}

// contest-images: can return a non-blocking dimension warning alongside
// success (same reasoning as worlds' uploadWorldBackgroundImageAction), so
// this can't reuse the shared runAction helper, which only ever returns
// { ok: true } on success.
export async function uploadContestImageAction(formData: FormData): Promise<UploadContestImageActionResult> {
  try {
    const actor = await requireStaff("competition.edit");
    const id = ContestIdSchema.parse({ id: formData.get("id") }).id;
    const file = formData.get("file");
    if (!(file instanceof File)) {
      throw new AppError("VALIDATION_FAILED", "No file provided");
    }
    const body = Buffer.from(await file.arrayBuffer());
    const { dimensionWarning } = await uploadContestImage(actor, id, { body }, requestMeta(await headers()));
    revalidatePath("/admin/contests");
    return { ok: true, warning: dimensionWarning };
  } catch (err) {
    if (err instanceof AppError) return { ok: false, error: err.message };
    if (err instanceof ZodError) {
      return { ok: false, error: err.issues[0]?.message ?? "Invalid input" };
    }
    throw err;
  }
}

export async function removeContestImageAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("competition.edit");
    const { id } = ContestIdSchema.parse(input);
    await removeContestImage(actor, id, requestMeta(await headers()));
    revalidatePath("/admin/contests");
  });
}
