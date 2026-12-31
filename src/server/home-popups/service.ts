import { randomUUID } from "node:crypto";
import { resolveUserPreferences, type UserPreferences } from "@/db/schema";
import { logActivity } from "@/lib/activity-log";
import { DB_CONCURRENCY_LIMIT, runWithConcurrencyLimit } from "@/lib/concurrency-limit";
import { AppError } from "@/lib/errors";
import { decodeCursor, encodeCursor, logInternalError, type requestMeta } from "@/lib/http";
import { imageContentType, imageExtension, MAX_IMAGE_BYTES, sniffImageType } from "@/lib/image";
import { daysBetweenIstDates, istDateStartUtc, istDateString } from "@/lib/ist-date";
import { getSettingJson, setSettingJson } from "@/lib/settings";
import { getSignedDownloadUrl, uploadObject } from "@/lib/s3";
import { listAllEarnedBadgesForSkipBackfill } from "@/server/badges/repo";
import { getTodaysTopStory } from "@/server/news/repo";
import { getNewsImageSettings, resolveNewsImage } from "@/server/news/service";
import { findMissingLocalizedText, type LocalizedText } from "@/server/shared/schemas";
import {
  evaluateHomePopupMetric,
  type HomePopupEvalContext,
  type HomePopupTriggerContext,
} from "./evaluators";
import {
  deleteHomePopupInstancesForUser,
  deleteDraftRuleRow,
  getInstanceForOccurrence,
  getInstancesByIds,
  getMostRecentInstanceForRule,
  getNewsInstanceForOccurrence,
  getRuleById,
  getRuleDeliveryCounts,
  insertDraftRule,
  insertMilestoneInstanceIfAbsent,
  insertNewsInstanceIfAbsent,
  insertSkippedInstanceIfAbsent,
  listActiveUserIds,
  listAllRules,
  listPublishedRulesForMetrics,
  listRecentShownInstancesForUser,
  listWaitingInstancesForUser,
  markInstanceEvent,
  markInstanceSkippedIfPending,
  publishRuleRow,
  setRulePictureKey,
  turnOffRuleRow,
  updateDraftRule,
  updatePendingInstanceContent,
  type HomePopupInstanceRow,
  type HomePopupRuleRow,
  type NewHomePopupInstance,
} from "./repo";
import {
  DEFAULT_HOME_POPUP_LIMITS,
  HOME_POPUP_LIMITS_SETTINGS_KEY,
  HomePopupLimitsSchema,
  isRepeatableMetric,
  type CreateHomePopupRuleDraftInput,
  type HomePopupLimits,
  type HomePopupMetric,
  type UpdateHomePopupRuleDraftInput,
} from "./schemas";

type RequestMeta = ReturnType<typeof requestMeta>;

// --- Per-trigger relevant metric lists (same optimization badges' own
// LESSON_COMPLETION_METRICS etc. make - under-inclusion here is safe, the
// daily backstop sweep (home-popup-daily-evaluation.ts) catches anything
// missed within at most a day). The 3 GET-only metrics (return-after-break,
// both daily-goal metrics) and badge_earned_count are deliberately absent
// from every list here - see TRIGGER_EXCLUDED_METRICS below for why.
export const LESSON_COMPLETION_HOME_POPUP_METRICS: HomePopupMetric[] = [
  "lessons_completed",
  "chapters_cleared",
  "worlds_cleared",
  "xp_total",
  "vmoney_earned_total",
  "streak_days_current",
];
export const QUIZ_COMPLETION_HOME_POPUP_METRICS: HomePopupMetric[] = [
  ...LESSON_COMPLETION_HOME_POPUP_METRICS,
  "perfect_quizzes",
];
export const ORDER_FILL_HOME_POPUP_METRICS: HomePopupMetric[] = [
  "trades_filled",
  "booked_profit_total",
  "booked_profit_one_sale",
];
export const PULSE_CHECK_HOME_POPUP_METRICS: HomePopupMetric[] = [
  "pulse_checks_done",
  "perfect_pulse_checks",
  "xp_total",
];
export const CONTEST_JOIN_HOME_POPUP_METRICS: HomePopupMetric[] = ["contest_joined"];
export const CONTEST_SETTLEMENT_HOME_POPUP_METRICS: HomePopupMetric[] = [
  "contest_top_n_finish",
  "xp_total",
  "vmoney_earned_total",
];
export const NEWS_READ_HOME_POPUP_METRICS: HomePopupMetric[] = ["news_stories_read"];
export const SIP_CREATE_HOME_POPUP_METRICS: HomePopupMetric[] = ["sip_plans_created"];

// return_after_break_days/daily_goal_completed/daily_goal_percent are
// evaluated ONLY at GET /me/home-popup time (ensureRepeatableCandidates
// below) - streak activity is recorded on a LESSON trigger, which is
// always too late for a "welcome back" popup the moment the app opens, and
// a daily-goal popup needs to stay fresh across several GETs the same day
// (an "almost done" popup must disappear once the goal is actually done -
// only possible by re-checking live, not by trusting a snapshot taken
// earlier). badge_earned_count is excluded because its occurrence key is
// the specific badge id, not "once" or an IST date - see
// syncBadgeEarnedPopupsForUser, its own dedicated path.
const GET_ONLY_METRICS = new Set<HomePopupMetric>([
  "return_after_break_days",
  "daily_goal_completed",
  "daily_goal_percent",
]);
export const ALL_TRIGGER_HOME_POPUP_METRICS: HomePopupMetric[] = [
  "lessons_completed",
  "chapters_cleared",
  "worlds_cleared",
  "perfect_quizzes",
  "news_stories_read",
  "pulse_checks_done",
  "perfect_pulse_checks",
  "vmoney_earned_total",
  "xp_total",
  "contest_joined",
  "contest_top_n_finish",
  "trades_filled",
  "sip_plans_created",
  "booked_profit_total",
  "booked_profit_one_sale",
  "streak_days_current",
];

function isRuleWithinDateWindow(rule: HomePopupRuleRow, now: Date): boolean {
  if (rule.startDate && now < rule.startDate) return false;
  if (rule.endDate && now > rule.endDate) return false;
  return true;
}

async function getHomePopupLimits(): Promise<HomePopupLimits> {
  const raw = await getSettingJson(HOME_POPUP_LIMITS_SETTINGS_KEY);
  if (raw === null) return DEFAULT_HOME_POPUP_LIMITS;
  const parsed = HomePopupLimitsSchema.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_HOME_POPUP_LIMITS;
}

export async function updateHomePopupLimits(
  actor: { id: string },
  input: HomePopupLimits,
  meta: RequestMeta,
): Promise<HomePopupLimits> {
  const previous = await getHomePopupLimits();
  await setSettingJson(
    HOME_POPUP_LIMITS_SETTINGS_KEY,
    input,
    "Home popup delivery limits - max per app open, max per IST day, minutes between two, pending expiry, " +
      "and the close-streak throttle. See src/server/home-popups/service.ts.",
  );
  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "home_popups.limits_updated",
    targetType: "settings_kv",
    targetId: HOME_POPUP_LIMITS_SETTINGS_KEY,
    metadata: { previous, next: input },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return input;
}
export { getHomePopupLimits };

type HomePopupParamsValue = {
  count?: number;
  amount?: { value: number; unit: "paise" | "whole" };
  badgeName?: LocalizedText;
  badgePictureKey?: string;
};

// Typed params for the placeholders a rule's own text may use ({{count}},
// {{amount}}) - never a pre-formatted string (founder's explicit rule, so
// the app can draw its own currency symbol/plural rules). For
// contest_top_n_finish, `count` is deliberately the rank N (metricParam),
// not the occurrence count (`value`) - "{{count}}" in that rule's copy
// reads naturally as "top {{count}}", not "N times".
function buildParams(metric: HomePopupMetric, rule: Pick<HomePopupRuleRow, "value" | "metricParam">, current: number): HomePopupParamsValue | null {
  switch (metric) {
    // The milestone the rule was set up to celebrate (e.g. "100"), never the
    // user's live running total - a rule set at 1,000 must always say
    // 1,000, even for a user whose real total is already 4,500. xp_total
    // gets this for free via the `default` branch below.
    case "vmoney_earned_total":
      return { amount: { value: rule.value, unit: "paise" } };
    // These two are event-level, not a threshold - the amount shown IS the
    // real thing that just happened (this exact sale's profit), never a
    // milestone number.
    case "booked_profit_total":
    case "booked_profit_one_sale":
      return { amount: { value: current, unit: "paise" } };
    case "contest_top_n_finish":
      return { count: rule.metricParam ?? rule.value };
    case "return_after_break_days":
    case "daily_goal_percent":
      return { count: current };
    case "daily_goal_completed":
    case "badge_earned_count":
      return null;
    default:
      return { count: rule.value };
  }
}

function occurrenceKeyFor(metric: HomePopupMetric, now: Date): string {
  return isRepeatableMetric(metric) ? istDateString(now) : "once";
}

function buildInstanceValues(
  userId: string,
  rule: HomePopupRuleRow,
  occurrenceKey: string,
  expiresAt: Date,
  params: HomePopupParamsValue | null,
): NewHomePopupInstance {
  return {
    userId,
    ruleId: rule.id,
    kind: "milestone",
    occurrenceKey,
    title: rule.title,
    text: rule.text,
    buttonLabel: rule.buttonLabel,
    pictureKey: rule.pictureKey,
    buttonDestination: rule.buttonDestination,
    position: rule.position,
    priority: rule.priority,
    params,
    expiresAt,
  };
}

async function pendingExpiresAt(now: Date, limits: HomePopupLimits): Promise<Date> {
  return new Date(now.getTime() + limits.pendingExpiryDays * 24 * 60 * 60 * 1000);
}

// The one entry point every "did a learner just do something that counts"
// trigger calls - same best-effort, isolated shape as
// src/server/badges/service.ts's evaluateBadgesForUser (a popup-evaluation
// failure must never surface as a failed lesson/quiz/trade/... response),
// called ALONGSIDE evaluateBadgesForUser at every one of its own call
// sites, never instead of it.
export async function evaluateHomePopupsForUser(
  user: { id: string },
  opts: { relevantMetrics: HomePopupMetric[]; trigger?: HomePopupTriggerContext },
  now: Date = new Date(),
): Promise<void> {
  const metrics = opts.relevantMetrics.filter((m) => !GET_ONLY_METRICS.has(m) && m !== "badge_earned_count");
  if (metrics.length === 0) return;

  try {
    const rules = await listPublishedRulesForMetrics(metrics);
    if (rules.length === 0) return;
    const limits = await getHomePopupLimits();
    const ctx: HomePopupEvalContext = { at: now, trigger: opts.trigger };

    for (const rule of rules) {
      if (!isRuleWithinDateWindow(rule, now)) continue;
      const current = await evaluateHomePopupMetric(
        user.id,
        rule.metric as Exclude<HomePopupMetric, "badge_earned_count">,
        rule.metricParam,
        ctx,
      );
      if (current < rule.value) continue;
      const params = buildParams(rule.metric as HomePopupMetric, rule, current);
      const expiresAt = await pendingExpiresAt(now, limits);
      await insertMilestoneInstanceIfAbsent(
        buildInstanceValues(user.id, rule, occurrenceKeyFor(rule.metric as HomePopupMetric, now), expiresAt, params),
      );
    }
  } catch (err) {
    logInternalError("home_popups.evaluate_failed", err);
  }
}

// badge_earned_count's own dedicated path - called right after
// evaluateBadgesForUser returns the badges it just newly awarded (see the
// trigger call sites). Fires once PER badge, keyed by that badge's own id
// (not "once"), so a second/third badge the same day each gets their own
// popup - never the generic once-per-user path above.
export async function syncBadgeEarnedPopupsForUser(
  userId: string,
  newlyAwardedBadges: { id: string; name: LocalizedText; iconImageKey: string | null }[],
  now: Date = new Date(),
): Promise<void> {
  if (newlyAwardedBadges.length === 0) return;
  try {
    const rules = await listPublishedRulesForMetrics(["badge_earned_count"]);
    if (rules.length === 0) return;
    const limits = await getHomePopupLimits();
    for (const rule of rules) {
      if (!isRuleWithinDateWindow(rule, now)) continue;
      for (const badge of newlyAwardedBadges) {
        const expiresAt = await pendingExpiresAt(now, limits);
        const params: HomePopupParamsValue = {
          badgeName: badge.name,
          ...(badge.iconImageKey ? { badgePictureKey: badge.iconImageKey } : {}),
        };
        await insertMilestoneInstanceIfAbsent(buildInstanceValues(userId, rule, badge.id, expiresAt, params));
      }
    }
  } catch (err) {
    logInternalError("home_popups.badge_sync_failed", err);
  }
}

// GET-only metrics (see GET_ONLY_METRICS) - evaluated fresh on every call so
// an already-queued, not-yet-shown candidate never goes stale (daily-goal
// "almost done" must disappear once the goal is actually complete) and so
// return_after_break_days is checked the moment the app opens, never from
// a lesson-completion trigger (CLAUDE.md: never change the streak logic
// itself - this only READS streaks.lastActiveDateIst).
export async function ensureRepeatableCandidates(userId: string, now: Date, limits: HomePopupLimits): Promise<void> {
  const rules = await listPublishedRulesForMetrics([
    "return_after_break_days",
    "daily_goal_completed",
    "daily_goal_percent",
  ]);
  const ctx: HomePopupEvalContext = { at: now };

  for (const rule of rules) {
    if (!isRuleWithinDateWindow(rule, now)) continue;
    const occurrenceKey = istDateString(now);

    if (rule.minDaysBetweenRepeats) {
      const recent = await getMostRecentInstanceForRule(userId, rule.id);
      if (recent && recent.occurrenceKey !== occurrenceKey) {
        const gap = daysBetweenIstDates(istDateString(recent.createdAt), occurrenceKey);
        if (gap < rule.minDaysBetweenRepeats) continue;
      }
    }

    const current = await evaluateHomePopupMetric(
      userId,
      rule.metric as Exclude<HomePopupMetric, "badge_earned_count">,
      rule.metricParam,
      ctx,
    );
    const existing = await getInstanceForOccurrence(userId, rule.id, occurrenceKey);

    if (current < rule.value) {
      if (existing) await markInstanceSkippedIfPending(existing.id);
      continue;
    }

    const params = buildParams(rule.metric as HomePopupMetric, rule, current);
    if (existing) {
      await updatePendingInstanceContent(existing.id, { title: rule.title, text: rule.text, params });
    } else {
      const expiresAt = await pendingExpiresAt(now, limits);
      await insertMilestoneInstanceIfAbsent(buildInstanceValues(userId, rule, occurrenceKey, expiresAt, params));
    }
  }
}

type ThrottleState = { blocked: boolean };

// "Max 1 per app open" is structural, not computed here - GET always
// returns at most one popup (several waiting milestones become ONE
// combined popup) regardless of this setting's stored value, so there's
// nothing to check against history for it. The other three limits ARE
// real history checks, all computed from one bounded read
// (listRecentShownInstancesForUser) rather than a separate query each.
export function computeThrottleState(
  recentShown: HomePopupInstanceRow[],
  limits: HomePopupLimits,
  now: Date,
): ThrottleState {
  const todayIst = istDateString(now);
  const shownToday = recentShown.filter((r) => r.shownAt && istDateString(r.shownAt) === todayIst);

  const last = recentShown[0];
  if (last?.shownAt) {
    const minutesSince = (now.getTime() - last.shownAt.getTime()) / 60000;
    if (minutesSince < limits.minMinutesBetween) return { blocked: true };
  }

  // "Closed 3 in a row without tapping" -> at most 1/day for the next
  // `closedStreakThrottleDays` days, counted from the most recent of that
  // closed streak's own shown instances.
  const streak = recentShown.slice(0, limits.closedStreakThreshold);
  const isFullClosedStreak =
    streak.length === limits.closedStreakThreshold && streak.every((r) => r.closedAt && !r.tappedAt);
  let effectiveMaxPerDay = limits.maxPerDayIst;
  if (isFullClosedStreak) {
    const streakStartedAt = streak[0]!.shownAt!;
    const daysSinceStreak = daysBetweenIstDates(istDateString(streakStartedAt), todayIst);
    if (daysSinceStreak < limits.closedStreakThrottleDays) effectiveMaxPerDay = 1;
  }

  return { blocked: shownToday.length >= effectiveMaxPerDay };
}

type HomePopupParamsView = {
  count?: number;
  amount?: { value: number; unit: "paise" | "whole" };
  badgeName?: LocalizedText;
  badgePictureUrl?: string;
} | null;

export type HomePopupCombinedItem = {
  title: LocalizedText;
  text: LocalizedText;
  params: HomePopupParamsView;
  pictureUrl: string | null;
};

export type HomePopupView = {
  id: string;
  kind: "milestone" | "news";
  position: "top" | "bottom";
  title: LocalizedText;
  text: LocalizedText;
  buttonLabel: LocalizedText | null;
  pictureUrl: string | null;
  buttonDestination: string | null;
  newsStoryId: string | null;
  params: HomePopupParamsView;
  // Only set for a combined popup (several milestones waiting at once) -
  // each constituent's own title/text/params/pictureUrl, in priority
  // order, so the app can render {{count}}/{{amount}}/{{badgeName}}
  // correctly per item instead of against the combined popup's own single
  // params (which only ever holds the combined COUNT, not any one
  // constituent's real values - the bug this field exists to fix). null
  // for a single milestone or a news popup.
  items: HomePopupCombinedItem[] | null;
};

type HomePopupRef = { kind: "instance"; id: string } | { kind: "combo"; ids: string[] };

async function shapeParams(params: HomePopupParamsValue | null): Promise<HomePopupParamsView> {
  if (!params) return null;
  const { badgePictureKey, ...rest } = params;
  if (!badgePictureKey) return rest;
  return { ...rest, badgePictureUrl: await getSignedDownloadUrl(badgePictureKey) };
}

// News' pictureKey is already a ready-to-use URL by the time it's stored
// (resolveNewsImage - external publisher photo or an already-signed S3
// URL), never a raw key to re-sign - unlike a milestone rule's pictureKey,
// a real S3 object key that needs getSignedDownloadUrl here.
async function resolvePictureUrl(instance: HomePopupInstanceRow): Promise<string | null> {
  if (!instance.pictureKey) return null;
  return instance.kind === "news" ? instance.pictureKey : getSignedDownloadUrl(instance.pictureKey);
}

async function shapeInstance(instance: HomePopupInstanceRow): Promise<HomePopupView> {
  return {
    id: encodeCursor({ kind: "instance", id: instance.id } satisfies HomePopupRef),
    kind: instance.kind,
    position: instance.position,
    title: instance.title,
    text: instance.text,
    buttonLabel: instance.buttonLabel,
    pictureUrl: await resolvePictureUrl(instance),
    buttonDestination: instance.buttonDestination,
    newsStoryId: instance.newsStoryId,
    params: await shapeParams(instance.params as HomePopupParamsValue | null),
    items: null,
  };
}

// A combined popup's own title/text/button are fixed, generic copy - never
// built from any constituent's own text (that was the bug: concatenating
// per-item text left every {{count}}/{{amount}}/{{badgeName}} unfilled,
// since the combined popup's own params only ever holds the total count).
// Each constituent's real, correctly-filled content instead travels in
// `items` (see MAX_COMBINED_ITEMS below for the display cap).
const COMBINED_POPUP_TITLE: LocalizedText = {
  en: "{{count}} wins today!",
  hi: "आज {{count}} उपलब्धियां!",
  hx: "Aaj {{count}} wins ho gaye!",
};
const COMBINED_POPUP_TEXT: LocalizedText = {
  en: "Look what you achieved!",
  hi: "देखिए आपने क्या-क्या हासिल किया!",
  hx: "Dekho aapne kya-kya achieve kiya!",
};
const COMBINED_POPUP_BUTTON_LABEL: LocalizedText = {
  en: "Nice",
  hi: "बढ़िया",
  hx: "Mast",
};

// Founder-raised cap (was 4) on how many waiting milestones one combined
// popup can detail at once. When more than this are waiting, only the
// highest-priority MAX_COMBINED_ITEMS are ever sent - see shapeCombined
// below, which also caps `params.count` and the combo id's own ids to
// exactly this same slice, never the full waiting set. Nothing may ever be
// marked shown (via the event endpoint, keyed off the combo id) without
// having actually been sent to the app - any instance beyond this cap stays
// waiting, untouched, and surfaces in a later popup once the sent ones are
// shown/closed.
const MAX_COMBINED_ITEMS = 30;

async function shapeCombinedItem(instance: HomePopupInstanceRow): Promise<HomePopupCombinedItem> {
  return {
    title: instance.title,
    text: instance.text,
    params: await shapeParams(instance.params as HomePopupParamsValue | null),
    pictureUrl: await resolvePictureUrl(instance),
  };
}

// Several waiting milestones become ONE combined popup, shown together -
// `instances` is already ordered highest-priority-first (see
// listWaitingInstancesForUser). `sent` is the single source of truth for
// everything this popup can ever cause to be marked shown: the combo id,
// `items`, AND `params.count` are all built from this exact same slice, so
// a learner with more than MAX_COMBINED_ITEMS waiting sees "N wins today!"
// (N = however many were actually sent, never the true total) with every
// one of them detailed, and tapping/closing it marks exactly those N shown
// - the rest are left waiting for a subsequent GET to pick up.
async function shapeCombined(instances: HomePopupInstanceRow[]): Promise<HomePopupView> {
  const sent = instances.slice(0, MAX_COMBINED_ITEMS);
  const top = sent[0]!;
  // promise-all-db-concurrency-ok: shapeCombinedItem only calls getSignedDownloadUrl (S3 presign, purely local - no network/DB round trip) and every field it reads (title/text/params/pictureKey) is already denormalized onto the instance row, never a fresh lookup; capped at MAX_COMBINED_ITEMS (30)
  const items = await Promise.all(sent.map((instance) => shapeCombinedItem(instance)));
  return {
    id: encodeCursor({ kind: "combo", ids: sent.map((i) => i.id) } satisfies HomePopupRef),
    kind: "milestone",
    position: "bottom",
    title: COMBINED_POPUP_TITLE,
    text: COMBINED_POPUP_TEXT,
    buttonLabel: COMBINED_POPUP_BUTTON_LABEL,
    pictureUrl: await resolvePictureUrl(top),
    buttonDestination: "none",
    newsStoryId: null,
    params: { count: sent.length },
    items,
  };
}

// The single daily news popup - "today's top story", once per user per IST
// day, position top, same picture-resolution rules as the News tab
// (resolveNewsImage, reused directly). A waiting milestone always wins over
// this (checked by the caller before this is ever called). The instance
// row is created here, lazily, the first time any user asks for it today -
// never anywhere ahead of time for every user, which would be an
// unbounded daily write. insertNewsInstanceIfAbsent's ON CONFLICT is what
// makes two simultaneous GETs create only one row.
async function maybeNewsPopup(userId: string, now: Date): Promise<HomePopupView | null> {
  const occurrenceKey = istDateString(now);
  const existing = await getNewsInstanceForOccurrence(userId, occurrenceKey);
  if (existing) return existing.shownAt ? null : shapeInstance(existing);

  const todayStartUtc = istDateStartUtc(now);
  const story = await getTodaysTopStory(todayStartUtc);
  if (!story) return null;

  const imageSettings = await getNewsImageSettings();
  const image = await resolveNewsImage(story, imageSettings, new Map());
  // Expires at the end of this IST calendar day (start of the next one) -
  // never shown as "today's" story after today ends.
  const expiresAt = istDateStartUtc(new Date(now.getTime() + 24 * 60 * 60 * 1000));

  const inserted = await insertNewsInstanceIfAbsent({
    userId,
    ruleId: null,
    kind: "news",
    occurrenceKey,
    title: story.content.headline,
    text: story.content.summary,
    buttonLabel: null,
    pictureKey: image.imageUrl,
    buttonDestination: "news_feed",
    position: "top",
    priority: 0,
    params: null,
    newsStoryId: story.id,
    expiresAt,
  });

  if (inserted) return shapeInstance(inserted);

  // Lost a race with a simultaneous GET that created it first.
  const raced = await getNewsInstanceForOccurrence(userId, occurrenceKey);
  return raced && !raced.shownAt ? shapeInstance(raced) : null;
}

// GET /me/home-popup's real logic - fast (a handful of narrow, indexed
// reads, never a bare Promise.all of 3+ - rule 15), and never writes a
// shownAt/tappedAt/closedAt (only POST /me/home-popup/event does that),
// though it DOES lazily create a not-yet-shown row for the daily news
// popup and for a freshly-true repeatable candidate - never "marking it as
// shown", which is a different thing.
export async function getHomePopupForUser(
  user: { id: string; preferences: Partial<UserPreferences> },
  now: Date = new Date(),
): Promise<HomePopupView | null> {
  // resolveUserPreferences, never a direct `user.preferences.homePopupsEnabled`
  // read - a missing key must default to enabled (D53-style "missing = true"
  // rule), not be treated as an implicit opt-out. See
  // src/db/schema/users.ts's resolveUserPreferences for why the key can
  // genuinely be missing at runtime.
  if (!resolveUserPreferences(user.preferences).homePopupsEnabled) return null;

  const limits = await getHomePopupLimits();
  const recentShown = await listRecentShownInstancesForUser(user.id, 10);
  if (computeThrottleState(recentShown, limits, now).blocked) return null;

  await ensureRepeatableCandidates(user.id, now, limits);

  const waiting = await listWaitingInstancesForUser(user.id, now);
  if (waiting.length === 1) return shapeInstance(waiting[0]!);
  if (waiting.length > 1) return shapeCombined(waiting);

  return maybeNewsPopup(user.id, now);
}

// POST /me/home-popup/event - "safe to send twice" (markInstanceEvent's
// COALESCE), "only for the user's own popup" (every id is checked against
// userId before anything is written; a combo id's every member must belong
// to this user or nothing is written at all, so a foreign id can't be
// partially confirmed by mixing it into an otherwise-valid combo).
export async function recordHomePopupEvent(
  userId: string,
  token: string,
  type: "shown" | "tapped" | "closed",
): Promise<void> {
  const ref = decodeCursor<HomePopupRef>(token);
  if (!ref || (ref.kind !== "instance" && ref.kind !== "combo")) {
    throw new AppError("VALIDATION_FAILED", "Invalid popup id");
  }

  if (ref.kind === "instance") {
    const updated = await markInstanceEvent(ref.id, userId, type, null);
    if (!updated) throw new AppError("NOT_FOUND", "No such popup for this user");
    return;
  }

  const rows = await getInstancesByIds(ref.ids);
  if (rows.length !== ref.ids.length || rows.some((r) => r.userId !== userId)) {
    throw new AppError("NOT_FOUND", "No such popup for this user");
  }
  const comboGroupId = randomUUID();
  for (const id of ref.ids) {
    await markInstanceEvent(id, userId, type, comboGroupId);
  }
}

// --- Account deletion ---

export async function deleteHomePopupDataForUser(userId: string): Promise<void> {
  await deleteHomePopupInstancesForUser(userId);
}

// --- Daily backstop sweep (src/inngest/functions/home-popup-daily-evaluation.ts) ---

export async function evaluateAllHomePopupsForUser(userId: string): Promise<void> {
  await evaluateHomePopupsForUser({ id: userId }, { relevantMetrics: ALL_TRIGGER_HOME_POPUP_METRICS });
}

// --- Admin ---

function validateRuleForPublish(rule: HomePopupRuleRow): void {
  const missing = [
    ...findMissingLocalizedText(rule.title, "title"),
    ...findMissingLocalizedText(rule.text, "text"),
    ...(rule.buttonLabel ? findMissingLocalizedText(rule.buttonLabel, "buttonLabel") : []),
  ];
  if (missing.length > 0) {
    throw new AppError("VALIDATION_FAILED", `Cannot publish: missing ${missing.join(", ")}`, { missingFields: missing });
  }
}

// runWithConcurrencyLimit, not a bare Promise.all (rule 15, D13/D72) -
// getRuleDeliveryCounts is a real Postgres query per row, and the admin
// list has no upper bound on how many rules exist.
export async function getHomePopupRuleEditorData() {
  const rows = await listAllRules();
  return runWithConcurrencyLimit(
    rows.map((row) => async () => ({
      ...row,
      pictureUrl: row.pictureKey ? await getSignedDownloadUrl(row.pictureKey) : null,
      delivery: await getRuleDeliveryCounts(row.id),
    })),
    DB_CONCURRENCY_LIMIT,
  );
}

export async function createHomePopupRuleDraft(
  actor: { id: string },
  input: CreateHomePopupRuleDraftInput,
  meta: RequestMeta,
) {
  const created = await insertDraftRule(input);
  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "home_popups.rule_created",
    targetType: "home_popup_rules",
    targetId: created.id,
    metadata: { metric: created.metric, value: created.value },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return created;
}

export async function updateHomePopupRuleDraft(
  actor: { id: string },
  input: UpdateHomePopupRuleDraftInput,
  meta: RequestMeta,
) {
  const updated = await updateDraftRule(input);
  if (!updated) throw new AppError("NOT_FOUND", "Rule not found, or it's not a draft");
  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "home_popups.rule_draft_saved",
    targetType: "home_popup_rules",
    targetId: updated.id,
    metadata: { metric: updated.metric, value: updated.value },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return updated;
}

export async function deleteHomePopupRuleDraft(actor: { id: string }, id: string, meta: RequestMeta): Promise<void> {
  const deleted = await deleteDraftRuleRow(id);
  if (!deleted) throw new AppError("CONFLICT", "Rule not found, or it's not a draft");
  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "home_popups.rule_draft_deleted",
    targetType: "home_popup_rules",
    targetId: id,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
}

// Every ALREADY-ACTIVE user who already meets this rule gets a skipped row
// at publish time, so nobody is shown an old milestone as if it just
// happened - one user at a time (rule 15), same shape as badges' own
// publish backfill. badge_earned_count has its own dedicated skip path
// (every (user, badge) pair that already exists) since its occurrence key
// is the badge id, not "once".
async function skipAlreadyQualifyingUsers(rule: HomePopupRuleRow, now: Date): Promise<number> {
  if (rule.metric === "badge_earned_count") return skipAlreadyEarnedBadges(rule, now);

  const userIds = await listActiveUserIds();
  const occurrenceKey = occurrenceKeyFor(rule.metric as HomePopupMetric, now);
  const ctx: HomePopupEvalContext = { at: now };
  let skipped = 0;
  for (const userId of userIds) {
    try {
      const current = await evaluateHomePopupMetric(
        userId,
        rule.metric as Exclude<HomePopupMetric, "badge_earned_count">,
        rule.metricParam,
        ctx,
      );
      if (current < rule.value) continue;
      const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
      const params = buildParams(rule.metric as HomePopupMetric, rule, current);
      const inserted = await insertSkippedInstanceIfAbsent(
        buildInstanceValues(userId, rule, occurrenceKey, expiresAt, params),
      );
      if (inserted) skipped++;
    } catch (err) {
      logInternalError("home_popups.publish_skip_failed", err);
    }
  }
  return skipped;
}

async function skipAlreadyEarnedBadges(rule: HomePopupRuleRow, now: Date): Promise<number> {
  const earned = await listAllEarnedBadgesForSkipBackfill();
  let skipped = 0;
  for (const row of earned) {
    try {
      const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
      const params: HomePopupParamsValue = {
        badgeName: row.badgeName,
        ...(row.badgeIconImageKey ? { badgePictureKey: row.badgeIconImageKey } : {}),
      };
      const inserted = await insertSkippedInstanceIfAbsent(
        buildInstanceValues(row.userId, rule, row.badgeId, expiresAt, params),
      );
      if (inserted) skipped++;
    } catch (err) {
      logInternalError("home_popups.publish_skip_failed", err);
    }
  }
  return skipped;
}

// Admin editor's "how many users would see this" - read-only dry run,
// never writes, same shape as badges' previewBadgeAward.
export async function previewHomePopupRuleAudience(ruleId: string, now: Date = new Date()): Promise<{ wouldSeeCount: number }> {
  const rule = await getRuleById(ruleId);
  if (!rule) throw new AppError("NOT_FOUND", "Rule not found");

  if (rule.metric === "badge_earned_count") {
    const earned = await listAllEarnedBadgesForSkipBackfill();
    return { wouldSeeCount: new Set(earned.map((e) => `${e.userId}:${e.badgeId}`)).size };
  }

  const userIds = await listActiveUserIds();
  const ctx: HomePopupEvalContext = { at: now };
  let wouldSeeCount = 0;
  for (const userId of userIds) {
    try {
      const current = await evaluateHomePopupMetric(
        userId,
        rule.metric as Exclude<HomePopupMetric, "badge_earned_count">,
        rule.metricParam,
        ctx,
      );
      if (current >= rule.value) wouldSeeCount++;
    } catch (err) {
      logInternalError("home_popups.preview_failed", err);
    }
  }
  return { wouldSeeCount };
}

export async function publishHomePopupRule(actor: { id: string }, id: string, meta: RequestMeta, now: Date = new Date()) {
  const rule = await getRuleById(id);
  if (!rule) throw new AppError("NOT_FOUND", "Rule not found");
  if (rule.status !== "draft") throw new AppError("CONFLICT", "Rule is not a draft");
  validateRuleForPublish(rule);

  const published = await publishRuleRow(id, actor.id);
  if (!published) throw new AppError("CONFLICT", "Rule is not a draft");

  const skippedCount = await skipAlreadyQualifyingUsers(published, now);

  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "home_popups.rule_published",
    targetType: "home_popup_rules",
    targetId: published.id,
    metadata: { metric: published.metric, skippedCount },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });

  return { rule: published, skippedCount };
}

export async function turnOffHomePopupRule(actor: { id: string }, id: string, meta: RequestMeta) {
  const turnedOff = await turnOffRuleRow(id);
  if (!turnedOff) throw new AppError("NOT_FOUND", "Rule not found");
  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "home_popups.rule_turned_off",
    targetType: "home_popup_rules",
    targetId: turnedOff.id,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return turnedOff;
}

// Same pattern as badges' uploadBadgeIcon/contests' uploadContestImage -
// byte-sniffed format, 2MB cap, unique key per upload.
export async function uploadHomePopupRulePicture(
  actor: { id: string },
  id: string,
  file: { body: Buffer },
  meta: RequestMeta,
) {
  const rule = await getRuleById(id);
  if (!rule) throw new AppError("NOT_FOUND", "Rule not found");

  if (file.body.byteLength > MAX_IMAGE_BYTES) {
    throw new AppError("VALIDATION_FAILED", "Picture must be 2MB or smaller");
  }
  const detectedType = sniffImageType(file.body);
  if (!detectedType) {
    throw new AppError("VALIDATION_FAILED", "Picture must be a valid PNG, JPEG or WebP image");
  }

  const pictureKey = `home-popups/${id}/${randomUUID()}.${imageExtension(detectedType)}`;
  await uploadObject(pictureKey, file.body, imageContentType(detectedType));
  const updated = await setRulePictureKey(id, pictureKey);
  if (!updated) throw new AppError("NOT_FOUND", "Rule not found");

  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "home_popups.rule_picture_uploaded",
    targetType: "home_popup_rules",
    targetId: id,
    metadata: { previousPictureKey: rule.pictureKey, newPictureKey: pictureKey },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return { ...updated, pictureUrl: await getSignedDownloadUrl(pictureKey) };
}
