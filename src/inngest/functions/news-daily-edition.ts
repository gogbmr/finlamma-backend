import { inngest } from "@/lib/inngest";
import { logInternalError } from "@/lib/http";
import { istDateString } from "@/lib/ist-date";
import {
  archiveStoriesBeforeToday,
  listUndraftedRaw,
  markRawItemSkipped,
  purgeOldNewsRaw,
  purgeOldNewsStories,
  purgeOrphanedNewsQuestions,
} from "@/server/news/repo";
import { draftOneRawItem, ingestLatestNews } from "@/server/news/service";
import { getEditionByDate, purgeOldNewsEditions } from "@/server/pulse-check/repo";
import { buildTodaysEditionSafely } from "@/server/pulse-check/service";

const PURGE_WINDOW_DAYS = 7;
const MAX_RAW_ITEMS_PER_RUN = 50; // comfortably above the <=50/day cap (5/category x 10 categories)

// fix-news-groq-drafting items 4+5: Groq's free tier for the news model is
// rate-limited both per-minute (TPM) and per-day (TPD) - see the PR
// description for the full write-up this file's constants are derived from.
//
// Measured real per-call cost (3 real undrafted rows, 2026-12-01, with this
// branch's shortened body + reasoningEffort: "low" already applied - see
// src/server/news/ai.ts's MAX_OUTPUT_TOKENS comment): 8 successful calls
// averaged ~2832 total tokens/call, the largest single call used 3064.
const MEASURED_MAX_TOKENS_PER_CALL = 3064;
const TPM_LIMIT = 8000;
// Real production headlines/summaries will vary in length more than the 3
// rows this was measured against - leave 25% headroom rather than riding
// the limit exactly.
const TPM_SAFETY_FACTOR = 0.75;
const PACING_DELAY_SECONDS = Math.ceil((MEASURED_MAX_TOKENS_PER_CALL / (TPM_LIMIT * TPM_SAFETY_FACTOR)) * 60);

// Stop drafting NEW items once the run's own running token total gets this
// close to Groq's ~200K/day free-tier ceiling - leaves ~20K/day of headroom
// for Doubt Zone chat/safety calls, which share the same Groq account but
// run on their own schedule, not this job's.
const DAILY_TOKEN_BUDGET = 180_000;

// Phase 1 (news-real-source), Checkpoint 3: the real daily pipeline.
// Replaces the old news-ingest.ts/news-draft.ts crons (3x/day, mock-only)
// entirely - one run, once a day, against the real NewsData.io vendor.
//
// Flow: fetch+classify+cap (ingestLatestNews, via NewsDataProvider) ->
// draft+auto-publish each pending item (its own step per item - retries
// and no single oversized step that could time out processing the whole
// batch) -> build today's Pulse Check edition -> archive yesterday's (and
// older) published stories -> purge anything past the 7-day window.
//
// Idempotent per IST date: if today's news_editions row already exists,
// the whole run is a no-op - this is the actual "can't run twice" guard,
// checked BEFORE any NewsData.io credit or Anthropic call is spent, not
// just at the final insert (which is also independently guaranteed safe
// by news_editions.date's UNIQUE constraint, same D26 pattern as every
// other idempotent write in this codebase).
export const newsDailyEditionJob = inngest.createFunction(
  { id: "news-daily-edition", triggers: [{ cron: "TZ=Asia/Kolkata 0 5 * * *" }] },
  async ({ step }) => {
    const now = new Date();
    const todayIst = istDateString(now);

    const alreadyRan = await step.run("check-idempotency", () => getEditionByDate(todayIst));
    if (alreadyRan) {
      return { skipped: true, reason: `today's (${todayIst}) edition already exists`, editionId: alreadyRan.id };
    }

    const ingestResult = await step.run("ingest", () => ingestLatestNews());

    const pending = await step.run("list-undrafted", () => listUndraftedRaw(MAX_RAW_ITEMS_PER_RUN));

    let drafted = 0;
    let skipped = 0;
    let failed = 0;
    let tokensUsedThisRun = 0;
    for (let i = 0; i < pending.length; i++) {
      const raw = pending[i]!;

      // fix-news-groq-drafting item 5: stale leftovers aren't retried
      // tomorrow (today's ingest already re-runs and may re-find them, but
      // this item's draft is skipped for good, same as any other
      // unsuitable item) - this is a budget cutoff, not a transient error.
      if (tokensUsedThisRun >= DAILY_TOKEN_BUDGET) {
        await step.run(`budget-exhausted-${raw.id}`, () =>
          markRawItemSkipped(
            raw.id,
            "daily_budget_exhausted",
            `Daily token budget (${DAILY_TOKEN_BUDGET}) reached after drafting ${drafted} stories today.`,
          ),
        );
        skipped++;
        continue;
      }

      // Each item's AI drafting call is its own step - independent
      // retries, and no single oversized step processing the entire
      // pending list in one go (which could time out). Step ids are keyed
      // on the raw item's own id, the standard Inngest fan-out-over-a-list
      // pattern. `pending` crossed one step boundary already (list-
      // undrafted above), so Inngest's own JSON round-trip already turned
      // publishedAt into a string - rehydrate it before handing this item
      // to draftOneRawItem, same reasoning rehydrateQuote/rehydrateCandle
      // already document for a Redis cache round-trip elsewhere.
      const result = await step.run(`draft-${raw.id}`, () =>
        draftOneRawItem({ ...raw, publishedAt: new Date(raw.publishedAt) }, todayIst),
      );
      if (result.outcome === "drafted") drafted++;
      else if (result.outcome === "skipped") skipped++;
      else failed++;
      if (result.usage) tokensUsedThisRun += result.usage.promptTokens + result.usage.completionTokens;

      // fix-news-groq-drafting item 4: pace real LLM calls to stay under
      // Groq's 8K TPM free-tier ceiling - step.sleep, not a busy wait, so
      // this doesn't tie up a worker or count against function duration
      // the way a plain setTimeout would. Only between calls - no point
      // pacing after the last one, or after a budget-cutoff item above
      // (that's just a DB write, not an LLM call).
      if (i < pending.length - 1) {
        await step.sleep(`pace-after-${raw.id}`, `${PACING_DELAY_SECONDS}s`);
      }
    }

    // buildTodaysEditionSafely (pulse-check/service.ts) already catches +
    // logs a real failure here (DB error, etc) and returns null instead -
    // this step can never take down the rest of this run (archive/purge
    // below still need to happen regardless).
    const edition = await step.run("build-edition", () => buildTodaysEditionSafely(todayIst));
    // Zero eligible questions on a day where literally nothing was
    // published is a legitimate, unremarkable null (classify.ts's
    // keyword gate or the AI suitability gate rejected everything) - but
    // zero eligible questions on a day stories WERE published is exactly
    // the bug this branch fixes (news_editions: 0 rows, ever, despite
    // stories publishing daily - see the PR description). Logged loudly
    // either way the edition ends up missing, never silently.
    if (!edition && drafted > 0) {
      logInternalError(
        "news.edition_build_produced_nothing",
        new Error(`${drafted} stories published on ${todayIst} but buildTodaysEdition found zero eligible questions`),
      );
    }

    const archivedCount = await step.run("archive-previous-day", () => archiveStoriesBeforeToday(todayIst));

    const cutoffDate = new Date(now.getTime() - PURGE_WINDOW_DAYS * 24 * 60 * 60 * 1000);
    const cutoffIst = istDateString(cutoffDate);
    // Order matters: orphaned-question purge must run BEFORE the stories
    // purge - see purgeOrphanedNewsQuestions's own comment (repo.ts) for
    // why the discriminator it relies on (questions.sourceStoryId) would
    // already be nulled if stories were purged first.
    const purgedQuestions = await step.run("purge-orphaned-questions", () => purgeOrphanedNewsQuestions(cutoffIst));
    const purgedStories = await step.run("purge-old-stories", () => purgeOldNewsStories(cutoffIst));
    const purgedEditions = await step.run("purge-old-editions", () => purgeOldNewsEditions(cutoffIst));
    const purgedRaw = await step.run("purge-old-raw", () => purgeOldNewsRaw(cutoffDate));

    if (failed > 0) {
      logInternalError(
        "news.daily_edition_had_failures",
        new Error(`${failed} of ${pending.length} pending raw items failed to draft on ${todayIst}`),
      );
    }

    return {
      skipped: false,
      ingested: ingestResult.inserted,
      drafted,
      skippedItems: skipped,
      failed,
      edition: edition ? { id: edition.id, questionCount: edition.questionIds.length } : null,
      archivedCount,
      purged: { questions: purgedQuestions, stories: purgedStories, editions: purgedEditions, raw: purgedRaw },
    };
  },
);
