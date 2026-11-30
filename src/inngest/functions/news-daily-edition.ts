import { inngest } from "@/lib/inngest";
import { logInternalError } from "@/lib/http";
import { istDateString } from "@/lib/ist-date";
import {
  archiveStoriesBeforeToday,
  listUndraftedRaw,
  purgeOldNewsRaw,
  purgeOldNewsStories,
  purgeOrphanedNewsQuestions,
} from "@/server/news/repo";
import { draftOneRawItem, ingestLatestNews } from "@/server/news/service";
import { getEditionByDate, purgeOldNewsEditions } from "@/server/pulse-check/repo";
import { buildTodaysEdition } from "@/server/pulse-check/service";

const PURGE_WINDOW_DAYS = 7;
const MAX_RAW_ITEMS_PER_RUN = 50; // comfortably above the <=50/day cap (5/category x 10 categories)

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
    for (const raw of pending) {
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
    }

    const edition = await step.run("build-edition", () => buildTodaysEdition(todayIst));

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
