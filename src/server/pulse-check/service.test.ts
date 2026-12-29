import { beforeEach, describe, expect, it, vi } from "vitest";

// finishAttempt's captureEvent call (docs/ARCHITECTURE.md D69) would
// otherwise pull in the real @/lib/analytics -> @/lib/env unmocked here.
vi.mock("@/lib/analytics", () => ({ captureEvent: vi.fn() }));

const mockLogActivity = vi.fn();
vi.mock("@/lib/activity-log", () => ({
  logActivity: (input: unknown) => mockLogActivity(input),
}));

const mockLogInternalError = vi.fn();
vi.mock("@/lib/http", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/http")>()),
  logInternalError: (id: unknown, err: unknown) => mockLogInternalError(id, err),
}));

const mockGetSettingJson = vi.fn();
const mockSetSettingJson = vi.fn();
vi.mock("@/lib/settings", () => ({
  getSettingJson: (key: unknown) => mockGetSettingJson(key),
  setSettingJson: (key: unknown, value: unknown, description?: unknown) =>
    mockSetSettingJson(key, value, description),
}));

const mockGetVmIssuanceMultiplier = vi.fn();
vi.mock("@/server/economy/service", () => ({
  getVmIssuanceMultiplier: () => mockGetVmIssuanceMultiplier(),
}));

const mockGetNewsQuizGeneratorSettings = vi.fn();
vi.mock("@/server/news/service", () => ({
  getNewsQuizGeneratorSettings: () => mockGetNewsQuizGeneratorSettings(),
}));

const mockGetTopicById = vi.fn();
vi.mock("@/server/topics/repo", () => ({
  getTopicById: (id: unknown) => mockGetTopicById(id),
}));

const mockRecordPulseCheckActivity = vi.fn();
vi.mock("@/server/streaks/service", () => ({
  recordPulseCheckActivity: (userId: unknown, at: unknown) => mockRecordPulseCheckActivity(userId, at),
}));

// badge-conditions: finishAttempt's post-completion evaluateBadgesForUser
// call - mocked for the same "don't pull in the real @/lib/inngest-backed
// @/server/badges/service, unrelated to Pulse Check" reasoning as the
// mocks above.
const mockEvaluateBadgesForUser = vi.fn();
vi.mock("@/server/badges/service", () => ({
  PULSE_CHECK_COMPLETION_METRICS: ["pulse_checks_completed"],
  evaluateBadgesForUser: (user: unknown, meta: unknown, opts: unknown) => mockEvaluateBadgesForUser(user, meta, opts),
}));

const mockEvaluateHomePopupsForUser = vi.fn();
const mockSyncBadgeEarnedPopupsForUser = vi.fn();
vi.mock("@/server/home-popups/service", () => ({
  PULSE_CHECK_HOME_POPUP_METRICS: ["pulse_checks_done", "perfect_pulse_checks", "xp_total"],
  evaluateHomePopupsForUser: (user: unknown, opts: unknown) => mockEvaluateHomePopupsForUser(user, opts),
  syncBadgeEarnedPopupsForUser: (userId: unknown, badges: unknown) => mockSyncBadgeEarnedPopupsForUser(userId, badges),
}));

const mockGetActiveUserCount = vi.fn();
const mockGetAnswerByStep = vi.fn();
const mockGetAttemptById = vi.fn();
const mockGetCompletedAttemptForEdition = vi.fn();
const mockGetDailyCompletedAttemptCounts = vi.fn();
const mockGetEditionById = vi.fn();
const mockGetInProgressAttempt = vi.fn();
const mockGetLatestEditionAtOrBefore = vi.fn();
const mockGetQuestionForServing = vi.fn();
const mockGetQuestionRevisionForGrading = vi.fn();
const mockGetStoryHeadline = vi.fn();
const mockGradeAnswerAndCreditTx = vi.fn();
const mockInsertAttempt = vi.fn();
const mockInsertEditionIfNew = vi.fn();
const mockInsertServedAnswerIfNew = vi.fn();
const mockListAnswersForAttempt = vi.fn();
const mockListTodaysEligibleQuestions = vi.fn();
const mockMarkPracticeAttemptCompleted = vi.fn();
const mockFinishNonPracticeAttemptTx = vi.fn();
const mockSumPulseCheckVmCreditedToday = vi.fn();
vi.mock("./repo", () => ({
  finishNonPracticeAttemptTx: (input: unknown) => mockFinishNonPracticeAttemptTx(input),
  getActiveUserCount: () => mockGetActiveUserCount(),
  getAnswerByStep: (a: unknown, s: unknown) => mockGetAnswerByStep(a, s),
  getAttemptById: (id: unknown) => mockGetAttemptById(id),
  getCompletedAttemptForEdition: (u: unknown, e: unknown) => mockGetCompletedAttemptForEdition(u, e),
  getDailyCompletedAttemptCounts: (since: unknown) => mockGetDailyCompletedAttemptCounts(since),
  getEditionById: (id: unknown) => mockGetEditionById(id),
  getInProgressAttempt: (u: unknown, e: unknown) => mockGetInProgressAttempt(u, e),
  getLatestEditionAtOrBefore: (d: unknown) => mockGetLatestEditionAtOrBefore(d),
  getQuestionForServing: (id: unknown) => mockGetQuestionForServing(id),
  getQuestionRevisionForGrading: (id: unknown, rev: unknown) => mockGetQuestionRevisionForGrading(id, rev),
  getStoryHeadline: (id: unknown) => mockGetStoryHeadline(id),
  gradeAnswerAndCreditTx: (input: unknown) => mockGradeAnswerAndCreditTx(input),
  insertAttempt: (u: unknown, e: unknown, opts: unknown) => mockInsertAttempt(u, e, opts),
  insertEditionIfNew: (d: unknown, ids: unknown) => mockInsertEditionIfNew(d, ids),
  insertServedAnswerIfNew: (input: unknown) => mockInsertServedAnswerIfNew(input),
  listAnswersForAttempt: (id: unknown) => mockListAnswersForAttempt(id),
  listTodaysEligibleQuestions: (formats: unknown, dateIst: unknown) =>
    mockListTodaysEligibleQuestions(formats, dateIst),
  markPracticeAttemptCompleted: (attemptId: unknown, accuracyPct: unknown, bestCombo: unknown) =>
    mockMarkPracticeAttemptCompleted(attemptId, accuracyPct, bestCombo),
  sumPulseCheckVmCreditedToday: (userId: unknown, at: unknown) => mockSumPulseCheckVmCreditedToday(userId, at),
}));

import {
  buildTodaysEdition,
  buildTodaysEditionSafely,
  finishAttempt,
  getCurrentPulseCheck,
  getPulseCheckEngagement,
  getPulseCheckScoring,
  getResult,
  serveStep,
  startAttempt,
  submitAnswer,
  updatePulseCheckScoring,
} from "./service";
import { DEFAULT_PULSE_CHECK_SCORING } from "./schemas";

const USER = { id: "user_1" };
const META = { ip: "1.2.3.4", userAgent: "test-agent" };
const ACTOR = { id: "staff_1" };
const NOW = new Date("2026-09-28T06:00:00.000Z"); // ~11:30 IST

const QUIZ_SETTINGS = {
  questionCount: 8,
  perQuestionTimerSeconds: 20,
  baseVmPerQuestion: 30,
  enabledFormats: ["single_select"],
};

beforeEach(() => {
  // resetAllMocks (not clearAllMocks) - clearAllMocks doesn't drain a
  // mockResolvedValueOnce queue, so a value an earlier test queued but
  // never actually consumed (its code path threw/returned before reaching
  // that call) would otherwise leak into a later test and corrupt it.
  vi.resetAllMocks();
  mockGetSettingJson.mockResolvedValue(null); // defaults everywhere unless overridden
  mockGetNewsQuizGeneratorSettings.mockResolvedValue(QUIZ_SETTINGS);
  mockGetVmIssuanceMultiplier.mockResolvedValue(1.0);
  // Checkpoint 3: every expiry check now compares the attempt's own
  // edition against whatever resolveCurrentEdition resolves "right now" -
  // default to the same id ("e1") every serveStep/submitAnswer test below
  // already uses for its attempt, so most tests need no per-test change;
  // only the handful simulating "a newer edition now exists" override this.
  mockGetLatestEditionAtOrBefore.mockResolvedValue({ id: "e1" });
  mockSumPulseCheckVmCreditedToday.mockResolvedValue(0); // pulse-check-per-answer-rewards: default "nothing earned yet today"
});

describe("getPulseCheckScoring", () => {
  it("falls back to defaults when unset", async () => {
    expect(await getPulseCheckScoring()).toEqual(DEFAULT_PULSE_CHECK_SCORING);
  });
});

describe("updatePulseCheckScoring", () => {
  it("persists and logs previous/next", async () => {
    const next = { ...DEFAULT_PULSE_CHECK_SCORING, dailyVmCap: 300 };

    const result = await updatePulseCheckScoring(ACTOR, next, META);

    expect(result).toEqual(next);
    expect(mockSetSettingJson).toHaveBeenCalledWith("pulse_check_scoring", next, expect.any(String));
    expect(mockLogActivity).toHaveBeenCalledWith(expect.objectContaining({ action: "pulse_check.scoring_updated" }));
  });
});

describe("startAttempt", () => {
  // Checkpoint 3 (news-real-source): startAttempt no longer builds an
  // edition on first use (the retired ensureTodaysEdition) - it only ever
  // resolves the latest already-built one (read-only), via
  // getLatestEditionAtOrBefore. Only the daily Inngest job creates editions.
  it("starts a new attempt against the latest resolved edition (not necessarily today's exact date)", async () => {
    mockGetLatestEditionAtOrBefore.mockResolvedValueOnce({ id: "edition_1", questionIds: ["q1", "q2"], date: "2026-09-27" });
    mockGetInProgressAttempt.mockResolvedValueOnce(null);
    mockInsertAttempt.mockResolvedValueOnce({ id: "attempt_1" });

    const result = await startAttempt(USER, META, NOW);

    expect(result).toEqual({
      attemptId: "attempt_1",
      editionId: "edition_1",
      totalSteps: 2,
      resumed: false,
      resumeStepIndex: null, // app ask A15: null for a freshly created attempt
      isPractice: false,
    });
    expect(mockInsertAttempt).toHaveBeenCalledWith(USER.id, "edition_1", { isPractice: false, practiceQuestionIds: null });
    expect(mockLogActivity).toHaveBeenCalledWith(expect.objectContaining({ action: "pulse_check.attempt_started" }));
  });

  // fix-pulse-check-edition: a dedicated code, not a generic NOT_FOUND -
  // the app can show "check back later" copy instead of a not-found
  // error. See GET /pulse-check/current, which reports the same state as
  // editionId: null rather than throwing (it's a status read, not an
  // action that can fail).
  it("throws PULSE_CHECK_NOT_READY (never a generic NOT_FOUND) when no edition has ever been built", async () => {
    mockGetLatestEditionAtOrBefore.mockResolvedValueOnce(null);

    await expect(startAttempt(USER, META, NOW)).rejects.toMatchObject({ code: "PULSE_CHECK_NOT_READY", status: 404 });
    expect(mockInsertAttempt).not.toHaveBeenCalled();
  });

  it("resumes an existing in-progress attempt rather than creating a new one, and does not log a fresh start", async () => {
    mockGetLatestEditionAtOrBefore.mockResolvedValueOnce({ id: "edition_1", questionIds: ["q1"] });
    mockGetInProgressAttempt.mockResolvedValueOnce({ id: "attempt_existing", isPractice: false, practiceQuestionIds: null });
    mockListAnswersForAttempt.mockResolvedValueOnce([{ stepIndex: 1, answeredAt: null }]);

    const result = await startAttempt(USER, META, NOW);

    expect(result).toEqual({
      attemptId: "attempt_existing",
      editionId: "edition_1",
      totalSteps: 1,
      resumed: true,
      resumeStepIndex: 1, // app ask A15: step 1 was served but not yet answered
      isPractice: false,
    });
    expect(mockInsertAttempt).not.toHaveBeenCalled();
    expect(mockLogActivity).not.toHaveBeenCalled();
  });

  // D51 amendment (chat history, 2026-12-01).
  it("resumes an in-progress PRACTICE attempt using its own stored question subset, not the full edition", async () => {
    mockGetLatestEditionAtOrBefore.mockResolvedValueOnce({ id: "edition_1", questionIds: ["q1", "q2", "q3"] });
    mockGetInProgressAttempt.mockResolvedValueOnce({
      id: "attempt_practice",
      isPractice: true,
      practiceQuestionIds: ["q1", "q2"], // only 2 of the edition's 3 questions
    });
    mockListAnswersForAttempt.mockResolvedValueOnce([]);

    const result = await startAttempt(USER, META, NOW);

    expect(result.totalSteps).toBe(2);
    expect(result.isPractice).toBe(true);
  });

  it("marks a NEW attempt as practice when the user already has a completed (non-practice) first attempt", async () => {
    mockGetLatestEditionAtOrBefore.mockResolvedValueOnce({ id: "edition_1", questionIds: ["q1", "q2", "q3"] });
    mockGetInProgressAttempt.mockResolvedValueOnce(null);
    mockGetCompletedAttemptForEdition.mockResolvedValueOnce({ id: "first_attempt" });
    mockListAnswersForAttempt.mockResolvedValueOnce([
      { questionId: "q1", isCorrect: true },
      { questionId: "q2", isCorrect: false },
      { questionId: "q3", isCorrect: true },
    ]);
    mockInsertAttempt.mockResolvedValueOnce({ id: "attempt_practice" });

    const result = await startAttempt(USER, META, NOW);

    expect(result.isPractice).toBe(true);
    expect(result.totalSteps).toBe(2); // only q1 and q3 - the ones answered correctly
    expect(mockInsertAttempt).toHaveBeenCalledWith(USER.id, "edition_1", {
      isPractice: true,
      practiceQuestionIds: ["q1", "q3"],
    });
  });

  it("excludes both wrong AND timed-out questions from the practice list", async () => {
    mockGetLatestEditionAtOrBefore.mockResolvedValueOnce({ id: "edition_1", questionIds: ["q1", "q2"] });
    mockGetInProgressAttempt.mockResolvedValueOnce(null);
    mockGetCompletedAttemptForEdition.mockResolvedValueOnce({ id: "first_attempt" });
    mockListAnswersForAttempt.mockResolvedValueOnce([
      { questionId: "q1", isCorrect: false, timedOut: true },
      { questionId: "q2", isCorrect: false, timedOut: false },
    ]);
    mockInsertAttempt.mockResolvedValueOnce({ id: "attempt_practice" });

    await expect(startAttempt(USER, META, NOW)).rejects.toMatchObject({ code: "NOTHING_TO_PRACTICE" });
    expect(mockInsertAttempt).not.toHaveBeenCalled();
  });

  it("throws NOTHING_TO_PRACTICE (409) when the first attempt scored zero correct - a 0/10 first attempt never unlocks practice", async () => {
    mockGetLatestEditionAtOrBefore.mockResolvedValueOnce({ id: "edition_1", questionIds: ["q1", "q2"] });
    mockGetInProgressAttempt.mockResolvedValueOnce(null);
    mockGetCompletedAttemptForEdition.mockResolvedValueOnce({ id: "first_attempt" });
    mockListAnswersForAttempt.mockResolvedValueOnce([
      { questionId: "q1", isCorrect: false },
      { questionId: "q2", isCorrect: false },
    ]);

    await expect(startAttempt(USER, META, NOW)).rejects.toMatchObject({ code: "NOTHING_TO_PRACTICE" });
    expect(mockInsertAttempt).not.toHaveBeenCalled();
    expect(mockLogActivity).not.toHaveBeenCalled();
  });
});

describe("getCurrentPulseCheck", () => {
  it("returns null editionId when no edition has ever been built", async () => {
    mockGetLatestEditionAtOrBefore.mockResolvedValueOnce(null);

    const result = await getCurrentPulseCheck(USER.id, NOW);

    expect(result.editionId).toBeNull();
    expect(result.alreadyCompletedToday).toBe(false);
  });

  // Checkpoint 3: "if today's job hasn't produced anything yet or failed,
  // keep serving the latest successful day" - getLatestEditionAtOrBefore
  // can resolve to an earlier date than `date` in the response; editionId
  // reflects that fallback transparently.
  it("falls back to the latest earlier edition when today's hasn't been built yet", async () => {
    mockGetLatestEditionAtOrBefore.mockResolvedValueOnce({ id: "edition_yesterday", questionIds: ["q1"], date: "2026-09-27" });
    mockGetInProgressAttempt.mockResolvedValueOnce(null);
    mockGetCompletedAttemptForEdition.mockResolvedValueOnce(null);

    const result = await getCurrentPulseCheck(USER.id, NOW);

    expect(result.editionId).toBe("edition_yesterday");
    expect(result.date).toBe("2026-09-28"); // the literal calendar date, unaffected by the fallback
  });

  it("reports an already-completed attempt", async () => {
    mockGetLatestEditionAtOrBefore.mockResolvedValueOnce({ id: "edition_1", questionIds: [] });
    mockGetInProgressAttempt.mockResolvedValueOnce(null);
    mockGetCompletedAttemptForEdition.mockResolvedValueOnce({ id: "attempt_1" });
    mockListAnswersForAttempt.mockResolvedValueOnce([{ questionId: "q1", isCorrect: true }]);

    const result = await getCurrentPulseCheck(USER.id, NOW);

    expect(result.alreadyCompletedToday).toBe(true);
    // D51 amendment: practice-mode fields derived from the same completed attempt.
    expect(result.firstAttemptCompleted).toBe(true);
    expect(result.practiceAvailable).toBe(true);
    expect(result.practiceQuestionCount).toBe(1);
  });

  it("practiceAvailable is false when the first attempt scored zero correct", async () => {
    mockGetLatestEditionAtOrBefore.mockResolvedValueOnce({ id: "edition_1", questionIds: [] });
    mockGetInProgressAttempt.mockResolvedValueOnce(null);
    mockGetCompletedAttemptForEdition.mockResolvedValueOnce({ id: "attempt_1" });
    mockListAnswersForAttempt.mockResolvedValueOnce([{ questionId: "q1", isCorrect: false }]);

    const result = await getCurrentPulseCheck(USER.id, NOW);

    expect(result.firstAttemptCompleted).toBe(true);
    expect(result.practiceAvailable).toBe(false);
    expect(result.practiceQuestionCount).toBe(0);
  });

  it("firstAttemptCompleted/practiceAvailable are both false before any attempt is completed", async () => {
    mockGetLatestEditionAtOrBefore.mockResolvedValueOnce({ id: "edition_1", questionIds: [] });
    mockGetInProgressAttempt.mockResolvedValueOnce(null);
    mockGetCompletedAttemptForEdition.mockResolvedValueOnce(null);

    const result = await getCurrentPulseCheck(USER.id, NOW);

    expect(result.firstAttemptCompleted).toBe(false);
    expect(result.practiceAvailable).toBe(false);
    expect(result.practiceQuestionCount).toBe(0);
    expect(mockListAnswersForAttempt).not.toHaveBeenCalled();
  });

  // App asks batch, items A14/A15.
  it("adds paise-suffixed siblings next to the existing whole-VM fields, same values", async () => {
    mockGetLatestEditionAtOrBefore.mockResolvedValueOnce(null);

    const result = await getCurrentPulseCheck(USER.id, NOW);

    expect(result.baseVmPerQuestion).toBe(30);
    expect(result.baseVmPerQuestionPaise).toBe(3000);
    expect(result.maxVmPayoutPaise).toBe(result.maxVmPayout * 100);
  });

  // pulse-check-per-answer-rewards: the app ask - "show vmEarnedToday so
  // it can display what's been earned live, as answers are graded".
  it("exposes vmEarnedToday/vmEarnedTodayPaise from the real credited-today sum", async () => {
    mockGetLatestEditionAtOrBefore.mockResolvedValueOnce(null);
    mockSumPulseCheckVmCreditedToday.mockResolvedValueOnce(6000); // 60 VM already credited today

    const result = await getCurrentPulseCheck(USER.id, NOW);

    expect(result.vmEarnedToday).toBe(60);
    expect(result.vmEarnedTodayPaise).toBe(6000);
    expect(mockSumPulseCheckVmCreditedToday).toHaveBeenCalledWith(USER.id, NOW);
  });

  it("resumeStepIndex is null when there's no in-progress attempt", async () => {
    mockGetLatestEditionAtOrBefore.mockResolvedValueOnce({ id: "edition_1", questionIds: ["q1"] });
    mockGetInProgressAttempt.mockResolvedValueOnce(null);
    mockGetCompletedAttemptForEdition.mockResolvedValueOnce(null);

    const result = await getCurrentPulseCheck(USER.id, NOW);

    expect(result.resumeStepIndex).toBeNull();
    expect(mockListAnswersForAttempt).not.toHaveBeenCalled();
  });

  it("resumeStepIndex resolves the next unanswered step for an in-progress attempt", async () => {
    mockGetLatestEditionAtOrBefore.mockResolvedValueOnce({ id: "edition_1", questionIds: ["q1", "q2"] });
    mockGetInProgressAttempt.mockResolvedValueOnce({ id: "attempt_1" });
    mockGetCompletedAttemptForEdition.mockResolvedValueOnce(null);
    mockListAnswersForAttempt.mockResolvedValueOnce([{ stepIndex: 1, answeredAt: new Date() }]);

    const result = await getCurrentPulseCheck(USER.id, NOW);

    expect(result.inProgressAttemptId).toBe("attempt_1");
    expect(result.resumeStepIndex).toBe(2);
  });
});

// row() mirrors what listTodaysEligibleQuestions actually returns -
// {id, category, publishedAt} - category/publishedAt are what
// selectEditionQuestionIds (edition-fill.ts) needs to pick one per
// category then fill. The fill ALGORITHM itself is covered exhaustively
// in edition-fill.test.ts; these tests only check buildTodaysEdition
// wires the real repo result into it and into insertEditionIfNew
// correctly.
function row(id: string, category: string, publishedAt: string) {
  return { id, category, publishedAt: new Date(publishedAt) };
}

describe("buildTodaysEdition", () => {
  it("inserts one question per category when there's no need to fill", async () => {
    mockListTodaysEligibleQuestions.mockResolvedValueOnce([
      row("q1", "banking_rbi", "2026-09-28T01:00:00Z"),
      row("q2", "tax", "2026-09-28T02:00:00Z"),
      row("q3", "scams_fraud", "2026-09-28T03:00:00Z"),
    ]);
    mockInsertEditionIfNew.mockResolvedValueOnce({ id: "edition_new", date: "2026-09-28", questionIds: ["q1", "q2", "q3"] });

    const result = await buildTodaysEdition("2026-09-28");

    expect(mockListTodaysEligibleQuestions).toHaveBeenCalledWith(["single_select"], "2026-09-28");
    expect(mockInsertEditionIfNew).toHaveBeenCalledWith("2026-09-28", ["q1", "q2", "q3"]);
    expect(result).toEqual({ id: "edition_new", date: "2026-09-28", questionIds: ["q1", "q2", "q3"] });
  });

  it("never pads or invents - returns null when zero questions are eligible that day", async () => {
    mockListTodaysEligibleQuestions.mockResolvedValueOnce([]);

    const result = await buildTodaysEdition("2026-09-28");

    expect(result).toBeNull();
    expect(mockInsertEditionIfNew).not.toHaveBeenCalled();
  });

  it("caps at questionCount even if more categories are eligible", async () => {
    mockGetNewsQuizGeneratorSettings.mockResolvedValueOnce({ ...QUIZ_SETTINGS, questionCount: 2 });
    mockListTodaysEligibleQuestions.mockResolvedValueOnce([
      row("q1", "banking_rbi", "2026-09-28T01:00:00Z"),
      row("q2", "tax", "2026-09-28T02:00:00Z"),
      row("q3", "scams_fraud", "2026-09-28T03:00:00Z"),
    ]);
    mockInsertEditionIfNew.mockResolvedValueOnce({ id: "edition_new" });

    await buildTodaysEdition("2026-09-28");

    expect(mockInsertEditionIfNew).toHaveBeenCalledWith("2026-09-28", ["q1", "q2"]);
  });

  // fix-pulse-check-fill, end to end through the real (unmocked)
  // selectEditionQuestionIds: fewer than questionCount categories but
  // enough total eligible questions still fills up to questionCount.
  it("fills remaining slots from a category with extra eligible questions, newest first", async () => {
    mockGetNewsQuizGeneratorSettings.mockResolvedValueOnce({ ...QUIZ_SETTINGS, questionCount: 3 });
    mockListTodaysEligibleQuestions.mockResolvedValueOnce([
      row("rbi-old", "banking_rbi", "2026-09-28T01:00:00Z"),
      row("rbi-new", "banking_rbi", "2026-09-28T05:00:00Z"),
      row("tax-1", "tax", "2026-09-28T02:00:00Z"),
    ]);
    mockInsertEditionIfNew.mockResolvedValueOnce({ id: "edition_new" });

    await buildTodaysEdition("2026-09-28");

    const [, calledIds] = mockInsertEditionIfNew.mock.calls[0]!;
    expect(calledIds).toHaveLength(3);
    expect(calledIds).toContain("rbi-new"); // the newer of the two banking_rbi questions fills the 3rd slot
    expect(calledIds).toContain("tax-1");
  });
});

// fix-pulse-check-edition: the daily job's own wrapper - a real failure
// here (DB error, etc) must be logged loudly, never silent, and must
// never throw (the rest of that day's job - archive/purge - still needs
// to run regardless of this failing).
describe("buildTodaysEditionSafely", () => {
  it("passes through a successful build unchanged", async () => {
    mockListTodaysEligibleQuestions.mockResolvedValueOnce([row("q1", "banking_rbi", "2026-09-28T01:00:00Z")]);
    mockInsertEditionIfNew.mockResolvedValueOnce({ id: "edition_new", date: "2026-09-28", questionIds: ["q1"] });

    const result = await buildTodaysEditionSafely("2026-09-28");

    expect(result).toEqual({ id: "edition_new", date: "2026-09-28", questionIds: ["q1"] });
    expect(mockLogInternalError).not.toHaveBeenCalled();
  });

  it("passes through null unchanged on a day with zero eligible questions (not an error)", async () => {
    mockListTodaysEligibleQuestions.mockResolvedValueOnce([]);

    const result = await buildTodaysEditionSafely("2026-09-28");

    expect(result).toBeNull();
    expect(mockLogInternalError).not.toHaveBeenCalled();
  });

  it("catches a real failure, logs it loudly with a clear tag, and returns null instead of throwing", async () => {
    mockListTodaysEligibleQuestions.mockRejectedValueOnce(new Error("connection terminated"));

    const result = await buildTodaysEditionSafely("2026-09-28");

    expect(result).toBeNull();
    expect(mockLogInternalError).toHaveBeenCalledWith("news.edition_build_failed", expect.any(Error));
  });
});

describe("serveStep", () => {
  it("blocks skipping ahead - step 2 requires step 1 to already be answered", async () => {
    mockGetAttemptById.mockResolvedValueOnce({ id: "attempt_1", userId: USER.id, status: "in_progress", editionId: "e1" });
    mockGetEditionById.mockResolvedValueOnce({ id: "e1", questionIds: ["q1", "q2"], date: "2026-09-28" });
    mockGetAnswerByStep.mockResolvedValueOnce(null); // step 1 never served

    await expect(serveStep(USER, "attempt_1", 2, META, NOW)).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("404s for an attempt belonging to a different user", async () => {
    mockGetAttemptById.mockResolvedValueOnce({ id: "attempt_1", userId: "someone_else", status: "in_progress" });

    await expect(serveStep(USER, "attempt_1", 1, META, NOW)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("rejects serving a step on an attempt whose edition is no longer the current one", async () => {
    mockGetAttemptById.mockResolvedValueOnce({ id: "attempt_1", userId: USER.id, status: "in_progress", editionId: "e1" });
    mockGetEditionById.mockResolvedValueOnce({ id: "e1", questionIds: ["q1"], date: "2026-09-20" });
    // A newer edition now exists - "e1" is no longer current (Checkpoint 3).
    mockGetLatestEditionAtOrBefore.mockResolvedValueOnce({ id: "e2" });

    await expect(serveStep(USER, "attempt_1", 1, META, NOW)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(mockInsertServedAnswerIfNew).not.toHaveBeenCalled();
  });

  it("serves step 1, includes the source headline/topic, and logs the new serve", async () => {
    mockGetAttemptById.mockResolvedValueOnce({ id: "attempt_1", userId: USER.id, status: "in_progress", editionId: "e1" });
    mockGetEditionById.mockResolvedValueOnce({ id: "e1", questionIds: ["q1"], date: "2026-09-28" });
    mockGetAnswerByStep.mockResolvedValueOnce(null); // not already served
    mockGetQuestionForServing.mockResolvedValueOnce({
      id: "q1",
      format: "single_select",
      topicId: "topic_1",
      sourceStoryId: "story_1",
      prompt: { en: "P", hi: "P", hx: "P" },
      payload: { options: [] },
      revision: 1,
    });
    mockInsertServedAnswerIfNew.mockResolvedValueOnce({ timerSeconds: 20 });
    mockGetTopicById.mockResolvedValueOnce({ name: { en: "RBI", hi: "x", hx: "x" } });
    mockGetStoryHeadline.mockResolvedValueOnce({ en: "H", hi: "H", hx: "H" });

    const result = await serveStep(USER, "attempt_1", 1, META, NOW);

    expect(result.question.topic).toEqual({ en: "RBI", hi: "x", hx: "x" });
    expect(result.question.sourceHeadline).toEqual({ en: "H", hi: "H", hx: "H" });
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "pulse_check.step_served",
        actorId: USER.id,
        targetId: "attempt_1",
        metadata: { stepIndex: 1 },
      }),
    );
  });

  it("does not log again when idempotently re-serving an already-served step", async () => {
    mockGetAttemptById.mockResolvedValueOnce({ id: "attempt_1", userId: USER.id, status: "in_progress", editionId: "e1" });
    mockGetEditionById.mockResolvedValueOnce({ id: "e1", questionIds: ["q1"], date: "2026-09-28" });
    mockGetAnswerByStep.mockResolvedValueOnce({ answeredAt: null }); // already served, unanswered
    mockGetQuestionForServing.mockResolvedValueOnce({
      id: "q1",
      format: "single_select",
      topicId: null,
      sourceStoryId: null,
      prompt: { en: "P", hi: "P", hx: "P" },
      payload: { options: [] },
      revision: 1,
    });
    mockInsertServedAnswerIfNew.mockResolvedValueOnce({ timerSeconds: 20 });

    await serveStep(USER, "attempt_1", 1, META, NOW);

    expect(mockLogActivity).not.toHaveBeenCalled();
  });
});

const QUESTION = {
  id: "q1",
  format: "single_select",
  topicId: null,
  sourceStoryId: null,
  revision: 1,
};
const REVISION = {
  answer: { correctIndex: 0 },
  explanation: { en: "x", hi: "x", hx: "x" },
};

describe("submitAnswer", () => {
  it("returns the original graded result on a replay, without re-scoring", async () => {
    mockGetAttemptById.mockResolvedValueOnce({ id: "attempt_1", userId: USER.id, status: "in_progress", editionId: "e1" });
    mockGetEditionById.mockResolvedValueOnce({ id: "e1", questionIds: ["q1"], date: "2026-09-28" });
    mockGetAnswerByStep.mockResolvedValueOnce({
      questionId: "q1",
      servedRevision: 1,
      answeredAt: new Date(),
      isCorrect: true,
      timedOut: false,
      speedBonusAwarded: true,
      comboAfter: 1,
      vmAwardedPaise: 5000,
    });
    mockGetQuestionForServing.mockResolvedValueOnce(QUESTION);
    mockGetQuestionRevisionForGrading.mockResolvedValueOnce(REVISION);

    const result = await submitAnswer(USER, "attempt_1", 1, { correctIndex: 0 }, META, NOW);

    expect(result.vmAwarded).toBe(50);
    expect(mockGradeAnswerAndCreditTx).not.toHaveBeenCalled();
    expect(mockLogActivity).not.toHaveBeenCalled(); // replay writes nothing, so nothing is logged
  });

  it("rejects serving a step on an attempt whose edition is no longer the current one", async () => {
    mockGetAttemptById.mockResolvedValueOnce({ id: "attempt_1", userId: USER.id, status: "in_progress", editionId: "e1" });
    mockGetEditionById.mockResolvedValueOnce({ id: "e1", questionIds: ["q1"], date: "2026-09-20" });
    mockGetLatestEditionAtOrBefore.mockResolvedValueOnce({ id: "e2" });

    await expect(submitAnswer(USER, "attempt_1", 1, { correctIndex: 0 }, META, NOW)).rejects.toMatchObject({
      code: "CONFLICT",
    });
    expect(mockGetAnswerByStep).not.toHaveBeenCalled();
  });

  it("rejects a structurally invalid answer for the question's format", async () => {
    mockGetAttemptById.mockResolvedValueOnce({ id: "attempt_1", userId: USER.id, status: "in_progress", editionId: "e1" });
    mockGetEditionById.mockResolvedValueOnce({ id: "e1", questionIds: ["q1"], date: "2026-09-28" });
    mockGetAnswerByStep.mockResolvedValueOnce({
      questionId: "q1",
      servedRevision: 1,
      answeredAt: null,
      servedAt: NOW,
      timerSeconds: 20,
    });
    mockGetQuestionForServing.mockResolvedValueOnce(QUESTION);
    mockGetQuestionRevisionForGrading.mockResolvedValueOnce(REVISION);

    await expect(submitAnswer(USER, "attempt_1", 1, { notAValidShape: true }, META, NOW)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
  });

  it("grades a fresh answer, stores it in paise, and logs the mutation", async () => {
    mockGetAttemptById.mockResolvedValueOnce({ id: "attempt_1", userId: USER.id, status: "in_progress", editionId: "e1", isPractice: false });
    mockGetEditionById.mockResolvedValueOnce({ id: "e1", questionIds: ["q1"], date: "2026-09-28" });
    mockGetAnswerByStep.mockResolvedValueOnce({
      questionId: "q1",
      servedRevision: 1,
      answeredAt: null,
      servedAt: new Date(NOW.getTime() - 5000),
      timerSeconds: 20,
    });
    mockGetQuestionForServing.mockResolvedValueOnce(QUESTION);
    mockGetQuestionRevisionForGrading.mockResolvedValueOnce(REVISION);
    mockGradeAnswerAndCreditTx.mockResolvedValueOnce({
      isCorrect: true,
      timedOut: false,
      speedBonusAwarded: false,
      comboAfter: 1,
      vmAwardedPaise: 3000,
    });

    const result = await submitAnswer(USER, "attempt_1", 1, { correctIndex: 0 }, META, NOW);

    expect(result.isCorrect).toBe(true);
    // D51 amendment: flat 20 VM/correct, no bonuses - this fixture's
    // QUIZ_SETTINGS.baseVmPerQuestion is 30 (a local test constant,
    // unaffected by the real default's 20), so 30 VM = 3000 paise, not
    // the old 50 VM/5000 paise with speed+combo bonuses included.
    expect(result.vmAwarded).toBe(30);
    // pulse-check-per-answer-rewards: grading and crediting are now one
    // call - confirms the theoretical amount, questionId and isPractice
    // are all handed to gradeAnswerAndCreditTx so it can credit in the
    // same transaction as the grade.
    expect(mockGradeAnswerAndCreditTx).toHaveBeenCalledWith(
      expect.objectContaining({
        attemptId: "attempt_1",
        stepIndex: 1,
        userId: USER.id,
        questionId: "q1",
        isPractice: false,
        result: expect.objectContaining({ theoreticalVmPaise: 3000, speedBonusAwarded: false, comboAfter: 0 }),
      }),
    );
    expect(mockLogActivity).toHaveBeenCalledWith(expect.objectContaining({ action: "pulse_check.step_answered" }));
  });

  // D51 amendment (chat history, 2026-12-01).
  it("a practice attempt's answer always scores 0 VM, even for a correct answer", async () => {
    mockGetAttemptById.mockResolvedValueOnce({
      id: "attempt_1",
      userId: USER.id,
      status: "in_progress",
      editionId: "e1",
      isPractice: true,
      practiceQuestionIds: ["q1"],
    });
    mockGetEditionById.mockResolvedValueOnce({ id: "e1", questionIds: ["q1", "q2", "q3"], date: "2026-09-28" });
    mockGetAnswerByStep.mockResolvedValueOnce({
      questionId: "q1",
      servedRevision: 1,
      answeredAt: null,
      servedAt: new Date(NOW.getTime() - 1000),
      timerSeconds: 20,
    });
    mockGetQuestionForServing.mockResolvedValueOnce(QUESTION);
    mockGetQuestionRevisionForGrading.mockResolvedValueOnce(REVISION);
    mockGradeAnswerAndCreditTx.mockResolvedValueOnce({
      isCorrect: true,
      timedOut: false,
      speedBonusAwarded: false,
      comboAfter: 1,
      vmAwardedPaise: 0,
    });

    await submitAnswer(USER, "attempt_1", 1, { correctIndex: 0 }, META, NOW);

    expect(mockGradeAnswerAndCreditTx).toHaveBeenCalledWith(expect.objectContaining({ isPractice: true }));
  });
});

// --- finishAttempt: pulse-check-per-answer-rewards - VM is credited per
// answer now (gradeAnswerAndCreditTx, at submit time), so finishAttempt no
// longer computes a raw VM total itself. It maps the attempt's answer rows
// into finishNonPracticeAttemptTx's safety-net input (id, questionId,
// isCorrect, vmAwardedPaise) and surfaces whatever that reports. D51's cap
// arithmetic itself - under/at/over/mid-day-change, and the concurrency
// fix - is proven against real Postgres in repo.test.ts, since a mocked
// unit test fundamentally can't verify a row lock actually serializes two
// transactions. These tests instead prove finishAttempt (a) builds the
// right input and hands it to finishNonPracticeAttemptTx, and (b) correctly
// surfaces/acts on whatever it reports. ---

const ATTEMPT = { id: "attempt_1", userId: USER.id, status: "in_progress", editionId: "edition_1", isPractice: false, practiceQuestionIds: null };
const EDITION = { id: "edition_1", questionIds: ["q1", "q2"], date: "2026-09-28" }; // matches NOW's IST date
function answeredRows(vmPaiseList: number[]) {
  return vmPaiseList.map((vmAwardedPaise, i) => ({
    id: `answer_${i + 1}`,
    questionId: `q${i + 1}`,
    stepIndex: i + 1,
    answeredAt: new Date(),
    isCorrect: true,
    comboAfter: i + 1,
    vmAwardedPaise,
  }));
}

describe("finishAttempt", () => {
  beforeEach(() => {
    mockGetAttemptById.mockResolvedValue(ATTEMPT);
    mockGetEditionById.mockResolvedValue(EDITION);
    // Overrides the outer beforeEach's "e1" default - this describe block's
    // attempt/edition fixtures use "edition_1" (Checkpoint 3: compared by
    // id, not a literal date).
    mockGetLatestEditionAtOrBefore.mockResolvedValue({ id: "edition_1" });
    // pulse-check-per-answer-rewards: a normal, fully-new-code attempt's
    // answers already carry their real, already-credited amounts - the
    // safety net just reconfirms that sum and changes nothing, so the
    // default mock mirrors that (every answer's own vmAwardedPaise passes
    // straight through).
    mockFinishNonPracticeAttemptTx.mockImplementation(async (input) => {
      const total = input.answers.reduce((sum: number, a: { isCorrect: boolean | null; vmAwardedPaise: number | null }) => sum + (a.isCorrect ? a.vmAwardedPaise ?? 0 : 0), 0);
      return {
        completed: { ...ATTEMPT, status: "completed", totalVmAwardedPaise: total, dailyCapReached: false },
        totalVmAwardedPaise: total,
        dailyCapReached: false,
      };
    });
    mockMarkPracticeAttemptCompleted.mockImplementation(async (attemptId, accuracyPct, bestCombo) => ({
      ...ATTEMPT,
      id: attemptId,
      status: "completed",
      accuracyPct,
      bestCombo,
      totalVmAwardedPaise: 0,
    }));
  });

  it("computes the daily cap in paise and hands the answer rows (id, questionId, isCorrect, vmAwardedPaise) to finishNonPracticeAttemptTx", async () => {
    mockGetSettingJson.mockResolvedValueOnce({ ...DEFAULT_PULSE_CHECK_SCORING, dailyVmCap: 300 });
    mockListAnswersForAttempt.mockResolvedValueOnce(answeredRows([2000, 2000])); // already real, already-credited per-answer amounts

    await finishAttempt(USER, "attempt_1", META, NOW);

    expect(mockFinishNonPracticeAttemptTx).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: USER.id,
        attemptId: "attempt_1",
        at: NOW,
        dailyCapPaise: 30_000, // 300 VM cap * 100 paise/VM
        accuracyPct: 100,
        bestCombo: 2,
        answers: [
          { id: "answer_1", questionId: "q1", isCorrect: true, vmAwardedPaise: 2000 },
          { id: "answer_2", questionId: "q2", isCorrect: true, vmAwardedPaise: 2000 },
        ],
      }),
    );
    // finishAttempt itself no longer computes a bonus/multiplier/raw total -
    // that's gone entirely, not just unused.
    expect(mockGetVmIssuanceMultiplier).not.toHaveBeenCalled();
  });

  // The user's explicit requirement: finish adds 0 - a normal attempt's
  // answers are already fully credited at submit time, so finish's own
  // totalVmAwardedPaise is exactly the sum of what was already there,
  // never anything extra.
  it("finish adds 0 - totalVmAwardedPaise is exactly the sum of each answer's already-credited amount", async () => {
    mockGetSettingJson.mockResolvedValueOnce(DEFAULT_PULSE_CHECK_SCORING);
    mockListAnswersForAttempt.mockResolvedValueOnce(answeredRows([2000, 2000])); // 2 x 20 VM, already credited at submit time

    const result = await finishAttempt(USER, "attempt_1", META, NOW);

    expect(result.totalVmAwardedPaise).toBe(4000); // 40 VM total - nothing added beyond the two answers' own amounts
    expect(result.rawVmEarnedPaise).toBe(4000); // always equal now - no bonuses, no separate clamp
    expect(result.allCorrectBonusAwarded).toBe(false); // D51: no bonuses exist
  });

  it("surfaces totalVmAwardedPaise and dailyCapReached exactly as finishNonPracticeAttemptTx reports them", async () => {
    mockGetSettingJson.mockResolvedValueOnce({ ...DEFAULT_PULSE_CHECK_SCORING, dailyVmCap: 60 });
    mockListAnswersForAttempt.mockResolvedValueOnce(answeredRows([5000, 5000]));
    mockFinishNonPracticeAttemptTx.mockResolvedValueOnce({
      completed: { ...ATTEMPT, status: "completed", totalVmAwardedPaise: 6000, dailyCapReached: true },
      totalVmAwardedPaise: 6000,
      dailyCapReached: true,
    });

    const result = await finishAttempt(USER, "attempt_1", META, NOW);

    // Not silently a smaller number with no explanation - dailyCapReached
    // surfaces exactly what finishNonPracticeAttemptTx decided, unmodified.
    expect(result.totalVmAwardedPaise).toBe(6000);
    expect(result.dailyCapReached).toBe(true);
  });

  it("still records the streak and logs the mutation when the attempt completes, even if the cap clamped the credit to 0", async () => {
    mockGetSettingJson.mockResolvedValueOnce(DEFAULT_PULSE_CHECK_SCORING);
    mockListAnswersForAttempt.mockResolvedValueOnce(answeredRows([1500, 1500]));
    mockFinishNonPracticeAttemptTx.mockResolvedValueOnce({
      completed: { ...ATTEMPT, status: "completed", totalVmAwardedPaise: 0, dailyCapReached: true },
      totalVmAwardedPaise: 0,
      dailyCapReached: true,
    });

    const result = await finishAttempt(USER, "attempt_1", META, NOW);

    expect(result.totalVmAwardedPaise).toBe(0);
    expect(mockRecordPulseCheckActivity).toHaveBeenCalledWith(USER.id, NOW); // streak still counts
    expect(mockLogActivity).toHaveBeenCalledWith(expect.objectContaining({ action: "pulse_check.attempt_finished" }));
  });

  it("never records the streak or logs when finishNonPracticeAttemptTx loses the race (a concurrent duplicate finish for this exact attempt)", async () => {
    mockGetSettingJson.mockResolvedValueOnce(DEFAULT_PULSE_CHECK_SCORING);
    mockListAnswersForAttempt.mockResolvedValueOnce(answeredRows([5000, 5000]));
    mockFinishNonPracticeAttemptTx.mockResolvedValueOnce({ completed: null, totalVmAwardedPaise: 0, dailyCapReached: false });
    mockGetAttemptById
      .mockResolvedValueOnce(ATTEMPT)
      .mockResolvedValueOnce({ ...ATTEMPT, status: "completed", totalVmAwardedPaise: 10_000 });

    await finishAttempt(USER, "attempt_1", META, NOW);

    expect(mockRecordPulseCheckActivity).not.toHaveBeenCalled();
    expect(mockLogActivity).not.toHaveBeenCalled();
  });

  it("is idempotent - finishing an already-completed attempt returns the stored result and never calls finishNonPracticeAttemptTx", async () => {
    mockGetAttemptById.mockResolvedValueOnce({
      ...ATTEMPT,
      status: "completed",
      accuracyPct: 100,
      bestCombo: 2,
      allCorrectBonusAwarded: true,
      rawVmEarnedPaise: 10_000,
      totalVmAwardedPaise: 10_000,
      dailyCapReached: false,
    });

    const result = await finishAttempt(USER, "attempt_1", META, NOW);

    expect(result.totalVmAwardedPaise).toBe(10_000);
    expect(mockFinishNonPracticeAttemptTx).not.toHaveBeenCalled();
    expect(mockListAnswersForAttempt).not.toHaveBeenCalled();
  });

  it("throws CONFLICT if not every question has been answered yet", async () => {
    mockGetSettingJson.mockResolvedValueOnce(DEFAULT_PULSE_CHECK_SCORING);
    mockListAnswersForAttempt.mockResolvedValueOnce([{ stepIndex: 1, answeredAt: new Date() }]); // 1 of 2 answered

    await expect(finishAttempt(USER, "attempt_1", META, NOW)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(mockFinishNonPracticeAttemptTx).not.toHaveBeenCalled();
  });

  // D51 root-cause fix: closes the exploit the cap race depended on - a
  // learner leaving an attempt in_progress past its edition's IST day can
  // never finish it for credit, so concurrent finishes across several
  // stale editions (the scenario the security audit found) can no longer
  // even reach finishNonPracticeAttemptTx in the first place.
  it("throws CONFLICT (expired) when the attempt's edition is no longer the current one", async () => {
    mockGetAttemptById.mockResolvedValueOnce({ ...ATTEMPT, editionId: "stale_edition" });
    mockGetEditionById.mockResolvedValueOnce({ id: "stale_edition", questionIds: ["q1", "q2"], date: "2026-09-20" });
    // Default resolves to "edition_1" (set in this block's beforeEach) -
    // "stale_edition" is no longer current.

    await expect(finishAttempt(USER, "attempt_1", META, NOW)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(mockFinishNonPracticeAttemptTx).not.toHaveBeenCalled();
  });

  // --- D51 amendment (chat history, 2026-12-01): practice mode. ---

  it("a 0/10 first (non-practice) attempt still completes for real and consumes the earning slot - never skipped", async () => {
    mockGetSettingJson.mockResolvedValueOnce(DEFAULT_PULSE_CHECK_SCORING);
    mockListAnswersForAttempt.mockResolvedValueOnce(answeredRows([0, 0])); // both wrong - 0 VM raw

    const result = await finishAttempt(USER, "attempt_1", META, NOW);

    // The REAL crediting path still runs (proves this attempt genuinely
    // "completes" as the first one, even though it earns nothing) - a
    // later attempt for this edition is what becomes practice, tested in
    // startAttempt's "NOTHING_TO_PRACTICE" test.
    expect(mockFinishNonPracticeAttemptTx).toHaveBeenCalledWith(expect.objectContaining({ attemptId: "attempt_1" }));
    expect(result.isPractice).toBe(false);
  });

  it("a practice attempt never calls finishNonPracticeAttemptTx at all - structurally bypassed, not just zeroed", async () => {
    mockGetAttemptById.mockResolvedValueOnce({
      ...ATTEMPT,
      isPractice: true,
      practiceQuestionIds: ["q1", "q2"],
    });
    mockListAnswersForAttempt.mockResolvedValueOnce(answeredRows([2000, 2000])); // would be 40 VM if it were real

    const result = await finishAttempt(USER, "attempt_1", META, NOW);

    expect(mockFinishNonPracticeAttemptTx).not.toHaveBeenCalled();
    expect(mockGetVmIssuanceMultiplier).not.toHaveBeenCalled();
    expect(result).toEqual({
      accuracyPct: 100,
      bestCombo: 2,
      allCorrectBonusAwarded: false,
      rawVmEarnedPaise: 0,
      totalVmAwardedPaise: 0,
      dailyCapReached: false,
      isPractice: true,
    });
  });

  // Explicitly agreed: "practice attempt never credits even if the ledger
  // slot is empty" - i.e. even when nothing has been credited yet (the
  // real attempt scored 0, say), a practice attempt still can't sneak a
  // credit in just because today's cap still has room.
  it("a practice attempt never credits even when today's cap still has plenty of room", async () => {
    mockGetAttemptById.mockResolvedValueOnce({
      ...ATTEMPT,
      isPractice: true,
      practiceQuestionIds: ["q1", "q2"],
    });
    mockListAnswersForAttempt.mockResolvedValueOnce(answeredRows([2000, 2000]));

    await finishAttempt(USER, "attempt_1", META, NOW);

    // insertVmoneyLedgerEntryIfNew only ever runs inside
    // finishNonPracticeAttemptTx/gradeAnswerAndCreditTx - proving neither
    // the finish-time safety net nor finish's own call path ever ran for
    // this attempt is proof nothing was credited.
    expect(mockFinishNonPracticeAttemptTx).not.toHaveBeenCalled();
  });

  it("logs practice completion under its own distinct action name, and never records the streak", async () => {
    mockGetAttemptById.mockResolvedValueOnce({ ...ATTEMPT, isPractice: true, practiceQuestionIds: ["q1", "q2"] });
    mockListAnswersForAttempt.mockResolvedValueOnce(answeredRows([2000, 2000]));

    await finishAttempt(USER, "attempt_1", META, NOW);

    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({ action: "pulse_check.practice_attempt_finished" }),
    );
    expect(mockLogActivity).not.toHaveBeenCalledWith(expect.objectContaining({ action: "pulse_check.attempt_finished" }));
    expect(mockRecordPulseCheckActivity).not.toHaveBeenCalled();
  });

  it("the 'already completed' short-circuit preserves isPractice", async () => {
    mockGetAttemptById.mockResolvedValueOnce({
      ...ATTEMPT,
      status: "completed",
      isPractice: true,
      accuracyPct: 100,
      bestCombo: 2,
      totalVmAwardedPaise: 0,
    });

    const result = await finishAttempt(USER, "attempt_1", META, NOW);

    expect(result.isPractice).toBe(true);
    expect(result.totalVmAwardedPaise).toBe(0);
  });
});

describe("getResult", () => {
  it("throws CONFLICT if the attempt isn't finished yet", async () => {
    mockGetAttemptById.mockResolvedValueOnce({ id: "attempt_1", userId: USER.id, status: "in_progress" });

    await expect(getResult(USER, "attempt_1")).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("returns the summary and per-answer breakdown for a completed attempt", async () => {
    mockGetAttemptById.mockResolvedValueOnce({
      id: "attempt_1",
      userId: USER.id,
      status: "completed",
      accuracyPct: 100,
      bestCombo: 2,
      allCorrectBonusAwarded: true,
      rawVmEarnedPaise: 10_000,
      totalVmAwardedPaise: 10_000,
      dailyCapReached: false,
    });
    mockListAnswersForAttempt.mockResolvedValueOnce([
      { stepIndex: 1, isCorrect: true, timedOut: false, speedBonusAwarded: true, vmAwardedPaise: 5000 },
    ]);

    const result = await getResult(USER, "attempt_1");

    expect(result.answers[0].vmAwarded).toBe(50);
  });
});

describe("getPulseCheckEngagement", () => {
  it("fills every day in the window with 0% when there's no data, and computes the average", async () => {
    mockGetDailyCompletedAttemptCounts.mockResolvedValueOnce([]);
    mockGetActiveUserCount.mockResolvedValueOnce(100);

    const result = await getPulseCheckEngagement(7, NOW);

    expect(result.daily).toHaveLength(7);
    expect(result.daily.every((d) => d.pct === 0)).toBe(true);
    expect(result.averagePct).toBe(0);
  });

  it("computes each day's % from distinct completed-attempt users over the active user count", async () => {
    mockGetDailyCompletedAttemptCounts.mockResolvedValueOnce([
      { date: "2026-09-28", distinctUsers: 25 },
      { date: "2026-09-27", distinctUsers: 50 },
    ]);
    mockGetActiveUserCount.mockResolvedValueOnce(100);

    const result = await getPulseCheckEngagement(7, NOW);

    const today = result.daily.find((d) => d.date === "2026-09-28");
    const yesterday = result.daily.find((d) => d.date === "2026-09-27");
    expect(today?.pct).toBe(25);
    expect(yesterday?.pct).toBe(50);
  });

  it("returns 0% everywhere (never divides by zero) when there are no active users", async () => {
    mockGetDailyCompletedAttemptCounts.mockResolvedValueOnce([{ date: "2026-09-28", distinctUsers: 0 }]);
    mockGetActiveUserCount.mockResolvedValueOnce(0);

    const result = await getPulseCheckEngagement(7, NOW);

    expect(result.daily.every((d) => d.pct === 0)).toBe(true);
  });
});
