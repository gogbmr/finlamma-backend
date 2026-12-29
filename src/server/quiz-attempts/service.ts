import { captureEvent } from "@/lib/analytics";
import { logActivity } from "@/lib/activity-log";
import { AppError } from "@/lib/errors";
import { logInternalError } from "@/lib/http";
import type { requestMeta } from "@/lib/http";
import { evaluateBadgesForUser, QUIZ_COMPLETION_METRICS } from "@/server/badges/service";
import {
  evaluateHomePopupsForUser,
  QUIZ_COMPLETION_HOME_POPUP_METRICS,
  syncBadgeEarnedPopupsForUser,
} from "@/server/home-popups/service";
import { issueCertificateIfEligible } from "@/server/certificates/service";
import { creditLessonCompletion } from "@/server/economy/service";
import { getPublishedLesson } from "@/server/lessons/repo";
import { assertLessonUnlocked, extractQuestionIds } from "@/server/lessons/service";
import { VideoContentSchema } from "@/server/lessons/schemas";
import { completeLessonProgress, startLessonProgress } from "@/server/lesson-progress/repo";
import { getQuestionById, getQuestionRevision } from "@/server/questions/repo";
import { answerSchemaForFormat, type QuestionFormat } from "@/server/questions/schemas";
import { NOTIFICATION_COPY } from "@/server/notifications/copy";
import { notifyUser } from "@/server/notifications/service";
import { getLessonFlowScoringSettings } from "@/server/settings/service";
import { getNextPublishedWorldByOrder, getWorldById } from "@/server/worlds/repo";
import {
  completeAttempt,
  countAnsweredStepsForAttempt,
  countAttemptsForUserLesson,
  getAttemptById,
  getLatestInProgressAttempt,
  getPreviousQuestionAnswer,
  getQuestionAnswer,
  gradeQuestionAnswer,
  insertAttempt,
  insertServedQuestionAnswer,
  listQuestionAnswersForAttempt,
} from "./repo";
import { answerMatches, computeScore, passMarkPctForLessonKind, type QuizKind } from "./scoring";

type RequestMeta = ReturnType<typeof requestMeta>;
type QuestionAnswerRow = NonNullable<Awaited<ReturnType<typeof getQuestionAnswer>>>;

function quizKindForLesson(kind: string): QuizKind {
  return kind === "video" ? "popQuiz" : "practiceQuiz";
}

async function assertGradedLesson(lessonId: string) {
  const lesson = await getPublishedLesson(lessonId);
  if (!lesson) throw new AppError("NOT_FOUND", "No published lesson with this id");

  const questionIds = extractQuestionIds(lesson.kind, lesson.content);
  if (questionIds.length === 0) {
    throw new AppError("VALIDATION_FAILED", "This lesson has no graded steps");
  }
  return { lesson, questionIds };
}

function assertStepInRange(stepIndex: number, totalSteps: number) {
  if (!Number.isInteger(stepIndex) || stepIndex < 1 || stepIndex > totalSteps) {
    throw new AppError("VALIDATION_FAILED", `stepIndex must be between 1 and ${totalSteps}`);
  }
}

async function timerSecondsForStep(
  lesson: { kind: string; content: unknown },
  stepIndex: number,
  practiceQuizTimerSeconds: number,
): Promise<number> {
  if (lesson.kind === "video") {
    const parsed = VideoContentSchema.safeParse(lesson.content);
    const cueTimer = parsed.success ? parsed.data.cues[stepIndex - 1]?.timerSeconds : undefined;
    if (cueTimer) return cueTimer;
  }
  return practiceQuizTimerSeconds;
}

// Server-timed anti-cheat (docs/ARCHITECTURE.md D21): this is the ONLY way
// a client learns `servedAt` - it's stamped here, server-side, never
// trusted from the client. No-skip-ahead is enforced by only ever allowing
// a NEW step's row to be created when the immediately preceding step is
// already answered (or this is step 1) - re-serving the current unanswered
// step is idempotent (same servedAt/timerSeconds returned, timer doesn't
// reset), and re-serving an already-answered step is rejected, since that
// data belongs to the answer endpoint's own response, not this one.
export async function serveStep(
  user: { id: string },
  lessonId: string,
  stepIndex: number,
  meta: RequestMeta,
) {
  const { lesson, questionIds } = await assertGradedLesson(lessonId);
  await assertLessonUnlocked(lesson, user.id); // D76 - rejects LESSON_LOCKED
  assertStepInRange(stepIndex, questionIds.length);

  let attempt = await getLatestInProgressAttempt(user.id, lessonId);
  if (!attempt) {
    if (stepIndex !== 1) {
      throw new AppError("CONFLICT", "No active attempt for this lesson - start from step 1");
    }
    const attemptNumber = (await countAttemptsForUserLesson(user.id, lessonId)) + 1;
    attempt = await insertAttempt({
      userId: user.id,
      lessonId,
      attemptNumber,
      isFirstPass: attemptNumber === 1,
    });
    // Idempotent (onConflictDoNothing) - a no-op if this lesson already has
    // a lesson_progress row (e.g. a replay attempt after already
    // completing it once), never downgrading a completed row back to
    // in_progress. See docs/ARCHITECTURE.md D23.
    await startLessonProgress(user.id, lessonId);
    await logActivity({
      actorType: "user",
      actorId: user.id,
      action: "quiz_attempt.started",
      targetType: "quiz_attempt",
      targetId: attempt.id,
      metadata: { lessonId, attemptNumber, isFirstPass: attempt.isFirstPass },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  }

  let served = await getQuestionAnswer(attempt.id, stepIndex);
  if (served) {
    if (served.answeredAt) {
      throw new AppError("CONFLICT", "This step has already been answered");
    }
    // Idempotent resume (e.g. app reopened mid-question) - same servedAt/
    // timerSeconds handed back, the timer does not restart.
  } else {
    if (stepIndex > 1) {
      const previous = await getPreviousQuestionAnswer(attempt.id, stepIndex);
      if (!previous || !previous.answeredAt) {
        // feat/lesson-meta-and-pass-flag: currentStepIndex is the step this
        // learner should actually be served next - capped at totalSteps as
        // a defensive bound (it's derived from answered-step count, which
        // can never exceed totalSteps in practice, since assertStepInRange
        // above already rejects any stepIndex beyond it). attempt.id is
        // this SAME attempt - already scoped to this caller's own (userId,
        // lessonId) via getLatestInProgressAttempt above, never another
        // learner's.
        const currentStepIndex = Math.min(
          (await countAnsweredStepsForAttempt(attempt.id)) + 1,
          questionIds.length,
        );
        throw new AppError("CONFLICT", "Not the current step - answer earlier steps first", {
          lessonId,
          attemptId: attempt.id,
          currentStepIndex,
        });
      }
    }
    const settings = await getLessonFlowScoringSettings();
    const questionId = questionIds[stepIndex - 1]!;
    const question = await getQuestionById(questionId);
    if (!question || question.status !== "published") {
      throw new AppError("NOT_FOUND", "This step's question is no longer available");
    }
    served = await insertServedQuestionAnswer({
      attemptId: attempt.id,
      questionId,
      stepIndex,
      servedAt: new Date(),
      timerSeconds: await timerSecondsForStep(lesson, stepIndex, settings.practiceQuizTimerSeconds),
      // Captured once, here, and never touched again (including on an
      // idempotent re-serve of the same unanswered step below) - this is
      // what grading uses, not the live `questions.revision`, so a hotfix
      // landing after this moment can never affect this step (D22).
      servedRevision: question.revision,
    });
  }

  const question = await getQuestionById(served.questionId);
  if (!question) throw new AppError("NOT_FOUND", "This step's question is no longer available");

  return {
    attemptId: attempt.id,
    stepIndex,
    totalSteps: questionIds.length,
    questionId: question.id,
    format: question.format,
    prompt: question.prompt,
    payload: question.payload,
    timerSeconds: served.timerSeconds,
    servedAt: served.servedAt.toISOString(),
  };
}

function buildAnswerResponse(
  row: QuestionAnswerRow,
  revision: { answer: unknown; explanation: unknown },
  totalSteps: number,
  attempt: { status: string; totalXpPreview: number | null },
  format: QuestionFormat,
  vmAwardedPaise: number | null = null,
  passed: boolean | null = null,
  passMarkPct: number | null = null,
) {
  return {
    attemptId: row.attemptId,
    stepIndex: row.stepIndex,
    totalSteps,
    isCorrect: row.isCorrect!,
    timedOut: row.timedOut!,
    format,
    correctAnswer: revision.answer,
    explanation: revision.explanation,
    xpAwardedPreview: row.xpAwardedPreview!,
    speedBonusAwarded: row.speedBonusAwarded!,
    feverActive: row.feverActive!,
    comboAfter: row.comboAfter!,
    isAttemptComplete: attempt.status === "completed",
    totalXpPreview: attempt.totalXpPreview,
    // App asks batch, item A5: null on every step except the one that
    // actually completed the attempt this call (never a per-step preview -
    // see the `vmAwardedPaise` local in submitAnswer for why).
    vmAwardedPaise,
    // Question-shapes branch, item 4: always exactly vmAwardedPaise - there
    // is only one VM source per attempt (the flat lesson-completion reward
    // below), never a per-question amount summed across steps like XP, so
    // this can never drift from what was actually credited. See
    // src/server/quiz-attempts/schemas.ts's SHARED_SUBMIT_ANSWER_FIELDS.
    totalVmAwardedPreviewPaise: vmAwardedPaise,
    // feat/lesson-meta-and-pass-flag: null on every step except the one
    // that completes the attempt, same convention as totalXpPreview above.
    passed,
    passMarkPct,
  };
}

// One answer per question per attempt, idempotent (docs/ARCHITECTURE.md
// D21): if this step is already answered, the exact stored result is
// returned unchanged - no re-grading, no re-running the combo/XP math, no
// double-counting. Only the current served-and-unanswered step can be
// graded; an unserved step (no row at all) is rejected. Answer/explanation
// are revealed here, for this question only, never before this call and
// never for any other step.
//
// D22: grading always uses `row.servedRevision` - the revision that was
// actually SERVED to this learner (stamped once, at serve time) - never the
// live `questions` row. A hotfix landing between serve and answer changes
// nothing about this in-flight answer; it only affects the NEXT time this
// question is served.
export async function submitAnswer(
  user: { id: string },
  lessonId: string,
  stepIndex: number,
  rawAnswer: unknown,
  meta: RequestMeta,
) {
  const { lesson, questionIds } = await assertGradedLesson(lessonId);
  await assertLessonUnlocked(lesson, user.id); // D76 - rejects LESSON_LOCKED
  assertStepInRange(stepIndex, questionIds.length);

  const attempt = await getLatestInProgressAttempt(user.id, lessonId);
  if (!attempt) throw new AppError("CONFLICT", "No active attempt for this lesson - call serve first");

  const row = await getQuestionAnswer(attempt.id, stepIndex);
  if (!row) throw new AppError("CONFLICT", "This step hasn't been served yet");

  const servedRevision = await getQuestionRevision(row.questionId, row.servedRevision);
  if (!servedRevision) {
    // Should never happen once every publish/hotfix snapshots (D22) - a
    // data-integrity bug, not a normal "not found", but there's nothing
    // safe to grade against without it.
    throw new AppError("NOT_FOUND", "This question's served revision is no longer recoverable");
  }

  const question = await getQuestionById(row.questionId);
  if (!question) throw new AppError("NOT_FOUND", "This step's question no longer exists");
  const format = question.format as QuestionFormat;

  if (row.answeredAt) {
    return buildAnswerResponse(row, servedRevision, questionIds.length, attempt, format);
  }

  const answerResult = answerSchemaForFormat(format).safeParse(rawAnswer);
  if (!answerResult.success) {
    throw new AppError(
      "VALIDATION_FAILED",
      `Invalid answer for a "${format}" question: ${answerResult.error.issues
        .map((i) => `answer.${i.path.join(".")}: ${i.message}`)
        .join("; ")}`,
    );
  }

  const settings = await getLessonFlowScoringSettings();
  const previous = await getPreviousQuestionAnswer(attempt.id, stepIndex);
  const comboBefore = previous?.isCorrect ? (previous.comboAfter ?? 0) : 0;
  const elapsedMs = Date.now() - row.servedAt.getTime();

  const score = computeScore({
    quizKind: quizKindForLesson(lesson.kind),
    answerMatches: answerMatches(format, answerResult.data, servedRevision.answer),
    elapsedMs,
    timerSeconds: row.timerSeconds,
    comboBefore,
    settings,
  });

  const answeredAt = new Date();
  let graded = await gradeQuestionAnswer({
    attemptId: attempt.id,
    stepIndex,
    submittedAnswer: answerResult.data,
    isCorrect: score.isCorrect,
    timedOut: score.timedOut,
    speedBonusAwarded: score.speedBonusAwarded,
    feverActive: score.feverActive,
    xpAwardedPreview: score.xpAwardedPreview,
    comboAfter: score.comboAfter,
    answeredAt,
  });
  if (!graded) {
    // Lost a genuine race against a concurrent duplicate submit for the
    // same step - the winner's stored result is the one true answer here,
    // same idempotent guarantee as the already-answered path above.
    const winner = await getQuestionAnswer(attempt.id, stepIndex);
    if (!winner?.answeredAt) throw new AppError("CONFLICT", "Could not grade this step - try again");
    graded = winner;
  }

  let attemptAfter = attempt;
  let isAttemptComplete = false;
  let totalXpPreview: number | null = null;
  // App asks batch, item A5: filled only on the completing step, same
  // "null until the attempt actually completes" convention as
  // totalXpPreview - never a per-step preview, since VM here is a flat
  // per-lesson reward (reward_rules.defaultVm), not computed per question.
  let vmAwardedPaise: number | null = null;
  // feat/lesson-meta-and-pass-flag: same "null until the attempt actually
  // completes" convention as totalXpPreview/vmAwardedPaise above.
  let passed: boolean | null = null;
  let passMarkPct: number | null = null;
  if (stepIndex === questionIds.length) {
    const allAnswers = await listQuestionAnswersForAttempt(attempt.id);
    const sum = allAnswers.reduce((s, a) => s + (a.xpAwardedPreview ?? 0), 0);
    // D24 (docs/ARCHITECTURE.md): what a Boss Quiz's pass/fail is judged
    // against (src/server/worlds/service.ts's world-unlock check) - every
    // step is guaranteed answered by this point (stepIndex === the last
    // step, and every earlier step must already be answered to have
    // reached it), so allAnswers.length is always > 0 here.
    const accuracyPct = Math.round(
      (allAnswers.filter((a) => a.isCorrect).length / allAnswers.length) * 100,
    );
    const completed = await completeAttempt(attempt.id, sum, accuracyPct);
    if (completed) {
      attemptAfter = completed;
      isAttemptComplete = true;
      totalXpPreview = sum;
      // Feeds the world-unlock check (src/server/worlds/service.ts) and the
      // admin unpublish-warning (src/server/lessons/service.ts) - see
      // docs/ARCHITECTURE.md D23.
      await completeLessonProgress(user.id, lessonId);
      // docs/ECONOMY.md's per-lesson-kind "successful completion" rule
      // (docs/ARCHITECTURE.md D28): every kind that goes through this
      // graded-step flow has an accuracyPct, so every one of them needs a
      // pass mark to credit - completing-but-failing doesn't forfeit
      // anything, the learner just retries (a fresh attempt, same lesson
      // id, so the next PASS is still the one that credits - idempotency
      // is keyed on (user, lesson), never on a specific attempt). Boss
      // Quiz uses its own higher bar (D24, since it also gates world
      // unlock); Video/Quiz/Role Play share the lower lessonPassMarkPct.
      // Story/Doubt Zone never reach this code path at all (no graded
      // questions - Checkpoint 3's own completion endpoint handles them).
      passMarkPct = passMarkPctForLessonKind(lesson.kind, settings);
      const successful = accuracyPct >= passMarkPct;
      passed = successful;
      const creditResult = await creditLessonCompletion(
        user,
        { id: lessonId, kind: lesson.kind, xpOverride: lesson.xpOverride, vmOverride: lesson.vmOverride },
        successful,
        meta,
      );
      const { credited } = creditResult;
      vmAwardedPaise = creditResult.vmAwardedPaise;
      // docs/ARCHITECTURE.md D69: fires on every successful completion
      // (first pass or a retry), `isFirstPass` keyed off the same
      // `credited` idempotency flag the reward ledger already uses.
      if (successful) {
        captureEvent(user.id, "lesson_completed", { lessonKind: lesson.kind, isFirstPass: credited });
      }
      if (lesson.kind === "boss_quiz") {
        captureEvent(user.id, successful ? "boss_quiz_passed" : "boss_quiz_failed");
      }
      // WH-16/PR-36-38: passing a Boss Quiz IS "world complete" (D24, the
      // same signal world-unlock reads) - issue that world's certificate.
      // Best-effort and isolated: a certificate-issuance failure must never
      // surface as a failed lesson-answer response, since the learner's XP/
      // VM credit above already succeeded.
      if (lesson.kind === "boss_quiz" && successful) {
        captureEvent(user.id, "world_completed");
        try {
          await issueCertificateIfEligible(user, lesson.worldId, accuracyPct, meta);
        } catch (err) {
          logInternalError("certificates.issue_failed", err);
        }
      }
      // boss_battle notification (Phase 7): only on a genuinely NEW credit
      // (`credited`, never a retry) and only when passing this Boss Quiz
      // actually unlocked a next world (D25: position-based - null when
      // this was the last published world). Best-effort/isolated, same
      // reasoning as certificates/badges above.
      if (lesson.kind === "boss_quiz" && successful && credited) {
        try {
          const currentWorld = await getWorldById(lesson.worldId);
          const nextWorld = currentWorld ? await getNextPublishedWorldByOrder(currentWorld.order) : null;
          if (nextWorld) {
            await notifyUser(user.id, "boss_battle", NOTIFICATION_COPY.boss_battle, { worldId: nextWorld.id });
          }
        } catch (err) {
          logInternalError("notifications.boss_battle_notify_failed", err);
        }
      }
      // Badges: re-evaluated after every real credit (any lesson kind, not
      // just Boss Quiz), same best-effort/isolated reasoning as
      // certificates above - evaluateBadgesForUser is itself idempotent
      // (src/server/badges/service.ts), so re-running it here on a retry
      // never re-awards or re-credits anything.
      if (credited) {
        let newlyUnlockedBadges: Awaited<ReturnType<typeof evaluateBadgesForUser>> = [];
        try {
          newlyUnlockedBadges = await evaluateBadgesForUser(user, meta, { relevantMetrics: QUIZ_COMPLETION_METRICS });
        } catch (err) {
          logInternalError("badges.evaluate_failed", err);
        }
        // Home popups: same best-effort/isolated reasoning as the badges
        // call right above.
        try {
          await evaluateHomePopupsForUser(user, { relevantMetrics: QUIZ_COMPLETION_HOME_POPUP_METRICS });
          await syncBadgeEarnedPopupsForUser(user.id, newlyUnlockedBadges);
        } catch (err) {
          logInternalError("home_popups.evaluate_failed", err);
        }
      }
    } else {
      // Already completed by a concurrent duplicate last-step submit -
      // reflect the real, already-completed state rather than claiming
      // "not complete". passed/passMarkPct are recomputed from the
      // already-stored accuracyPct, via the exact same
      // passMarkPctForLessonKind this branch's sibling above used - the
      // winner of that race already ran creditLessonCompletion, this call
      // just reports the same outcome, never a second credit attempt
      // (vmAwardedPaise correctly stays null here - this call credited
      // nothing).
      const refreshed = await getAttemptById(attempt.id);
      if (refreshed) attemptAfter = refreshed;
      isAttemptComplete = attemptAfter.status === "completed";
      totalXpPreview = attemptAfter.totalXpPreview;
      if (isAttemptComplete && attemptAfter.accuracyPct !== null) {
        passMarkPct = passMarkPctForLessonKind(lesson.kind, settings);
        passed = attemptAfter.accuracyPct >= passMarkPct;
      }
    }
  }

  await logActivity({
    actorType: "user",
    actorId: user.id,
    action: "quiz_attempt.step_answered",
    targetType: "quiz_attempt",
    targetId: attempt.id,
    metadata: {
      lessonId,
      stepIndex,
      isCorrect: score.isCorrect,
      xpAwardedPreview: score.xpAwardedPreview,
      attemptNumber: attempt.attemptNumber,
    },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  if (isAttemptComplete) {
    await logActivity({
      actorType: "user",
      actorId: user.id,
      action: "quiz_attempt.completed",
      targetType: "quiz_attempt",
      targetId: attempt.id,
      metadata: {
        lessonId,
        totalXpPreview,
        attemptNumber: attempt.attemptNumber,
        isFirstPass: attempt.isFirstPass,
      },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  }

  return buildAnswerResponse(
    graded,
    servedRevision,
    questionIds.length,
    attemptAfter,
    format,
    vmAwardedPaise,
    passed,
    passMarkPct,
  );
}
