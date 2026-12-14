"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { ZodError } from "zod";
import { requireStaff } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { requestMeta } from "@/lib/http";
import {
  createAboutMeChipForAdmin,
  deleteAboutMeChipForAdmin,
  updateAboutMeChipForAdmin,
  updateArenaLeagueSettingsForAdmin,
} from "@/server/arena/service";
import { AboutMeChipInputSchema, ArenaLeagueSettingsInputSchema } from "@/server/arena/schemas";
import { DailyGoalsSettingsSchema } from "@/server/daily-goals/schemas";
import { updateDailyGoalsSettings } from "@/server/daily-goals/service";
import type { RewardActivityKind } from "@/server/economy/repo";
import { RewardRuleUpdateSchema, VmIssuanceMultiplierSchema } from "@/server/economy/schemas";
import { updateRewardRuleForAdmin, updateVmIssuanceMultiplier } from "@/server/economy/service";
import { LevelCurveSettingsSchema } from "@/server/leveling/schemas";
import { updateLevelCurveSettings } from "@/server/leveling/service";
import {
  createPeerHandleForAdmin,
  deletePeerHandleForAdmin,
  updatePeerHandleForAdmin,
} from "@/server/peer-handles/service";
import { PeerHandleInputSchema, PeerHandleUpdateInputSchema } from "@/server/peer-handles/schemas";
import {
  createRankTitleForAdmin,
  deleteRankTitleForAdmin,
  updateRankTitleForAdmin,
} from "@/server/rank-titles/service";
import { RankTitleInputSchema } from "@/server/rank-titles/schemas";
import { LessonFlowScoringSchema, TradingUnlockOverrideSchema } from "@/server/settings/schemas";
import { updateLessonFlowScoringSettings, updateTradingUnlockOverrideSettings } from "@/server/settings/service";
import { StreaksSettingsSchema } from "@/server/streaks/schemas";
import { updateStreaksSettings } from "@/server/streaks/service";
import { createTopicForAdmin, updateTopicForAdmin } from "@/server/topics/service";
import { TopicInputSchema } from "@/server/topics/schemas";

type ActionResult = { ok: true } | { ok: false; error: string };

// Same runAction/permission-gate pattern as every other admin actions.ts -
// gated on settings.edit/economy.edit, which scripts/seed-roles.ts grants to
// super_admin only.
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

export async function createAboutMeChipAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("settings.edit");
    const parsed = AboutMeChipInputSchema.parse(input);
    await createAboutMeChipForAdmin(actor, parsed, requestMeta(await headers()));
    revalidatePath("/admin/settings");
  });
}

export async function updateAboutMeChipAction(id: string, input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("settings.edit");
    const parsed = AboutMeChipInputSchema.parse(input);
    await updateAboutMeChipForAdmin(actor, id, parsed, requestMeta(await headers()));
    revalidatePath("/admin/settings");
  });
}

export async function deleteAboutMeChipAction(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("settings.edit");
    await deleteAboutMeChipForAdmin(actor, id, requestMeta(await headers()));
    revalidatePath("/admin/settings");
  });
}

// economy.edit, not settings.edit - this directly sets VM reward
// amounts, same trust bar as reward_rules/the VM multiplier (D55).
export async function updateArenaLeagueSettingsAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("economy.edit");
    const parsed = ArenaLeagueSettingsInputSchema.parse(input);
    await updateArenaLeagueSettingsForAdmin(actor, parsed, requestMeta(await headers()));
    revalidatePath("/admin/settings");
  });
}

export async function updateLessonFlowScoringAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("settings.edit");
    const parsed = LessonFlowScoringSchema.parse(input);
    await updateLessonFlowScoringSettings(actor, parsed, requestMeta(await headers()));
    revalidatePath("/admin/settings");
  });
}

export async function updateTradingUnlockOverrideAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("settings.edit");
    const parsed = TradingUnlockOverrideSchema.parse(input);
    await updateTradingUnlockOverrideSettings(actor, parsed, requestMeta(await headers()));
    revalidatePath("/admin/settings");
  });
}

export async function updateVmIssuanceMultiplierAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("economy.edit");
    const parsed = VmIssuanceMultiplierSchema.parse(input);
    await updateVmIssuanceMultiplier(actor, parsed, requestMeta(await headers()));
    revalidatePath("/admin/settings");
  });
}

export async function updateRewardRuleAction(
  activityKind: RewardActivityKind,
  input: unknown,
): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("economy.edit");
    const parsed = RewardRuleUpdateSchema.parse(input);
    await updateRewardRuleForAdmin(actor, activityKind, parsed, requestMeta(await headers()));
    revalidatePath("/admin/settings");
  });
}

export async function updateStreaksSettingsAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("settings.edit");
    const parsed = StreaksSettingsSchema.parse(input);
    await updateStreaksSettings(actor, parsed, requestMeta(await headers()));
    revalidatePath("/admin/settings");
  });
}

export async function updateDailyGoalsSettingsAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("settings.edit");
    const parsed = DailyGoalsSettingsSchema.parse(input);
    await updateDailyGoalsSettings(actor, parsed, requestMeta(await headers()));
    revalidatePath("/admin/settings");
  });
}

export async function updateLevelCurveSettingsAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("settings.edit");
    const parsed = LevelCurveSettingsSchema.parse(input);
    await updateLevelCurveSettings(actor, parsed, requestMeta(await headers()));
    revalidatePath("/admin/settings");
  });
}

export async function createRankTitleAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("settings.edit");
    const parsed = RankTitleInputSchema.parse(input);
    await createRankTitleForAdmin(actor, parsed, requestMeta(await headers()));
    revalidatePath("/admin/settings");
  });
}

export async function updateRankTitleAction(id: string, input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("settings.edit");
    const parsed = RankTitleInputSchema.parse(input);
    await updateRankTitleForAdmin(actor, id, parsed, requestMeta(await headers()));
    revalidatePath("/admin/settings");
  });
}

export async function deleteRankTitleAction(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("settings.edit");
    await deleteRankTitleForAdmin(actor, id, requestMeta(await headers()));
    revalidatePath("/admin/settings");
  });
}

export async function createPeerHandleAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("settings.edit");
    const parsed = PeerHandleInputSchema.parse(input);
    await createPeerHandleForAdmin(actor, parsed, requestMeta(await headers()));
    revalidatePath("/admin/settings");
  });
}

export async function updatePeerHandleAction(id: string, input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("settings.edit");
    const parsed = PeerHandleUpdateInputSchema.parse(input);
    await updatePeerHandleForAdmin(actor, id, parsed, requestMeta(await headers()));
    revalidatePath("/admin/settings");
  });
}

export async function deletePeerHandleAction(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("settings.edit");
    await deletePeerHandleForAdmin(actor, id, requestMeta(await headers()));
    revalidatePath("/admin/settings");
  });
}

export async function createTopicAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("settings.edit");
    const parsed = TopicInputSchema.parse(input);
    await createTopicForAdmin(actor, parsed, requestMeta(await headers()));
    revalidatePath("/admin/settings");
  });
}

export async function updateTopicAction(id: string, input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requireStaff("settings.edit");
    const parsed = TopicInputSchema.parse(input);
    await updateTopicForAdmin(actor, id, parsed, requestMeta(await headers()));
    revalidatePath("/admin/settings");
  });
}
