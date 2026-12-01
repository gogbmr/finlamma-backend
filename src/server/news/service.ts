import { logActivity } from "@/lib/activity-log";
import { AppError } from "@/lib/errors";
import type { requestMeta } from "@/lib/http";
import { decodeCursor, encodeCursor, logInternalError } from "@/lib/http";
import { istDateString } from "@/lib/ist-date";
import { getSettingJson, setSettingJson } from "@/lib/settings";
import { LlmRateLimitedError } from "@/server/llm/types";
import { notifyUser } from "@/server/notifications/service";
import { isFormatAppRenderable } from "@/server/questions/schemas";
import { findAdviceLikePhrases } from "@/server/trading/advice-language";
import { draftNewsStoryFromRaw } from "./ai";
import { computeQualityGrade } from "./grading";
import { getNewsProvider, getNewsProviderKind } from "./providers";
import type { RawNewsItem } from "./providers/types";
import { computeMinReadSeconds } from "./reading-time";
import {
  deleteBookmark,
  getExistingBookmark,
  getExistingRead,
  getPublishedStoryById,
  getRawIngestedCount,
  getStoryById,
  getStoryStatusCounts,
  getUndraftedRawCount,
  insertBookmarkIfNew,
  insertDraftStoryWithQuestion,
  insertRawItemsIfNew,
  insertReadIfNew,
  listActiveDeskPicks,
  listAllStories,
  listBookmarkedStoryIdsForUser,
  listPublishedStories,
  listPublishedStoriesPendingNotification,
  listReadStoryIdsForUser,
  listRecentlyEngagedNewsReaderIds,
  listRecentNewsEvents,
  listUndraftedRaw,
  getNewsDraftFailureCounts,
  markRawItemSkipped,
  markStoryNotified,
  recordDraftFailure,
  type NewsFeedCursor,
  updateStoryQualityOverrideRow,
  updateStoryStatusRow,
  updateStoryTopicRow,
} from "./repo";
import type { NewsCategory } from "./schemas";
import {
  DEFAULT_NEWS_QUIZ_GENERATOR_SETTINGS,
  NEWS_QUIZ_GENERATOR_SETTINGS_KEY,
  NewsQuizGeneratorSettingsSchema,
  NewsStoryContentSchema,
  type NewsQuizGeneratorSettings,
} from "./schemas";

// Read-time guard (CLAUDE.md data-quality fix, 2026-11): `news_stories.content`
// is just jsonb - nothing stops a row whose shape doesn't satisfy the
// contract from existing (a direct SQL edit, a future write path that
// forgets to validate, ...). The one write path there is today
// (draftNewsStoryFromRaw, see ai.ts) is Zod-gated, so this should never
// actually fire - but "never crash the feed over a bad row" is cheap
// insurance against every write path that might exist tomorrow. A story
// that fails this check is skipped (feed) or treated as not found
// (detail), and logged so it surfaces instead of silently shipping
// `headline: undefined` to the app.
function hasValidStoryContent(story: { id: string; content: unknown }): boolean {
  const parsed = NewsStoryContentSchema.safeParse(story.content);
  if (!parsed.success) {
    logInternalError(
      "news.invalid_story_content_skipped",
      new Error(`news_stories ${story.id} failed contract validation: ${JSON.stringify(parsed.error.issues)}`),
    );
  }
  return parsed.success;
}

type RequestMeta = ReturnType<typeof requestMeta>;

// --- Ingestion + AI drafting (called from Inngest jobs, no staff actor) ---

// D50 (docs/ARCHITECTURE.md) resolved (Phase 1, news-real-source):
// NewsData.io is the licensed vendor, getNewsProvider() returns it whenever
// NEWSDATA_API_KEY is set. This function's job is to move raw items into
// news_raw, dedup'd, regardless of which provider is actually configured -
// source is tagged with getNewsProviderKind() itself (never hardcoded
// "mock"), since it becomes this story's outlet/attribution
// (insertDraftStoryWithQuestion's outlet: raw.source, repo.ts) and would
// otherwise mislabel every real NewsData.io story as mock content.
export async function ingestLatestNews(): Promise<{ inserted: number }> {
  const provider = getNewsProvider();
  const items = await provider.fetchLatest();
  const inserted = await insertRawItemsIfNew(getNewsProviderKind(), items);
  return { inserted: inserted.length };
}

// usage (fix-news-groq-drafting item 5): real tokens spent on this item,
// present even for a "skipped" (rejected) outcome - that's still a real,
// token-costing API call. Absent on "failed" ONLY when the call never
// returned a usable response at all (e.g. a thrown network error before
// any usage was ever reported) - draftNewsStoryFromRaw still reports
// whatever usage it has whenever a response came back at all.
export type DraftOneRawItemResult =
  | { outcome: "drafted"; storyId: string; usage: { promptTokens: number; completionTokens: number } }
  | { outcome: "skipped"; reason: string; usage: { promptTokens: number; completionTokens: number } }
  | { outcome: "failed"; usage: null };

// One raw item -> one draft news_stories row, quality-graded, advice-
// language-checked, then AUTO-PUBLISHED - OR, if the AI drafting step
// rejects the item (the pre-publish safety gate, src/server/news/ai.ts's
// reject_news_item tool), a skipped news_raw row and nothing else.
//
// Auto-publish (decided before Checkpoint 3, see CLAUDE.md rule 11):
// every item that passes drafting and schema validation publishes
// immediately, INCLUDING one with adviceLikeWarnings - those are kept on
// the row for the admin pipeline table to flag, never a publish gate.
// This is what makes the suitability gate (reject_news_item) load-bearing
// rather than cosmetic: it's the only thing standing between "the AI
// drafted something" and "it's live," now that there's no staff review
// step in between for the normal case. A single item's AI/DB failure is
// logged and reported as "failed", same "one bad item never blocks the
// batch" pattern as amfi-nav-ingest.ts - never a partial/fabricated draft,
// and never a half-published story (publish only runs after the insert
// above it fully succeeds).
//
// Extracted to a single-item function (not just a loop body) so the daily
// Inngest job (news-daily-edition.ts) can wrap each call in its own
// step.run() - independent retries, and no single oversized step that
// could time out processing every pending item in one go.
export async function draftOneRawItem(
  raw: RawNewsItem & { id: string; source: string; draftAttempts: number },
  newsDay: string,
): Promise<DraftOneRawItemResult> {
  try {
    const result = await draftNewsStoryFromRaw(raw);

    if (result.rejected) {
      await markRawItemSkipped(raw.id, result.reason, result.explanation);
      return { outcome: "skipped", reason: result.reason, usage: result.usage };
    }
    const draft = result.draft;

    const adviceLikeWarnings = [
      ...findAdviceLikePhrases(draft.content.headline.en),
      ...findAdviceLikePhrases(draft.content.summary.en),
      ...draft.content.body.flatMap((p) => findAdviceLikePhrases(p.en)),
      ...findAdviceLikePhrases(draft.jargon.explanation.en),
      // Phase 5 security audit: the AI-drafted Quick Check question comes
      // from the same tool call as the story text above, so it needs the
      // same scan - without this, advice-like phrasing could land in the
      // question's prompt/options/explanation and never trip the
      // reviewer warning (computeQualityGrade below only ever saw the
      // story-side warnings).
      ...findAdviceLikePhrases(draft.question.prompt.en),
      ...draft.question.options.flatMap((o) => findAdviceLikePhrases(o.en)),
      ...findAdviceLikePhrases(draft.question.explanation.en),
    ];

    const qualityGrade = computeQualityGrade({
      bodyParagraphCount: draft.content.body.length,
      summaryWordCount: draft.content.summary.en.split(/\s+/).filter(Boolean).length,
      hasJargon: draft.jargon.term.en.trim().length > 0,
      adviceLikeWarningCount: adviceLikeWarnings.length,
    });

    const { story } = await insertDraftStoryWithQuestion({
      rawId: raw.id,
      category: draft.category,
      impact: draft.impact,
      content: draft.content,
      jargon: draft.jargon,
      outlet: raw.source,
      sourceUrl: raw.url,
      qualityGrade,
      adviceLikeWarnings,
      question: draft.question,
      newsDay,
    });

    await updateStoryStatusRow(story.id, "published");
    await logActivity({
      actorType: "system",
      action: "news.story_auto_published",
      targetType: "news_stories",
      targetId: story.id,
      metadata: { category: draft.category, qualityGrade, adviceLikeWarningCount: adviceLikeWarnings.length },
    });

    return { outcome: "drafted", storyId: story.id, usage: result.usage };
  } catch (err) {
    // fix-news-groq-drafting item 4: a 429 must reach Inngest's own step
    // retry/backoff (news-daily-edition.ts wraps each item's call in its
    // own step.run()) rather than being swallowed here into a silent
    // "failed" - that was the real bug: today's pacing/retry design was
    // already correct at the provider.ts layer (never retries a 429
    // internally), but this blanket catch threw it away before Inngest
    // ever got a chance to retry the step.
    if (err instanceof LlmRateLimitedError) throw err;

    logInternalError("news.draft_failed", err);
    // fix-news-groq-drafting item 6: give up after 2 failed attempts
    // (each attempt here already includes ai.ts's own internal retry-once,
    // so this is up to 4 raw API calls total before giving up) - mark
    // skipped with a reason a human can see in the admin pipeline, rather
    // than retrying forever with no record but a console.error line.
    const errorSummary = err instanceof Error ? err.message : String(err);
    const newAttemptCount = await recordDraftFailure(raw.id, errorSummary);
    if (newAttemptCount >= 2) {
      await markRawItemSkipped(raw.id, "draft_failed", errorSummary.slice(0, 500));
    }
    return { outcome: "failed", usage: null };
  }
}

// Thin batch wrapper around draftOneRawItem - kept for callers that just
// want "process everything pending" without per-item Inngest steps (the
// daily job itself calls draftOneRawItem directly instead, see
// news-daily-edition.ts).
export async function draftPendingStories(
  limit = 10,
  newsDay: string = istDateString(new Date()),
): Promise<{ drafted: number; skipped: number; failed: number }> {
  const pending = await listUndraftedRaw(limit);
  let drafted = 0;
  let skipped = 0;
  let failed = 0;

  for (const raw of pending) {
    const result = await draftOneRawItem(raw, newsDay);
    if (result.outcome === "drafted") drafted++;
    else if (result.outcome === "skipped") skipped++;
    else failed++;
  }

  return { drafted, skipped, failed };
}

// Phase 7's market_news push notification. Fans a published story out to
// recently engaged readers only (listRecentlyEngagedNewsReaderIds - never
// every registered account), title/body straight from the story's own
// already-vetted simplified content (never a separate hardcoded template
// the way the other five notification kinds use src/server/notifications/
// copy.ts - there's nothing to template here, the headline/summary already
// exist per-language). Marks the story notified even if some individual
// sends fail (notifyUser itself never throws - a partial fan-out is still
// "handled", not something to retry from scratch and risk double-pushing
// the readers who already got it).
export async function broadcastPendingNewsNotifications(opts: {
  storyLimit: number;
  engagementWindowDays: number;
}): Promise<{ storiesNotified: number; pushesSent: number }> {
  const pending = await listPublishedStoriesPendingNotification(opts.storyLimit);
  if (pending.length === 0) return { storiesNotified: 0, pushesSent: 0 };

  const since = new Date(Date.now() - opts.engagementWindowDays * 24 * 60 * 60 * 1000);
  const readerIds = await listRecentlyEngagedNewsReaderIds(since);

  let pushesSent = 0;
  for (const story of pending) {
    for (const userId of readerIds) {
      await notifyUser(
        userId,
        "market_news",
        { title: story.content.headline, body: story.content.summary },
        { newsStoryId: story.id },
      );
      pushesSent++;
    }
    await markStoryNotified(story.id);
  }

  return { storiesNotified: pending.length, pushesSent };
}

// --- Learner-facing feed (NW-01..11) ---

export async function getNewsFeed(
  userId: string,
  opts: { limit: number; cursor: string | null; category: NewsCategory | null },
) {
  const cursor = decodeCursor<NewsFeedCursor>(opts.cursor);
  const { data: rawData, nextCursor } = await listPublishedStories({
    limit: opts.limit,
    cursor,
    category: opts.category,
  });
  const data = rawData.filter(hasValidStoryContent);
  const readIds = await listReadStoryIdsForUser(
    userId,
    data.map((s) => s.id),
  );
  // App asks batch, item A8 - sequential, not concurrent with the read-ids
  // lookup above (CLAUDE.md rule 15 applies to concurrent calls, not two
  // plain sequential awaits).
  const bookmarkedIds = await listBookmarkedStoryIdsForUser(
    userId,
    data.map((s) => s.id),
  );
  return {
    data: data.map((s) => ({
      id: s.id,
      headline: s.content.headline,
      summary: s.content.summary,
      category: s.category,
      impact: s.impact,
      outlet: s.outlet,
      featured: s.featured,
      publishedAt: (s.publishedAt ?? s.createdAt).toISOString(),
      read: readIds.has(s.id),
      bookmarked: bookmarkedIds.has(s.id),
      imageUrl: null,
    })),
    nextCursor: nextCursor ? encodeCursor(nextCursor) : null,
  };
}

export async function getNewsStoryDetail(userId: string, id: string) {
  const story = await getPublishedStoryById(id);
  if (!story || !hasValidStoryContent(story)) throw new AppError("NOT_FOUND", "No published news story with this id");

  const existingRead = await getExistingRead(userId, id);
  // App asks batch, item A8.
  const existingBookmark = await getExistingBookmark(userId, id);
  return {
    id: story.id,
    headline: story.content.headline,
    summary: story.content.summary,
    body: story.content.body,
    jargon: story.jargon,
    category: story.category,
    impact: story.impact,
    outlet: story.outlet,
    sourceUrl: story.sourceUrl,
    publishedAt: (story.publishedAt ?? story.createdAt).toISOString(),
    read: existingRead !== null,
    bookmarked: existingBookmark !== null,
    imageUrl: null,
    minReadSeconds: computeMinReadSeconds(story.content.body.map((p) => p.en)),
  };
}

// App asks batch, item A8: idempotent either direction - bookmarking an
// already-bookmarked story, or unbookmarking one that isn't, both simply
// reflect the resulting state, never an error.
export async function bookmarkNewsStory(user: { id: string }, storyId: string) {
  const story = await getPublishedStoryById(storyId);
  if (!story) throw new AppError("NOT_FOUND", "No published news story with this id");

  await insertBookmarkIfNew(user.id, storyId);
  return { bookmarked: true };
}

export async function unbookmarkNewsStory(user: { id: string }, storyId: string) {
  await deleteBookmark(user.id, storyId);
  return { bookmarked: false };
}

// NW-09: server-validated, not client-trusted - the client's own
// dwellSeconds is checked against a real minimum computed from the
// story's own content length (src/server/news/reading-time.ts), not just
// accepted at face value. Idempotent: a repeat POST for an already-read
// story returns { read: true, alreadyRead: true } rather than an error or
// a second logged event.
export async function markNewsStoryRead(user: { id: string }, storyId: string, dwellSeconds: number, meta: RequestMeta) {
  const story = await getPublishedStoryById(storyId);
  if (!story) throw new AppError("NOT_FOUND", "No published news story with this id");

  const existing = await getExistingRead(user.id, storyId);
  if (existing) return { read: true, alreadyRead: true };

  const minRequired = computeMinReadSeconds(story.content.body.map((p) => p.en));
  if (dwellSeconds < minRequired) {
    throw new AppError("NEWS_READ_TOO_SOON", `Keep reading for at least ${minRequired} seconds`);
  }

  const inserted = await insertReadIfNew(user.id, storyId, dwellSeconds);
  if (!inserted) return { read: true, alreadyRead: true }; // lost a race with a concurrent identical request

  await logActivity({
    actorType: "user",
    actorId: user.id,
    action: "news.story_read",
    targetType: "news_stories",
    targetId: storyId,
    metadata: { dwellSeconds },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return { read: true, alreadyRead: false };
}

export async function getNewsDeskPicksForApp() {
  return listActiveDeskPicks();
}

// --- News Desk admin (staff actions) ---

export async function getNewsPipelineForAdmin() {
  return listAllStories();
}

export async function getNewsAuditLogForAdmin(limit = 25) {
  return listRecentNewsEvents(limit);
}

// fix-news-groq-drafting item 6: sequential awaits, not Promise.all - this
// was already at 3 concurrent DB calls before this phase added a 4th
// (getNewsDraftFailureCounts), and CLAUDE.md rule 15 draws the line at 3.
// This function is itself one of 7 tasks the News Desk page already runs
// through runWithConcurrencyLimit (page.tsx), so a Promise.all in here
// would compound with that outer concurrency rather than add cleanly.
// KPI tiles aren't latency-sensitive enough to need the connections.
export async function getNewsKpisForAdmin() {
  const statusCounts = await getStoryStatusCounts();
  const ingested = await getRawIngestedCount();
  const undrafted = await getUndraftedRawCount();
  const failureCounts = await getNewsDraftFailureCounts();
  return {
    ingestedCount: ingested,
    undraftedCount: undrafted,
    draftCount: statusCounts.draft,
    publishedCount: statusCounts.published,
    hiddenCount: statusCounts.hidden,
    archivedCount: statusCounts.archived,
    // fix-news-groq-drafting items 6+7: surfaces the new failure-tracking
    // columns in the admin pipeline, so a run of silent 429s/truncations
    // shows up as a number on the page instead of only in logs.
    pendingRetryCount: failureCounts.pendingRetryCount,
    draftFailedCount: failureCounts.draftFailedCount,
    budgetExhaustedCount: failureCounts.budgetExhaustedCount,
  };
}

// The instant publish/hidden toggle (NW-37) - also what pulls an already-
// published story fast (status: "hidden"), same reasoning D20's hotfix
// mechanism and TR-49's symbol-halt toggle both already established for
// this codebase: a single logged, permission-gated write, no approval chain.
export async function updateNewsStoryStatusForAdmin(
  actor: { id: string },
  id: string,
  status: "draft" | "published" | "hidden",
  meta: RequestMeta,
) {
  const previous = await getStoryById(id);
  if (!previous) throw new AppError("NOT_FOUND", "News story not found");

  const updated = await updateStoryStatusRow(id, status);
  if (!updated) throw new AppError("NOT_FOUND", "News story not found");

  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "news.story_status_updated",
    targetType: "news_stories",
    targetId: id,
    metadata: { previous: previous.status, next: status },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return updated;
}

export async function updateNewsStoryQualityOverrideForAdmin(
  actor: { id: string },
  id: string,
  qualityGradeOverride: "A" | "B" | "C" | null,
  meta: RequestMeta,
) {
  const previous = await getStoryById(id);
  if (!previous) throw new AppError("NOT_FOUND", "News story not found");

  const updated = await updateStoryQualityOverrideRow(id, qualityGradeOverride);
  if (!updated) throw new AppError("NOT_FOUND", "News story not found");

  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "news.story_quality_override_updated",
    targetType: "news_stories",
    targetId: id,
    metadata: { previous: previous.qualityGradeOverride, next: qualityGradeOverride },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return updated;
}

export async function updateNewsStoryTopicForAdmin(
  actor: { id: string },
  id: string,
  topicId: string | null,
  meta: RequestMeta,
) {
  const previous = await getStoryById(id);
  if (!previous) throw new AppError("NOT_FOUND", "News story not found");

  const updated = await updateStoryTopicRow(id, topicId);
  if (!updated) throw new AppError("NOT_FOUND", "News story not found");

  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "news.story_topic_updated",
    targetType: "news_stories",
    targetId: id,
    metadata: { previous: previous.topicId, next: topicId },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return updated;
}

// --- Quiz generator settings (NW-38..42), settings_kv-driven, same
// fallback-to-default pattern as getLessonFlowScoringSettings ---

export async function getNewsQuizGeneratorSettings(): Promise<NewsQuizGeneratorSettings> {
  const raw = await getSettingJson(NEWS_QUIZ_GENERATOR_SETTINGS_KEY);
  if (raw === null) return DEFAULT_NEWS_QUIZ_GENERATOR_SETTINGS;
  const parsed = NewsQuizGeneratorSettingsSchema.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_NEWS_QUIZ_GENERATOR_SETTINGS;
}

// Gated on settings.edit (super_admin only), same trust bar as every
// other "changes what every learner's session looks like/earns" constant
// (lesson_flow_scoring, vm_issuance_multiplier) - not news.edit/delete,
// since this isn't about a specific story, it's a global Pulse Check knob.
// App asks batch, section B: refuse to enable a format in Pulse Check's
// daily pool that the app can't render interactively yet - the News
// Desk's own "generator/toggle" flow, same shared allowlist
// questions/service.ts's publishQuestion gate uses. Named per-format so
// the admin UI can point at exactly which one(s) to remove.
function assertEnabledFormatsAppRenderable(enabledFormats: string[]): void {
  const unsupported = enabledFormats.filter((f) => !isFormatAppRenderable(f));
  if (unsupported.length === 0) return;
  throw new AppError(
    "VALIDATION_FAILED",
    `Cannot enable format${unsupported.length > 1 ? "s" : ""} the app doesn't support yet: ${unsupported.join(", ")}`,
    { unsupportedFormats: unsupported },
  );
}

export async function updateNewsQuizGeneratorSettings(
  actor: { id: string },
  input: NewsQuizGeneratorSettings,
  meta: RequestMeta,
): Promise<NewsQuizGeneratorSettings> {
  assertEnabledFormatsAppRenderable(input.enabledFormats);
  const previous = await getNewsQuizGeneratorSettings();
  await setSettingJson(
    NEWS_QUIZ_GENERATOR_SETTINGS_KEY,
    input,
    "Pulse Check quiz generator settings (question count, per-question timer, base VM, enabled formats).",
  );

  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "news.quiz_generator_settings_updated",
    targetType: "settings_kv",
    targetId: NEWS_QUIZ_GENERATOR_SETTINGS_KEY,
    metadata: { previous, next: input },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return input;
}
