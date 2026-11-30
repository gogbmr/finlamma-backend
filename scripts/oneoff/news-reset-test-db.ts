// One-off, two-step cleanup around the news-real-source category-enum
// migration (drizzle/0060_lovely_calypso.sql). That migration is pure
// schema - it was deliberately kept that way rather than hand-edited (an
// existing migration file is immutable, enforced by
// .claude/hooks/protect-files.mjs) - so the mock-data cleanup the new
// category enum needs lives here instead, run around `pnpm db:migrate`
// rather than inside it:
//
//   1. tsx scripts/oneoff/news-reset-test-db.ts --step=before --confirm
//   2. pnpm db:migrate
//   3. tsx scripts/oneoff/news-reset-test-db.ts --step=after --confirm
//
// `before` deletes the 5 mock news_stories rows while the OLD schema (and
// OLD category enum) is still in effect - safe, since nothing in that step
// touches news_editions or pulse_check_attempts at all. Cascades: news_reads
// rows go with it (ON DELETE CASCADE); questions.source_story_id and
// news_desk_picks.story_id just go null (ON DELETE SET NULL) - the AI-
// drafted questions themselves, and every pulse_check_answers row
// referencing them, are untouched.
//
// `after` deletes the 2 mock news_editions rows once the migration's new
// pulse_check_attempts.editionId FK (nullable, ON DELETE SET NULL) is
// already in place - nulls editionId on the 25 real attempts that
// referenced them, never deletes an attempt, an answer, or a
// vmoney_ledger row (vmoney_ledger has no FK to either table at all).
//
// Never run against a database that isn't this one pre-launch shared
// Supabase instance with only mock content in it - a fresh production
// database has empty tables already, so neither step ever does anything
// there. Refuses to run without --confirm; does nothing else.
import "../../envConfig";
import { count, isNotNull } from "drizzle-orm";
import { db } from "../../src/db/client";
import { newsBookmarks, newsDeskPicks, newsEditions, newsReads, newsStories, pulseCheckAttempts, questions } from "../../src/db/schema";

type Step = "before" | "after";

function parseArgs(): { step: Step; confirm: boolean } {
  const args = process.argv.slice(2);
  const stepArg = args.find((a) => a.startsWith("--step="))?.split("=")[1];
  const confirm = args.includes("--confirm");
  if (stepArg !== "before" && stepArg !== "after") {
    console.error(
      'Usage: tsx scripts/oneoff/news-reset-test-db.ts --step=before|after --confirm\n' +
        "Refuses to run without --confirm. See the file's header comment for the full before -> migrate -> after sequence.",
    );
    process.exit(1);
  }
  if (!confirm) {
    console.error(`Refusing to run --step=${stepArg} without --confirm.`);
    process.exit(1);
  }
  return { step: stepArg, confirm };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- generic row-count helper, shared across every table this script touches
async function countRows(table: any): Promise<number> {
  const [row] = await db.select({ n: count() }).from(table);
  return row?.n ?? 0;
}

async function runBefore() {
  console.log("--- before: row counts ---");
  console.log("news_stories:", await countRows(newsStories));
  console.log("news_reads:", await countRows(newsReads));
  console.log("news_bookmarks:", await countRows(newsBookmarks));
  console.log("news_desk_picks:", await countRows(newsDeskPicks));
  const [{ n: questionsWithSourceStory }] = await db
    .select({ n: count() })
    .from(questions)
    .where(isNotNull(questions.sourceStoryId));
  console.log("questions with sourceStoryId set:", questionsWithSourceStory);

  await db.delete(newsStories);

  console.log("--- after DELETE FROM news_stories ---");
  console.log("news_stories:", await countRows(newsStories));
  console.log("news_reads:", await countRows(newsReads));
  const [{ n: questionsWithSourceStoryAfter }] = await db
    .select({ n: count() })
    .from(questions)
    .where(isNotNull(questions.sourceStoryId));
  console.log("questions with sourceStoryId set (should be 0 - nulled, not deleted):", questionsWithSourceStoryAfter);
  console.log("questions table row count (should be unchanged):", await countRows(questions));
}

async function runAfter() {
  console.log("--- after (post-migrate): row counts ---");
  console.log("news_editions:", await countRows(newsEditions));
  const [{ n: attemptsWithEdition }] = await db
    .select({ n: count() })
    .from(pulseCheckAttempts)
    .where(isNotNull(pulseCheckAttempts.editionId));
  console.log("pulse_check_attempts with editionId set:", attemptsWithEdition);

  await db.delete(newsEditions);

  console.log("--- after DELETE FROM news_editions ---");
  console.log("news_editions:", await countRows(newsEditions));
  const [{ n: attemptsWithEditionAfter }] = await db
    .select({ n: count() })
    .from(pulseCheckAttempts)
    .where(isNotNull(pulseCheckAttempts.editionId));
  console.log("pulse_check_attempts with editionId set (should be 0 - nulled, not deleted):", attemptsWithEditionAfter);
  console.log("pulse_check_attempts table row count (should be unchanged):", await countRows(pulseCheckAttempts));
}

async function main() {
  const { step } = parseArgs();
  if (step === "before") await runBefore();
  else await runAfter();
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
