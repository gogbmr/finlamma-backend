// Integration test against an in-process PGlite database (src/test/db.ts),
// not a mock - proves the draft-only update/publish guards and
// getQuestionsByIds actually hold at the database level. Never touches the
// real Supabase database (see @/db/client's NODE_ENV=test guard).
// src/server/questions/service.test.ts covers the service layer with this
// repo mocked out.
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { roles, staffMembers, topics } from "@/db/schema";
import { createTestDb, type TestDb } from "@/test/db";
import { uniqueClerkUserId } from "@/test/fixtures";

vi.mock("@/db/client", async () => ({ db: await createTestDb() }));

const {
  deleteQuestionRow,
  getQuestionById,
  getQuestionRevision,
  getQuestionsByIds,
  hotfixQuestionRow,
  insertDraftQuestion,
  publishQuestionRow,
  publishQuestionRowBySystem,
  unpublishQuestionRow,
  updateDraftQuestion,
} = await import("./repo");
const { db } = (await import("@/db/client")) as unknown as { db: TestDb };

afterAll(async () => {
  await db.$client.close();
});

const [testRole] = await db
  .insert(roles)
  .values({ key: "super_admin", name: "Super Admin" })
  .returning();
const [testStaff] = await db
  .insert(staffMembers)
  .values({ clerkUserId: uniqueClerkUserId("questions-repo-test-staff"), roleId: testRole.id })
  .returning();
const staffId = testStaff.id;

const [testTopic] = await db
  .insert(topics)
  .values({ order: 1, name: { en: "RBI & Rates", hi: "x", hx: "x" } })
  .returning();

const PROMPT = { en: "What is a stock?", hi: "x", hx: "x" };
const EXPLANATION = { en: "A share of a company.", hi: "x", hx: "x" };

function draftInput(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    format: "single_select" as const,
    topicId: null,
    prompt: PROMPT,
    explanation: EXPLANATION,
    payload: { options: [{ en: "A", hi: "x", hx: "x" }, { en: "B", hi: "x", hx: "x" }] },
    answer: { correctIndex: 0 },
    ...overrides,
  };
}

describe("insertDraftQuestion", () => {
  it("creates a draft question", async () => {
    const created = await insertDraftQuestion(draftInput());
    expect(created.status).toBe("draft");
  });
});

describe("updateDraftQuestion", () => {
  it("updates a draft question's fields", async () => {
    const created = await insertDraftQuestion(draftInput());
    const updated = await updateDraftQuestion({
      id: created.id,
      topicId: testTopic.id,
      prompt: { en: "Updated", hi: "x", hx: "x" },
      explanation: created.explanation,
      payload: created.payload,
      answer: created.answer,
    });
    expect(updated?.prompt.en).toBe("Updated");
    expect(updated?.topicId).toBe(testTopic.id);
  });

  it("returns null (does not update) when the question is currently published", async () => {
    const created = await insertDraftQuestion(draftInput());
    await publishQuestionRow(created.id, staffId);

    const result = await updateDraftQuestion({
      id: created.id,
      topicId: null,
      prompt: { en: "Should not apply", hi: "x", hx: "x" },
      explanation: created.explanation,
      payload: created.payload,
      answer: created.answer,
    });

    expect(result).toBeNull();
    const row = await getQuestionById(created.id);
    expect(row?.prompt.en).not.toBe("Should not apply");
  });

  it("returns null for a nonexistent question", async () => {
    const result = await updateDraftQuestion({
      id: randomUUID(),
      topicId: null,
      prompt: PROMPT,
      explanation: EXPLANATION,
      payload: draftInput().payload,
      answer: draftInput().answer,
    });
    expect(result).toBeNull();
  });
});

describe("publishQuestionRow / unpublishQuestionRow", () => {
  it("publishes a draft question, stamping publishedAt/publishedBy", async () => {
    const created = await insertDraftQuestion(draftInput());

    const published = await publishQuestionRow(created.id, staffId);

    expect(published?.status).toBe("published");
    expect(published?.publishedBy).toBe(staffId);
    expect(published?.publishedAt).toBeInstanceOf(Date);
  });

  it("returns null when the question is already published (not a draft)", async () => {
    const created = await insertDraftQuestion(draftInput());
    await publishQuestionRow(created.id, staffId);

    const result = await publishQuestionRow(created.id, staffId);

    expect(result).toBeNull();
  });

  it("unpublishes a published question back to draft, clearing publishedAt/publishedBy", async () => {
    const created = await insertDraftQuestion(draftInput());
    await publishQuestionRow(created.id, staffId);

    const unpublished = await unpublishQuestionRow(created.id);

    expect(unpublished?.status).toBe("draft");
    expect(unpublished?.publishedAt).toBeNull();
    expect(unpublished?.publishedBy).toBeNull();
  });
});

// fix-pulse-check-edition: the news daily job's auto-publish path for a
// story's bundled Pulse Check question - no staff actor, so publishedBy
// stays null, but otherwise identical to publishQuestionRow (same
// revision bump + snapshot, so Pulse Check's own grading path finds a
// matching revision).
describe("publishQuestionRowBySystem", () => {
  it("publishes a draft question with publishedBy null, bumping revision to 1 and snapshotting it", async () => {
    const created = await insertDraftQuestion(draftInput());

    const published = await publishQuestionRowBySystem(created.id);

    expect(published?.status).toBe("published");
    expect(published?.publishedBy).toBeNull();
    expect(published?.publishedAt).toBeInstanceOf(Date);
    expect(published?.revision).toBe(1);

    const snapshot = await getQuestionRevision(created.id, 1);
    expect(snapshot).toMatchObject({ questionId: created.id, revision: 1 });
  });

  it("returns null when the question is already published (not a draft)", async () => {
    const created = await insertDraftQuestion(draftInput());
    await publishQuestionRowBySystem(created.id);

    const result = await publishQuestionRowBySystem(created.id);

    expect(result).toBeNull();
  });

  it("returns null for a nonexistent question", async () => {
    const result = await publishQuestionRowBySystem(randomUUID());
    expect(result).toBeNull();
  });
});

describe("deleteQuestionRow", () => {
  it("deletes a draft question", async () => {
    const created = await insertDraftQuestion(draftInput());

    const deleted = await deleteQuestionRow(created.id);

    expect(deleted?.id).toBe(created.id);
    expect(await getQuestionById(created.id)).toBeNull();
  });

  it("returns null (does not delete) when the question is currently published", async () => {
    const created = await insertDraftQuestion(draftInput());
    await publishQuestionRow(created.id, staffId);

    const result = await deleteQuestionRow(created.id);

    expect(result).toBeNull();
    expect(await getQuestionById(created.id)).not.toBeNull();
  });

  it("returns null for a nonexistent question", async () => {
    const result = await deleteQuestionRow(randomUUID());
    expect(result).toBeNull();
  });
});

describe("hotfixQuestionRow", () => {
  it("updates a published question's fields and bumps revision", async () => {
    const created = await insertDraftQuestion(draftInput());
    const published = await publishQuestionRow(created.id, staffId);
    expect(published?.revision).toBe(1);

    const fixed = await hotfixQuestionRow({
      id: created.id,
      prompt: { en: "Fixed", hi: "x", hx: "x" },
      explanation: created.explanation,
      payload: created.payload,
      answer: { correctIndex: 1 },
    });

    expect(fixed?.prompt.en).toBe("Fixed");
    expect(fixed?.answer).toEqual({ correctIndex: 1 });
    expect(fixed?.revision).toBe(2);
  });

  it("bumps revision again on a second hotfix", async () => {
    const created = await insertDraftQuestion(draftInput());
    await publishQuestionRow(created.id, staffId);
    await hotfixQuestionRow({
      id: created.id,
      prompt: created.prompt,
      explanation: created.explanation,
      payload: created.payload,
      answer: created.answer,
    });

    const second = await hotfixQuestionRow({
      id: created.id,
      prompt: created.prompt,
      explanation: created.explanation,
      payload: created.payload,
      answer: created.answer,
    });

    expect(second?.revision).toBe(3);
  });

  it("returns null (does not update) when the question is currently a draft", async () => {
    const created = await insertDraftQuestion(draftInput());

    const result = await hotfixQuestionRow({
      id: created.id,
      prompt: { en: "Should not apply", hi: "x", hx: "x" },
      explanation: created.explanation,
      payload: created.payload,
      answer: created.answer,
    });

    expect(result).toBeNull();
    const row = await getQuestionById(created.id);
    expect(row?.prompt.en).not.toBe("Should not apply");
    expect(row?.revision).toBe(0); // never published - no revision has ever gone live
  });

  it("returns null for a nonexistent question", async () => {
    const result = await hotfixQuestionRow({
      id: randomUUID(),
      prompt: PROMPT,
      explanation: EXPLANATION,
      payload: draftInput().payload,
      answer: draftInput().answer,
    });
    expect(result).toBeNull();
  });
});

// D22 (docs/ARCHITECTURE.md): every revision a question's content has ever
// had must be recoverable, not just the current one - this is what lets
// src/server/quiz-attempts/service.ts grade against the exact revision a
// learner was actually SERVED, even after a later hotfix.
describe("revision recoverability", () => {
  it("snapshots revision 1 at publish time, matching the published content exactly", async () => {
    const created = await insertDraftQuestion(draftInput());
    const published = await publishQuestionRow(created.id, staffId);

    const snapshot = await getQuestionRevision(created.id, 1);

    expect(published?.revision).toBe(1);
    expect(snapshot).toMatchObject({
      questionId: created.id,
      revision: 1,
      prompt: draftInput().prompt,
      explanation: draftInput().explanation,
      payload: draftInput().payload,
      answer: draftInput().answer,
    });
  });

  it("keeps the ORIGINAL revision's content recoverable after a hotfix changes the live row", async () => {
    const created = await insertDraftQuestion(draftInput());
    await publishQuestionRow(created.id, staffId);

    await hotfixQuestionRow({
      id: created.id,
      prompt: { en: "Fixed prompt", hi: "x", hx: "x" },
      explanation: created.explanation,
      payload: created.payload,
      answer: { correctIndex: 1 }, // the actual "wrong correct answer" fix
    });

    // The live row now reflects the fix...
    const live = await getQuestionById(created.id);
    expect(live?.answer).toEqual({ correctIndex: 1 });
    expect(live?.revision).toBe(2);

    // ...but revision 1's exact original content (including the OLD
    // answer) is still fully recoverable, not overwritten or lost.
    const original = await getQuestionRevision(created.id, 1);
    expect(original?.prompt.en).toBe(draftInput().prompt.en);
    expect(original?.answer).toEqual({ correctIndex: 0 });

    // And revision 2's own snapshot matches the new, fixed content.
    const fixed = await getQuestionRevision(created.id, 2);
    expect(fixed?.prompt.en).toBe("Fixed prompt");
    expect(fixed?.answer).toEqual({ correctIndex: 1 });
  });

  it("every past revision stays independently recoverable across several hotfixes", async () => {
    const created = await insertDraftQuestion(draftInput());
    await publishQuestionRow(created.id, staffId);
    await hotfixQuestionRow({
      id: created.id,
      prompt: created.prompt,
      explanation: created.explanation,
      payload: created.payload,
      answer: { correctIndex: 1 },
    });
    await hotfixQuestionRow({
      id: created.id,
      prompt: created.prompt,
      explanation: created.explanation,
      payload: created.payload,
      answer: { correctIndex: 0 }, // fixed back
    });

    expect((await getQuestionRevision(created.id, 1))?.answer).toEqual({ correctIndex: 0 });
    expect((await getQuestionRevision(created.id, 2))?.answer).toEqual({ correctIndex: 1 });
    expect((await getQuestionRevision(created.id, 3))?.answer).toEqual({ correctIndex: 0 });
  });

  it("returns null for a revision that was never live", async () => {
    const created = await insertDraftQuestion(draftInput());
    await publishQuestionRow(created.id, staffId);

    expect(await getQuestionRevision(created.id, 99)).toBeNull();
    expect(await getQuestionRevision(randomUUID(), 1)).toBeNull();
  });
});

describe("getQuestionsByIds", () => {
  it("returns an empty array without querying for an empty id list", async () => {
    expect(await getQuestionsByIds([])).toEqual([]);
  });

  it("returns only the questions matching the given ids, any status", async () => {
    const draft = await insertDraftQuestion(draftInput());
    const published = await insertDraftQuestion(draftInput());
    await publishQuestionRow(published.id, staffId);
    const other = await insertDraftQuestion(draftInput());

    const result = await getQuestionsByIds([draft.id, published.id]);

    expect(result.map((q) => q.id).sort()).toEqual([draft.id, published.id].sort());
    expect(result.map((q) => q.id)).not.toContain(other.id);
  });

  it("returns [] for ids that don't exist", async () => {
    const result = await getQuestionsByIds([randomUUID()]);
    expect(result).toEqual([]);
  });
});
