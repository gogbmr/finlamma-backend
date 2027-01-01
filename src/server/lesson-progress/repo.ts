import { and, count, eq, gte, inArray, lte } from "drizzle-orm";
import { db } from "@/db/client";
import { lessonProgress, lessons, type lessonProgressStatusEnum } from "@/db/schema";

// Idempotent "ensure a row exists, in_progress" - called from
// src/server/quiz-attempts/service.ts's serveStep on a lesson's first-ever
// attempt. A no-op (returns null) if a row already exists, regardless of
// its current status - this never downgrades a "completed" row back to
// "in_progress" on a later replay attempt.
export async function startLessonProgress(userId: string, lessonId: string) {
  const [row] = await db
    .insert(lessonProgress)
    .values({ userId, lessonId })
    .onConflictDoNothing({ target: [lessonProgress.userId, lessonProgress.lessonId] })
    .returning();
  return row ?? null;
}

// Story/Doubt Zone (Phase 3 Checkpoint 3): the row created by
// startLessonProgress carries the server-stamped `startedAt` these kinds
// need as their anti-instant-complete anchor (they have no quiz_attempts
// row at all, D23). Read back after an insert attempt so a re-serve
// returns the ORIGINAL startedAt, never a new one - same idempotent-serve
// shape as quiz-attempts/service.ts's serveStep.
export async function getLessonProgress(userId: string, lessonId: string) {
  const [row] = await db
    .select()
    .from(lessonProgress)
    .where(and(eq(lessonProgress.userId, userId), eq(lessonProgress.lessonId, lessonId)))
    .limit(1);
  return row ?? null;
}

// Story/Doubt Zone completion (Phase 3 Checkpoint 3, docs/ECONOMY.md
// decision 4): the UPDATE's own WHERE clause is the atomicity guarantee -
// `status = 'in_progress'` means an already-completed row (or a
// concurrent duplicate completion request) simply doesn't match and
// `.returning()` comes back empty, and `started_at <= minStartedAt` means
// a request that arrives before enough time has elapsed doesn't match
// either. The caller (src/server/lesson-progress/service.ts) tells these
// two "why did nothing update" cases apart by re-reading the row - this
// function only needs to guarantee it never marks a lesson complete before
// its own minimum time has genuinely elapsed, even under a race.
export async function completeUngradedLessonProgressIfEligible(
  userId: string,
  lessonId: string,
  minStartedAt: Date,
) {
  const [row] = await db
    .update(lessonProgress)
    .set({ status: "completed", completedAt: new Date() })
    .where(
      and(
        eq(lessonProgress.userId, userId),
        eq(lessonProgress.lessonId, lessonId),
        eq(lessonProgress.status, "in_progress"),
        lte(lessonProgress.startedAt, minStartedAt),
      ),
    )
    .returning();
  return row ?? null;
}

// Called once a quiz_attempts attempt completes (src/server/quiz-attempts/
// service.ts's submitAnswer). The row always exists by this point (serveStep
// starts it before any answer can be submitted). Guarded to only ever fire
// from 'in_progress' (same WHERE-clause-is-the-guarantee pattern as
// completeUngradedLessonProgressIfEligible above) - a replay attempt that
// finishes (pass or fail) after the lesson is already 'completed' must not
// move completedAt forward: daily-goals' lesson_completed evaluator
// (src/server/daily-goals/evaluators.ts) counts rows by completedAt falling
// today, so bumping it on every replay would let a learner "complete"
// today's goal by replaying an old lesson with zero new credit. An
// already-completed row simply doesn't match and .returning() comes back
// empty - a genuine no-op, not a second completion.
export async function completeLessonProgress(userId: string, lessonId: string) {
  const [row] = await db
    .update(lessonProgress)
    .set({ status: "completed", completedAt: new Date() })
    .where(
      and(
        eq(lessonProgress.userId, userId),
        eq(lessonProgress.lessonId, lessonId),
        eq(lessonProgress.status, "in_progress"),
      ),
    )
    .returning();
  return row ?? null;
}

// Used by src/server/lessons/service.ts's unpublish-warning (not a hard
// block - see docs/ARCHITECTURE.md D23): how many learners are mid-lesson
// (not yet completed) right now, so staff can see the actual blast radius
// before unpublishing.
export async function countInProgressLearners(lessonId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(lessonProgress)
    .where(and(eq(lessonProgress.lessonId, lessonId), eq(lessonProgress.status, "in_progress")));
  return row?.n ?? 0;
}

// Admin-only (used by lessons/service.ts's deleteLesson, see that file's
// comment). Unlike countInProgressLearners above, this counts EVERY status
// (in_progress AND completed) - deleteLesson needs to know whether any
// learner has ever touched this lesson at all, not just who's mid-lesson
// right now, since lesson_progress.lessonId's FK (onDelete: "restrict",
// src/db/schema/lesson_progress.ts) would otherwise surface as a raw
// Postgres error rather than a plain-English block.
export async function countAnyLearnerProgressForLesson(lessonId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(lessonProgress)
    .where(eq(lessonProgress.lessonId, lessonId));
  return row?.n ?? 0;
}

// Same as countInProgressLearners, but for every lesson in a world in one
// grouped query - used by src/server/lessons/service.ts's
// getLessonEditorData so rendering the admin lesson list doesn't issue one
// COUNT round-trip per lesson. Lessons with zero in-progress learners are
// simply absent from the returned map (not zero-valued rows) - callers
// default a missing key to 0.
export async function countInProgressLearnersByLessonIds(
  lessonIds: string[],
): Promise<Map<string, number>> {
  if (lessonIds.length === 0) return new Map();
  const rows = await db
    .select({ lessonId: lessonProgress.lessonId, n: count() })
    .from(lessonProgress)
    .where(and(inArray(lessonProgress.lessonId, lessonIds), eq(lessonProgress.status, "in_progress")))
    .groupBy(lessonProgress.lessonId);
  return new Map(rows.map((r) => [r.lessonId, r.n]));
}

// PR-06 (Profile Overview - lessons completed/total): lesson_progress
// covers every lesson kind by this point (video/quiz/boss_quiz/role_play via
// quiz-attempts, story/doubt_zone via completeUngradedLessonProgressIfEligible,
// D23/D29) - one COUNT, no per-kind branching needed.
export async function countCompletedLessonsForUser(userId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(lessonProgress)
    .where(and(eq(lessonProgress.userId, userId), eq(lessonProgress.status, "completed")));
  return row?.n ?? 0;
}

// home-popups "chapters_cleared" metric: a chapter (worldId, chapter) is
// cleared once every PUBLISHED lesson in it is completed - two CTEs (total
// published steps per chapter, this user's completed steps per chapter),
// joined so only a chapter where completed >= total counts. A draft lesson
// added to an already-partly-cleared chapter never retroactively un-clears
// it for a user who'd already finished every lesson that existed at the
// time - it simply isn't counted in `total` until it's published.
export async function countClearedChaptersForUser(userId: string): Promise<number> {
  const chapterTotals = db.$with("chapter_totals").as(
    db
      .select({
        worldId: lessons.worldId,
        chapter: lessons.chapter,
        total: count().as("total"),
      })
      .from(lessons)
      .where(eq(lessons.status, "published"))
      .groupBy(lessons.worldId, lessons.chapter),
  );
  const chapterCompleted = db.$with("chapter_completed").as(
    db
      .select({
        worldId: lessons.worldId,
        chapter: lessons.chapter,
        completed: count().as("completed"),
      })
      .from(lessonProgress)
      .innerJoin(lessons, eq(lessons.id, lessonProgress.lessonId))
      .where(
        and(
          eq(lessonProgress.userId, userId),
          eq(lessonProgress.status, "completed"),
          eq(lessons.status, "published"),
        ),
      )
      .groupBy(lessons.worldId, lessons.chapter),
  );

  const rows = await db
    .with(chapterTotals, chapterCompleted)
    .select({ worldId: chapterTotals.worldId })
    .from(chapterTotals)
    .innerJoin(
      chapterCompleted,
      and(eq(chapterCompleted.worldId, chapterTotals.worldId), eq(chapterCompleted.chapter, chapterTotals.chapter)),
    )
    .where(gte(chapterCompleted.completed, chapterTotals.total));

  return rows.length;
}

// PR-08 (Profile Overview - 7-day activity dot calendar): raw completion
// timestamps since `since`, bucketed into IST calendar dates by the caller
// (src/lib/ist-date.ts's istDateString) rather than in SQL - same "compute
// IST in application code" convention docs/ARCHITECTURE.md D30 already
// established for streaks. A coarser signal than PRODUCT_SPEC §6's
// per-question "completed lesson step" wording (this is whole-lesson
// completion), acceptable here since PR-08 only needs "did something today"
// - revisit if the weekly report card's Consistency sub-metric (Checkpoint 6)
// needs finer granularity.
// WH-06 ("Resume" banner, src/server/lessons/service.ts getCurrentLesson):
// one grouped query for every lesson in a world, instead of a round trip
// per lesson - same "no per-row query" reasoning as
// countInProgressLearnersByLessonIds above. A lesson with no row at all
// (never started) is simply absent from the map, same "missing key = not
// started" convention every other map-returning query here already uses.
export async function getLessonProgressStatusesForUser(
  userId: string,
  lessonIds: string[],
): Promise<Map<string, (typeof lessonProgressStatusEnum.enumValues)[number]>> {
  if (lessonIds.length === 0) return new Map();
  const rows = await db
    .select({ lessonId: lessonProgress.lessonId, status: lessonProgress.status })
    .from(lessonProgress)
    .where(and(eq(lessonProgress.userId, userId), inArray(lessonProgress.lessonId, lessonIds)));
  return new Map(rows.map((r) => [r.lessonId, r.status]));
}

// WH-07 (World Home - per-world progress %): this user's completed-lesson
// count per world, in one grouped query joining lessons for worldId - same
// "no per-world round trip" reasoning as countInProgressLearnersByLessonIds
// above. Joins against lessons.status = "published" too, so a lesson that
// was completed and later unpublished doesn't keep inflating a world's
// progress bar forever. A world with zero completed lessons is simply
// absent from the map - callers default a missing key to 0.
export async function countCompletedLessonsByWorldIdForUser(userId: string): Promise<Map<string, number>> {
  const rows = await db
    .select({ worldId: lessons.worldId, n: count() })
    .from(lessonProgress)
    .innerJoin(lessons, eq(lessons.id, lessonProgress.lessonId))
    .where(
      and(
        eq(lessonProgress.userId, userId),
        eq(lessonProgress.status, "completed"),
        eq(lessons.status, "published"),
      ),
    )
    .groupBy(lessons.worldId);
  return new Map(rows.map((r) => [r.worldId, r.n]));
}

export async function listLessonCompletionTimestampsForUser(userId: string, since: Date): Promise<Date[]> {
  const rows = await db
    .select({ completedAt: lessonProgress.completedAt })
    .from(lessonProgress)
    .where(
      and(
        eq(lessonProgress.userId, userId),
        eq(lessonProgress.status, "completed"),
        gte(lessonProgress.completedAt, since),
      ),
    );
  return rows.map((r) => r.completedAt).filter((d): d is Date => d !== null);
}
