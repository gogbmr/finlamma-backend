// Integration test against an in-process PGlite database (src/test/db.ts),
// not a mock - never touches the real Supabase database (see @/db/client's
// NODE_ENV=test guard). Proves the edition-date uniqueness, the eligible-
// question join (published question + published story only), the answer
// step uniqueness, and the credited-today sum query actually hold at the
// database level.
import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { newsRaw, newsStories, pulseCheckAnswers, pulseCheckAttempts, questions, users, vmoneyLedger } from "@/db/schema";
import { istDateStartUtc } from "@/lib/ist-date";
import type { NewsCategory } from "@/server/news/schemas";
import { createTestDb, type TestDb } from "@/test/db";
import { uniqueClerkUserId } from "@/test/fixtures";

vi.mock("@/db/client", async () => ({ db: await createTestDb() }));

const {
  finishNonPracticeAttemptTx,
  getActiveUserCount,
  getAnswerByStep,
  getCompletedAttemptForEdition,
  getDailyCompletedAttemptCounts,
  getEditionByDate,
  getLatestEditionAtOrBefore,
  gradeAnswerAndCreditTx,
  insertAttempt,
  insertEditionIfNew,
  insertServedAnswerIfNew,
  listTodaysEligibleQuestions,
  markAttemptCompleted,
  markPracticeAttemptCompleted,
  purgeOldNewsEditions,
  sumPulseCheckVmCreditedToday,
} = await import("./repo");
const { db } = (await import("@/db/client")) as unknown as { db: TestDb };

afterAll(async () => {
  await db.$client.close();
});

async function seedUser() {
  const [user] = await db
    .insert(users)
    .values({ clerkUserId: uniqueClerkUserId("pulse-check-repo-test"), clerkUpdatedAt: new Date() })
    .returning();
  return user;
}

async function seedPublishedQuestionFromPublishedStory(
  externalId: string,
  format: "single_select" = "single_select",
  opts: { category?: NewsCategory; newsDay?: string } = {},
) {
  const [raw] = await db
    .insert(newsRaw)
    .values({
      source: "mock",
      externalId,
      url: `https://example.com/${externalId}`,
      headline: "H",
      summary: "S",
      publishedAt: new Date(),
      payload: {},
    })
    .returning();
  const [story] = await db
    .insert(newsStories)
    .values({
      rawId: raw.id,
      category: opts.category ?? "economy_inflation",
      impact: "neutral",
      content: { headline: { en: "H", hi: "H", hx: "H" }, summary: { en: "S", hi: "S", hx: "S" }, body: [{ en: "B", hi: "x", hx: "x" }] },
      jargon: { term: { en: "x", hi: "x", hx: "x" }, explanation: { en: "x", hi: "x", hx: "x" } },
      outlet: "mock",
      sourceUrl: raw.url,
      qualityGrade: "A",
      status: "published",
      // fix-pulse-check-fill: matches real production behavior
      // (updateStoryStatusRow, news/repo.ts, always sets this alongside
      // status: "published") - without it, publishedAt stays null and
      // listTodaysEligibleQuestions' fill-selection signal is missing.
      publishedAt: new Date(),
      newsDay: opts.newsDay ?? "2026-01-15",
    })
    .returning();
  const [question] = await db
    .insert(questions)
    .values({
      format,
      sourceStoryId: story.id,
      prompt: { en: "P", hi: "P", hx: "P" },
      explanation: { en: "E", hi: "E", hx: "E" },
      payload: { options: [{ en: "A", hi: "x", hx: "x" }, { en: "B", hi: "x", hx: "x" }, { en: "C", hi: "x", hx: "x" }] },
      answer: { correctIndex: 0 },
      status: "published",
    })
    .returning();
  return { raw, story, question };
}

describe("insertEditionIfNew / getEditionByDate", () => {
  it("creates an edition for a date that doesn't have one yet", async () => {
    const created = await insertEditionIfNew("2026-01-01", ["q1", "q2"]);
    expect(created?.date).toBe("2026-01-01");
    expect(created?.questionIds).toEqual(["q1", "q2"]);
  });

  it("is idempotent on date - a second insert for the same date is a no-op", async () => {
    await insertEditionIfNew("2026-01-02", ["q1"]);
    const second = await insertEditionIfNew("2026-01-02", ["q2", "q3"]);
    expect(second).toBeNull();

    const existing = await getEditionByDate("2026-01-02");
    expect(existing?.questionIds).toEqual(["q1"]); // the FIRST insert wins, never overwritten
  });
});

describe("listTodaysEligibleQuestions", () => {
  it("only includes published questions whose source story is also published", async () => {
    const eligible = await seedPublishedQuestionFromPublishedStory("eligible-a", "single_select", {
      category: "banking_rbi",
      newsDay: "2026-03-01",
    });

    const rawB = await db
      .insert(newsRaw)
      .values({ source: "mock", externalId: "draft-q", url: "https://x", headline: "H", summary: "S", publishedAt: new Date(), payload: {} })
      .returning();
    const storyB = await db
      .insert(newsStories)
      .values({
        rawId: rawB[0].id,
        category: "tax",
        impact: "neutral",
        content: { headline: { en: "H", hi: "H", hx: "H" }, summary: { en: "S", hi: "S", hx: "S" }, body: [{ en: "B", hi: "x", hx: "x" }] },
        jargon: { term: { en: "x", hi: "x", hx: "x" }, explanation: { en: "x", hi: "x", hx: "x" } },
        outlet: "mock",
        sourceUrl: "https://x",
        qualityGrade: "B",
        status: "published",
        newsDay: "2026-03-01",
      })
      .returning();
    const [draftQuestion] = await db
      .insert(questions)
      .values({
        format: "single_select",
        sourceStoryId: storyB[0].id,
        prompt: { en: "P", hi: "P", hx: "P" },
        explanation: { en: "E", hi: "E", hx: "E" },
        payload: { options: [{ en: "A", hi: "x", hx: "x" }, { en: "B", hi: "x", hx: "x" }] },
        answer: { correctIndex: 0 },
        status: "draft", // NOT published - must be excluded
      })
      .returning();

    const results = await listTodaysEligibleQuestions(["single_select"], "2026-03-01");
    const ids = results.map((r) => r.id);
    expect(ids).toContain(eligible.question.id);
    expect(ids).not.toContain(draftQuestion.id);
  });

  it("filters by the enabled formats list - a disabled format never appears", async () => {
    const { question } = await seedPublishedQuestionFromPublishedStory("format-filter-a", "single_select", {
      category: "scams_fraud",
      newsDay: "2026-03-02",
    });

    const onlyOrdering = await listTodaysEligibleQuestions(["ordering"], "2026-03-02");
    expect(onlyOrdering.map((r) => r.id)).not.toContain(question.id);

    const includingSingleSelect = await listTodaysEligibleQuestions(["single_select", "ordering"], "2026-03-02");
    expect(includingSingleSelect.map((r) => r.id)).toContain(question.id);
  });

  it("only includes questions from the given newsDay, never an older published story", async () => {
    const { question } = await seedPublishedQuestionFromPublishedStory("old-day-a", "single_select", {
      category: "upi_digital_payments",
      newsDay: "2026-02-01", // an earlier day
    });

    const results = await listTodaysEligibleQuestions(["single_select"], "2026-03-03");
    expect(results.map((r) => r.id)).not.toContain(question.id);
  });

  // fix-pulse-check-fill: returns EVERY eligible question now, including
  // more than one from the same category - selectEditionQuestionIds
  // (edition-fill.ts) is what picks one-per-category-then-fills, not
  // this query. Also confirms publishedAt comes back (the fill step's
  // "newest first" signal).
  it("returns every eligible question, including more than one from the same category", async () => {
    const a = await seedPublishedQuestionFromPublishedStory("cat-a-1", "single_select", {
      category: "jobs_skills_startups",
      newsDay: "2026-03-04",
    });
    const b = await seedPublishedQuestionFromPublishedStory("cat-a-2", "single_select", {
      category: "jobs_skills_startups",
      newsDay: "2026-03-04",
    });
    const c = await seedPublishedQuestionFromPublishedStory("cat-b-1", "single_select", {
      category: "global_markets",
      newsDay: "2026-03-04",
    });

    const results = await listTodaysEligibleQuestions(["single_select"], "2026-03-04");
    const ids = results.map((r) => r.id);

    expect(ids).toContain(a.question.id);
    expect(ids).toContain(b.question.id);
    expect(ids).toContain(c.question.id);
    expect(results.length).toBe(3);
    expect(results.every((r) => r.publishedAt instanceof Date)).toBe(true);
  });
});

describe("getLatestEditionAtOrBefore", () => {
  it("resolves to the latest edition dated at or before the given date", async () => {
    await insertEditionIfNew("2026-04-01", ["q1"]);
    await insertEditionIfNew("2026-04-03", ["q2"]);

    const result = await getLatestEditionAtOrBefore("2026-04-05");

    expect(result?.date).toBe("2026-04-03"); // the latest one at or before 04-05
  });

  it("falls back to an earlier edition when none exists for the exact date (the day-handling spec's fallback)", async () => {
    await insertEditionIfNew("2026-04-10", ["q1"]);

    const result = await getLatestEditionAtOrBefore("2026-04-12"); // no edition built for 04-12 yet

    expect(result?.date).toBe("2026-04-10");
  });

  it("returns null when no edition exists at or before the given date", async () => {
    const result = await getLatestEditionAtOrBefore("2020-01-01");
    expect(result).toBeNull();
  });
});

describe("purgeOldNewsEditions", () => {
  it("deletes editions older than the cutoff and nulls, never deletes, any attempt that referenced them", async () => {
    const user = await seedUser();
    const { question } = await seedPublishedQuestionFromPublishedStory("purge-edition-a", "single_select", {
      category: "mutual_funds",
      newsDay: "2026-05-01",
    });
    const oldEdition = await insertEditionIfNew("2026-05-01", [question.id]);
    const attempt = await insertAttempt(user.id, oldEdition!.id);

    const deletedCount = await purgeOldNewsEditions("2026-05-08");

    // >= 1, not exactly 1 - other tests in this file seed editions dated
    // before 2026-05-08 too (shared PGlite instance, not per-test isolated).
    expect(deletedCount).toBeGreaterThanOrEqual(1);
    expect(await getEditionByDate("2026-05-01")).toBeNull();
    const [row] = await db.select().from(pulseCheckAttempts).where(eq(pulseCheckAttempts.id, attempt.id));
    expect(row).toBeDefined(); // the attempt row itself survives
    expect(row.editionId).toBeNull(); // only the backlink is nulled (ON DELETE SET NULL)
  });

  it("never touches an edition at or after the cutoff", async () => {
    await insertEditionIfNew("2026-05-10", ["q1"]);

    const deletedCount = await purgeOldNewsEditions("2026-05-08");

    expect(deletedCount).toBe(0);
    expect(await getEditionByDate("2026-05-10")).not.toBeNull();
  });
});

describe("insertServedAnswerIfNew / gradeAnswerAndCreditTx", () => {
  it("a duplicate serve for the same step returns the original servedAt, not a new one", async () => {
    const user = await seedUser();
    const { question } = await seedPublishedQuestionFromPublishedStory("serve-a");
    const edition = await insertEditionIfNew("2026-02-01", [question.id]);
    const attempt = await insertAttempt(user.id, edition!.id);

    const first = await insertServedAnswerIfNew({
      attemptId: attempt.id,
      questionId: question.id,
      stepIndex: 1,
      timerSeconds: 20,
      servedRevision: 0,
    });
    const second = await insertServedAnswerIfNew({
      attemptId: attempt.id,
      questionId: question.id,
      stepIndex: 1,
      timerSeconds: 20,
      servedRevision: 0,
    });

    expect(second?.servedAt.getTime()).toBe(first?.servedAt.getTime());
  });

  // The user's explicit requirement: 3 correct then quit -> exactly 60 VM
  // credited, with no finish call at all - proving VM lands the moment
  // each answer is graded, not only once the quiz is finished.
  it("3 correct answers then quitting (no finish) still credits exactly 60 VM total", async () => {
    const user = await seedUser();
    const { question: q1 } = await seedPublishedQuestionFromPublishedStory("quit-a");
    const { question: q2 } = await seedPublishedQuestionFromPublishedStory("quit-b");
    const { question: q3 } = await seedPublishedQuestionFromPublishedStory("quit-c");
    const edition = await insertEditionIfNew("2026-02-07", [q1.id, q2.id, q3.id]);
    const attempt = await insertAttempt(user.id, edition!.id);

    for (const [i, question] of [q1, q2, q3].entries()) {
      await insertServedAnswerIfNew({ attemptId: attempt.id, questionId: question.id, stepIndex: i + 1, timerSeconds: 20, servedRevision: 0 });
      await gradeAnswerAndCreditTx({
        attemptId: attempt.id,
        stepIndex: i + 1,
        userId: user.id,
        questionId: question.id,
        isPractice: false,
        dailyCapPaise: 20_000,
        at: new Date(),
        result: {
          submittedAnswer: { correctIndex: 0 },
          isCorrect: true,
          timedOut: false,
          speedBonusAwarded: false,
          comboAfter: i + 1,
          theoreticalVmPaise: 2000, // 20 VM
        },
      });
    }
    // Quit here - never call finishAttempt/finishNonPracticeAttemptTx.

    const total = await sumPulseCheckVmCreditedToday(user.id, new Date());
    expect(total).toBe(6000); // 3 x 20 VM = 60 VM, already real and final
  });

  // pulse-check-per-answer-rewards: the MONEY RULE CHANGE itself - a
  // correct, non-practice answer credits 20 VM the moment it's graded.
  it("credits a correct, non-practice answer immediately, keyed on questionId", async () => {
    const user = await seedUser();
    const { question } = await seedPublishedQuestionFromPublishedStory("grade-credit-a");
    const edition = await insertEditionIfNew("2026-02-02", [question.id]);
    const attempt = await insertAttempt(user.id, edition!.id);
    await insertServedAnswerIfNew({ attemptId: attempt.id, questionId: question.id, stepIndex: 1, timerSeconds: 20, servedRevision: 0 });

    const graded = await gradeAnswerAndCreditTx({
      attemptId: attempt.id,
      stepIndex: 1,
      userId: user.id,
      questionId: question.id,
      isPractice: false,
      dailyCapPaise: 20_000,
      at: new Date(),
      result: {
        submittedAnswer: { correctIndex: 0 },
        isCorrect: true,
        timedOut: false,
        speedBonusAwarded: false,
        comboAfter: 1,
        theoreticalVmPaise: 2000,
      },
    });

    expect(graded?.vmAwardedPaise).toBe(2000);
    const ledgerRows = await db.select().from(vmoneyLedger).where(eq(vmoneyLedger.sourceId, question.id));
    expect(ledgerRows.length).toBe(1);
    expect(ledgerRows[0].sourceType).toBe("pulse_check_question");
    expect(ledgerRows[0].amountPaise).toBe(2000);
  });

  it("grading twice never re-scores or double-credits - the second call matches nothing and the original result/ledger row stand", async () => {
    const user = await seedUser();
    const { question } = await seedPublishedQuestionFromPublishedStory("grade-a");
    const edition = await insertEditionIfNew("2026-02-13", [question.id]);
    const attempt = await insertAttempt(user.id, edition!.id);
    await insertServedAnswerIfNew({ attemptId: attempt.id, questionId: question.id, stepIndex: 1, timerSeconds: 20, servedRevision: 0 });

    const gradeInput = {
      attemptId: attempt.id,
      stepIndex: 1,
      userId: user.id,
      questionId: question.id,
      isPractice: false,
      dailyCapPaise: 20_000,
      at: new Date(),
    };

    const firstGrade = await gradeAnswerAndCreditTx({
      ...gradeInput,
      result: {
        submittedAnswer: { correctIndex: 0 },
        isCorrect: true,
        timedOut: false,
        speedBonusAwarded: false,
        comboAfter: 1,
        theoreticalVmPaise: 2000,
      },
    });
    // A resubmit of the SAME (already-answered) step, this time claiming
    // wrong - must match nothing, not re-score, and definitely not credit
    // a second time.
    const secondGrade = await gradeAnswerAndCreditTx({
      ...gradeInput,
      result: {
        submittedAnswer: { correctIndex: 1 },
        isCorrect: false,
        timedOut: false,
        speedBonusAwarded: false,
        comboAfter: 0,
        theoreticalVmPaise: 0,
      },
    });

    expect(firstGrade?.vmAwardedPaise).toBe(2000);
    expect(secondGrade).toBeNull(); // matched nothing - already answered

    const stored = await getAnswerByStep(attempt.id, 1);
    expect(stored?.vmAwardedPaise).toBe(2000); // unchanged by the second attempt

    const ledgerRows = await db.select().from(vmoneyLedger).where(eq(vmoneyLedger.sourceId, question.id));
    expect(ledgerRows.length).toBe(1); // exactly one credit, never two
  });

  it("credits nothing for a practice attempt, even when correct", async () => {
    const user = await seedUser();
    const { question } = await seedPublishedQuestionFromPublishedStory("grade-practice-a");
    const edition = await insertEditionIfNew("2026-02-04", [question.id]);
    const attempt = await insertAttempt(user.id, edition!.id, { isPractice: true, practiceQuestionIds: [question.id] });
    await insertServedAnswerIfNew({ attemptId: attempt.id, questionId: question.id, stepIndex: 1, timerSeconds: 20, servedRevision: 0 });

    const graded = await gradeAnswerAndCreditTx({
      attemptId: attempt.id,
      stepIndex: 1,
      userId: user.id,
      questionId: question.id,
      isPractice: true,
      dailyCapPaise: 20_000,
      at: new Date(),
      result: {
        submittedAnswer: { correctIndex: 0 },
        isCorrect: true,
        timedOut: false,
        speedBonusAwarded: false,
        comboAfter: 1,
        theoreticalVmPaise: 2000,
      },
    });

    expect(graded?.isCorrect).toBe(true); // real feedback, genuinely graded
    expect(graded?.vmAwardedPaise).toBe(0); // but never credited - practice is structurally bypassed

    const ledgerRows = await db.select().from(vmoneyLedger).where(eq(vmoneyLedger.sourceId, question.id));
    expect(ledgerRows.length).toBe(0);
  });

  it("concurrent submits for the same question only ever credit once", async () => {
    const user = await seedUser();
    const { question } = await seedPublishedQuestionFromPublishedStory("grade-concurrent-a");
    const edition = await insertEditionIfNew("2026-02-05", [question.id]);
    const attempt = await insertAttempt(user.id, edition!.id);
    await insertServedAnswerIfNew({ attemptId: attempt.id, questionId: question.id, stepIndex: 1, timerSeconds: 20, servedRevision: 0 });

    const input = {
      attemptId: attempt.id,
      stepIndex: 1,
      userId: user.id,
      questionId: question.id,
      isPractice: false,
      dailyCapPaise: 20_000,
      at: new Date(),
      result: {
        submittedAnswer: { correctIndex: 0 },
        isCorrect: true,
        timedOut: false,
        speedBonusAwarded: false,
        comboAfter: 1,
        theoreticalVmPaise: 2000,
      },
    };

    // Same "Promise.all against real PGlite" race technique as
    // src/server/rewards/repo.test.ts's claimRewardTx concurrency tests -
    // two devices/retries racing the exact same answer.
    await Promise.all([gradeAnswerAndCreditTx(input), gradeAnswerAndCreditTx(input)]);

    const ledgerRows = await db.select().from(vmoneyLedger).where(eq(vmoneyLedger.sourceId, question.id));
    expect(ledgerRows.length).toBe(1); // only one of the two racing calls actually credited
  });

  it("binary credit: 0 (never partial) when the amount no longer fits what's left of today's cap", async () => {
    const user = await seedUser();
    const { question } = await seedPublishedQuestionFromPublishedStory("grade-cap-a");
    const edition = await insertEditionIfNew("2026-02-06", [question.id]);
    const attempt = await insertAttempt(user.id, edition!.id);
    await insertServedAnswerIfNew({ attemptId: attempt.id, questionId: question.id, stepIndex: 1, timerSeconds: 20, servedRevision: 0 });

    const at = new Date();
    // Already at 190/200 VM today - only 10 VM (1000 paise) left of the cap.
    await db.insert(vmoneyLedger).values({
      userId: user.id,
      amountPaise: 19_000,
      sourceType: "pulse_check_question",
      sourceId: randomUUID(),
      reason: "x",
    });

    const graded = await gradeAnswerAndCreditTx({
      attemptId: attempt.id,
      stepIndex: 1,
      userId: user.id,
      questionId: question.id,
      isPractice: false,
      dailyCapPaise: 20_000, // 200 VM cap
      at,
      result: {
        submittedAnswer: { correctIndex: 0 },
        isCorrect: true,
        timedOut: false,
        speedBonusAwarded: false,
        comboAfter: 1,
        theoreticalVmPaise: 2000, // 20 VM - doesn't fit the remaining 10 VM
      },
    });

    expect(graded?.isCorrect).toBe(true); // still genuinely graded correct
    expect(graded?.vmAwardedPaise).toBe(0); // but credits nothing - never a partial 10 VM

    const ledgerRows = await db.select().from(vmoneyLedger).where(eq(vmoneyLedger.sourceId, question.id));
    expect(ledgerRows.length).toBe(0);
  });
});

describe("markAttemptCompleted", () => {
  it("only updates an in_progress attempt, and only once", async () => {
    const user = await seedUser();
    const { question } = await seedPublishedQuestionFromPublishedStory("complete-a");
    const edition = await insertEditionIfNew("2026-02-03", [question.id]);
    const attempt = await insertAttempt(user.id, edition!.id);

    const result = {
      accuracyPct: 100,
      bestCombo: 1,
      allCorrectBonusAwarded: true,
      rawVmEarnedPaise: 5000,
      totalVmAwardedPaise: 5000,
      dailyCapReached: false,
    };
    const first = await markAttemptCompleted(attempt.id, result);
    const second = await markAttemptCompleted(attempt.id, { ...result, totalVmAwardedPaise: 9999 });

    expect(first?.status).toBe("completed");
    expect(second).toBeNull(); // already completed, WHERE status = 'in_progress' matches nothing
  });
});

describe("sumPulseCheckVmCreditedToday", () => {
  // pulse-check-per-answer-rewards: widened to count BOTH the old
  // lump-sum-at-finish rows (sourceType pulse_check_attempt - untouched,
  // so history keeps working) and the new per-answer rows (sourceType
  // pulse_check_question) - a user with old rows from before this change
  // must still have them count against today's cap alongside new ones.
  it("sums pulse_check_attempt AND pulse_check_question credits from today, scoped to the user", async () => {
    const user = await seedUser();
    const otherUser = await seedUser();
    const now = new Date();

    await db.insert(vmoneyLedger).values([
      { userId: user.id, amountPaise: 3000, sourceType: "pulse_check_attempt", sourceId: randomUUID(), reason: "x" },
      { userId: user.id, amountPaise: 2000, sourceType: "pulse_check_question", sourceId: randomUUID(), reason: "x" },
      { userId: user.id, amountPaise: 9000, sourceType: "lesson_completion", sourceId: randomUUID(), reason: "x" }, // different source, excluded
      { userId: otherUser.id, amountPaise: 5000, sourceType: "pulse_check_question", sourceId: randomUUID(), reason: "x" }, // different user, excluded
    ]);

    const total = await sumPulseCheckVmCreditedToday(user.id, now);
    expect(total).toBe(5000);
  });

  it("returns 0 when nothing has been credited", async () => {
    const user = await seedUser();
    expect(await sumPulseCheckVmCreditedToday(user.id, new Date())).toBe(0);
  });
});

// pulse-check-per-answer-rewards: finishNonPracticeAttemptTx is now a
// SAFETY NET, not the normal crediting path (gradeAnswerAndCreditTx above
// is the real one, used at submit time) - it exists to credit any correct
// answer that's somehow missing its ledger row: an attempt that straddled
// this change's deploy (graded under the OLD code, which stored the
// theoretical amount on the answer row but never credited it until
// finish), or any other rare failed per-answer credit. These tests
// simulate that "old code" shape directly - seeding answer rows as
// already-graded-but-never-credited, exactly as a pre-deploy attempt would
// have left them - rather than going through gradeAnswerAndCreditTx, which
// would credit them immediately and defeat the point of testing the net.
describe("finishNonPracticeAttemptTx - the finish-time safety net", () => {
  async function seedGradedAnswerWithoutCredit(attemptId: string, questionId: string, stepIndex: number, vmAwardedPaise: number) {
    await insertServedAnswerIfNew({ attemptId, questionId, stepIndex, timerSeconds: 20, servedRevision: 0 });
    const [row] = await db
      .update(pulseCheckAnswers)
      .set({ isCorrect: true, timedOut: false, vmAwardedPaise, answeredAt: new Date() })
      .where(and(eq(pulseCheckAnswers.attemptId, attemptId), eq(pulseCheckAnswers.stepIndex, stepIndex)))
      .returning();
    return row!;
  }

  // The user's explicit requirement: an attempt with 2 correct answers
  // graded before deploy (no ledger rows) -> finish credits exactly 40;
  // running finish twice -> still 40.
  it("credits every correct answer missing its ledger row exactly once, and never double-credits on a second run", async () => {
    const user = await seedUser();
    const { question: q1 } = await seedPublishedQuestionFromPublishedStory("safety-net-a");
    const { question: q2 } = await seedPublishedQuestionFromPublishedStory("safety-net-b");
    const edition = await insertEditionIfNew("2026-06-01", [q1.id, q2.id]);
    const attempt = await insertAttempt(user.id, edition!.id);

    await seedGradedAnswerWithoutCredit(attempt.id, q1.id, 1, 2000);
    await seedGradedAnswerWithoutCredit(attempt.id, q2.id, 2, 2000);

    const preLedger = await db.select().from(vmoneyLedger).where(inArray(vmoneyLedger.sourceId, [q1.id, q2.id]));
    expect(preLedger.length).toBe(0); // confirms the pre-condition: graded, but genuinely uncredited

    const answerRows = await db.select().from(pulseCheckAnswers).where(eq(pulseCheckAnswers.attemptId, attempt.id));
    const toInput = () => answerRows.map((a) => ({ id: a.id, questionId: a.questionId, isCorrect: a.isCorrect, vmAwardedPaise: a.vmAwardedPaise }));

    const first = await finishNonPracticeAttemptTx({
      userId: user.id,
      attemptId: attempt.id,
      at: new Date(),
      dailyCapPaise: 20_000,
      accuracyPct: 100,
      bestCombo: 2,
      answers: toInput(),
    });

    expect(first.totalVmAwardedPaise).toBe(4000); // 2 x 20 VM = 40 VM
    expect(first.completed?.status).toBe("completed");
    const ledgerAfterFirst = await db.select().from(vmoneyLedger).where(inArray(vmoneyLedger.sourceId, [q1.id, q2.id]));
    expect(ledgerAfterFirst.length).toBe(2);

    // Running it again (mirrors finishAttempt's own idempotent-finish
    // behavior - a duplicate/racing finish call) must not double-credit.
    const second = await finishNonPracticeAttemptTx({
      userId: user.id,
      attemptId: attempt.id,
      at: new Date(),
      dailyCapPaise: 20_000,
      accuracyPct: 100,
      bestCombo: 2,
      answers: toInput(),
    });

    expect(second.totalVmAwardedPaise).toBe(4000); // still 40, not 80
    expect(second.completed).toBeNull(); // already completed - WHERE status=in_progress matched nothing
    const ledgerAfterSecond = await db.select().from(vmoneyLedger).where(inArray(vmoneyLedger.sourceId, [q1.id, q2.id]));
    expect(ledgerAfterSecond.length).toBe(2); // still exactly 2, never 4
  });

  it("stays within the daily cap under two concurrent safety-net finishes for DIFFERENT editions", async () => {
    const user = await seedUser();
    const { question: q1 } = await seedPublishedQuestionFromPublishedStory("cap-race-a");
    const { question: q2 } = await seedPublishedQuestionFromPublishedStory("cap-race-b");
    const editionA = await insertEditionIfNew("2026-06-02", [q1.id]);
    const editionB = await insertEditionIfNew("2026-06-03", [q2.id]);
    const attemptA = await insertAttempt(user.id, editionA!.id);
    const attemptB = await insertAttempt(user.id, editionB!.id);
    // Binary credit, never partial (pulse-check-per-answer-rewards) - each
    // answer claims the FULL cap by itself, so whichever commits first
    // takes it all and the second's claim can never partially fit; this is
    // what makes the total deterministic regardless of race order (unlike
    // the old lump-sum model, which clamped to a partial remainder).
    const answerA = await seedGradedAnswerWithoutCredit(attemptA.id, q1.id, 1, 10_000); // 100 VM - the whole cap
    const answerB = await seedGradedAnswerWithoutCredit(attemptB.id, q2.id, 1, 10_000); // 100 VM - together 200 VM would blow a 100 VM cap without the lock

    const at = new Date();
    const dailyCapPaise = 10_000; // 100 VM cap
    const commonInput = { userId: user.id, at, dailyCapPaise, accuracyPct: 100, bestCombo: 1 };

    const [resultA, resultB] = await Promise.all([
      finishNonPracticeAttemptTx({ ...commonInput, attemptId: attemptA.id, answers: [{ id: answerA.id, questionId: q1.id, isCorrect: true, vmAwardedPaise: 10_000 }] }),
      finishNonPracticeAttemptTx({ ...commonInput, attemptId: attemptB.id, answers: [{ id: answerB.id, questionId: q2.id, isCorrect: true, vmAwardedPaise: 10_000 }] }),
    ]);

    const totalAwarded = resultA.totalVmAwardedPaise + resultB.totalVmAwardedPaise;
    // Same D51 cap-race fix as before (Phase 5 security audit) - the lock
    // on the user's row means the second call to actually commit always
    // sees the first one's credit, so together they can never exceed the cap.
    expect(totalAwarded).toBeLessThanOrEqual(dailyCapPaise);
    expect(totalAwarded).toBe(dailyCapPaise); // whichever wins takes the full 10,000 cap; the loser gets 0
    expect([resultA.totalVmAwardedPaise, resultB.totalVmAwardedPaise].sort()).toEqual([0, dailyCapPaise]);
    expect([resultA.dailyCapReached, resultB.dailyCapReached]).toContain(true);

    const actualCredited = await sumPulseCheckVmCreditedToday(user.id, at);
    expect(actualCredited).toBe(totalAwarded);
    expect(actualCredited).toBeLessThanOrEqual(dailyCapPaise);
  });

  // The same underlying race D51 already protects against (two non-
  // practice attempts for the SAME edition, no DB-level uniqueness stops
  // it - see pulse_check_attempts_user_edition_idx's comment), now proven
  // at the per-QUESTION level the new crediting model actually uses.
  it("two attempts racing with the same uncredited question only ever credit it once", async () => {
    const user = await seedUser();
    const { question } = await seedPublishedQuestionFromPublishedStory("same-question-race");
    const edition = await insertEditionIfNew("2026-06-04", [question.id]);
    const attemptA = await insertAttempt(user.id, edition!.id);
    const attemptB = await insertAttempt(user.id, edition!.id);
    expect(attemptA.id).not.toBe(attemptB.id); // genuinely two separate rows - the race really happened
    const answerA = await seedGradedAnswerWithoutCredit(attemptA.id, question.id, 1, 20_000);
    const answerB = await seedGradedAnswerWithoutCredit(attemptB.id, question.id, 1, 20_000);

    const at = new Date();
    const dailyCapPaise = 20_000; // 200 VM cap (the real D51 default)
    const commonInput = { userId: user.id, at, dailyCapPaise, accuracyPct: 100, bestCombo: 1 };

    const [resultA, resultB] = await Promise.all([
      finishNonPracticeAttemptTx({ ...commonInput, attemptId: attemptA.id, answers: [{ id: answerA.id, questionId: question.id, isCorrect: true, vmAwardedPaise: 20_000 }] }),
      finishNonPracticeAttemptTx({ ...commonInput, attemptId: attemptB.id, answers: [{ id: answerB.id, questionId: question.id, isCorrect: true, vmAwardedPaise: 20_000 }] }),
    ]);

    const totalAwarded = resultA.totalVmAwardedPaise + resultB.totalVmAwardedPaise;
    // Exactly one of the two credits (whichever won the race) - never both.
    expect(totalAwarded).toBe(dailyCapPaise);
    expect([resultA.totalVmAwardedPaise, resultB.totalVmAwardedPaise].sort()).toEqual([0, dailyCapPaise]);

    // Only ONE ledger row for this question, not two - the unique index
    // held, it isn't just that the cap math happened to agree.
    const ledgerRows = await db.select().from(vmoneyLedger).where(eq(vmoneyLedger.sourceId, question.id));
    expect(ledgerRows.length).toBe(1);
  });

  // The user's explicit requirement (point 3 of the approved design): a
  // correct answer that's ALREADY at 0 VM (practice-shaped, or any answer
  // that simply never claimed a credit) must never be mistaken for one the
  // cap blocked - dailyCapReached only trips for an answer that claimed a
  // nonzero amount and then couldn't get it.
  it("dailyCapReached ignores already-zero-VM correct answers - never true just because a practice-shaped row is present", async () => {
    const user = await seedUser();
    const { question } = await seedPublishedQuestionFromPublishedStory("cap-reached-zero-vm");
    const edition = await insertEditionIfNew("2026-06-05", [question.id]);
    const attempt = await insertAttempt(user.id, edition!.id);
    const answer = await seedGradedAnswerWithoutCredit(attempt.id, question.id, 1, 0); // correct, but 0 VM from the start

    const result = await finishNonPracticeAttemptTx({
      userId: user.id,
      attemptId: attempt.id,
      at: new Date(),
      dailyCapPaise: 20_000,
      accuracyPct: 100,
      bestCombo: 1,
      answers: [{ id: answer.id, questionId: question.id, isCorrect: true, vmAwardedPaise: 0 }],
    });

    expect(result.totalVmAwardedPaise).toBe(0);
    expect(result.dailyCapReached).toBe(false); // not cap-blocked - it never claimed anything to begin with
  });
});

describe("getDailyCompletedAttemptCounts / getActiveUserCount", () => {
  it("buckets completed attempts by IST calendar day and counts distinct users", async () => {
    const userA = await seedUser();
    const userB = await seedUser();
    const { question } = await seedPublishedQuestionFromPublishedStory("engagement-a");
    const edition = await insertEditionIfNew("2026-03-01", [question.id]);

    // 2026-03-01T20:00:00 IST = 2026-03-01T14:30:00Z - well inside the same IST day
    const completedAtIst = new Date("2026-03-01T14:30:00.000Z");
    await db.insert(pulseCheckAttempts).values([
      { userId: userA.id, editionId: edition!.id, status: "completed", completedAt: completedAtIst },
      { userId: userB.id, editionId: edition!.id, status: "completed", completedAt: completedAtIst },
      // Same user completing a second attempt the same day must not double-count.
      { userId: userA.id, editionId: edition!.id, status: "completed", completedAt: completedAtIst },
      // An in_progress attempt must never be counted.
      { userId: userA.id, editionId: edition!.id, status: "in_progress" },
    ]);

    const counts = await getDailyCompletedAttemptCounts(istDateStartUtc(completedAtIst));
    const day = counts.find((c) => c.date === "2026-03-01");
    expect(day?.distinctUsers).toBe(2);
  });

  it("getActiveUserCount excludes deleted users", async () => {
    const before = await getActiveUserCount();
    await seedUser();
    const [deleted] = await db
      .insert(users)
      .values({ clerkUserId: `deleted_${randomUUID()}`, clerkUpdatedAt: new Date(), deletedAt: new Date() })
      .returning();

    const after = await getActiveUserCount();
    expect(after).toBe(before + 1); // only the active user counted, not the deleted one
    expect(deleted.deletedAt).not.toBeNull();
  });
});

// D51 amendment (chat history, 2026-12-01): practice mode.
describe("getCompletedAttemptForEdition - filtered to isPractice=false", () => {
  it("finds the first (non-practice) completed attempt, never a completed practice one", async () => {
    const user = await seedUser();
    const { question } = await seedPublishedQuestionFromPublishedStory("completed-filter-a");
    const edition = await insertEditionIfNew("2026-04-05", [question.id]);
    const firstAttempt = await insertAttempt(user.id, edition!.id, { isPractice: false, practiceQuestionIds: null });
    await markAttemptCompleted(firstAttempt.id, {
      accuracyPct: 100,
      bestCombo: 1,
      allCorrectBonusAwarded: true,
      rawVmEarnedPaise: 2000,
      totalVmAwardedPaise: 2000,
      dailyCapReached: false,
    });
    const practiceAttempt = await insertAttempt(user.id, edition!.id, {
      isPractice: true,
      practiceQuestionIds: [question.id],
    });
    await markPracticeAttemptCompleted(practiceAttempt.id, 100, 1);

    const result = await getCompletedAttemptForEdition(user.id, edition!.id);

    expect(result?.id).toBe(firstAttempt.id);
    expect(result?.isPractice).toBe(false);
  });

  it("returns null when only a practice attempt is completed (no first attempt yet - shouldn't happen, but proves the filter, not just ordering)", async () => {
    const user = await seedUser();
    const { question } = await seedPublishedQuestionFromPublishedStory("completed-filter-b");
    const edition = await insertEditionIfNew("2026-04-06", [question.id]);
    const practiceOnlyAttempt = await insertAttempt(user.id, edition!.id, {
      isPractice: true,
      practiceQuestionIds: [question.id],
    });
    await markPracticeAttemptCompleted(practiceOnlyAttempt.id, 100, 1);

    const result = await getCompletedAttemptForEdition(user.id, edition!.id);

    expect(result).toBeNull();
  });
});

describe("markPracticeAttemptCompleted", () => {
  it("marks the attempt completed with zeroed VM fields, regardless of accuracy", async () => {
    const user = await seedUser();
    const { question } = await seedPublishedQuestionFromPublishedStory("mark-practice-a");
    const edition = await insertEditionIfNew("2026-04-07", [question.id]);
    const attempt = await insertAttempt(user.id, edition!.id, { isPractice: true, practiceQuestionIds: [question.id] });

    const result = await markPracticeAttemptCompleted(attempt.id, 100, 3);

    expect(result?.status).toBe("completed");
    expect(result?.accuracyPct).toBe(100);
    expect(result?.bestCombo).toBe(3);
    expect(result?.totalVmAwardedPaise).toBe(0);
    expect(result?.rawVmEarnedPaise).toBe(0);
    expect(result?.allCorrectBonusAwarded).toBe(false);

    // Never inserts anything into vmoney_ledger - the structural bypass.
    const ledgerRows = await db.select().from(vmoneyLedger).where(eq(vmoneyLedger.sourceId, edition!.id));
    expect(ledgerRows.length).toBe(0);
  });

  it("is idempotent - a duplicate call for an already-completed attempt matches nothing and returns null", async () => {
    const user = await seedUser();
    const { question } = await seedPublishedQuestionFromPublishedStory("mark-practice-b");
    const edition = await insertEditionIfNew("2026-04-08", [question.id]);
    const attempt = await insertAttempt(user.id, edition!.id, { isPractice: true, practiceQuestionIds: [question.id] });
    await markPracticeAttemptCompleted(attempt.id, 50, 1);

    const second = await markPracticeAttemptCompleted(attempt.id, 100, 5);

    expect(second).toBeNull(); // WHERE status='in_progress' matched nothing the second time
  });
});
