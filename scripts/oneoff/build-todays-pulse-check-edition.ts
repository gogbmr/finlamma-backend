// fix-pulse-check-edition: one-time catch-up for TODAY's Pulse Check
// edition, safe to run right after this branch deploys. Does NOT call
// ingestLatestNews or draftOneRawItem - no NewsData.io credits, no AI
// (Groq/Anthropic) calls, no network calls to any vendor at all. Every
// read/write here is plain Postgres.
//
// Why this is needed: every news-sourced question has always been left
// at status "draft" (the daily job published the STORY but never its
// bundled question - see this branch's fix in src/server/news/service.ts,
// draftOneRawItem). listTodaysEligibleQuestionsByCategory (pulse-check/
// repo.ts) requires status "published", so buildTodaysEdition has
// silently found zero eligible questions every day, forever - news_stories
// publish fine, but news_editions has never had a single row. This
// branch's fix only affects STORIES DRAFTED FROM NOW ON; today's stories,
// published before this deployed, still have their question stuck on
// "draft" and need a one-time nudge.
//
// What it does, in order:
//   1. Finds today's (IST) published stories whose bundled question is
//      still "draft".
//   2. Publishes each one via publishQuestionRowBySystem (same revision-
//      bump + snapshot as a staff publish, just publishedBy: null - no
//      staff actor reviewed these, same as the story's own auto-publish).
//   3. Calls buildTodaysEdition once, for today only. If today's edition
//      already exists (insertEditionIfNew's own unique-on-date guard),
//      this is a no-op there too - safe to run more than once.
//
// Scope: TODAY only. Every earlier day has the exact same stuck-draft
// questions, but those editions are permanently missed (same "no backfill
// of the past" posture as news-images' publisher-photo backfill) - not
// worth reaching back for, and this script deliberately doesn't try.
//
// Refuses to run without --confirm; prints what it WOULD do first either way.
//
//   tsx scripts/oneoff/build-todays-pulse-check-edition.ts           # dry run (prints only)
//   tsx scripts/oneoff/build-todays-pulse-check-edition.ts --confirm # actually writes
import "../../envConfig";
import { and, eq } from "drizzle-orm";
import { db } from "../../src/db/client";
import { newsStories, questions } from "../../src/db/schema";
import { istDateString } from "../../src/lib/ist-date";
import { publishQuestionRowBySystem } from "../../src/server/questions/repo";
import { buildTodaysEdition } from "../../src/server/pulse-check/service";

async function main() {
  const confirm = process.argv.includes("--confirm");
  const todayIst = istDateString(new Date());

  const stuckDraft = await db
    .select({ questionId: questions.id, storyId: newsStories.id, category: newsStories.category })
    .from(questions)
    .innerJoin(newsStories, eq(newsStories.id, questions.sourceStoryId))
    .where(
      and(
        eq(questions.status, "draft"),
        eq(newsStories.status, "published"),
        eq(newsStories.newsDay, todayIst),
      ),
    );

  console.log(`Today (IST): ${todayIst}`);
  console.log(`Published stories today whose question is still "draft": ${stuckDraft.length}`);
  for (const row of stuckDraft) console.log(`  - question ${row.questionId} (story ${row.storyId}, ${row.category})`);

  if (!confirm) {
    console.log("\nDry run only - rerun with --confirm to publish these questions and build today's edition.");
    return;
  }

  if (stuckDraft.length === 0) {
    console.log("\nNothing to publish - skipping straight to buildTodaysEdition in case it's still missing for another reason.");
  }

  let publishedCount = 0;
  for (const row of stuckDraft) {
    const published = await publishQuestionRowBySystem(row.questionId);
    if (published) publishedCount++;
    else console.error(`  ! question ${row.questionId} was not "draft" by the time we tried to publish it - skipped`);
  }
  console.log(`\nPublished ${publishedCount}/${stuckDraft.length} questions.`);

  const edition = await buildTodaysEdition(todayIst);
  console.log(
    edition
      ? `\nEdition built: ${edition.id}, ${edition.questionIds.length} question(s).`
      : "\nbuildTodaysEdition still returned null - check listTodaysEligibleQuestionsByCategory's enabledFormats filter against what format these questions actually are.",
  );
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
