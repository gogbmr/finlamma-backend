import { and, asc, count, desc, eq, gte, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { lessons, questionAnswers, quizAttempts } from "@/db/schema";

export async function countAttemptsForUserLesson(userId: string, lessonId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(quizAttempts)
    .where(and(eq(quizAttempts.userId, userId), eq(quizAttempts.lessonId, lessonId)));
  return row?.n ?? 0;
}

// The attempt serveStep resumes into, if the learner already has one going
// for this lesson (e.g. the app was closed mid-lesson and reopened) -
// "most recent" rather than "the only one" defensively, though only one
// in_progress attempt per (user, lesson) should ever exist in practice
// (serveStep only creates a new one when none is in_progress).
export async function getLatestInProgressAttempt(userId: string, lessonId: string) {
  const [row] = await db
    .select()
    .from(quizAttempts)
    .where(
      and(
        eq(quizAttempts.userId, userId),
        eq(quizAttempts.lessonId, lessonId),
        eq(quizAttempts.status, "in_progress"),
      ),
    )
    .orderBy(desc(quizAttempts.startedAt))
    .limit(1);
  return row ?? null;
}

export async function getAttemptById(id: string) {
  const [row] = await db.select().from(quizAttempts).where(eq(quizAttempts.id, id)).limit(1);
  return row ?? null;
}

export async function insertAttempt(input: {
  userId: string;
  lessonId: string;
  attemptNumber: number;
  isFirstPass: boolean;
}) {
  const [row] = await db.insert(quizAttempts).values(input).returning();
  return row;
}

// Only completes an attempt that's currently in_progress - returns null
// (not an error) otherwise, so a duplicate "last step answered" call (e.g.
// a network retry) can't double-log a completion. `accuracyPct` (0-100) is
// what a Boss Quiz's pass/fail is judged against - see
// getWorldIdsWithPassedBossQuiz below and D24, docs/ARCHITECTURE.md.
export async function completeAttempt(attemptId: string, totalXpPreview: number, accuracyPct: number) {
  const [row] = await db
    .update(quizAttempts)
    .set({ status: "completed", completedAt: new Date(), totalXpPreview, accuracyPct })
    .where(and(eq(quizAttempts.id, attemptId), eq(quizAttempts.status, "in_progress")))
    .returning();
  return row ?? null;
}

export async function getQuestionAnswer(attemptId: string, stepIndex: number) {
  const [row] = await db
    .select()
    .from(questionAnswers)
    .where(and(eq(questionAnswers.attemptId, attemptId), eq(questionAnswers.stepIndex, stepIndex)))
    .limit(1);
  return row ?? null;
}

// Used to look up the immediately-preceding step's combo count - combo is
// threaded step-to-step rather than recomputed from full history each time.
export async function getPreviousQuestionAnswer(attemptId: string, stepIndex: number) {
  return getQuestionAnswer(attemptId, stepIndex - 1);
}

// feat/lesson-meta-and-pass-flag: serveStep's "not the current step" 409
// uses this to report currentStepIndex (the step the learner should
// actually be served next) - steps are only ever created in order, each one
// requiring the immediately preceding step to already be answered (see
// serveStep's own comment on that invariant), so "how many steps have been
// answered so far" is exactly "the next step index, 0-based" for this
// attempt.
export async function countAnsweredStepsForAttempt(attemptId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(questionAnswers)
    .where(and(eq(questionAnswers.attemptId, attemptId), isNotNull(questionAnswers.answeredAt)));
  return row?.n ?? 0;
}

export async function insertServedQuestionAnswer(input: {
  attemptId: string;
  questionId: string;
  stepIndex: number;
  servedAt: Date;
  timerSeconds: number;
  servedRevision: number;
}) {
  const [row] = await db.insert(questionAnswers).values(input).returning();
  return row;
}

// Only grades a step that hasn't been answered yet - returns null if
// `answeredAt` is already set, which is what makes a resubmit-with-the-
// same-attempt-id-and-step a true no-op at the DB level, not just an
// application-layer convention (see src/server/quiz-attempts/service.ts's
// submitAnswer, which checks `answeredAt` before ever calling this, but
// this guard is what makes a genuine race between two submits for the same
// step land exactly once).
export async function gradeQuestionAnswer(input: {
  attemptId: string;
  stepIndex: number;
  submittedAnswer: unknown;
  isCorrect: boolean;
  timedOut: boolean;
  speedBonusAwarded: boolean;
  feverActive: boolean;
  xpAwardedPreview: number;
  comboAfter: number;
  answeredAt: Date;
}) {
  const { attemptId, stepIndex, ...rest } = input;
  const [row] = await db
    .update(questionAnswers)
    .set(rest)
    .where(
      and(
        eq(questionAnswers.attemptId, attemptId),
        eq(questionAnswers.stepIndex, stepIndex),
        isNull(questionAnswers.answeredAt),
      ),
    )
    .returning();
  return row ?? null;
}

// Used to sum xpAwardedPreview into quizAttempts.totalXpPreview once the
// last step is answered.
export async function listQuestionAnswersForAttempt(attemptId: string) {
  return db
    .select()
    .from(questionAnswers)
    .where(eq(questionAnswers.attemptId, attemptId))
    .orderBy(asc(questionAnswers.stepIndex));
}

// D24 (docs/ARCHITECTURE.md): every worldId where this user has at least
// one COMPLETED attempt at that world's boss_quiz lesson with
// accuracyPct >= passMarkPct - used by src/server/worlds/service.ts's
// sequential world-unlock check. A learner can retry a failed Boss Quiz
// freely (a fresh quiz_attempts row); this only requires ANY attempt to
// have passed, not the most recent or the first one.
export async function getWorldIdsWithPassedBossQuiz(
  userId: string,
  passMarkPct: number,
): Promise<Set<string>> {
  const rows = await db
    .select({ worldId: lessons.worldId })
    .from(quizAttempts)
    .innerJoin(lessons, eq(lessons.id, quizAttempts.lessonId))
    .where(
      and(
        eq(quizAttempts.userId, userId),
        eq(quizAttempts.status, "completed"),
        eq(lessons.kind, "boss_quiz"),
        gte(quizAttempts.accuracyPct, passMarkPct),
      ),
    );
  return new Set(rows.map((r) => r.worldId));
}

// PR-07 (Profile Overview - quiz accuracy %): every graded, answered step
// across every lesson the user has ever attempted (video pop-quizzes,
// practice quiz, boss quiz, role play alike) - counts, not attempt-level
// accuracyPct averages, so a lesson retried several times weighs by actual
// questions answered rather than once per attempt.
export async function getQuizAccuracyTotalsForUser(
  userId: string,
): Promise<{ correct: number; total: number }> {
  const [row] = await db
    .select({
      total: count(),
      correct: sql<number>`count(*) filter (where ${questionAnswers.isCorrect})`,
    })
    .from(questionAnswers)
    .innerJoin(quizAttempts, eq(quizAttempts.id, questionAnswers.attemptId))
    .where(and(eq(quizAttempts.userId, userId), isNotNull(questionAnswers.answeredAt)));
  return { correct: Number(row?.correct ?? 0), total: Number(row?.total ?? 0) };
}

// badge-conditions: windowed form of getQuizAccuracyTotalsForUser, scoped
// to answers given at or after `since` - the quiz_accuracy_pct metric's
// day/week/month/last_n_days windows.
export async function getQuizAccuracyTotalsForUserSince(
  userId: string,
  since: Date,
): Promise<{ correct: number; total: number }> {
  const [row] = await db
    .select({
      total: count(),
      correct: sql<number>`count(*) filter (where ${questionAnswers.isCorrect})`,
    })
    .from(questionAnswers)
    .innerJoin(quizAttempts, eq(quizAttempts.id, questionAnswers.attemptId))
    .where(
      and(
        eq(quizAttempts.userId, userId),
        isNotNull(questionAnswers.answeredAt),
        gte(questionAnswers.answeredAt, since),
      ),
    );
  return { correct: Number(row?.correct ?? 0), total: Number(row?.total ?? 0) };
}

// badge-conditions: the quizzes_taken metric - every COMPLETED quiz_attempts
// row for this user, optionally windowed by completedAt. Uses
// quiz_attempts_user_status_completed_idx.
export async function countCompletedQuizAttemptsForUser(userId: string, since?: Date): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(quizAttempts)
    .where(
      and(
        eq(quizAttempts.userId, userId),
        eq(quizAttempts.status, "completed"),
        since ? gte(quizAttempts.completedAt, since) : undefined,
      ),
    );
  return row?.n ?? 0;
}

// home-popups "perfect_quizzes" metric: a 100%-accuracy completed attempt.
export async function countPerfectQuizAttemptsForUser(userId: string, since?: Date): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(quizAttempts)
    .where(
      and(
        eq(quizAttempts.userId, userId),
        eq(quizAttempts.status, "completed"),
        eq(quizAttempts.accuracyPct, 100),
        since ? gte(quizAttempts.completedAt, since) : undefined,
      ),
    );
  return row?.n ?? 0;
}

// badge-conditions: the worlds_cleared metric's windowed form - one row per
// world, timestamped at the EARLIEST completed boss-quiz attempt that
// passed (accuracyPct >= passMarkPct), filtered to worlds first cleared at
// or after `since`. Mirrors getWorldIdsWithPassedBossQuiz's "any attempt
// passing is enough" rule, just also reporting when the first qualifying
// one happened.
export async function getWorldClearTimestampsForUser(
  userId: string,
  passMarkPct: number,
  since?: Date,
): Promise<Date[]> {
  const rows = await db
    .select({
      worldId: lessons.worldId,
      firstClearedAt: sql<Date>`min(${quizAttempts.completedAt})`,
    })
    .from(quizAttempts)
    .innerJoin(lessons, eq(lessons.id, quizAttempts.lessonId))
    .where(
      and(
        eq(quizAttempts.userId, userId),
        eq(quizAttempts.status, "completed"),
        eq(lessons.kind, "boss_quiz"),
        gte(quizAttempts.accuracyPct, passMarkPct),
      ),
    )
    .groupBy(lessons.worldId);
  return rows
    .map((r) => new Date(r.firstClearedAt))
    .filter((d) => !since || d >= since);
}
