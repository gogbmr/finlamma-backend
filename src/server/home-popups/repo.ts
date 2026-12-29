import { and, asc, desc, eq, gte, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { homePopupInstances, homePopupRules } from "@/db/schema";
import type { CreateHomePopupRuleDraftInput, HomePopupMetric, UpdateHomePopupRuleDraftInput } from "./schemas";

export type HomePopupRuleRow = typeof homePopupRules.$inferSelect;
export type HomePopupInstanceRow = typeof homePopupInstances.$inferSelect;

// --- Rules (admin) ---

export async function listAllRules(): Promise<HomePopupRuleRow[]> {
  return db.select().from(homePopupRules).orderBy(desc(homePopupRules.priority), asc(homePopupRules.createdAt));
}

export async function getRuleById(id: string): Promise<HomePopupRuleRow | null> {
  const [row] = await db.select().from(homePopupRules).where(eq(homePopupRules.id, id)).limit(1);
  return row ?? null;
}

export async function insertDraftRule(input: CreateHomePopupRuleDraftInput): Promise<HomePopupRuleRow> {
  const [row] = await db.insert(homePopupRules).values(input).returning();
  return row!;
}

// Only updates a rule that's currently a draft - same "unpublish/turn off
// first to edit" convention as badges/mentors/worlds.
export async function updateDraftRule(input: UpdateHomePopupRuleDraftInput): Promise<HomePopupRuleRow | null> {
  const { id, ...rest } = input;
  const [row] = await db
    .update(homePopupRules)
    .set(rest)
    .where(and(eq(homePopupRules.id, id), eq(homePopupRules.status, "draft")))
    .returning();
  return row ?? null;
}

// A picture can be swapped even on an already-published rule (same as
// badges' icon upload having no separate publish-tier) - new deliveries
// pick up the new picture; already-queued/shown instances keep their own
// snapshot regardless.
export async function setRulePictureKey(id: string, pictureKey: string): Promise<HomePopupRuleRow | null> {
  const [row] = await db.update(homePopupRules).set({ pictureKey }).where(eq(homePopupRules.id, id)).returning();
  return row ?? null;
}

export async function publishRuleRow(id: string, staffId: string): Promise<HomePopupRuleRow | null> {
  const [row] = await db
    .update(homePopupRules)
    .set({ status: "published", publishedAt: new Date(), publishedBy: staffId })
    .where(and(eq(homePopupRules.id, id), eq(homePopupRules.status, "draft")))
    .returning();
  return row ?? null;
}

// "Turned off", never deleted, once published (founder's explicit rule) -
// a separate state from draft so a rule that's already been shown to real
// users is never silently re-editable into something those users never
// actually saw.
export async function turnOffRuleRow(id: string): Promise<HomePopupRuleRow | null> {
  const [row] = await db
    .update(homePopupRules)
    .set({ status: "off" })
    .where(and(eq(homePopupRules.id, id), or(eq(homePopupRules.status, "published"), eq(homePopupRules.status, "draft"))))
    .returning();
  return row ?? null;
}

// A draft that was never published can still be deleted outright (nobody
// has ever seen it) - guarded by status = 'draft' so a published/off rule
// (which may have real delivery history pointing at it via instances.rule_id
// ON DELETE RESTRICT) can never be removed this way.
export async function deleteDraftRuleRow(id: string): Promise<boolean> {
  const deleted = await db
    .delete(homePopupRules)
    .where(and(eq(homePopupRules.id, id), eq(homePopupRules.status, "draft")))
    .returning({ id: homePopupRules.id });
  return deleted.length > 0;
}

export async function listPublishedRulesForMetrics(metrics: HomePopupMetric[]): Promise<HomePopupRuleRow[]> {
  if (metrics.length === 0) return [];
  return db
    .select()
    .from(homePopupRules)
    .where(and(eq(homePopupRules.status, "published"), inArray(homePopupRules.metric, metrics)));
}

export async function listPublishedRules(): Promise<HomePopupRuleRow[]> {
  return db.select().from(homePopupRules).where(eq(homePopupRules.status, "published"));
}

// --- Instances ---

export async function getInstanceById(id: string): Promise<HomePopupInstanceRow | null> {
  const [row] = await db.select().from(homePopupInstances).where(eq(homePopupInstances.id, id)).limit(1);
  return row ?? null;
}

export async function getInstancesByIds(ids: string[]): Promise<HomePopupInstanceRow[]> {
  if (ids.length === 0) return [];
  return db.select().from(homePopupInstances).where(inArray(homePopupInstances.id, ids));
}

// The most recent instance (by createdAt) this user has ever had for this
// rule, regardless of status - used to enforce a repeatable rule's
// minDaysBetweenRepeats, which is coarser than the once-per-IST-day the
// occurrence-key unique index already guarantees on its own.
export async function getMostRecentInstanceForRule(
  userId: string,
  ruleId: string,
): Promise<HomePopupInstanceRow | null> {
  const [row] = await db
    .select()
    .from(homePopupInstances)
    .where(and(eq(homePopupInstances.userId, userId), eq(homePopupInstances.ruleId, ruleId)))
    .orderBy(desc(homePopupInstances.createdAt))
    .limit(1);
  return row ?? null;
}

// A repeatable rule's existing row for today (or whatever occurrenceKey),
// if any - used to keep a not-yet-shown repeatable candidate's snapshot
// fresh across several GETs the same day (daily_goal_percent/completed,
// return_after_break_days), rather than leaving it stuck with whatever was
// true the first time it was created today.
export async function getInstanceForOccurrence(
  userId: string,
  ruleId: string,
  occurrenceKey: string,
): Promise<HomePopupInstanceRow | null> {
  const [row] = await db
    .select()
    .from(homePopupInstances)
    .where(
      and(
        eq(homePopupInstances.userId, userId),
        eq(homePopupInstances.ruleId, ruleId),
        eq(homePopupInstances.occurrenceKey, occurrenceKey),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function getNewsInstanceForOccurrence(
  userId: string,
  occurrenceKey: string,
): Promise<HomePopupInstanceRow | null> {
  const [row] = await db
    .select()
    .from(homePopupInstances)
    .where(
      and(
        eq(homePopupInstances.userId, userId),
        eq(homePopupInstances.kind, "news"),
        eq(homePopupInstances.occurrenceKey, occurrenceKey),
      ),
    )
    .limit(1);
  return row ?? null;
}

// Suppresses a not-yet-shown repeatable candidate that was true earlier
// today but no longer is (e.g. "goal almost done" after the goal became
// fully complete) - never touches a row that's already been shown.
export async function markInstanceSkippedIfPending(id: string): Promise<void> {
  await db
    .update(homePopupInstances)
    .set({ skippedAt: new Date() })
    .where(and(eq(homePopupInstances.id, id), isNull(homePopupInstances.shownAt), isNull(homePopupInstances.skippedAt)));
}

// Keeps a not-yet-shown repeatable candidate's snapshot fresh across
// several GETs the same day - never touches a row that's already been
// shown (shown content is a permanent record of what the user actually
// saw, never silently rewritten after the fact).
export async function updatePendingInstanceContent(
  id: string,
  patch: Pick<NewHomePopupInstance, "title" | "text" | "params">,
): Promise<void> {
  await db
    .update(homePopupInstances)
    .set(patch)
    .where(and(eq(homePopupInstances.id, id), isNull(homePopupInstances.shownAt)));
}

export type NewHomePopupInstance = typeof homePopupInstances.$inferInsert;

// Best-effort creation after a trigger fires - onConflictDoNothing against
// the partial unique index on (userId, ruleId, occurrenceKey) WHERE kind =
// 'milestone' (home_popups.ts) is what actually makes "shows once per user"
// (occurrenceKey = "once") and "once per IST day" (occurrenceKey = the IST
// date) true, including under two concurrent requests racing each other.
export async function insertMilestoneInstanceIfAbsent(
  values: NewHomePopupInstance,
): Promise<HomePopupInstanceRow | null> {
  const [row] = await db
    .insert(homePopupInstances)
    .values(values)
    .onConflictDoNothing({
      target: [homePopupInstances.userId, homePopupInstances.ruleId, homePopupInstances.occurrenceKey],
      // Postgres requires the ON CONFLICT clause to match the ARBITER
      // index's own WHERE predicate exactly when the unique index is
      // partial (42P10 otherwise - "no unique or exclusion constraint
      // matching the ON CONFLICT specification").
      where: sql`${homePopupInstances.kind} = 'milestone'`,
    })
    .returning();
  return row ?? null;
}

// Same idempotent shape, for the single daily news popup - a separate
// partial index (WHERE kind = 'news', no ruleId in it) since ruleId is
// always null for a news row and Postgres never treats two NULLs as equal.
export async function insertNewsInstanceIfAbsent(
  values: NewHomePopupInstance,
): Promise<HomePopupInstanceRow | null> {
  const [row] = await db
    .insert(homePopupInstances)
    .values(values)
    .onConflictDoNothing({
      target: [homePopupInstances.userId, homePopupInstances.occurrenceKey],
      where: sql`${homePopupInstances.kind} = 'news'`,
    })
    .returning();
  return row ?? null;
}

// Publish-time backfill: every user who ALREADY meets a just-published
// rule gets a row stamped skipped at once, so nobody is shown an old
// milestone as if it just happened (founder's explicit rule). `skippedAt`
// is set directly in the insert, so this never shows up in
// listWaitingInstancesForUser (which filters shownAt/skippedAt both null).
export async function insertSkippedInstanceIfAbsent(
  values: NewHomePopupInstance,
): Promise<HomePopupInstanceRow | null> {
  const isNews = values.kind === "news";
  const [row] = await db
    .insert(homePopupInstances)
    .values({ ...values, skippedAt: values.skippedAt ?? new Date() })
    .onConflictDoNothing(
      isNews
        ? {
            target: [homePopupInstances.userId, homePopupInstances.occurrenceKey],
            where: sql`${homePopupInstances.kind} = 'news'`,
          }
        : {
            target: [homePopupInstances.userId, homePopupInstances.ruleId, homePopupInstances.occurrenceKey],
            where: sql`${homePopupInstances.kind} = 'milestone'`,
          },
    )
    .returning();
  return row ?? null;
}

// Not shown, not skipped, not expired - the exact partial index
// (home_popup_instances_user_waiting_idx) this query is built to use.
// Highest priority first, then oldest first (first-in-line among equal
// priority) - see service.ts's pickHomePopup for how these combine into
// one popup.
export async function listWaitingInstancesForUser(userId: string, now: Date): Promise<HomePopupInstanceRow[]> {
  return db
    .select()
    .from(homePopupInstances)
    .where(
      and(
        eq(homePopupInstances.userId, userId),
        isNull(homePopupInstances.shownAt),
        isNull(homePopupInstances.skippedAt),
        gte(homePopupInstances.expiresAt, now),
      ),
    )
    .orderBy(desc(homePopupInstances.priority), asc(homePopupInstances.createdAt));
}

// For the throttle checks (today's IST count, minutes since last delivery,
// "N closed in a row without a tap") - the matching partial index
// (home_popup_instances_user_shown_idx) makes this a narrow index scan, not
// a full per-user table scan, even as a user accumulates history over time.
export async function listRecentShownInstancesForUser(userId: string, limit: number): Promise<HomePopupInstanceRow[]> {
  return db
    .select()
    .from(homePopupInstances)
    .where(and(eq(homePopupInstances.userId, userId), sql`${homePopupInstances.shownAt} is not null`))
    .orderBy(desc(homePopupInstances.shownAt))
    .limit(limit);
}

// Idempotent - COALESCE means a second call for the same instance is a
// silent no-op (first write wins), which is what makes the shown/tapped/
// closed event endpoint safe to call twice. `comboGroupId`, when given,
// links every instance shown together as one combined popup (admin
// shown/tapped/closed counts can then group by it to count one delivery,
// not several) - set only now, at event time, never at selection time (GET
// never writes).
export async function markInstanceEvent(
  id: string,
  userId: string,
  type: "shown" | "tapped" | "closed",
  comboGroupId: string | null,
): Promise<HomePopupInstanceRow | null> {
  const comboPatch = comboGroupId ? { comboGroupId } : {};
  const set =
    type === "shown"
      ? { shownAt: sql`coalesce(${homePopupInstances.shownAt}, now())`, ...comboPatch }
      : type === "tapped"
        ? { tappedAt: sql`coalesce(${homePopupInstances.tappedAt}, now())`, ...comboPatch }
        : { closedAt: sql`coalesce(${homePopupInstances.closedAt}, now())`, ...comboPatch };
  const [row] = await db
    .update(homePopupInstances)
    .set(set)
    .where(and(eq(homePopupInstances.id, id), eq(homePopupInstances.userId, userId)))
    .returning();
  return row ?? null;
}

// account deletion (D10/privacy) - popup delivery history carries no PII of
// its own (typed params like a count/amount/badge name, derived from the
// user's own activity, never a name/DOB/contact), but the founder's spec
// calls for a real delete here, not just an orphaned-but-harmless row - a
// hard delete, same as deleteAllPushTokensForUser.
export async function deleteHomePopupInstancesForUser(userId: string): Promise<number> {
  const deleted = await db
    .delete(homePopupInstances)
    .where(eq(homePopupInstances.userId, userId))
    .returning({ id: homePopupInstances.id });
  return deleted.length;
}

// Admin "how many users would see this" preview, and the publish-time skip
// backfill's candidate set - every non-deleted user, reused from badges'
// own repo rather than duplicated (same query, same meaning).
export { listActiveUserIds } from "@/server/badges/repo";

// Admin shown/tapped/closed counts for one rule - grouped by comboGroupId
// where present so a combined popup counts once, not N times.
export async function getRuleDeliveryCounts(
  ruleId: string,
): Promise<{ shown: number; tapped: number; closed: number }> {
  const rows = await db
    .select({
      id: homePopupInstances.id,
      comboGroupId: homePopupInstances.comboGroupId,
      shownAt: homePopupInstances.shownAt,
      tappedAt: homePopupInstances.tappedAt,
      closedAt: homePopupInstances.closedAt,
    })
    .from(homePopupInstances)
    .where(and(eq(homePopupInstances.ruleId, ruleId), sql`${homePopupInstances.shownAt} is not null`));

  const seenGroups = new Set<string>();
  let shown = 0;
  let tapped = 0;
  let closed = 0;
  for (const row of rows) {
    const key = row.comboGroupId ?? row.id;
    if (seenGroups.has(key)) continue;
    seenGroups.add(key);
    shown++;
    if (row.tappedAt) tapped++;
    if (row.closedAt) closed++;
  }
  return { shown, tapped, closed };
}
