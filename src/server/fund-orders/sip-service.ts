import { logActivity } from "@/lib/activity-log";
import { DB_CONCURRENCY_LIMIT, runWithConcurrencyLimit } from "@/lib/concurrency-limit";
import { AppError } from "@/lib/errors";
import { logInternalError, type requestMeta } from "@/lib/http";
import { istDateString } from "@/lib/ist-date";
import { checkRateLimit, SIP_CREATE_RATE_LIMIT } from "@/lib/redis";
import { getFundByIdInternal } from "@/server/funds/repo";
import { evaluateHomePopupsForUser, SIP_CREATE_HOME_POPUP_METRICS } from "@/server/home-popups/service";
import { isTradingUnlocked } from "@/server/worlds/service";
import {
  cancelSipPlan,
  createSipPlan,
  getSipPlanByIdempotencyKey,
  getSipPlanForUser,
  listRecentFundOrdersForSipPlan,
  listSipPlansForUser,
  pauseSipPlan,
  resumeSipPlan,
  type SipPlanRow,
} from "./sip-repo";
import type { CreateSipPlanInput, SipPlanAction } from "./sip-schemas";

type RequestMeta = ReturnType<typeof requestMeta>;

const RECENT_EXECUTIONS_LIMIT = 12;

// The next calendar date (IST) this plan is due, or null if it's
// cancelled - a cancelled plan never runs again. If today IS the due day,
// "next due" is today (the execution job hasn't necessarily run yet).
function computeNextDueDate(dayOfMonth: number, status: SipPlanRow["status"], now: Date): string | null {
  if (status === "cancelled") return null;
  const todayIst = istDateString(now);
  const [yearStr, monthStr, dayStr] = todayIst.split("-") as [string, string, string];
  const year = Number(yearStr);
  const month = Number(monthStr);
  const today = Number(dayStr);

  if (dayOfMonth >= today) {
    return `${yearStr}-${monthStr}-${String(dayOfMonth).padStart(2, "0")}`;
  }
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;
  return `${nextYear}-${String(nextMonth).padStart(2, "0")}-${String(dayOfMonth).padStart(2, "0")}`;
}

async function shapeSipPlan(plan: SipPlanRow, now: Date, replayed?: boolean) {
  const executions = await listRecentFundOrdersForSipPlan(plan.id, RECENT_EXECUTIONS_LIMIT);
  return {
    id: plan.id,
    fundId: plan.fundId,
    amountPaise: plan.amountPaise,
    dayOfMonth: plan.dayOfMonth,
    status: plan.status,
    nextDueDate: computeNextDueDate(plan.dayOfMonth, plan.status, now),
    recentExecutions: executions.map((e) => ({
      id: e.id,
      status: e.status,
      dueDate: e.dueDate!,
      amountPaise: e.amountPaise,
      unitsMilli: e.unitsMilli,
      navPaise: e.navPaise,
      navDate: e.navDate,
      failureReason: e.failureReason,
      createdAt: e.createdAt.toISOString(),
    })),
    ...(replayed !== undefined ? { replayed } : {}),
  };
}

// Rate-limited (D49 audit follow-up, failOpen: false) - this creates a plan
// that will go on to spend real V Money on every future due date, so it
// gets the same money-spending treatment as placeOrder/placeFundOrder.
//
// Idempotency-Key (Phase 4 Trade asks), same semantics as POST
// /trade/funds/orders/POST /trade/orders: retrying the exact same request
// with the same key returns the original plan (replayed: true), never a
// second plan; reusing the key for a genuinely different request (a
// different fund/amount/dayOfMonth) is IDEMPOTENCY_REPLAY. Checked AFTER
// every validation (rate limit, fund lookup, trading-unlock, minimum
// amount) so a malformed retry can't accidentally "reserve" a key before
// the request is even known to be valid - same ordering placeOrder uses.
export async function createSip(
  user: { id: string },
  input: CreateSipPlanInput,
  idempotencyKey: string,
  meta: RequestMeta,
  now: Date = new Date(),
) {
  const { allowed } = await checkRateLimit(user.id, SIP_CREATE_RATE_LIMIT, false);
  if (!allowed) {
    throw new AppError("RATE_LIMITED", "Too many SIP setup attempts - slow down and try again shortly");
  }

  const fund = await getFundByIdInternal(input.fundId);
  if (!fund || !fund.active) throw new AppError("NOT_FOUND", "No fund with this id");

  if (!(await isTradingUnlocked(user.id))) {
    throw new AppError("FORBIDDEN", "Trading is locked until you clear more worlds");
  }

  if (input.amountPaise < fund.minSipPaise) {
    throw new AppError("VALIDATION_FAILED", `Minimum SIP amount for this fund is ${fund.minSipPaise} paise`);
  }

  const plan = await createSipPlan(user.id, input.fundId, input.amountPaise, input.dayOfMonth, idempotencyKey);

  if (!plan) {
    // Conflict on (userId, idempotencyKey) - this exact key was already
    // used. A matching body is a replay of the original result; a
    // different body means the client reused the key for a genuinely
    // different request, a real client bug, never silently accepted.
    const existing = await getSipPlanByIdempotencyKey(user.id, idempotencyKey);
    if (!existing) {
      throw new AppError("INTERNAL", "Idempotency conflict, but no existing SIP plan was found");
    }
    const matches =
      existing.fundId === input.fundId &&
      existing.amountPaise === input.amountPaise &&
      existing.dayOfMonth === input.dayOfMonth;
    if (!matches) {
      throw new AppError("IDEMPOTENCY_REPLAY", "This Idempotency-Key was already used for a different SIP plan");
    }
    return shapeSipPlan(existing, now, true);
  }

  await logActivity({
    actorType: "user",
    actorId: user.id,
    action: "sip.created",
    targetType: "sip_plan",
    targetId: plan.id,
    metadata: { fundId: input.fundId, amountPaise: input.amountPaise, dayOfMonth: input.dayOfMonth },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });

  // Home popups: same best-effort/isolated reasoning as every other
  // evaluateHomePopupsForUser call site - a popup-evaluation failure must
  // never surface as a failed SIP setup.
  try {
    await evaluateHomePopupsForUser(user, { relevantMetrics: SIP_CREATE_HOME_POPUP_METRICS });
  } catch (err) {
    logInternalError("home_popups.evaluate_failed", err);
  }

  return shapeSipPlan(plan, now, false);
}

// runWithConcurrencyLimit, not a bare Promise.all (CLAUDE.md rule 15,
// docs/ARCHITECTURE.md D13/D72): shapeSipPlan does a real Postgres query
// (listRecentFundOrdersForSipPlan) per plan, and a learner can have one
// active SIP per fund - up to 9 today - which exceeds the pool's max: 4.
// Found by the Phase 4 Trade audit's extended concurrency checker (it
// previously only inspected literal array Promise.all calls, not .map()
// over a runtime-length array - see scripts/check-promise-all-db-concurrency.ts).
//
// App asks batch, item A16: an optional idempotencyKey filter, same
// semantics as GET /trade/orders?idempotencyKey= - lets the app resolve an
// "outcome unknown" SIP-creation attempt. Self-only by construction
// (getSipPlanByIdempotencyKey is always scoped to this userId), so a
// guessed key can never surface another learner's plan; a non-matching key
// simply returns an empty list rather than an error.
export async function listMySips(
  userId: string,
  opts: { idempotencyKey?: string } = {},
  now: Date = new Date(),
) {
  if (opts.idempotencyKey) {
    const plan = await getSipPlanByIdempotencyKey(userId, opts.idempotencyKey);
    return plan ? [await shapeSipPlan(plan, now)] : [];
  }
  const plans = await listSipPlansForUser(userId);
  return runWithConcurrencyLimit(plans.map((p) => () => shapeSipPlan(p, now)), DB_CONCURRENCY_LIMIT);
}

export async function updateSipPlanStatus(
  user: { id: string },
  sipId: string,
  action: SipPlanAction,
  meta: RequestMeta,
  now: Date = new Date(),
) {
  const existing = await getSipPlanForUser(sipId, user.id);
  if (!existing) throw new AppError("NOT_FOUND", "No SIP plan with this id");

  // trading-control-charts: only "resume" is gated - it's the one action
  // that re-enables future spend. pause/cancel only ever REDUCE exposure,
  // so a force_disabled learner can still do either (in practice there's
  // nothing active left to pause once force_disabled's own side effect has
  // already paused every active plan, but cancelling a now-paused plan is
  // still a legitimate, risk-reducing action to allow).
  if (action === "resume" && !(await isTradingUnlocked(user.id))) {
    throw new AppError("FORBIDDEN", "Trading is locked until you clear more worlds");
  }

  const updated =
    action === "pause"
      ? await pauseSipPlan(sipId, user.id, now)
      : action === "resume"
        ? await resumeSipPlan(sipId, user.id)
        : await cancelSipPlan(sipId, user.id, now);

  if (!updated) {
    throw new AppError("CONFLICT", `Cannot ${action} a SIP plan that is currently "${existing.status}"`);
  }

  const activityAction: Record<SipPlanAction, string> = {
    pause: "sip.paused",
    resume: "sip.resumed",
    cancel: "sip.cancelled",
  };

  await logActivity({
    actorType: "user",
    actorId: user.id,
    action: activityAction[action],
    targetType: "sip_plan",
    targetId: sipId,
    metadata: { previousStatus: existing.status },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });

  return shapeSipPlan(updated, now);
}
