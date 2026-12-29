import { and, count, desc, eq, gte, inArray, isNull, lt, lte, sql } from "drizzle-orm";
import { db } from "@/db/client";
import {
  newsEditions,
  newsStories,
  pulseCheckAnswers,
  pulseCheckAttempts,
  questionRevisions,
  questions,
  users,
  vmoneyLedger,
} from "@/db/schema";
import { istDateStartUtc } from "@/lib/ist-date";
import { insertVmoneyLedgerEntryIfNew, type DbOrTx } from "@/server/economy/repo";

// Phase 1 (news-real-source), Checkpoint 3: every published question from
// TODAY's newsDay only - replaces the old random-pool-of-all-time-
// published-questions selection (listEligibleQuestionsForEdition), which
// never filtered by day at all and could keep mixing in long-dead stories
// forever as the catalog grew. An inner join so a question whose source
// story was later hidden (or is still draft) is automatically excluded.
// `format`-filtered to the admin's enabledFormats set (NW-41).
//
// fix-pulse-check-fill: returns EVERY eligible question, not deduped to
// one per category - buildTodaysEdition's own selectEditionQuestionIds
// (edition-fill.ts) does the one-per-category-then-fill selection now,
// so it needs every candidate, not just one survivor per category.
// Still ordered by a database-level random() - that's what makes the
// first pick per category arbitrary rather than "first inserted",
// exactly as it was before this fix; publishedAt is returned alongside
// so the fill step can pick each category's newest leftovers first.
export async function listTodaysEligibleQuestions(enabledFormats: string[], todayIst: string) {
  return db
    .select({ id: questions.id, category: newsStories.category, publishedAt: newsStories.publishedAt })
    .from(questions)
    .innerJoin(newsStories, eq(newsStories.id, questions.sourceStoryId))
    .where(
      and(
        eq(questions.status, "published"),
        eq(newsStories.status, "published"),
        eq(newsStories.newsDay, todayIst),
        inArray(questions.format, enabledFormats as (typeof questions.format.enumValues)[number][]),
      ),
    )
    .orderBy(sql`random()`);
}

export async function getEditionByDate(dateIst: string) {
  const [row] = await db.select().from(newsEditions).where(eq(newsEditions.date, dateIst)).limit(1);
  return row ?? null;
}

export async function getEditionById(id: string) {
  const [row] = await db.select().from(newsEditions).where(eq(newsEditions.id, id)).limit(1);
  return row ?? null;
}

// Read-only "what's current right now" resolution (Checkpoint 3): the
// latest edition dated at or before today - NOT necessarily today's exact
// date. This is the fallback the day-handling spec asks for ("if today's
// job hasn't produced anything yet or failed, keep serving the latest
// successful day") - unlike the retired ensureTodaysEdition, this never
// writes anything; only the daily Inngest job (news-daily-edition.ts)
// creates edition rows now.
export async function getLatestEditionAtOrBefore(dateIst: string) {
  const [row] = await db
    .select()
    .from(newsEditions)
    .where(lte(newsEditions.date, dateIst))
    .orderBy(desc(newsEditions.date))
    .limit(1);
  return row ?? null;
}

// Idempotent on `date` (news_editions.date is UNIQUE) - if two requests
// race to build today's edition, the second's insert simply conflicts and
// the caller re-reads the winner via getEditionByDate. This is what makes
// "one edition per IST day" a database guarantee, not an application-level
// check (same reasoning D26/D30 already give for every other idempotent
// write in this codebase). Today, only the daily job calls this.
export async function insertEditionIfNew(dateIst: string, questionIds: string[]) {
  const [row] = await db
    .insert(newsEditions)
    .values({ date: dateIst, questionIds, published: true })
    .onConflictDoNothing({ target: newsEditions.date })
    .returning();
  return row ?? null;
}

// 7-day purge (Checkpoint 3). Safe only because pulseCheckAttempts.editionId
// is nullable with ON DELETE SET NULL (Phase 1, Checkpoint 1) - deleting an
// edition this old never destroys an attempt or its result history, it just
// nulls a backlink nothing reads for a completed attempt (see
// src/db/schema/pulse_check.ts's comment on that column). Never touches
// pulse_check_attempts, pulse_check_answers or vmoney_ledger directly.
export async function purgeOldNewsEditions(cutoffIst: string): Promise<number> {
  const deleted = await db.delete(newsEditions).where(lt(newsEditions.date, cutoffIst)).returning({ id: newsEditions.id });
  return deleted.length;
}

export async function getInProgressAttempt(userId: string, editionId: string) {
  const [row] = await db
    .select()
    .from(pulseCheckAttempts)
    .where(
      and(
        eq(pulseCheckAttempts.userId, userId),
        eq(pulseCheckAttempts.editionId, editionId),
        eq(pulseCheckAttempts.status, "in_progress"),
      ),
    )
    .orderBy(desc(pulseCheckAttempts.startedAt))
    .limit(1);
  return row ?? null;
}

// D51 amendment (chat history, 2026-12-01): filtered to isPractice=false -
// this must find specifically the user's FIRST (earning) completed
// attempt, never a completed practice one, since startAttempt uses its
// result to decide whether the NEXT attempt it creates is itself practice.
// There is at most one non-practice completed attempt per (user, edition)
// by construction (practice attempts only ever get created once this
// query already returns non-null), so no ordering/tiebreak is needed.
export async function getCompletedAttemptForEdition(userId: string, editionId: string) {
  const [row] = await db
    .select()
    .from(pulseCheckAttempts)
    .where(
      and(
        eq(pulseCheckAttempts.userId, userId),
        eq(pulseCheckAttempts.editionId, editionId),
        eq(pulseCheckAttempts.status, "completed"),
        eq(pulseCheckAttempts.isPractice, false),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function getAttemptById(id: string) {
  const [row] = await db.select().from(pulseCheckAttempts).where(eq(pulseCheckAttempts.id, id)).limit(1);
  return row ?? null;
}

// No DB-level uniqueness stops two non-practice attempts from being
// created for the same (userId, editionId) - pulse_check_attempts_user_
// edition_idx (pulse_check.ts) is a plain index, not unique; this is a
// check-then-act race (startAttempt checks getInProgressAttempt/
// getCompletedAttemptForEdition, then calls this) a double-tap or two
// devices racing could both pass. Deliberately left as an application-
// level check, not a DB constraint - the real backstop is
// vmoney_ledger's (userId, sourceType, sourceId=editionId) unique index
// (economy.ts), which caps actual crediting to at most one successful
// insert per edition regardless of how many non-practice attempts exist
// for it. See finishAttemptTx's concurrency test in repo.test.ts for the
// proof.
export async function insertAttempt(
  userId: string,
  editionId: string,
  opts: { isPractice: boolean; practiceQuestionIds: string[] | null } = { isPractice: false, practiceQuestionIds: null },
) {
  const [row] = await db
    .insert(pulseCheckAttempts)
    .values({ userId, editionId, isPractice: opts.isPractice, practiceQuestionIds: opts.practiceQuestionIds })
    .returning();
  return row;
}

// D51 amendment: the practice-mode counterpart to finishAttemptTx -
// structurally never credits anything (no lock, no cap-sum read, no
// insertVmoneyLedgerEntryIfNew call at all) rather than relying on a
// computed amount happening to be zero. Same atomic "WHERE status =
// in_progress" idempotency guard as finishAttemptTx, so a duplicate/
// racing finish call for the same practice attempt still matches
// nothing and does nothing on its second run.
export async function markPracticeAttemptCompleted(attemptId: string, accuracyPct: number, bestCombo: number) {
  const [row] = await db
    .update(pulseCheckAttempts)
    .set({
      status: "completed",
      completedAt: new Date(),
      accuracyPct,
      bestCombo,
      allCorrectBonusAwarded: false,
      rawVmEarnedPaise: 0,
      totalVmAwardedPaise: 0,
      dailyCapReached: false,
    })
    .where(and(eq(pulseCheckAttempts.id, attemptId), eq(pulseCheckAttempts.status, "in_progress")))
    .returning();
  return row ?? null;
}

export async function getAnswerByStep(attemptId: string, stepIndex: number) {
  const [row] = await db
    .select()
    .from(pulseCheckAnswers)
    .where(and(eq(pulseCheckAnswers.attemptId, attemptId), eq(pulseCheckAnswers.stepIndex, stepIndex)))
    .limit(1);
  return row ?? null;
}

export async function listAnswersForAttempt(attemptId: string) {
  return db
    .select()
    .from(pulseCheckAnswers)
    .where(eq(pulseCheckAnswers.attemptId, attemptId))
    .orderBy(pulseCheckAnswers.stepIndex);
}

// Idempotent re-serve: onConflictDoNothing on (attemptId, stepIndex), then
// a re-read, so a duplicate serve call for the same step returns the
// ORIGINAL servedAt rather than resetting the clock - same anti-cheat
// reasoning as D21's serveStep.
export async function insertServedAnswerIfNew(input: {
  attemptId: string;
  questionId: string;
  stepIndex: number;
  timerSeconds: number;
  servedRevision: number;
}) {
  await db
    .insert(pulseCheckAnswers)
    .values({ ...input, servedAt: new Date() })
    .onConflictDoNothing({ target: [pulseCheckAnswers.attemptId, pulseCheckAnswers.stepIndex] });
  return getAnswerByStep(input.attemptId, input.stepIndex);
}

// pulse-check-per-answer-rewards: the MONEY RULE CHANGE itself - a correct
// answer in a non-practice attempt now credits 20 VM the moment it's
// graded, not when the quiz finishes. Still the same atomic UPDATE ...
// WHERE answeredAt IS NULL as the old gradeAnswerRowIfUnanswered (a
// duplicate/racing grade attempt for an already-answered step matches
// nothing and the caller re-reads the original result, never re-scoring -
// D21's idempotent-grading shape, unchanged) - the only thing added is that
// when the grade is a creditable correct answer, the UPDATE and the ledger
// credit happen inside one transaction together, under a lock on the
// user's row:
//
// - sourceType "pulse_check_question", sourceId = questionId (NOT the
//   answer row's own id, and NOT combined with editionId) - a question
//   belongs to at most one edition, ever (its newsDay is fixed at creation
//   and buildTodaysEdition runs at most once per IST date, never
//   reselecting a question into a second edition), so questionId alone is
//   already unique per (user, edition, question). This reuses
//   vmoney_ledger's existing (userId, sourceType, sourceId) unique index
//   (economy.ts) with NO schema change and NO new enum value (sourceType
//   is a plain text column, not a Postgres enum) - the exact same
//   insertVmoneyLedgerEntryIfNew idempotency mechanism every other VM
//   credit in this codebase already relies on. A resubmit, a retry, or the
//   same answer graded from two devices all attempt the same insert and
//   the second one simply conflicts and credits nothing.
// - The lock + fresh cap read happen in the same place finishAttemptTx
//   used to do them (see sumPulseCheckVmCreditedTodayTx's comment) - two
//   concurrent submits for this user (even across different questions/
//   attempts) now serialize through this lock, so the daily cap can never
//   be exceeded by a race between them.
// - Binary credit, never partial: if the full theoretical amount doesn't
//   fit what's left of today's cap, this answer credits 0 - the same
//   "flat reward or nothing" rule D51 already applies, just checked per
//   answer now instead of once at finish.
// - practice attempts (and any answer that isn't a creditable correct
//   answer - wrong, timed out, or the theoretical amount is already 0)
//   skip the transaction, lock and cap read entirely and just grade - the
//   same structural "practice never touches the ledger" guard D51 already
//   uses for markPracticeAttemptCompleted, not a computed zero.
export async function gradeAnswerAndCreditTx(input: {
  attemptId: string;
  stepIndex: number;
  userId: string;
  questionId: string;
  isPractice: boolean;
  dailyCapPaise: number;
  at: Date;
  result: {
    submittedAnswer: unknown;
    isCorrect: boolean;
    timedOut: boolean;
    speedBonusAwarded: boolean;
    comboAfter: number;
    theoreticalVmPaise: number;
  };
}) {
  const baseSet = {
    submittedAnswer: input.result.submittedAnswer,
    isCorrect: input.result.isCorrect,
    timedOut: input.result.timedOut,
    speedBonusAwarded: input.result.speedBonusAwarded,
    comboAfter: input.result.comboAfter,
    answeredAt: new Date(),
  };

  async function gradeRow(txDb: DbOrTx, vmAwardedPaise: number) {
    const [row] = await txDb
      .update(pulseCheckAnswers)
      .set({ ...baseSet, vmAwardedPaise })
      .where(
        and(
          eq(pulseCheckAnswers.attemptId, input.attemptId),
          eq(pulseCheckAnswers.stepIndex, input.stepIndex),
          sql`${pulseCheckAnswers.answeredAt} IS NULL`,
        ),
      )
      .returning();
    return row ?? null;
  }

  const wantsCredit = !input.isPractice && input.result.isCorrect && input.result.theoreticalVmPaise > 0;
  if (!wantsCredit) {
    return gradeRow(db, 0);
  }

  return db.transaction(async (tx) => {
    await tx.execute(sql`select id from ${users} where id = ${input.userId} for update`);

    const alreadyCreditedTodayPaise = await sumPulseCheckVmCreditedTodayTx(tx, input.userId, input.at);
    const remainingCapPaise = Math.max(0, input.dailyCapPaise - alreadyCreditedTodayPaise);
    const creditPaise = remainingCapPaise >= input.result.theoreticalVmPaise ? input.result.theoreticalVmPaise : 0;

    const row = await gradeRow(tx, creditPaise);
    if (row && creditPaise > 0) {
      await insertVmoneyLedgerEntryIfNew(tx, {
        userId: input.userId,
        sourceType: "pulse_check_question",
        sourceId: input.questionId,
        ruleId: null,
        reason: "Pulse Check correct answer",
        amountPaise: creditPaise,
        multiplierApplied: 1,
      });
    }
    return row;
  });
}

export async function markAttemptCompleted(
  attemptId: string,
  result: {
    accuracyPct: number;
    bestCombo: number;
    allCorrectBonusAwarded: boolean;
    rawVmEarnedPaise: number;
    totalVmAwardedPaise: number;
    dailyCapReached: boolean;
  },
) {
  const [row] = await db
    .update(pulseCheckAttempts)
    .set({ ...result, status: "completed", completedAt: new Date() })
    .where(and(eq(pulseCheckAttempts.id, attemptId), eq(pulseCheckAttempts.status, "in_progress")))
    .returning();
  return row ?? null;
}

// How much Pulse Check VM this user has already been credited today (IST),
// for D51's daily cap. Sums vmoney_ledger directly (never a stored running
// total, same "always derived live" reasoning as every other balance in
// this codebase) - scoped to sourceType so it only ever counts Pulse Check
// credits, never lesson/reward/other VM.
export async function sumPulseCheckVmCreditedToday(userId: string, at: Date): Promise<number> {
  return sumPulseCheckVmCreditedTodayTx(db, userId, at);
}

// Same query as above, but runs against a caller-supplied transaction
// handle - gradeAnswerAndCreditTx and finishNonPracticeAttemptTx below read
// this AFTER locking the user's row, same "lock, then read, then write, all
// in one transaction" shape as src/server/rewards/repo.ts's claimRewardTx
// (see its comment for why the lock has to come first). Duplicated rather
// than sharing one function with a default `db` param, mirroring
// src/server/economy/repo.ts's sumVmoneyBalance/sumVmoneyBalanceTx split.
//
// pulse-check-per-answer-rewards: scoped to BOTH sourceTypes -
// "pulse_check_attempt" (the old lump-sum-at-finish rows, left untouched so
// history keeps working) and "pulse_check_question" (the new per-answer
// rows). A user's daily cap has to count whichever kind of row is actually
// on their ledger, old or new, or a learner with old rows from before this
// change could double up to the cap today.
async function sumPulseCheckVmCreditedTodayTx(txDb: DbOrTx, userId: string, at: Date): Promise<number> {
  const [row] = await txDb
    .select({ total: sql<string | number>`coalesce(sum(${vmoneyLedger.amountPaise}), 0)` })
    .from(vmoneyLedger)
    .where(
      and(
        eq(vmoneyLedger.userId, userId),
        inArray(vmoneyLedger.sourceType, ["pulse_check_attempt", "pulse_check_question"]),
        gte(vmoneyLedger.createdAt, istDateStartUtc(at)),
      ),
    );
  return Number(row?.total ?? 0);
}

// pulse-check-per-answer-rewards: replaces the old lump-sum-at-finish
// finishAttemptTx. VM is credited per CORRECT ANSWER now, at submit time
// (gradeAnswerAndCreditTx above) - finish no longer computes or credits
// anything NEW for an answer that was already credited there. This
// function's only remaining money-related job is a SAFETY NET: for any
// correct, non-practice answer whose stored vmAwardedPaise is nonzero but
// has no matching pulse_check_question ledger row yet - an attempt that
// straddled this change's deploy (graded under the OLD code, which stored
// the theoretical amount on the answer row but never credited it until
// finish), or any other rare failed per-answer credit - this credits it
// now, under the same lock + fresh cap read pattern gradeAnswerAndCreditTx
// uses. For a normal, fully-new-code attempt every answer already has its
// matching ledger row, so each iteration below just discovers "already
// credited" (insertVmoneyLedgerEntryIfNew's onConflictDoNothing is a
// no-op) and changes nothing - this function is idempotent to re-run, and
// finishAttempt's own "WHERE status = in_progress" guard means it only
// ever actually runs once per attempt in practice anyway.
//
// If a correct answer's credit no longer fits what's left of today's cap
// by the time finish runs (e.g. the cap filled up elsewhere between submit
// and finish, or a pre-deploy answer lands after the user already spent
// today's cap some other way), that answer's stored vmAwardedPaise is
// corrected to 0 so a later read (getResult) never shows an amount that
// was never actually credited. dailyCapReached is then derived from
// whether any correct answer ended up at 0 - the same signal
// gradeAnswerAndCreditTx already uses, just re-derived here per the three
// approved design changes (point 3: computed over non-practice answers
// only - practice correct answers always carry 0 VM already, by
// construction, so they never trip this).
export async function finishNonPracticeAttemptTx(input: {
  userId: string;
  attemptId: string;
  at: Date;
  dailyCapPaise: number;
  accuracyPct: number;
  bestCombo: number;
  answers: { id: string; questionId: string; isCorrect: boolean | null; vmAwardedPaise: number | null }[];
}) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select id from ${users} where id = ${input.userId} for update`);

    const finalAmountsPaise = new Map<string, number>();
    for (const answer of input.answers) {
      const claimedPaise = answer.isCorrect ? answer.vmAwardedPaise ?? 0 : 0;
      if (claimedPaise <= 0) {
        finalAmountsPaise.set(answer.id, 0);
        continue;
      }

      const alreadyCreditedTodayPaise = await sumPulseCheckVmCreditedTodayTx(tx, input.userId, input.at);
      const remainingCapPaise = Math.max(0, input.dailyCapPaise - alreadyCreditedTodayPaise);
      if (remainingCapPaise < claimedPaise) {
        await tx.update(pulseCheckAnswers).set({ vmAwardedPaise: 0 }).where(eq(pulseCheckAnswers.id, answer.id));
        finalAmountsPaise.set(answer.id, 0);
        continue;
      }

      await insertVmoneyLedgerEntryIfNew(tx, {
        userId: input.userId,
        sourceType: "pulse_check_question",
        sourceId: answer.questionId,
        ruleId: null,
        reason: "Pulse Check correct answer",
        amountPaise: claimedPaise,
        multiplierApplied: 1,
      });
      finalAmountsPaise.set(answer.id, claimedPaise);
    }

    const rawVmEarnedPaise = [...finalAmountsPaise.values()].reduce((sum, paise) => sum + paise, 0);
    const totalVmAwardedPaise = rawVmEarnedPaise; // no separate clamp anymore - every amount here is already real
    const dailyCapReached = input.answers.some((a) => a.isCorrect && (finalAmountsPaise.get(a.id) ?? 0) === 0 && (a.vmAwardedPaise ?? 0) > 0);

    // Same atomic "WHERE status = in_progress" guard the old
    // finishAttemptTx used - a duplicate/racing finish for the exact same
    // attempt still matches nothing and credits nothing on its second run.
    const [completed] = await tx
      .update(pulseCheckAttempts)
      .set({
        accuracyPct: input.accuracyPct,
        bestCombo: input.bestCombo,
        allCorrectBonusAwarded: false, // D51: no bonuses exist
        rawVmEarnedPaise,
        totalVmAwardedPaise,
        dailyCapReached,
        status: "completed",
        completedAt: new Date(),
      })
      .where(and(eq(pulseCheckAttempts.id, input.attemptId), eq(pulseCheckAttempts.status, "in_progress")))
      .returning();

    return { completed: completed ?? null, totalVmAwardedPaise, dailyCapReached };
  });
}

// Question content + its answer key at the exact revision served -
// mirrors src/server/quiz-attempts/repo.ts's getQuestionRevision usage,
// same D22 reasoning (grade against the snapshot, never the live row, so a
// hotfix landing mid-attempt can't change what an in-flight answer is
// graded against).
export async function getQuestionForServing(questionId: string) {
  const [row] = await db.select().from(questions).where(eq(questions.id, questionId)).limit(1);
  return row ?? null;
}

export async function getQuestionRevisionForGrading(questionId: string, revision: number) {
  const [row] = await db
    .select()
    .from(questionRevisions)
    .where(and(eq(questionRevisions.questionId, questionId), eq(questionRevisions.revision, revision)))
    .limit(1);
  return row ?? null;
}

// Story headline for NW-13's "shows its source headline" requirement - a
// snapshot read at serve time (a story hidden after this question was
// already served doesn't retroactively change what the learner sees mid-
// attempt), never a live dependency the result view needs later.
export async function getStoryHeadline(storyId: string) {
  const [row] = await db.select({ content: newsStories.content }).from(newsStories).where(eq(newsStories.id, storyId)).limit(1);
  return row?.content.headline ?? null;
}

// NW-43's 7-day engagement chart: distinct completed-attempt user count per
// IST day, for the caller to divide by the active user count. One grouped
// query (never one per day) - `date_trunc('day', completed_at AT TIME ZONE
// 'Asia/Kolkata')` buckets in IST directly in SQL, matching this codebase's
// fixed-offset IST convention (D30 - India has no DST, so this is a
// permanent, cheap conversion, not a timezone-database lookup).
export async function getDailyCompletedAttemptCounts(sinceUtc: Date) {
  const rows = await db
    .select({
      istDate: sql<string>`to_char(${pulseCheckAttempts.completedAt} AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD')`,
      distinctUsers: sql<string | number>`count(distinct ${pulseCheckAttempts.userId})`,
    })
    .from(pulseCheckAttempts)
    .where(and(eq(pulseCheckAttempts.status, "completed"), gte(pulseCheckAttempts.completedAt, sinceUtc)))
    .groupBy(sql`1`);
  return rows.map((r) => ({ date: r.istDate, distinctUsers: Number(r.distinctUsers) }));
}

// The denominator for "% of users who did Pulse Check" - active (non-
// deleted) users only, a single count, not tracked historically per day
// (same simplification the Ops console's KPIs already make for their own
// population scoping, D48).
export async function getActiveUserCount(): Promise<number> {
  const [row] = await db.select({ n: count() }).from(users).where(isNull(users.deletedAt));
  return row?.n ?? 0;
}

// badge-conditions: the pulse_checks_completed metric - COMPLETED,
// non-practice attempts only (D51: a practice attempt is never the "real"
// one), optionally windowed by completedAt. Uses
// pulse_check_attempts_user_practice_completed_idx.
export async function countNonPracticePulseCheckCompletionsForUser(userId: string, since?: Date): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(pulseCheckAttempts)
    .where(
      and(
        eq(pulseCheckAttempts.userId, userId),
        eq(pulseCheckAttempts.status, "completed"),
        eq(pulseCheckAttempts.isPractice, false),
        since ? gte(pulseCheckAttempts.completedAt, since) : undefined,
      ),
    );
  return row?.n ?? 0;
}

// home-popups "perfect_pulse_checks" metric - never the dead
// all_correct_bonus_awarded column (always false post-D51), the real
// accuracyPct value instead.
export async function countPerfectPulseCheckCompletionsForUser(userId: string, since?: Date): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(pulseCheckAttempts)
    .where(
      and(
        eq(pulseCheckAttempts.userId, userId),
        eq(pulseCheckAttempts.status, "completed"),
        eq(pulseCheckAttempts.isPractice, false),
        eq(pulseCheckAttempts.accuracyPct, 100),
        since ? gte(pulseCheckAttempts.completedAt, since) : undefined,
      ),
    );
  return row?.n ?? 0;
}
