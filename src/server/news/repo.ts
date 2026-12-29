import { and, count, desc, eq, gte, inArray, isNotNull, isNull, like, lt, notExists, or, sql } from "drizzle-orm";
import { db } from "@/db/client";
import {
  activityLogs,
  newsBookmarks,
  newsDeskPicks,
  newsRaw,
  newsReads,
  newsRejectionReasonEnum,
  newsStories,
  pulseCheckAnswers,
  questions,
} from "@/db/schema";
import type { LocalizedText } from "@/db/schema/_helpers";
import { istDateString } from "@/lib/ist-date";
import type { NewsCategory } from "./schemas";
import type { RawNewsItem } from "./providers/types";

// Idempotent by (source, externalId) - a re-ingestion of an already-seen
// item is a silent no-op, same insert-and-onConflictDoNothing shape as
// every other idempotent write in this codebase (D26/D37/D46).
export async function insertRawItemsIfNew(source: string, items: RawNewsItem[]) {
  if (items.length === 0) return [];
  return db
    .insert(newsRaw)
    .values(
      items.map((item) => ({
        source,
        externalId: item.externalId,
        url: item.url,
        headline: item.headline,
        summary: item.summary,
        publishedAt: item.publishedAt,
        payload: {},
        imageUrl: item.imageUrl,
        sourceName: item.sourceName,
      })),
    )
    .onConflictDoNothing({ target: [newsRaw.source, newsRaw.externalId] })
    .returning();
}

// Raw items with no drafted story yet - what the drafting job works
// through. A left join on newsStories.rawId, filtered to "no match" -
// bounded by ingestion volume (a handful of items/day), never scanning
// full history. Also excludes anything already rejected by the AI
// drafting step (skippedReason set) - a rejected item is never retried.
export async function listUndraftedRaw(limit: number) {
  const rows = await db
    .select({ raw: newsRaw })
    .from(newsRaw)
    .leftJoin(newsStories, eq(newsStories.rawId, newsRaw.id))
    .where(and(isNull(newsStories.id), isNull(newsRaw.skippedReason)))
    .orderBy(desc(newsRaw.publishedAt))
    .limit(limit);
  return rows.map((r) => r.raw);
}

// Pre-publish safety gate: records the AI drafting step's rejection of a
// raw item (src/server/news/ai.ts's reject_news_item tool) - never creates
// a news_stories row, so there's nothing to publish. listUndraftedRaw above
// excludes this row from every future drafting run once skippedReason is
// set.
export async function markRawItemSkipped(
  rawId: string,
  reason: (typeof newsRejectionReasonEnum.enumValues)[number],
  explanation: string,
): Promise<void> {
  await db.update(newsRaw).set({ skippedReason: reason, skippedExplanation: explanation }).where(eq(newsRaw.id, rawId));
}

// fix-news-groq-drafting: records one genuine drafting failure (never for
// an LlmRateLimitedError - that's an Inngest-step-retry concern handled
// before this is ever called, see news-daily-edition.ts) and returns the
// new attempt count, so the caller (draftOneRawItem, service.ts) can
// decide whether to give up (2 attempts) and call markRawItemSkipped with
// reason "draft_failed". errorSummary is already a short, secret-free
// string (provider.ts's lastError) - never the raw request/response body.
export async function recordDraftFailure(rawId: string, errorSummary: string): Promise<number> {
  const [row] = await db
    .update(newsRaw)
    .set({
      draftAttempts: sql`${newsRaw.draftAttempts} + 1`,
      lastDraftError: errorSummary.slice(0, 500),
      lastDraftFailedAt: new Date(),
    })
    .where(eq(newsRaw.id, rawId))
    .returning({ draftAttempts: newsRaw.draftAttempts });
  return row?.draftAttempts ?? 0;
}

// Inserts the draft story AND its bundled AI-drafted "Quick Check" MCQ
// (src/server/news/ai.ts) atomically - CLAUDE.md rule 5 (multi-table
// writes in one transaction), so a failure between the two inserts never
// leaves an orphaned story with no question. The question is a plain draft
// `questions` row - draft/publish, topic tagging and everything else about
// it works exactly like a staff-authored question (same admin editor, same
// publish gate) once it exists; `sourceStoryId` is the only thing marking
// it as AI-drafted-from-a-story rather than hand-authored. topicId starts
// null (the AI has no knowledge of our topic UUIDs, same reasoning
// news_stories.topicId starts null) - staff tag it before publishing.
export async function insertDraftStoryWithQuestion(input: {
  rawId: string;
  category: NewsCategory;
  impact: "good" | "bad" | "neutral";
  content: { headline: LocalizedText; summary: LocalizedText; body: LocalizedText[] };
  jargon: { term: LocalizedText; explanation: LocalizedText };
  outlet: string;
  sourceUrl: string;
  // news-images: the publisher's own photo, copied verbatim from
  // news_raw.imageUrl at draft time - already validated at ingest, never
  // re-validated or altered here.
  imageUrl: string | null;
  qualityGrade: "A" | "B" | "C";
  adviceLikeWarnings: string[];
  // Phase 1 (news-real-source): optional, defaults to today's IST date -
  // the real daily job (Checkpoint 3) always passes the exact day it's
  // building for explicitly, to avoid any ambiguity if the job runs near
  // midnight IST; existing/test callers that don't care about the day
  // value keep working unchanged.
  newsDay?: string;
  question: {
    prompt: LocalizedText;
    explanation: LocalizedText;
    options: LocalizedText[];
    correctIndex: number;
  };
}) {
  return db.transaction(async (tx) => {
    const [story] = await tx
      .insert(newsStories)
      .values({
        rawId: input.rawId,
        category: input.category,
        impact: input.impact,
        content: input.content,
        jargon: input.jargon,
        outlet: input.outlet,
        sourceUrl: input.sourceUrl,
        imageUrl: input.imageUrl,
        qualityGrade: input.qualityGrade,
        adviceLikeWarnings: input.adviceLikeWarnings,
        newsDay: input.newsDay ?? istDateString(new Date()),
      })
      .returning();
    const [question] = await tx
      .insert(questions)
      .values({
        format: "single_select",
        sourceStoryId: story.id,
        topicId: null,
        prompt: input.question.prompt,
        explanation: input.question.explanation,
        payload: { options: input.question.options },
        answer: { correctIndex: input.question.correctIndex },
      })
      .returning();
    return { story, question };
  });
}

// Admin pipeline: every story regardless of status, newest first.
export async function listAllStories() {
  return db.select().from(newsStories).orderBy(desc(newsStories.createdAt));
}

export async function getStoryById(id: string) {
  const [row] = await db.select().from(newsStories).where(eq(newsStories.id, id)).limit(1);
  return row ?? null;
}

export async function updateStoryStatusRow(id: string, status: "draft" | "published" | "hidden") {
  const [row] = await db
    .update(newsStories)
    .set(
      status === "published"
        ? { status, publishedAt: new Date() }
        : { status },
    )
    .where(eq(newsStories.id, id))
    .returning();
  return row ?? null;
}

export async function updateStoryQualityOverrideRow(id: string, qualityGradeOverride: "A" | "B" | "C" | null) {
  const [row] = await db
    .update(newsStories)
    .set({ qualityGradeOverride })
    .where(eq(newsStories.id, id))
    .returning();
  return row ?? null;
}

export async function updateStoryTopicRow(id: string, topicId: string | null) {
  const [row] = await db.update(newsStories).set({ topicId }).where(eq(newsStories.id, id)).returning();
  return row ?? null;
}

// News Desk KPI tiles (NW-36): ingested/published/draft counts. A single
// grouped query, not one COUNT per status.
export async function getStoryStatusCounts() {
  const rows = await db
    .select({ status: newsStories.status, n: count() })
    .from(newsStories)
    .groupBy(newsStories.status);
  const byStatus = Object.fromEntries(rows.map((r) => [r.status, r.n]));
  return {
    draft: byStatus.draft ?? 0,
    published: byStatus.published ?? 0,
    hidden: byStatus.hidden ?? 0,
    // Checkpoint 5 (news-real-source): was silently dropped before -
    // archived rows grouped into this bucket but nothing read it, so the
    // admin KPI tiles never showed them.
    archived: byStatus.archived ?? 0,
  };
}

export async function getRawIngestedCount() {
  const [row] = await db.select({ n: count() }).from(newsRaw);
  return row?.n ?? 0;
}

// One row per unmatched raw item across every source - PostgreSQL's row
// estimate is fine here since this is a KPI tile, not a correctness check.
export async function getUndraftedRawCount() {
  const [row] = await db
    .select({ n: sql<number>`count(*)` })
    .from(newsRaw)
    .leftJoin(newsStories, eq(newsStories.rawId, newsRaw.id))
    .where(isNull(newsStories.id));
  return Number(row?.n ?? 0);
}

// fix-news-groq-drafting item 6: the admin pipeline's failed/skipped KPI
// tiles. "Pending retry" is draftAttempts > 0 but not yet given up
// (skippedReason still null) - a real failure the daily job will retry
// tomorrow, not a dead item. The other two are terminal: draftOneRawItem
// gave up after 2 attempts, or the daily budget guard cut it off
// (news-daily-edition.ts) before a draft was ever attempted today. One
// grouped query (count(*) filter) instead of three separate COUNTs.
export async function getNewsDraftFailureCounts() {
  const [row] = await db
    .select({
      pendingRetryCount: sql<number>`count(*) filter (where ${newsRaw.draftAttempts} > 0 and ${newsRaw.skippedReason} is null)`,
      draftFailedCount: sql<number>`count(*) filter (where ${newsRaw.skippedReason} = 'draft_failed')`,
      budgetExhaustedCount: sql<number>`count(*) filter (where ${newsRaw.skippedReason} = 'daily_budget_exhausted')`,
    })
    .from(newsRaw);
  return {
    pendingRetryCount: Number(row?.pendingRetryCount ?? 0),
    draftFailedCount: Number(row?.draftFailedCount ?? 0),
    budgetExhaustedCount: Number(row?.budgetExhaustedCount ?? 0),
  };
}

// home-popups daily news popup: today's (IST) single top story - featured
// first, then most recently published. `todayStartUtc` is the caller's own
// IST-midnight boundary (src/lib/ist-date.ts's istDateStartUtc), never
// computed here, same "compute IST in application code" convention every
// other IST-aware query in this codebase follows.
export async function getTodaysTopStory(todayStartUtc: Date) {
  const [row] = await db
    .select()
    .from(newsStories)
    .where(and(eq(newsStories.status, "published"), gte(newsStories.publishedAt, todayStartUtc)))
    .orderBy(desc(newsStories.featured), desc(newsStories.publishedAt))
    .limit(1);
  return row ?? null;
}

export type NewsFeedCursor = { publishedAt: string; id: string };

// Learner-facing feed (NW-01..07): published only, newest first,
// (publishedAt, id) stable-cursor pattern - same shape as
// listVmoneyLedgerForUser (src/server/economy/repo.ts) so a shared
// publishedAt between two stories never skips or repeats a page.
export async function listPublishedStories(opts: {
  limit: number;
  cursor: NewsFeedCursor | null;
  category: NewsCategory | null;
}) {
  const conditions = [eq(newsStories.status, "published")];
  if (opts.category) conditions.push(eq(newsStories.category, opts.category));
  if (opts.cursor) {
    const cursorPublishedAt = new Date(opts.cursor.publishedAt);
    conditions.push(
      or(
        lt(newsStories.publishedAt, cursorPublishedAt),
        and(eq(newsStories.publishedAt, cursorPublishedAt), lt(newsStories.id, opts.cursor.id)),
      )!,
    );
  }

  const rows = await db
    .select()
    .from(newsStories)
    .where(and(...conditions))
    .orderBy(desc(newsStories.publishedAt), desc(newsStories.id))
    .limit(opts.limit + 1);

  const hasMore = rows.length > opts.limit;
  const page = hasMore ? rows.slice(0, opts.limit) : rows;
  const last = page.at(-1);
  const nextCursor =
    hasMore && last && last.publishedAt
      ? { publishedAt: last.publishedAt.toISOString(), id: last.id }
      : null;
  return { data: page, nextCursor };
}

export async function getPublishedStoryById(id: string) {
  const [row] = await db
    .select()
    .from(newsStories)
    .where(and(eq(newsStories.id, id), eq(newsStories.status, "published")))
    .limit(1);
  return row ?? null;
}

// Which of the given story ids this user has already read - one query for
// a whole feed page, never one per row.
export async function listReadStoryIdsForUser(userId: string, storyIds: string[]) {
  if (storyIds.length === 0) return new Set<string>();
  const rows = await db
    .select({ storyId: newsReads.storyId })
    .from(newsReads)
    .where(and(eq(newsReads.userId, userId), inArray(newsReads.storyId, storyIds)));
  return new Set(rows.map((r) => r.storyId));
}

export async function getExistingRead(userId: string, storyId: string) {
  const [row] = await db
    .select()
    .from(newsReads)
    .where(and(eq(newsReads.userId, userId), eq(newsReads.storyId, storyId)))
    .limit(1);
  return row ?? null;
}

// Idempotent on (userId, storyId) - a re-POST for an already-read story is
// a no-op (returns null from the conflict), same insert-and-
// onConflictDoNothing shape as every other idempotent write in this
// codebase (D26/D37/D46).
// home-popups "news_stories_read" metric.
export async function countNewsReadsForUser(userId: string, since?: Date): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(newsReads)
    .where(and(eq(newsReads.userId, userId), since ? gte(newsReads.readAt, since) : undefined));
  return row?.n ?? 0;
}

export async function insertReadIfNew(userId: string, storyId: string, dwellSeconds: number) {
  const [row] = await db
    .insert(newsReads)
    .values({ userId, storyId, dwellSeconds })
    .onConflictDoNothing({ target: [newsReads.userId, newsReads.storyId] })
    .returning();
  return row ?? null;
}

// App asks batch, item A8 - same shape as listReadStoryIdsForUser above.
export async function listBookmarkedStoryIdsForUser(userId: string, storyIds: string[]) {
  if (storyIds.length === 0) return new Set<string>();
  const rows = await db
    .select({ storyId: newsBookmarks.storyId })
    .from(newsBookmarks)
    .where(and(eq(newsBookmarks.userId, userId), inArray(newsBookmarks.storyId, storyIds)));
  return new Set(rows.map((r) => r.storyId));
}

export async function getExistingBookmark(userId: string, storyId: string) {
  const [row] = await db
    .select()
    .from(newsBookmarks)
    .where(and(eq(newsBookmarks.userId, userId), eq(newsBookmarks.storyId, storyId)))
    .limit(1);
  return row ?? null;
}

// Idempotent on (userId, storyId) - a re-POST for an already-bookmarked
// story is a no-op (returns null from the conflict), same shape as
// insertReadIfNew.
export async function insertBookmarkIfNew(userId: string, storyId: string) {
  const [row] = await db
    .insert(newsBookmarks)
    .values({ userId, storyId })
    .onConflictDoNothing({ target: [newsBookmarks.userId, newsBookmarks.storyId] })
    .returning();
  return row ?? null;
}

// Unlike news_reads, a bookmark is a real, reversible toggle - this
// actually deletes the row. Idempotent: removing a bookmark that doesn't
// exist is simply a 0-row delete, never an error.
export async function deleteBookmark(userId: string, storyId: string): Promise<void> {
  await db.delete(newsBookmarks).where(and(eq(newsBookmarks.userId, userId), eq(newsBookmarks.storyId, storyId)));
}

export async function listActiveDeskPicks() {
  return db.select().from(newsDeskPicks).where(eq(newsDeskPicks.active, true)).orderBy(desc(newsDeskPicks.createdAt));
}

// News Desk's audit log (NW-44) - same LIKE-filter-over-activity_logs
// pattern as the Ops console (src/server/ops/repo.ts's listRecentOpsEvents),
// bounded by LIMIT, never a full scan.
export async function listRecentNewsEvents(limit: number) {
  return db
    .select()
    .from(activityLogs)
    .where(like(activityLogs.action, "news.%"))
    .orderBy(desc(activityLogs.createdAt))
    .limit(limit);
}

// --- Phase 7: market_news push notification broadcast ---

// Published stories the broadcast job (src/inngest/functions/
// news-notification-broadcast.ts) hasn't fanned out yet. Oldest-published-
// first and limited so one run never tries to notify an unbounded backlog
// at once (e.g. after this feature first ships, with months of
// already-published stories that predate notifiedAt existing at all).
export async function listPublishedStoriesPendingNotification(limit: number) {
  return db
    .select()
    .from(newsStories)
    .where(and(eq(newsStories.status, "published"), isNull(newsStories.notifiedAt)))
    .orderBy(newsStories.publishedAt)
    .limit(limit);
}

export async function markStoryNotified(id: string) {
  await db.update(newsStories).set({ notifiedAt: new Date() }).where(eq(newsStories.id, id));
}

// The broadcast audience: learners who read at least one story in the last
// `sinceDate`..now window - engaged readers only, never every registered
// account, so a learner who's never opened News Desk doesn't get pushed at
// unbounded volume the first time this job runs.
export async function listRecentlyEngagedNewsReaderIds(sinceDate: Date): Promise<string[]> {
  const rows = await db
    .selectDistinct({ userId: newsReads.userId })
    .from(newsReads)
    .where(gte(newsReads.readAt, sinceDate));
  return rows.map((r) => r.userId);
}

// Day-rollover (Checkpoint 3): flips yesterday's (and any earlier) still-
// "published" stories to "archived". listPublishedStories filters on
// status = "published", so this is what makes a story disappear from the
// app the instant the daily job runs - never touches a story staff
// already set to "hidden" or that's still "draft".
export async function archiveStoriesBeforeToday(todayIst: string): Promise<number> {
  const updated = await db
    .update(newsStories)
    .set({ status: "archived" })
    .where(and(eq(newsStories.status, "published"), lt(newsStories.newsDay, todayIst)))
    .returning({ id: newsStories.id });
  return updated.length;
}

// 7-day purge (Checkpoint 3) - MUST run before purgeOldNewsStories below.
// The proof that a question is news-generated, never a lesson/quiz
// question, is questions.sourceStoryId being non-null - see
// src/db/schema/questions.ts:59's own comment: null for every pre-Phase-5
// question (lesson/quiz content) and for any Pulse-Check question a staff
// member authors from scratch, set ONLY by insertDraftStoryWithQuestion
// above, the one AI-drafting write path. That proof only exists while the
// source story row is still there - purging news_stories first would null
// it out (ON DELETE SET NULL) before this query could use it to tell a
// news-generated question apart from everything else sharing this same
// table. Only deletes a question that ALSO has no pulse_check_answers
// referencing it (notExists) - one with real history is kept forever,
// same as the editions/stories purge never destroying an attempt that
// still needs its data.
export async function purgeOrphanedNewsQuestions(cutoffIst: string): Promise<number> {
  const oldStoryIds = db.select({ id: newsStories.id }).from(newsStories).where(lt(newsStories.newsDay, cutoffIst));
  const deleted = await db
    .delete(questions)
    .where(
      and(
        isNotNull(questions.sourceStoryId),
        inArray(questions.sourceStoryId, oldStoryIds),
        notExists(db.select().from(pulseCheckAnswers).where(eq(pulseCheckAnswers.questionId, questions.id))),
      ),
    )
    .returning({ id: questions.id });
  return deleted.length;
}

// 7-day purge (Checkpoint 3) - run only after purgeOrphanedNewsQuestions.
// Cascades: news_reads (CASCADE) and news_bookmarks (CASCADE) go with it;
// news_desk_picks.storyId and any remaining questions.sourceStoryId (one
// with pulse_check_answers history, deliberately not purged above) are
// set null, never deleted.
export async function purgeOldNewsStories(cutoffIst: string): Promise<number> {
  const deleted = await db.delete(newsStories).where(lt(newsStories.newsDay, cutoffIst)).returning({ id: newsStories.id });
  return deleted.length;
}

// 7-day purge (Checkpoint 3). Keyed on createdAt (when WE ingested it, not
// the vendor's publishedAt) - no FK dependents other than
// newsStories.rawId (ON DELETE SET NULL), already harmless either order.
export async function purgeOldNewsRaw(cutoffCreatedAt: Date): Promise<number> {
  const deleted = await db.delete(newsRaw).where(lt(newsRaw.createdAt, cutoffCreatedAt)).returning({ id: newsRaw.id });
  return deleted.length;
}
