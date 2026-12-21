"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { ZodError } from "zod";
import { requireStaff } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { requestMeta } from "@/lib/http";
import { AdminSetUserAvatarSchema } from "@/server/avatars/schemas";
import { setUserAvatarByAdmin } from "@/server/avatars/service";
import { SetUserTradingAccessSchema } from "@/server/trading/schemas";
import { setUserTradingAccess } from "@/server/trading/service";

type ActionResult = { ok: true } | { ok: false; error: string };

// Same runAction/permission-gate pattern as src/app/admin/(dashboard)/ops/actions.ts.
// Gated on ops.edit, not a new "users.edit" permission - this is still an Ops
// console control (it cancels orders and pauses SIPs immediately), just
// surfaced on a per-learner detail page instead of the console's own list.
export async function setUserTradingAccessAction(
  userId: string,
  mode: unknown,
  reason?: string,
): Promise<ActionResult> {
  try {
    const actor = await requireStaff("ops.edit");
    const parsed = SetUserTradingAccessSchema.parse({ mode, reason });
    await setUserTradingAccess(actor, userId, parsed, requestMeta(await headers()));
    revalidatePath(`/admin/users/${userId}`);
    return { ok: true };
  } catch (err) {
    if (err instanceof AppError) return { ok: false, error: err.message };
    if (err instanceof ZodError) {
      return { ok: false, error: err.issues[0]?.message ?? "Invalid input" };
    }
    throw err;
  }
}

// Gated on avatar.edit (not ops.edit) - this is an avatars-domain action
// just surfaced on the per-learner detail page, same "re-check the real
// permission here, never trust the page's own gate" pattern every other
// admin action in this codebase follows.
export async function setUserAvatarAction(userId: string, avatarId: string | null): Promise<ActionResult> {
  try {
    const actor = await requireStaff("avatar.edit");
    const parsed = AdminSetUserAvatarSchema.parse({ userId, avatarId });
    await setUserAvatarByAdmin(actor, parsed, requestMeta(await headers()));
    revalidatePath(`/admin/users/${userId}`);
    return { ok: true };
  } catch (err) {
    if (err instanceof AppError) return { ok: false, error: err.message };
    if (err instanceof ZodError) {
      return { ok: false, error: err.issues[0]?.message ?? "Invalid input" };
    }
    throw err;
  }
}
