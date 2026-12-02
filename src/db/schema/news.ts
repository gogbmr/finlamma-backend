import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { idAndTimestamps, type LocalizedText } from "./_helpers";
import { staffMembers } from "./staff";
import { topics } from "./topics";
import { users } from "./users";

// Feed-navigation taxonomy (NW-04's category filter chips) - deliberately a
// separate, coarser concept from a story's `topicId` (see topics.ts's own
// comment on why the two aren't merged). Fixed set from docs/DATA_MODEL.md;
// "fixed admin-extensible" here means extended by a future migration adding
// an enum value, not a runtime-editable table, since a feed filter chip set
// changing is a rare, deliberate content decision, unlike a topic.
// Phase 1 (news-real-source): replaces the old rbi_rates/inflation/.../currency
// set entirely - these 10 values are what NewsData.io items get classified
// into (or "skip", never stored). A Postgres enum can't have a value
// removed in place, so the generated migration recreates this type and
// every existing news_stories row (all mock/dev data) is deleted first -
// see Checkpoint 1's row-count accounting, never applied to real learner
// content.
export const newsCategoryEnum = pgEnum("news_category", [
  "banking_rbi",
  "scams_fraud",
  "economy_inflation",
  "markets_investor_protection",
  "ipos_new_listings",
  "mutual_funds",
  "global_markets",
  "tax",
  "jobs_skills_startups",
  "upi_digital_payments",
]);
export const newsImpactEnum = pgEnum("news_impact", ["good", "bad", "neutral"]);
export const newsQualityGradeEnum = pgEnum("news_quality_grade", ["A", "B", "C"]);
// "hidden" is distinct from "draft": a story that was live and got pulled
// (a bad item published fast per the founder's constraint) vs. one that was
// never reviewed yet - both are equally invisible to GET /v1/news/feed, but
// the News Desk pipeline shows them differently (NW-37).
// "archived" (Phase 1): set by the 05:00 IST daily job on every story whose
// newsDay is no longer today - distinct from "hidden" (a staff decision)
// so the pipeline table can tell "rolled off the day" apart from "staff
// pulled it". GET /v1/news/feed only ever selects "published", so this is
// what makes yesterday's stories disappear from the app the instant the
// job runs, without touching anything staff set.
export const newsStoryStatusEnum = pgEnum("news_story_status", ["draft", "published", "hidden", "archived"]);
export const newsDeskPickKindEnum = pgEnum("news_desk_pick_kind", ["desk_pick", "exam_alert", "scam_watch"]);
// Pre-publish safety gate (chat history, 2026-11-30): the AI drafting call's
// only other outcome besides a draft - see src/server/news/ai.ts's
// reject_news_item tool. The first six values mirror
// NewsRejectionReasonSchema (src/server/news/schemas.ts) exactly - that
// schema deliberately stays at six, since it validates what the MODEL
// itself can choose. The DB enum is a superset: "draft_failed" and
// "daily_budget_exhausted" (fix-news-groq-drafting):
// unlike the six AI-suitability reasons above (the model itself chose to
// reject the item), these two are set by OUR OWN code, never the model -
// "draft_failed" once draftAttempts below reaches its 2-try limit with a
// genuine output/validation failure each time; "daily_budget_exhausted"
// for a leftover item the daily job never got to before hitting its
// estimated-token ceiling for the day (never retried tomorrow - by then
// it's stale, see news-daily-edition.ts).
export const newsRejectionReasonEnum = pgEnum("news_rejection_reason", [
  "not_finance_related",
  "unsuitable_for_minors",
  "graphic_violence_or_crime",
  "party_politics",
  "unverified_rumour",
  "facts_too_thin",
  "draft_failed",
  "daily_budget_exhausted",
]);

// Raw ingested items - never learner-visible, no status field at all. Source
// is a provider key ("mock" | "newsdata" - see src/server/news/providers),
// never touched again once a news_stories draft is generated from it
// (docs/ARCHITECTURE.md's mock-provider decision).
export const newsRaw = pgTable(
  "news_raw",
  {
    ...idAndTimestamps(),
    source: text("source").notNull(),
    externalId: text("external_id").notNull(),
    url: text("url").notNull(),
    headline: text("headline").notNull(),
    summary: text("summary").notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true }).notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    // news-images: the publisher's own photo URL, captured from the
    // vendor's image_url field (NewsData.io - confirmed on our plan, see
    // the PR description for a real response sample) at ingest time.
    // Validated https-only/sane-length in the application layer
    // (PublisherImageUrlSchema, schemas.ts) BEFORE this is ever written -
    // a malformed/non-https value from the vendor is stored as null, never
    // thrown (one bad item's image never blocks ingesting the rest of the
    // batch). Copied verbatim to news_stories.imageUrl at draft time -
    // never re-validated or altered by the AI drafting step, since it's
    // vendor metadata, not something the model drafts.
    imageUrl: text("image_url"),
    // news-images: the real publisher name for this specific article -
    // NewsData.io's source_name, falling back to source_id, then the
    // article URL's own domain if neither is present (resolved ONCE at
    // ingest time, in providers/newsdata.ts, where the full raw article is
    // still in scope - never re-derived later). Copied to news_stories.outlet
    // at draft time (falling back to raw.source - the generic provider key,
    // "newsdata"/"mock" - only if this is somehow still null), replacing the
    // old always-"newsdata" outlet with the actual outlet a learner is
    // reading. Also exactly what imageCredit reports on a story whose image
    // came from a publisher photo (service.ts's resolveNewsImage).
    sourceName: text("source_name"),
    // Both null until the AI drafting step rejects this item (never set for
    // an item that was successfully drafted). listUndraftedRaw (repo.ts)
    // excludes any row with skippedReason set, so a rejected item is never
    // retried on the next drafting run - and, since no news_stories row is
    // ever created for it, it can never be published either.
    skippedReason: newsRejectionReasonEnum("skipped_reason"),
    skippedExplanation: text("skipped_explanation"),
    // fix-news-groq-drafting: failure tracking, additive. draftAttempts
    // counts genuine drafting failures only (a thrown LlmRateLimitedError
    // is NOT counted here - that's an Inngest-step-retry concern, see
    // news-daily-edition.ts, not a content/validation failure). Once it
    // reaches 2, the item is marked skippedReason="draft_failed" and never
    // attempted again. lastDraftError is a short, secret-free summary
    // (never the raw request/response body or API key - see provider.ts's
    // own comment on what `lastError` is allowed to contain) kept purely
    // for a human looking at the pipeline; not used in any decision logic.
    draftAttempts: integer("draft_attempts").default(0).notNull(),
    lastDraftError: text("last_draft_error"),
    lastDraftFailedAt: timestamp("last_draft_failed_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("news_raw_source_external_id_idx").on(t.source, t.externalId)],
).enableRLS();

// AI-drafted, staff-published story. `status` defaults to "draft" and no
// code path anywhere flips it except a staff PATCH
// (src/server/news/service.ts) - this is what makes CLAUDE.md rule 11 ("AI
// output is a draft until a staff member publishes it") true by
// construction, not convention. `adviceLikeWarnings` is
// findAdviceLikePhrases' output against this story's drafted text
// (src/server/trading/advice-language.ts, reused from the instrument-tip
// guardrail) - staff-visible only, never blocking, never shown to a learner.
export const newsStories = pgTable(
  "news_stories",
  {
    ...idAndTimestamps(),
    rawId: uuid("raw_id").references(() => newsRaw.id, { onDelete: "set null" }),
    topicId: uuid("topic_id").references(() => topics.id, { onDelete: "set null" }),
    category: newsCategoryEnum("category").notNull(),
    impact: newsImpactEnum("impact").notNull(),
    content: jsonb("content")
      .$type<{ headline: LocalizedText; summary: LocalizedText; body: LocalizedText[] }>()
      .notNull(),
    jargon: jsonb("jargon").$type<{ term: LocalizedText; explanation: LocalizedText }>(),
    outlet: text("outlet").notNull(), // attribution shown on every card/detail (NW-11)
    sourceUrl: text("source_url").notNull(),
    // news-images: copied verbatim from news_raw.imageUrl at draft time -
    // see that column's comment. Null for every story drafted before this
    // feature shipped (backfill isn't possible: news_raw.payload has
    // always been stored as `{}`, so the vendor's image_url was never
    // captured for any existing row - these fall through to the category/
    // generic default at serve time, same as a story whose vendor item
    // simply had no image). Not the final URL the app sees - GET /news/
    // feed and /news/{id} resolve this against the "use publisher photos"
    // kill switch and the category/generic defaults (see getNewsImage-
    // Settings, settings.ts) before ever returning it as `imageUrl`.
    imageUrl: text("image_url"),
    qualityGrade: newsQualityGradeEnum("quality_grade").notNull(), // auto heuristic
    qualityGradeOverride: newsQualityGradeEnum("quality_grade_override"), // staff override (NW-37)
    featured: boolean("featured").default(false).notNull(),
    adviceLikeWarnings: jsonb("advice_like_warnings").$type<string[]>(),
    status: newsStoryStatusEnum("status").default("draft").notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    publishedBy: uuid("published_by").references(() => staffMembers.id, { onDelete: "set null" }),
    // Phase 1 (news-real-source): the IST calendar date this story belongs
    // to, set at draft time from the daily job's run date - same "bare
    // string, computed server-side" convention as news_editions.date and
    // streaks.lastActiveDateIst. Drives the daily archive job (flip
    // yesterday's "published" rows to "archived") and the 7-day hard-purge
    // job, and is the admin pipeline table's "filter by news day" column.
    // Not used for feed filtering itself - status already does that.
    newsDay: date("news_day", { mode: "string" }).notNull(),
    // Phase 7's market_news push notification: set once the broadcast
    // Inngest job (src/inngest/functions/news-notification-broadcast.ts)
    // has fanned this story out, so a retried/rescheduled run never
    // notifies the same story twice. Null for every story published
    // before Phase 7 existed and for any story never published.
    notifiedAt: timestamp("notified_at", { withTimezone: true }),
  },
  (t) => [
    index("news_stories_status_idx").on(t.status),
    index("news_stories_topic_id_idx").on(t.topicId),
    index("news_stories_category_idx").on(t.category),
    index("news_stories_news_day_idx").on(t.newsDay),
  ],
).enableRLS();

// One row per IST calendar day, holding that day's ordered Pulse Check
// question-id list - the same "reference by id, content lives elsewhere"
// pattern lessons.content already uses for lesson quizzes
// (docs/ARCHITECTURE.md D18), since no real `quizzes` table exists to hang
// this off (docs/DATA_MODEL.md's description of one predates the actual
// Phase 2b/3 build). `date` matches streaks.lastActiveDateIst's convention:
// an IST calendar date computed server-side, stored as a bare string.
export const newsEditions = pgTable(
  "news_editions",
  {
    ...idAndTimestamps(),
    date: date("date", { mode: "string" }).notNull().unique(),
    questionIds: jsonb("question_ids").$type<string[]>().notNull().default([]),
    published: boolean("published").default(false).notNull(),
  },
).enableRLS();

// Backs the "read" badge (NW-07) and any future read-gating on Pulse Check.
// dwellSeconds is server-validated against the story's stated read-duration
// before this row is written (never a bare client "I read it" signal).
export const newsReads = pgTable(
  "news_reads",
  {
    ...idAndTimestamps(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    storyId: uuid("story_id")
      .notNull()
      .references(() => newsStories.id, { onDelete: "cascade" }),
    readAt: timestamp("read_at", { withTimezone: true }).defaultNow().notNull(),
    dwellSeconds: integer("dwell_seconds").notNull(),
  },
  (t) => [uniqueIndex("news_reads_user_story_idx").on(t.userId, t.storyId)],
).enableRLS();

// App asks batch, item A8: a learner's saved stories. Unlike news_reads
// (a permanent read marker), a bookmark is a toggle the learner can undo -
// DELETE /api/v1/news/{id}/bookmark removes the row outright, never an
// append-only/soft-delete record.
export const newsBookmarks = pgTable(
  "news_bookmarks",
  {
    ...idAndTimestamps(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    storyId: uuid("story_id")
      .notNull()
      .references(() => newsStories.id, { onDelete: "cascade" }),
  },
  (t) => [
    uniqueIndex("news_bookmarks_user_story_idx").on(t.userId, t.storyId),
    index("news_bookmarks_user_id_idx").on(t.userId),
  ],
).enableRLS();

// Staff-authored highlights (Desk Pick / Exam Alert / Scam Watch) - entirely
// separate from the AI/ingestion pipeline above (NW-05/NW-46). Either points
// at an existing published story or carries its own standalone content, not
// both. No automated-content risk on this surface at all: nothing but a
// staff member's own CRUD action ever writes a row here.
export const newsDeskPicks = pgTable(
  "news_desk_picks",
  {
    ...idAndTimestamps(),
    kind: newsDeskPickKindEnum("kind").notNull(),
    storyId: uuid("story_id").references(() => newsStories.id, { onDelete: "set null" }),
    content: jsonb("content").$type<{ title: LocalizedText; body: LocalizedText } | null>(),
    attribution: text("attribution"),
    active: boolean("active").default(true).notNull(),
    createdBy: uuid("created_by").references(() => staffMembers.id, { onDelete: "set null" }),
  },
  (t) => [index("news_desk_picks_active_idx").on(t.active)],
).enableRLS();
