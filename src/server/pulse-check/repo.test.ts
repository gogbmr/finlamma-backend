// Integration test against an in-process PGlite database (src/test/db.ts),
// not a mock - never touches the real Supabase database (see @/db/client's
// NODE_ENV=test guard). Proves the edition-date uniqueness, the eligible-
// question join (published question + published story only), the answer
// step uniqueness, and the credited-today sum query actually hold at the
// database level.
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { newsRaw, newsStories, pulseCheckAttempts, questions, users, vmoneyLedger } from "@/db/schema";
import { istDateStartUtc } from "@/lib/ist-date";
import type { NewsCategory } from "@/server/news/schemas";
import { createTestDb, type TestDb } from "@/test/db";
import { uniqueClerkUserId } from "@/test/fixtures";

vi.mock("@/db/client", async () => ({ db: await createTestDb() }));

const {
  finishAttemptTx,
  getActiveUserCount,
  getAnswerByStep,
  getCompletedAttemptForEdition,
  getDailyCompletedAttemptCounts,
  getEditionByDate,
  getLatestEditionAtOrBefore,
  gradeAnswerRowIfUnanswered,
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

describe("insertServedAnswerIfNew / gradeAnswerRowIfUnanswered", () => {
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

  it("grading twice never re-scores - the second call matches nothing and the original result stands", async () => {
    const user = await seedUser();
    const { question } = await seedPublishedQuestionFromPublishedStory("grade-a");
    const edition = await insertEditionIfNew("2026-02-02", [question.id]);
    const attempt = await insertAttempt(user.id, edition!.id);
    await insertServedAnswerIfNew({ attemptId: attempt.id, questionId: question.id, stepIndex: 1, timerSeconds: 20, servedRevision: 0 });

    const firstGrade = await gradeAnswerRowIfUnanswered(attempt.id, 1, {
      submittedAnswer: { correctIndex: 0 },
      isCorrect: true,
      timedOut: false,
      speedBonusAwarded: true,
      comboAfter: 1,
      vmAwardedPaise: 5000,
    });
    const secondGrade = await gradeAnswerRowIfUnanswered(attempt.id, 1, {
      submittedAnswer: { correctIndex: 1 }, // a different (wrong) answer this time
      isCorrect: false,
      timedOut: false,
      speedBonusAwarded: false,
      comboAfter: 0,
      vmAwardedPaise: 0,
    });

    expect(firstGrade?.vmAwardedPaise).toBe(5000);
    expect(secondGrade).toBeNull(); // matched nothing - already answered

    const stored = await getAnswerByStep(attempt.id, 1);
    expect(stored?.vmAwardedPaise).toBe(5000); // unchanged by the second attempt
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
  it("sums only pulse_check_attempt-sourced credits from today, scoped to the user", async () => {
    const user = await seedUser();
    const otherUser = await seedUser();
    const now = new Date();

    await db.insert(vmoneyLedger).values([
      { userId: user.id, amountPaise: 3000, sourceType: "pulse_check_attempt", sourceId: randomUUID(), reason: "x" },
      { userId: user.id, amountPaise: 2000, sourceType: "pulse_check_attempt", sourceId: randomUUID(), reason: "x" },
      { userId: user.id, amountPaise: 9000, sourceType: "lesson_completion", sourceId: randomUUID(), reason: "x" }, // different source, excluded
      { userId: otherUser.id, amountPaise: 5000, sourceType: "pulse_check_attempt", sourceId: randomUUID(), reason: "x" }, // different user, excluded
    ]);

    const total = await sumPulseCheckVmCreditedToday(user.id, now);
    expect(total).toBe(5000);
  });

  it("returns 0 when nothing has been credited", async () => {
    const user = await seedUser();
    expect(await sumPulseCheckVmCreditedToday(user.id, new Date())).toBe(0);
  });
});

// D51 cap-race fix (Phase 5 security audit): finishAttemptTx locks the
// user's row before reading today's already-credited total, so two
// concurrent finishes for the SAME user - even across DIFFERENT editions,
// where vmoney_ledger's (userId, sourceType, sourceId) uniqueness can't
// dedupe them - must still serialize and never together exceed the daily
// cap. Same "Promise.all against real PGlite" technique as
// src/server/rewards/repo.test.ts's claimRewardTx concurrency tests, which
// this mirrors.
describe("finishAttemptTx - D51 daily VM cap concurrency", () => {
  it("stays within the daily cap under two concurrent finishes for DIFFERENT editions", async () => {
    const user = await seedUser();
    const { question: q1 } = await seedPublishedQuestionFromPublishedStory("cap-race-a");
    const { question: q2 } = await seedPublishedQuestionFromPublishedStory("cap-race-b");
    const editionA = await insertEditionIfNew("2026-04-01", [q1.id]);
    const editionB = await insertEditionIfNew("2026-04-02", [q2.id]);
    const attemptA = await insertAttempt(user.id, editionA!.id);
    const attemptB = await insertAttempt(user.id, editionB!.id);

    const at = new Date();
    const dailyCapPaise = 10_000; // 100 VM cap
    const commonInput = {
      userId: user.id,
      at,
      dailyCapPaise,
      accuracyPct: 100,
      bestCombo: 1,
      allCorrectBonusAwarded: false,
      rawVmEarnedPaise: 8_000, // 80 VM each - together 160 VM would blow the 100 VM cap without the lock
      multiplierApplied: 1,
    };

    const [resultA, resultB] = await Promise.all([
      finishAttemptTx({ ...commonInput, attemptId: attemptA.id, editionId: editionA!.id }),
      finishAttemptTx({ ...commonInput, attemptId: attemptB.id, editionId: editionB!.id }),
    ]);

    const totalAwarded = resultA.totalVmAwardedPaise + resultB.totalVmAwardedPaise;
    // This is the assertion that would fail without the fix: before the fix,
    // both calls could independently read "0 already credited" and each
    // clamp-and-credit up to the full 10,000 paise cap, awarding 16,000
    // total. With the fix, the second call to actually commit always sees
    // the first one's credit, so together they can never exceed the cap.
    expect(totalAwarded).toBeLessThanOrEqual(dailyCapPaise);
    expect(totalAwarded).toBe(dailyCapPaise); // 8000 + 8000 clamps to exactly the 10,000 cap
    expect([resultA.dailyCapReached, resultB.dailyCapReached]).toContain(true);

    // The real ledger total must match what finishAttemptTx reported -
    // proves the credit that actually landed in vmoney_ledger, not just the
    // in-memory return value, respects the cap.
    const actualCredited = await sumPulseCheckVmCreditedToday(user.id, at);
    expect(actualCredited).toBe(totalAwarded);
    expect(actualCredited).toBeLessThanOrEqual(dailyCapPaise);
  });

  it("a single finish still credits and completes normally, under the cap", async () => {
    const user = await seedUser();
    const { question } = await seedPublishedQuestionFromPublishedStory("finish-tx-solo");
    const edition = await insertEditionIfNew("2026-04-03", [question.id]);
    const attempt = await insertAttempt(user.id, edition!.id);

    const result = await finishAttemptTx({
      userId: user.id,
      attemptId: attempt.id,
      editionId: edition!.id,
      at: new Date(),
      dailyCapPaise: 20_000,
      accuracyPct: 100,
      bestCombo: 1,
      allCorrectBonusAwarded: true,
      rawVmEarnedPaise: 5_000,
      multiplierApplied: 1,
    });

    expect(result.completed?.status).toBe("completed");
    expect(result.totalVmAwardedPaise).toBe(5_000);
    expect(result.dailyCapReached).toBe(false);
  });

  // D51 amendment (chat history, 2026-12-01): there is no DB-level
  // constraint stopping two non-practice attempts from being created for
  // the SAME (userId, editionId) - pulse_check_attempts_user_edition_idx
  // (pulse_check.ts) is a plain index, not unique, and startAttempt's
  // "no in-progress, no completed yet" check is a pure application-level
  // check-then-act race a double-tap or two devices could both pass.
  // This proves the actual backstop holds anyway: vmoney_ledger's
  // (userId, sourceType, sourceId=editionId) unique index
  // (economy.ts) means both attempts target the exact same ledger slot,
  // so only whichever one's insert commits first can ever credit -
  // never both, regardless of how the cap math on the loser's side
  // happens to compute "remaining cap".
  it("two non-practice attempts racing for the SAME edition still only ever credit once, within the cap", async () => {
    const user = await seedUser();
    const { question } = await seedPublishedQuestionFromPublishedStory("same-edition-race");
    const edition = await insertEditionIfNew("2026-04-04", [question.id]);
    // Simulates the race directly - startAttempt's own check-then-act gap
    // is a service-layer concern (not this repo-level test's subject);
    // this proves the DB-level consequence of that gap actually staying
    // safe, which is the property that matters.
    const attemptA = await insertAttempt(user.id, edition!.id);
    const attemptB = await insertAttempt(user.id, edition!.id);
    expect(attemptA.id).not.toBe(attemptB.id); // genuinely two separate rows - the race really happened

    const at = new Date();
    const dailyCapPaise = 20_000; // 200 VM cap (the real D51 default)
    const commonInput = {
      userId: user.id,
      editionId: edition!.id,
      at,
      dailyCapPaise,
      accuracyPct: 100,
      bestCombo: 1,
      allCorrectBonusAwarded: false,
      rawVmEarnedPaise: 20_000, // 200 VM each - well over the cap if both somehow credited
      multiplierApplied: 1,
    };

    const [resultA, resultB] = await Promise.all([
      finishAttemptTx({ ...commonInput, attemptId: attemptA.id }),
      finishAttemptTx({ ...commonInput, attemptId: attemptB.id }),
    ]);

    const totalAwarded = resultA.totalVmAwardedPaise + resultB.totalVmAwardedPaise;
    // Exactly one of the two credits (whichever won the race) - never both,
    // never more than one attempt's worth, never over the 200 VM cap.
    expect(totalAwarded).toBe(dailyCapPaise); // 20,000 clamped from one winner's 20,000 raw
    expect([resultA.totalVmAwardedPaise, resultB.totalVmAwardedPaise].sort()).toEqual([0, dailyCapPaise]);
    expect(totalAwarded).toBeLessThanOrEqual(dailyCapPaise);

    const actualCredited = await sumPulseCheckVmCreditedToday(user.id, at);
    expect(actualCredited).toBe(totalAwarded);
    expect(actualCredited).toBeLessThanOrEqual(dailyCapPaise);

    // Only ONE ledger row for this edition, not two - the unique index
    // held, it isn't just that the cap math happened to agree.
    const ledgerRows = await db
      .select()
      .from(vmoneyLedger)
      .where(eq(vmoneyLedger.sourceId, edition!.id));
    expect(ledgerRows.length).toBe(1);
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
