import { evaluateBadgesForUser, PULSE_CHECK_COMPLETION_METRICS } from "@/server/badges/service";
import {
  evaluateHomePopupsForUser,
  PULSE_CHECK_HOME_POPUP_METRICS,
  syncBadgeEarnedPopupsForUser,
} from "@/server/home-popups/service";
import { VM_TO_LEDGER_PAISE } from "@/server/economy/schemas";
import { getNewsQuizGeneratorSettings } from "@/server/news/service";
import { answerSchemaForFormat, type QuestionFormat } from "@/server/questions/schemas";
import { getTopicById } from "@/server/topics/repo";
import { recordPulseCheckActivity } from "@/server/streaks/service";
import { captureEvent } from "@/lib/analytics";
import { AppError } from "@/lib/errors";
import { getSettingJson, setSettingJson } from "@/lib/settings";
import { logActivity } from "@/lib/activity-log";
import { logInternalError, type requestMeta } from "@/lib/http";
import { istDateStartUtc, istDateString } from "@/lib/ist-date";
import { selectEditionQuestionIds } from "./edition-fill";
import { computePulseCheckAnswerScore } from "./scoring";
import {
  finishNonPracticeAttemptTx,
  getActiveUserCount,
  getAnswerByStep,
  getAttemptById,
  getCompletedAttemptForEdition,
  getDailyCompletedAttemptCounts,
  getEditionById,
  getInProgressAttempt,
  getLatestEditionAtOrBefore,
  getQuestionForServing,
  getQuestionRevisionForGrading,
  getStoryHeadline,
  gradeAnswerAndCreditTx,
  insertAttempt,
  insertEditionIfNew,
  insertServedAnswerIfNew,
  listAnswersForAttempt,
  listTodaysEligibleQuestions,
  markPracticeAttemptCompleted,
  sumPulseCheckVmCreditedToday,
} from "./repo";
import {
  DEFAULT_PULSE_CHECK_SCORING,
  PULSE_CHECK_SCORING_SETTINGS_KEY,
  PulseCheckScoringSchema,
  type PulseCheckScoring,
} from "./schemas";

type RequestMeta = ReturnType<typeof requestMeta>;

export async function getPulseCheckScoring(): Promise<PulseCheckScoring> {
  const raw = await getSettingJson(PULSE_CHECK_SCORING_SETTINGS_KEY);
  if (raw === null) return DEFAULT_PULSE_CHECK_SCORING;
  const parsed = PulseCheckScoringSchema.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_PULSE_CHECK_SCORING;
}

// settings.edit-gated (super_admin only) - same trust bar as every other
// economy-affecting constant (lesson_flow_scoring, vm_issuance_multiplier),
// since dailyVmCap in particular bounds every learner's earnings.
export async function updatePulseCheckScoring(
  actor: { id: string },
  input: PulseCheckScoring,
  meta: RequestMeta,
): Promise<PulseCheckScoring> {
  const previous = await getPulseCheckScoring();
  await setSettingJson(
    PULSE_CHECK_SCORING_SETTINGS_KEY,
    input,
    "Pulse Check scoring constants (speed/combo/all-correct bonuses, daily VM cap) - see docs/ARCHITECTURE.md D51.",
  );
  await logActivity({
    actorType: "staff",
    actorId: actor.id,
    action: "pulse_check.scoring_updated",
    targetType: "settings_kv",
    targetId: PULSE_CHECK_SCORING_SETTINGS_KEY,
    metadata: { previous, next: input },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return input;
}

// The best-case total a learner could see advertised on the CTA card
// (NW-03) - every question correct and fast, combo escalating normally,
// plus the all-correct bonus. Pure arithmetic, no DB access - deliberately
// does NOT reflect D51's daily cap, since the cap is a per-LEARNER running
// total (depends on what they've already earned today from a possible
// earlier attempt), not a property of the edition itself.
function computeMaxVmPayout(questionCount: number, baseVm: number, scoring: PulseCheckScoring): number {
  let total = 0;
  for (let i = 1; i <= questionCount; i++) {
    const comboBonus = scoring.comboBonusPerStep * Math.min(i, scoring.comboBonusCap);
    total += baseVm + scoring.speedBonusVm + comboBonus;
  }
  return total + scoring.allCorrectBonusVm;
}

// Checkpoint 3 (news-real-source): read-only. The old write path here
// (ensureTodaysEdition, lazily building today's edition on first request)
// is retired - only the daily 05:00 IST Inngest job
// (news-daily-edition.ts) ever creates an edition row now, since building
// one means running the real NewsData.io -> AI drafting -> publish
// pipeline, not something an app request should ever trigger inline.
//
// Resolves to the LATEST edition dated at or before today, not strictly
// today's exact date - the fallback the day-handling spec asks for: if
// today's job hasn't run yet (e.g. it's 3am) or failed outright, learners
// keep getting yesterday's (or whichever day's) edition rather than a
// hard error. Every "is this attempt still current" check below (see
// requireCurrentAttemptEdition) compares against THIS resolution, not a
// literal date, so the cap-race protection (D51) generalizes correctly:
// an attempt built against a fallback edition stays valid until a NEWER
// edition actually appears, at which point it's current no longer.
async function resolveCurrentEdition(at: Date) {
  return getLatestEditionAtOrBefore(istDateString(at));
}

// Checkpoint 3: called once by the daily 05:00 IST Inngest job
// (news-daily-edition.ts) after that day's stories are drafted and
// published - never lazily, never on an app request. Returns null on a
// day with zero eligible questions (every item got rejected/skipped, or
// NewsData returned nothing) - the job still completes; there's simply
// no edition for that day, and getCurrentPulseCheck/startAttempt fall
// back to the latest earlier one.
//
// fix-pulse-check-fill: selection is now one question per category
// first, THEN fill any remaining slots (up to quizSettings.questionCount,
// default 10) from categories that had more than one eligible question -
// see selectEditionQuestionIds (edition-fill.ts) for the actual
// algorithm. A day with >=10 eligible questions across only a handful of
// categories now still gets a full 10-question edition, rather than
// capping at however many categories happened to publish that day.
// newsStories.publishedAt is nullable by column type but never actually
// null for a row this query can return (it's only set once a story's
// status flips to "published" - updateStoryStatusRow, news/repo.ts - and
// this query already requires status: "published") - the ?? fallback
// below is a harmless safety net, not an expected path.
export async function buildTodaysEdition(todayIst: string) {
  const quizSettings = await getNewsQuizGeneratorSettings();
  const rows = await listTodaysEligibleQuestions(quizSettings.enabledFormats, todayIst);
  if (rows.length === 0) return null;
  const eligible = rows.map((r) => ({ id: r.id, category: r.category, publishedAt: r.publishedAt ?? new Date(0) }));
  const questionIds = selectEditionQuestionIds(eligible, quizSettings.questionCount);
  return insertEditionIfNew(todayIst, questionIds);
}

// fix-pulse-check-edition: the daily job's own wrapper around
// buildTodaysEdition - a real failure (DB error, etc) must never take
// down the rest of that run (archive/purge still need to happen), and
// must never be silent either. Separated from buildTodaysEdition itself
// so this error-handling is unit-testable without needing Inngest's own
// step.run machinery - news-daily-edition.ts just calls this inside its
// "build-edition" step instead of buildTodaysEdition directly.
export async function buildTodaysEditionSafely(todayIst: string): ReturnType<typeof buildTodaysEdition> {
  try {
    return await buildTodaysEdition(todayIst);
  } catch (err) {
    logInternalError("news.edition_build_failed", err);
    return null;
  }
}

// App asks batch, item A15: the next step to serve for an in-progress
// attempt - the first served-but-not-yet-answered step if one exists
// (resume into the exact same in-flight step, same idempotent-serve
// reasoning as quiz-attempts' D21), otherwise one past the last answered
// step.
async function computeResumeStepIndex(attemptId: string): Promise<number> {
  const answers = await listAnswersForAttempt(attemptId);
  const unanswered = answers.find((a) => !a.answeredAt);
  return unanswered ? unanswered.stepIndex : answers.length + 1;
}

// D51 amendment: how many questions a practice attempt would have right
// now, from the first completed (non-practice) attempt's correctly-
// answered questions - same filter startAttempt itself uses when it
// actually creates one, kept in sync by calling the same logic.
async function countPracticeEligibleQuestions(firstCompletedAttemptId: string): Promise<number> {
  const firstAnswers = await listAnswersForAttempt(firstCompletedAttemptId);
  return firstAnswers.filter((a) => a.isCorrect).length;
}

export async function getCurrentPulseCheck(userId: string, at: Date = new Date()) {
  const todayIst = istDateString(at);
  const edition = await resolveCurrentEdition(at);
  const quizSettings = await getNewsQuizGeneratorSettings();
  const scoring = await getPulseCheckScoring();

  const [inProgress, completed] = edition
    ? await Promise.all([getInProgressAttempt(userId, edition.id), getCompletedAttemptForEdition(userId, edition.id)])
    : [null, null];

  const baseVmPerQuestionPaise = quizSettings.baseVmPerQuestion * VM_TO_LEDGER_PAISE;
  const maxVmPayout = computeMaxVmPayout(quizSettings.questionCount, quizSettings.baseVmPerQuestion, scoring);
  const practiceQuestionCount = completed ? await countPracticeEligibleQuestions(completed.id) : 0;
  // pulse-check-per-answer-rewards: real, already-credited VM for today -
  // so the app can show "you've earned X VM today" live, as answers are
  // graded, not just at finish. A separate await (not folded into the
  // Promise.all above) - rule 15 caps bare Promise.all at 2 concurrent
  // DB-querying calls in this codebase, and that one is already at 2.
  const vmEarnedTodayPaise = await sumPulseCheckVmCreditedToday(userId, at);

  return {
    editionId: edition?.id ?? null,
    date: todayIst,
    questionCount: quizSettings.questionCount,
    perQuestionTimerSeconds: quizSettings.perQuestionTimerSeconds,
    baseVmPerQuestion: quizSettings.baseVmPerQuestion,
    // App asks batch, item A14: additive paise-suffixed siblings only -
    // the existing whole-VM fields above are unchanged.
    baseVmPerQuestionPaise,
    maxVmPayout,
    maxVmPayoutPaise: maxVmPayout * VM_TO_LEDGER_PAISE,
    // pulse-check-per-answer-rewards: real credited-so-far total for today
    // (IST), across every Pulse Check attempt/edition, old and new
    // sourceType rows alike (sumPulseCheckVmCreditedToday's own comment).
    vmEarnedToday: Math.round(vmEarnedTodayPaise / VM_TO_LEDGER_PAISE),
    vmEarnedTodayPaise,
    alreadyCompletedToday: completed !== null,
    inProgressAttemptId: inProgress?.id ?? null,
    // App asks batch, item A15: null when there's nothing to resume.
    resumeStepIndex: inProgress ? await computeResumeStepIndex(inProgress.id) : null,
    // D51 amendment (chat history, 2026-12-01): practice mode.
    firstAttemptCompleted: completed !== null,
    practiceAvailable: completed !== null && practiceQuestionCount > 0,
    practiceQuestionCount,
  };
}

export async function startAttempt(user: { id: string }, meta: RequestMeta, at: Date = new Date()) {
  const edition = await resolveCurrentEdition(at);
  if (!edition) {
    // fix-pulse-check-edition: a dedicated code, not NOT_FOUND - this is a
    // "the feature itself isn't ready yet" state (the daily job hasn't
    // built an edition, today or ever), not "this specific resource id
    // doesn't exist". The app can show "check back later" copy instead of
    // a generic not-found error.
    throw new AppError("PULSE_CHECK_NOT_READY", "No Pulse Check questions are available yet today");
  }

  const existing = await getInProgressAttempt(user.id, edition.id);
  if (existing) {
    const effectiveQuestionIds = existing.practiceQuestionIds ?? edition.questionIds;
    return {
      attemptId: existing.id,
      editionId: edition.id,
      totalSteps: effectiveQuestionIds.length,
      resumed: true,
      // App asks batch, item A15: only meaningful when resumed - a fresh
      // attempt always starts at step 1, which the app already knows.
      resumeStepIndex: await computeResumeStepIndex(existing.id),
      isPractice: existing.isPractice,
    };
  }

  // D51 amendment (chat history, 2026-12-01): the user's FIRST completed
  // (non-practice) attempt for this edition is the only one that can
  // ever earn VM - every attempt after it is practice. getCompletedAttemptForEdition
  // is filtered to isPractice=false (repo.ts), so this check can never
  // itself be fooled by an earlier practice attempt's completion.
  const firstCompleted = await getCompletedAttemptForEdition(user.id, edition.id);
  let isPractice = false;
  let practiceQuestionIds: string[] | null = null;

  if (firstCompleted) {
    isPractice = true;
    // Wrong AND timed-out are both excluded - only a genuinely correct
    // answer on the first attempt is worth re-practicing.
    const firstAnswers = await listAnswersForAttempt(firstCompleted.id);
    practiceQuestionIds = firstAnswers.filter((a) => a.isCorrect).map((a) => a.questionId);
    if (practiceQuestionIds.length === 0) {
      throw new AppError("NOTHING_TO_PRACTICE", "No correctly-answered questions to practice yet");
    }
  }

  const created = await insertAttempt(user.id, edition.id, { isPractice, practiceQuestionIds });
  await logActivity({
    actorType: "user",
    actorId: user.id,
    action: "pulse_check.attempt_started",
    targetType: "pulse_check_attempts",
    targetId: created.id,
    metadata: { editionId: edition.id, isPractice },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return {
    attemptId: created.id,
    editionId: edition.id,
    totalSteps: (practiceQuestionIds ?? edition.questionIds).length,
    resumed: false,
    resumeStepIndex: null,
    isPractice,
  };
}

async function requireOwnAttempt(user: { id: string }, attemptId: string) {
  const attempt = await getAttemptById(attemptId);
  if (!attempt || attempt.userId !== user.id) throw new AppError("NOT_FOUND", "No Pulse Check attempt with this id");
  return attempt;
}

// The D51 cap-race root cause (Phase 5 security audit): startAttempt only
// ever targets TODAY's IST edition (ensureTodaysEdition above), so a
// learner can never directly start an attempt on a past edition - but
// nothing previously stopped them from leaving an attempt in_progress
// forever (closing the app mid-quiz) and coming back on a LATER day to
// serve/answer/finish it, by which point it belongs to a past edition. That
// gap is what let concurrent finish calls target several different
// editions' stale attempts at once and each race the same day's cap. Fix:
// once an in_progress attempt's edition is no longer today's IST date, it's
// simply expired - every further serve/answer/finish call on it rejects.
// No expiry job needed: an expired attempt just sits there forever,
// harmless, since it can never again be served, answered or credited.
// (Edge case, accepted: an attempt started just before midnight IST that's
// still being played when the date rolls over also expires mid-session,
// same as this codebase's other daily-reset boundaries, e.g. streaks.)
async function requireCurrentEditionAttempt(user: { id: string }, attemptId: string, at: Date) {
  const attempt = await requireOwnAttempt(user, attemptId);
  if (attempt.status === "in_progress") {
    // Phase 1: editionId is nullable (the 7-day purge nulls it on an
    // abandoned in_progress attempt whose edition got hard-deleted) - a
    // null id is just another way to be expired, not a lookup to attempt.
    // Checkpoint 3: compares against resolveCurrentEdition's id, not a
    // literal date - see that function's comment for why.
    const current = await resolveCurrentEdition(at);
    if (!attempt.editionId || !current || current.id !== attempt.editionId) {
      throw new AppError("CONFLICT", "This Pulse Check has expired - start a new one for today");
    }
  }
  return attempt;
}

export async function serveStep(
  user: { id: string },
  attemptId: string,
  stepIndex: number,
  meta: RequestMeta,
  at: Date = new Date(),
) {
  const attempt = await requireOwnAttempt(user, attemptId);
  if (attempt.status !== "in_progress") throw new AppError("CONFLICT", "This attempt is already finished");

  // Phase 1: editionId is nullable - see requireCurrentEditionAttempt's comment.
  const edition = attempt.editionId ? await getEditionById(attempt.editionId) : null;
  if (!edition) throw new AppError("NOT_FOUND", "Edition not found");
  // D51 root-cause fix: an in_progress attempt left open past its edition's
  // currency can never be served again - see requireCurrentEditionAttempt's
  // comment above for why this compares against resolveCurrentEdition,
  // not a literal date (Checkpoint 3).
  const current = await resolveCurrentEdition(at);
  if (!current || current.id !== edition.id) {
    throw new AppError("CONFLICT", "This Pulse Check has expired - start a new one for today");
  }
  // D51 amendment: a practice attempt plays its own stored subset
  // (the first attempt's correctly-answered questions), never the full
  // edition list.
  const effectiveQuestionIds = attempt.practiceQuestionIds ?? edition.questionIds;
  const totalSteps = effectiveQuestionIds.length;
  if (stepIndex < 1 || stepIndex > totalSteps) {
    throw new AppError("VALIDATION_FAILED", `stepIndex must be between 1 and ${totalSteps}`);
  }

  if (stepIndex > 1) {
    const previous = await getAnswerByStep(attemptId, stepIndex - 1);
    if (!previous || !previous.answeredAt) {
      throw new AppError("CONFLICT", "Answer the previous question first");
    }
  }

  const quizSettings = await getNewsQuizGeneratorSettings();
  const questionId = effectiveQuestionIds[stepIndex - 1];
  const question = await getQuestionForServing(questionId);
  if (!question) throw new AppError("NOT_FOUND", "Question not found");

  // Checked before the insert, not after, so a later idempotent re-serve of
  // this exact step (e.g. the app reopened mid-question) never logs a
  // second time - same "log the mutation, not every idempotent replay"
  // standard as quiz-attempts/service.ts's sibling serveStep.
  const alreadyServed = await getAnswerByStep(attemptId, stepIndex);

  const servedRow = await insertServedAnswerIfNew({
    attemptId,
    questionId,
    stepIndex,
    timerSeconds: quizSettings.perQuestionTimerSeconds,
    servedRevision: question.revision,
  });
  if (!servedRow) throw new AppError("INTERNAL", "Failed to serve question");

  if (!alreadyServed) {
    await logActivity({
      actorType: "user",
      actorId: user.id,
      action: "pulse_check.step_served",
      targetType: "pulse_check_attempt",
      targetId: attemptId,
      metadata: { stepIndex },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  }

  const [topic, sourceHeadline] = await Promise.all([
    question.topicId ? getTopicById(question.topicId) : null,
    question.sourceStoryId ? getStoryHeadline(question.sourceStoryId) : null,
  ]);

  return {
    stepIndex,
    totalSteps,
    question: {
      questionId: question.id,
      format: question.format,
      topic: topic?.name ?? null,
      sourceHeadline,
      prompt: question.prompt,
      payload: question.payload,
      timerSeconds: servedRow.timerSeconds,
    },
  };
}

export async function submitAnswer(
  user: { id: string },
  attemptId: string,
  stepIndex: number,
  rawAnswer: unknown,
  meta: RequestMeta,
  at: Date = new Date(),
) {
  const attempt = await requireCurrentEditionAttempt(user, attemptId, at);
  if (attempt.status !== "in_progress") throw new AppError("CONFLICT", "This attempt is already finished");

  const servedRow = await getAnswerByStep(attemptId, stepIndex);
  if (!servedRow) throw new AppError("CONFLICT", "This step hasn't been served yet");

  const question = await getQuestionForServing(servedRow.questionId);
  if (!question) throw new AppError("NOT_FOUND", "Question not found");
  const revision = await getQuestionRevisionForGrading(question.id, servedRow.servedRevision);
  if (!revision) throw new AppError("INTERNAL", "Question revision snapshot missing");

  // Idempotent replay: an already-answered step returns the exact original
  // graded result, never re-scored - same D21 reasoning.
  if (servedRow.answeredAt) {
    return {
      isCorrect: servedRow.isCorrect ?? false,
      timedOut: servedRow.timedOut ?? false,
      speedBonusAwarded: servedRow.speedBonusAwarded ?? false,
      comboAfter: servedRow.comboAfter ?? 0,
      vmAwarded: Math.round((servedRow.vmAwardedPaise ?? 0) / VM_TO_LEDGER_PAISE),
      vmAwardedPaise: servedRow.vmAwardedPaise ?? 0, // app ask A14: additive paise sibling
      correctAnswer: revision.answer,
      explanation: revision.explanation,
    };
  }

  const answerSchema = answerSchemaForFormat(question.format as QuestionFormat);
  const parsedAnswer = answerSchema.safeParse(rawAnswer);
  if (!parsedAnswer.success) {
    throw new AppError("VALIDATION_FAILED", `Invalid answer for a "${question.format}" question`);
  }

  const previousStep = stepIndex > 1 ? await getAnswerByStep(attemptId, stepIndex - 1) : null;
  const comboBefore = previousStep?.comboAfter ?? 0;

  const [scoring, quizSettings] = await Promise.all([getPulseCheckScoring(), getNewsQuizGeneratorSettings()]);
  const score = computePulseCheckAnswerScore({
    format: question.format as QuestionFormat,
    submittedAnswer: parsedAnswer.data,
    correctAnswer: revision.answer,
    elapsedMs: at.getTime() - servedRow.servedAt.getTime(),
    timerSeconds: servedRow.timerSeconds,
    comboBefore,
    settings: scoring,
    // D51 amendment (chat history, 2026-12-01): a practice attempt never
    // earns VM, even per-question - forcing baseVm to 0 means isCorrect/
    // timedOut grading stays genuine (real feedback), but vmAwarded is
    // always 0 for every answer in a practice attempt, not just at finish.
    baseVm: attempt.isPractice ? 0 : quizSettings.baseVmPerQuestion,
  });

  // pulse-check-per-answer-rewards: MONEY RULE CHANGE - a correct answer in
  // a non-practice attempt credits 20 VM right here, in the same
  // transaction as the grade itself (gradeAnswerAndCreditTx's own comment
  // in repo.ts has the full idempotency/locking design). Finishing the
  // quiz is no longer required for a correct answer to pay out.
  const graded = await gradeAnswerAndCreditTx({
    attemptId,
    stepIndex,
    userId: user.id,
    questionId: question.id,
    isPractice: attempt.isPractice,
    dailyCapPaise: scoring.dailyVmCap * VM_TO_LEDGER_PAISE,
    at,
    result: {
      submittedAnswer: parsedAnswer.data,
      isCorrect: score.isCorrect,
      timedOut: score.timedOut,
      speedBonusAwarded: score.speedBonusAwarded,
      comboAfter: score.comboAfter,
      theoreticalVmPaise: score.vmAwarded * VM_TO_LEDGER_PAISE,
    },
  });
  // Lost a race with a concurrent identical request - re-read and return
  // whatever the winner actually stored, never re-score.
  const finalRow = graded ?? (await getAnswerByStep(attemptId, stepIndex));
  if (!finalRow) throw new AppError("INTERNAL", "Failed to grade answer");

  // Logged only on a genuinely fresh grade (never on the idempotent-replay
  // branch above, which writes nothing) - same "log the mutation, not the
  // read" rule quiz-attempts/service.ts's step_answered already follows.
  await logActivity({
    actorType: "user",
    actorId: user.id,
    action: "pulse_check.step_answered",
    targetType: "pulse_check_attempts",
    targetId: attemptId,
    metadata: { stepIndex, isCorrect: finalRow.isCorrect, vmAwardedPaise: finalRow.vmAwardedPaise },
    ip: meta.ip,
    userAgent: meta.userAgent,
  });

  return {
    isCorrect: finalRow.isCorrect ?? false,
    timedOut: finalRow.timedOut ?? false,
    speedBonusAwarded: finalRow.speedBonusAwarded ?? false,
    comboAfter: finalRow.comboAfter ?? 0,
    vmAwarded: Math.round((finalRow.vmAwardedPaise ?? 0) / VM_TO_LEDGER_PAISE),
    vmAwardedPaise: finalRow.vmAwardedPaise ?? 0, // app ask A14: additive paise sibling
    correctAnswer: revision.answer,
    explanation: revision.explanation,
  };
}

// pulse-check-per-answer-rewards: VM is now credited per correct answer, at
// submit time (gradeAnswerAndCreditTx, repo.ts) - finish no longer credits
// anything new. Crediting is idempotent via vmoney_ledger's (userId,
// sourceType, sourceId) unique index keyed on questionId (a question
// belongs to at most one edition ever, so questionId alone is already
// unique per edition - see gradeAnswerAndCreditTx's comment for the full
// proof) - a resubmit, a retry, or the same answer graded from two devices
// all attempt the same insert and only the first one credits. This
// function's only remaining money-related job is the finish-time safety
// net (finishNonPracticeAttemptTx's comment) - everything below about
// edition/attempt lookups and expiry exists to find the right answer rows
// to run that safety net over, not to compute a new credit itself.
export async function finishAttempt(user: { id: string }, attemptId: string, meta: RequestMeta, at: Date = new Date()) {
  const attempt = await requireOwnAttempt(user, attemptId);

  if (attempt.status === "completed") {
    return {
      accuracyPct: attempt.accuracyPct ?? 0,
      bestCombo: attempt.bestCombo ?? 0,
      allCorrectBonusAwarded: attempt.allCorrectBonusAwarded ?? false,
      rawVmEarnedPaise: attempt.rawVmEarnedPaise ?? 0,
      totalVmAwardedPaise: attempt.totalVmAwardedPaise ?? 0,
      dailyCapReached: attempt.dailyCapReached ?? false,
      isPractice: attempt.isPractice,
    };
  }

  // Phase 1: editionId is nullable - see requireCurrentEditionAttempt's comment.
  const edition = attempt.editionId ? await getEditionById(attempt.editionId) : null;
  if (!edition) throw new AppError("NOT_FOUND", "Edition not found");
  // D51 root-cause fix: this is what actually closes the cap race at its
  // source - a stale in_progress attempt (left open past its edition's
  // currency, Checkpoint 3) can never reach the credit path below.
  // sumPulseCheckVmCreditedTodayTx's own daily-cap sum is keyed on calendar
  // day (istDateStartUtc), not edition identity, so this check and that sum
  // are independent safety nets, not one relying on the other - combined
  // with the transactional lock gradeAnswerAndCreditTx/
  // finishNonPracticeAttemptTx take, which stops a race
  // between any two in_progress attempts for this user, VM can only ever
  // be credited up to the daily cap, full stop. See
  // requireCurrentEditionAttempt's comment above for the fuller reasoning.
  const current = await resolveCurrentEdition(at);
  if (!current || current.id !== edition.id) {
    throw new AppError("CONFLICT", "This Pulse Check has expired - start a new one for today");
  }
  // D51 amendment: a practice attempt is checked against its own stored
  // subset, never the full edition list.
  const effectiveQuestionIds = attempt.practiceQuestionIds ?? edition.questionIds;
  const answers = await listAnswersForAttempt(attemptId);
  if (answers.length < effectiveQuestionIds.length || answers.some((a) => !a.answeredAt)) {
    throw new AppError("CONFLICT", "Answer every question before finishing");
  }

  const correctCount = answers.filter((a) => a.isCorrect).length;
  const totalSteps = answers.length;
  const accuracyPct = Math.round((correctCount / totalSteps) * 100);
  const bestCombo = Math.max(0, ...answers.map((a) => a.comboAfter ?? 0));
  const allCorrect = correctCount === totalSteps;

  // D51 amendment (chat history, 2026-12-01): a practice attempt can
  // NEVER credit VM - structurally bypassed (no finishAttemptTx call at
  // all, no lock, no cap-sum read), not just zeroed out. This is the
  // actual guard; vmoney_ledger's unique index (economy.ts) stays only
  // as a second safety net for the non-practice path below.
  if (attempt.isPractice) {
    const completed = await markPracticeAttemptCompleted(attemptId, accuracyPct, bestCombo);
    if (completed) {
      await logActivity({
        actorType: "user",
        actorId: user.id,
        action: "pulse_check.practice_attempt_finished",
        targetType: "pulse_check_attempts",
        targetId: attemptId,
        metadata: { accuracyPct },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      captureEvent(user.id, "pulse_check_finished", {
        accuracyBucket: Math.round(accuracyPct / 10) * 10,
        allCorrect,
      });
    }
    const finalAttempt = completed ?? (await getAttemptById(attemptId));
    return {
      accuracyPct: finalAttempt?.accuracyPct ?? accuracyPct,
      bestCombo: finalAttempt?.bestCombo ?? bestCombo,
      allCorrectBonusAwarded: false,
      rawVmEarnedPaise: 0,
      totalVmAwardedPaise: 0,
      dailyCapReached: false,
      isPractice: true,
    };
  }

  const scoring = await getPulseCheckScoring();
  const dailyCapPaise = scoring.dailyVmCap * VM_TO_LEDGER_PAISE;

  // pulse-check-per-answer-rewards: VM is credited per-answer, at submit
  // time (gradeAnswerAndCreditTx, repo.ts) - finish no longer computes or
  // credits anything NEW. This call's only remaining job is the safety net
  // described on finishNonPracticeAttemptTx's own comment (covers an
  // attempt that straddled this change's deploy, or any rare failed
  // per-answer credit) - for a normal attempt every answer is already
  // credited, so this just confirms that and marks the attempt completed.
  const { completed, totalVmAwardedPaise, dailyCapReached } = await finishNonPracticeAttemptTx({
    userId: user.id,
    attemptId,
    at,
    dailyCapPaise,
    accuracyPct,
    bestCombo,
    answers: answers.map((a) => ({
      id: a.id,
      questionId: a.questionId,
      isCorrect: a.isCorrect,
      vmAwardedPaise: a.vmAwardedPaise,
    })),
  });
  const rawVmEarnedPaise = totalVmAwardedPaise; // always equal now - no bonuses, no separate clamp

  if (completed) {
    await recordPulseCheckActivity(user.id, at);
    await logActivity({
      actorType: "user",
      actorId: user.id,
      action: "pulse_check.attempt_finished",
      targetType: "pulse_check_attempts",
      targetId: attemptId,
      metadata: { accuracyPct, rawVmEarnedPaise, totalVmAwardedPaise, dailyCapReached },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    // docs/ARCHITECTURE.md D69 - bucketed to the nearest 10%, not the exact
    // score, same "no finer than needed" rule the other event properties
    // follow.
    captureEvent(user.id, "pulse_check_finished", {
      accuracyBucket: Math.round(accuracyPct / 10) * 10,
      allCorrect,
    });
    // badge-conditions: runs AFTER finishNonPracticeAttemptTx's own
    // transaction already committed - best-effort, same isolated reasoning
    // as every other evaluateBadgesForUser call site, so a badge-
    // evaluation failure never surfaces as a failed Pulse Check finish.
    let newlyUnlockedBadges: Awaited<ReturnType<typeof evaluateBadgesForUser>> = [];
    try {
      newlyUnlockedBadges = await evaluateBadgesForUser(user, meta, { relevantMetrics: PULSE_CHECK_COMPLETION_METRICS });
    } catch (err) {
      logInternalError("badges.evaluate_failed", err);
    }
    try {
      await evaluateHomePopupsForUser(user, { relevantMetrics: PULSE_CHECK_HOME_POPUP_METRICS });
      await syncBadgeEarnedPopupsForUser(user.id, newlyUnlockedBadges);
    } catch (err) {
      logInternalError("home_popups.evaluate_failed", err);
    }
  }

  const finalAttempt = completed ?? (await getAttemptById(attemptId));
  return {
    accuracyPct: finalAttempt?.accuracyPct ?? accuracyPct,
    bestCombo: finalAttempt?.bestCombo ?? bestCombo,
    allCorrectBonusAwarded: finalAttempt?.allCorrectBonusAwarded ?? false, // D51: no bonuses exist
    rawVmEarnedPaise: finalAttempt?.rawVmEarnedPaise ?? rawVmEarnedPaise,
    totalVmAwardedPaise: finalAttempt?.totalVmAwardedPaise ?? totalVmAwardedPaise,
    dailyCapReached: finalAttempt?.dailyCapReached ?? dailyCapReached,
    isPractice: false,
  };
}

export async function getResult(user: { id: string }, attemptId: string) {
  const attempt = await requireOwnAttempt(user, attemptId);
  if (attempt.status !== "completed") throw new AppError("CONFLICT", "This attempt isn't finished yet");

  const answers = await listAnswersForAttempt(attemptId);
  return {
    attemptId: attempt.id,
    accuracyPct: attempt.accuracyPct ?? 0,
    bestCombo: attempt.bestCombo ?? 0,
    allCorrectBonusAwarded: attempt.allCorrectBonusAwarded ?? false,
    rawVmEarnedPaise: attempt.rawVmEarnedPaise ?? 0,
    totalVmAwardedPaise: attempt.totalVmAwardedPaise ?? 0,
    dailyCapReached: attempt.dailyCapReached ?? false,
    isPractice: attempt.isPractice,
    answers: answers.map((a) => ({
      stepIndex: a.stepIndex,
      isCorrect: a.isCorrect,
      timedOut: a.timedOut,
      speedBonusAwarded: a.speedBonusAwarded,
      vmAwarded: a.vmAwardedPaise === null ? null : Math.round(a.vmAwardedPaise / VM_TO_LEDGER_PAISE),
      vmAwardedPaise: a.vmAwardedPaise, // app ask A14: additive paise sibling
    })),
  };
}

// NW-43: News Desk's 7-day engagement chart (% of active users who
// completed Pulse Check each day). Fills in every day in the window with
// 0% (not omitted) so a genuinely quiet day is visually distinct from a
// missing data point, then averages across the window.
export async function getPulseCheckEngagement(days = 7, at: Date = new Date()) {
  const sinceUtc = istDateStartUtc(new Date(at.getTime() - (days - 1) * 24 * 60 * 60 * 1000));
  const [counts, activeUserCount] = await Promise.all([getDailyCompletedAttemptCounts(sinceUtc), getActiveUserCount()]);
  const countsByDate = new Map(counts.map((c) => [c.date, c.distinctUsers]));

  const daily = Array.from({ length: days }, (_, i) => {
    const date = istDateString(new Date(at.getTime() - (days - 1 - i) * 24 * 60 * 60 * 1000));
    const distinctUsers = countsByDate.get(date) ?? 0;
    const pct = activeUserCount === 0 ? 0 : Math.round((distinctUsers / activeUserCount) * 100);
    return { date, distinctUsers, pct };
  });

  const averagePct = daily.length === 0 ? 0 : Math.round(daily.reduce((sum, d) => sum + d.pct, 0) / daily.length);
  return { daily, averagePct, activeUserCount };
}
