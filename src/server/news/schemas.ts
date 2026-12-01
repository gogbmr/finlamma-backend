import { z } from "zod";
// Side-effect import: registers Zod's .openapi() extension method, used
// below. Must be imported before any .openapi() call in this file runs -
// see src/lib/openapi.ts.
import "@/lib/openapi";
import { LocalizedTextSchema } from "@/server/shared/schemas";

const StoryPreviewSchema = z.object({
  id: z.uuid(),
  headline: LocalizedTextSchema,
  summary: LocalizedTextSchema,
  category: z.string().openapi({ example: "banking_rbi" }),
  impact: z.enum(["good", "bad", "neutral"]),
  outlet: z.string().openapi({ example: "mock" }),
  featured: z.boolean(),
  publishedAt: z.string().datetime(),
  read: z.boolean().openapi({ description: "Whether the caller has already read this story" }),
  // App asks batch, item A8.
  bookmarked: z.boolean().openapi({ description: "Whether the caller has bookmarked this story" }),
  // Phase 1 (news-real-source): always null for now - we never store a
  // publisher's own image (copyright). The app shows a built-in per-category
  // default image when this is null, which is every story today.
  imageUrl: z.url().nullable().openapi({
    description: "Always null today - we never store publisher images. The app should show a built-in per-category default when null.",
    example: null,
  }),
}).openapi("NewsStoryPreview");

export const NewsFeedResponseSchema = z.object({
  data: z.array(StoryPreviewSchema),
  nextCursor: z.string().nullable(),
});

export const NewsStoryDetailResponseSchema = z.object({
  id: z.uuid(),
  headline: LocalizedTextSchema,
  summary: LocalizedTextSchema,
  body: z.array(LocalizedTextSchema),
  jargon: z
    .object({ term: LocalizedTextSchema, explanation: LocalizedTextSchema })
    .nullable()
    .openapi({ description: "Null for a story with no jargon term drafted (e.g. every dev-seed story today)" }),
  category: z.string().openapi({ example: "banking_rbi" }),
  impact: z.enum(["good", "bad", "neutral"]),
  outlet: z.string().openapi({ example: "mock" }),
  sourceUrl: z.url(),
  publishedAt: z.string().datetime(),
  read: z.boolean(),
  // App asks batch, item A8.
  bookmarked: z.boolean().openapi({ description: "Whether the caller has bookmarked this story" }),
  // Phase 1 (news-real-source): see NewsStoryPreview's imageUrl - same
  // always-null-for-now reasoning.
  imageUrl: z.url().nullable().openapi({
    description: "Always null today - we never store publisher images. The app should show a built-in per-category default when null.",
    example: null,
  }),
  minReadSeconds: z
    .number()
    .int()
    .openapi({ description: "The dwellSeconds the app must report to POST .../read for this to count", example: 25 }),
}).openapi("NewsStoryDetail");

export const MarkNewsReadRequestSchema = z.object({
  dwellSeconds: z
    .number()
    .int()
    .nonnegative()
    .describe("How many seconds the client measured the story being on screen")
    .openapi({ example: 30 }),
});
export type MarkNewsReadInput = z.infer<typeof MarkNewsReadRequestSchema>;

export const MarkNewsReadResponseSchema = z.object({
  read: z.boolean(),
  alreadyRead: z.boolean().openapi({ description: "true if this story was already marked read earlier" }),
});

// App asks batch, item A8: shared by POST and DELETE .../bookmark - idempotent
// either way (bookmarking an already-bookmarked story, or unbookmarking one
// that isn't, both simply reflect the resulting state rather than erroring).
export const NewsBookmarkResponseSchema = z.object({
  bookmarked: z.boolean(),
});

export const NewsDeskPickSchema = z.object({
  id: z.uuid(),
  kind: z.enum(["desk_pick", "exam_alert", "scam_watch"]),
  storyId: z.uuid().nullable(),
  content: z.object({ title: LocalizedTextSchema, body: LocalizedTextSchema }).nullable(),
  attribution: z.string().nullable(),
}).openapi("NewsDeskPick");

export const NewsDeskPicksResponseSchema = z.object({
  data: z.array(NewsDeskPickSchema),
});

export const NewsCategorySchema = z.enum([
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
export type NewsCategory = z.infer<typeof NewsCategorySchema>;

export const NewsImpactSchema = z.enum(["good", "bad", "neutral"]);
export const NewsQualityGradeSchema = z.enum(["A", "B", "C"]);
export const NewsStoryStatusSchema = z.enum(["draft", "published", "hidden"]);

// Stricter than LocalizedTextSchema (which only checks "is a string", so ""
// passes) - used for every news field that's actually WRITTEN by the
// drafting pipeline, never for response schemas. A blank headline/summary/
// jargon term is exactly the kind of "technically valid shape, practically
// useless" row this is meant to reject at insert time, not learn about
// later from a confused learner-facing render.
const NonEmptyLocalizedTextSchema = z.object({
  en: z.string().min(1, "en text is required"),
  hi: z.string().min(1, "hi text is required"),
  hx: z.string().min(1, "hx text is required"),
});

export const NewsStoryContentSchema = z.object({
  headline: NonEmptyLocalizedTextSchema,
  summary: NonEmptyLocalizedTextSchema,
  body: z.array(NonEmptyLocalizedTextSchema).min(1),
});
export type NewsStoryContent = z.infer<typeof NewsStoryContentSchema>;

export const NewsJargonSchema = z.object({
  term: NonEmptyLocalizedTextSchema,
  explanation: NonEmptyLocalizedTextSchema,
});
export type NewsJargon = z.infer<typeof NewsJargonSchema>;

// The shape Anthropic is asked to fill in for one raw item - see
// src/server/news/ai.ts's draftNewsStoryFromRaw. Deliberately does NOT
// include topicId (the AI has no knowledge of our topics table's UUIDs -
// topic tagging stays a staff decision, made in the News Desk pipeline
// before publish) or qualityGrade (a deterministic heuristic per
// docs/DATA_MODEL.md, computed separately in src/server/news/grading.ts -
// never an LLM judgment call about its own output's quality).
// One AI-drafted "Quick Check" MCQ (single_select, 3 options) per story -
// the simplest, most reliable Pulse Check format, per the same
// single_select-covers-MCQ design questions/schemas.ts already documents.
// Richer formats (slider, match pairs, ...) stay staff-authored via the
// existing Question editor, not AI-drafted in v1.
const NewsDraftQuestionSchema = z.object({
  prompt: NonEmptyLocalizedTextSchema,
  options: z.array(NonEmptyLocalizedTextSchema).length(3),
  correctIndex: z.number().int().min(0).max(2),
  explanation: NonEmptyLocalizedTextSchema,
});

export const NewsDraftAiOutputSchema = z.object({
  content: NewsStoryContentSchema,
  jargon: NewsJargonSchema,
  category: NewsCategorySchema,
  impact: NewsImpactSchema,
  question: NewsDraftQuestionSchema,
});
export type NewsDraftAiOutput = z.infer<typeof NewsDraftAiOutputSchema>;

// Pre-publish safety gate (added before Checkpoint 3's auto-publish): the
// AI drafting call can reject a raw item outright instead of drafting it,
// via a second tool (reject_news_item, src/server/news/ai.ts) - forced
// tool_choice ({type: "any"}) means the model must call ONE of the two
// tools, never plain text, so "rejected" and "drafted" are the only two
// outcomes. A rejected item is stored on news_raw (skippedReason/
// skippedExplanation, src/db/schema/news.ts) and never drafted or
// published - this is what makes auto-publish safe to turn on at all, not
// just the advice-language scan, which only catches phrasing, never
// subject-matter unsuitability.
export const NewsRejectionReasonSchema = z.enum([
  "not_finance_related",
  "unsuitable_for_minors",
  "graphic_violence_or_crime",
  "party_politics",
  "unverified_rumour",
  "facts_too_thin",
]);
export type NewsRejectionReason = z.infer<typeof NewsRejectionReasonSchema>;

export const NewsDraftRejectionSchema = z.object({
  reason: NewsRejectionReasonSchema,
  explanation: z.string().min(1).describe("One short staff-facing sentence - never shown to a learner"),
});
export type NewsDraftRejection = z.infer<typeof NewsDraftRejectionSchema>;

// Split from NewsDraftResult below so ai.ts's validate callback (which
// doesn't have usage in hand yet - that only comes from the OUTER
// callLlmToolChoiceWithRetry result) can return this plain union. A
// distributive `Omit<NewsDraftResult, "usage">` doesn't preserve the
// discriminated union shape correctly across a `&`-intersected type, so
// this is kept as its own named type instead.
export type NewsDraftOutcome =
  | ({ rejected: true } & NewsDraftRejection)
  | { rejected: false; draft: NewsDraftAiOutput };

// usage (fix-news-groq-drafting item 5): real prompt/completion tokens
// from whichever attempt actually succeeded - threaded through so the
// daily job (news-daily-edition.ts) can accumulate real spend toward its
// per-run token budget guard, instead of a flat per-item estimate.
export type NewsDraftResult = NewsDraftOutcome & { usage: { promptTokens: number; completionTokens: number } };

// Admin: toggle a story's status (NW-37's instant publish/hidden toggle),
// and optionally override the auto-computed quality grade.
export const UpdateNewsStoryStatusSchema = z.object({
  id: z.string().uuid(),
  status: NewsStoryStatusSchema,
});
export type UpdateNewsStoryStatusInput = z.infer<typeof UpdateNewsStoryStatusSchema>;

export const UpdateNewsStoryQualityOverrideSchema = z.object({
  id: z.string().uuid(),
  qualityGradeOverride: NewsQualityGradeSchema.nullable(),
});
export type UpdateNewsStoryQualityOverrideInput = z.infer<typeof UpdateNewsStoryQualityOverrideSchema>;

export const UpdateNewsStoryTopicSchema = z.object({
  id: z.string().uuid(),
  topicId: z.string().uuid().nullable(),
});
export type UpdateNewsStoryTopicInput = z.infer<typeof UpdateNewsStoryTopicSchema>;

// News Desk's quiz generator settings (NW-38..42) - settings_kv-driven, same
// pattern as lesson_flow_scoring (D21). questionCount is how many questions
// a day's news_editions.questionIds pool draws from published stories'
// questions; perQuestionTimerSeconds/baseVmByFormat feed Pulse Check's own
// scoring at Checkpoint 4, not used by drafting itself.
export const NewsQuizGeneratorSettingsSchema = z.object({
  questionCount: z.number().int().min(4).max(20),
  perQuestionTimerSeconds: z.number().int().min(10).max(35),
  baseVmPerQuestion: z.number().int().positive(),
  enabledFormats: z.array(
    z.enum([
      "single_select",
      "ordering",
      "sort_buckets",
      "fill_blank",
      "match_pairs",
      "spot_mistake",
      "number_guess",
    ]),
  ),
});
export type NewsQuizGeneratorSettings = z.infer<typeof NewsQuizGeneratorSettingsSchema>;

// App asks batch, section B: defaults to only the format the app can
// actually render interactively today (APP_RENDERABLE_QUESTION_FORMATS,
// src/server/questions/schemas.ts) - the other 6 formats are real,
// gradeable backend formats (and staff-authorable for lesson content),
// just not yet eligible for Pulse Check's own daily pool. Widen this
// default (and re-save the setting) once the app ships a UI component for
// another format.
//
// questionCount: 10 (Phase 1 decision, news-real-source) - matches the 10
// news categories 1:1, since listTodaysEligibleQuestionsByCategory
// (pulse-check/repo.ts) picks at most one question per category. A day
// with fewer than 10 categories drafted still only serves what exists -
// this is a ceiling, never a target to pad up to.
// baseVmPerQuestion: 20 (D51 amendment, chat history, 2026-12-01) - flat
// 20 VM per correct answer, no bonuses (see DEFAULT_PULSE_CHECK_SCORING,
// pulse-check/schemas.ts).
export const DEFAULT_NEWS_QUIZ_GENERATOR_SETTINGS: NewsQuizGeneratorSettings = {
  questionCount: 10,
  perQuestionTimerSeconds: 20,
  baseVmPerQuestion: 20,
  enabledFormats: ["single_select"],
};
export const NEWS_QUIZ_GENERATOR_SETTINGS_KEY = "news_quiz_generator";
