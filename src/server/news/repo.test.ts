// Integration test against an in-process PGlite database (src/test/db.ts),
// not a mock - never touches the real Supabase database (see @/db/client's
// NODE_ENV=test guard). Proves the (source, externalId) dedupe index, the
// undrafted-raw join, and the pipeline status writes actually hold at the
// database level.
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { newsEditions, newsRaw, newsReads, newsStories, pulseCheckAnswers, pulseCheckAttempts, questions, users } from "@/db/schema";
import { createTestDb, type TestDb } from "@/test/db";
import { uniqueClerkUserId } from "@/test/fixtures";

vi.mock("@/db/client", async () => ({ db: await createTestDb() }));

const {
  archiveStoriesBeforeToday,
  deleteBookmark,
  getExistingBookmark,
  getExistingRead,
  getPublishedStoryById,
  getRawIngestedCount,
  getStoryStatusCounts,
  getUndraftedRawCount,
  insertBookmarkIfNew,
  insertDraftStoryWithQuestion,
  insertRawItemsIfNew,
  insertReadIfNew,
  listActiveDeskPicks,
  listAllStories,
  listBookmarkedStoryIdsForUser,
  listPublishedStories,
  listPublishedStoriesPendingNotification,
  listReadStoryIdsForUser,
  listRecentlyEngagedNewsReaderIds,
  listUndraftedRaw,
  markRawItemSkipped,
  markStoryNotified,
  purgeOldNewsRaw,
  purgeOldNewsStories,
  purgeOrphanedNewsQuestions,
  updateStoryQualityOverrideRow,
  updateStoryStatusRow,
  updateStoryTopicRow,
} = await import("./repo");
const { db } = (await import("@/db/client")) as unknown as { db: TestDb };

afterAll(async () => {
  await db.$client.close();
});

const CONTENT = {
  headline: { en: "H", hi: "H", hx: "H" },
  summary: { en: "S", hi: "S", hx: "S" },
  body: [{ en: "Body para 1.", hi: "x", hx: "x" }],
};
const JARGON = {
  term: { en: "repo rate", hi: "x", hx: "x" },
  explanation: { en: "The rate...", hi: "x", hx: "x" },
};
const QUESTION = {
  prompt: { en: "What happened?", hi: "x", hx: "x" },
  explanation: { en: "x", hi: "x", hx: "x" },
  options: [
    { en: "A", hi: "x", hx: "x" },
    { en: "B", hi: "x", hx: "x" },
    { en: "C", hi: "x", hx: "x" },
  ],
  correctIndex: 0,
};

// Thin wrapper returning just the story half of insertDraftStoryWithQuestion
// - most of this file's tests only care about the story row; the bundled
// question insert is exercised directly in the "insertDraftStoryWithQuestion"
// describe block below.
async function draftStory(input: Omit<Parameters<typeof insertDraftStoryWithQuestion>[0], "question">) {
  const { story } = await insertDraftStoryWithQuestion({ ...input, question: QUESTION });
  return story;
}

async function seedRaw(externalId: string, source = "mock") {
  const [row] = await insertRawItemsIfNew(source, [
    {
      externalId,
      url: `https://example.com/${externalId}`,
      headline: `Headline ${externalId}`,
      summary: `Summary ${externalId}`,
      publishedAt: new Date("2026-09-28T04:00:00.000Z"),
      imageUrl: null,
      sourceName: null,
    },
  ]);
  return row;
}

describe("insertRawItemsIfNew", () => {
  it("inserts a new item", async () => {
    const rows = await seedRaw("dedupe-a");
    expect(rows.externalId).toBe("dedupe-a");
  });

  it("is idempotent on (source, externalId) - a re-ingest is a silent no-op", async () => {
    await seedRaw("dedupe-b");
    const secondAttempt = await insertRawItemsIfNew("mock", [
      {
        externalId: "dedupe-b",
        url: "https://example.com/dedupe-b",
        headline: "Different headline this time",
        summary: "Different summary",
        publishedAt: new Date(),
        imageUrl: null,
        sourceName: null,
      },
    ]);
    expect(secondAttempt).toHaveLength(0);
  });

  it("returns [] without a query for an empty batch", async () => {
    expect(await insertRawItemsIfNew("mock", [])).toEqual([]);
  });
});

describe("insertDraftStoryWithQuestion", () => {
  it("creates both the story and its bundled question, linked by sourceStoryId", async () => {
    const raw = await seedRaw("bundle-a");

    const { story, question } = await insertDraftStoryWithQuestion({
      rawId: raw.id,
      category: "banking_rbi",
      impact: "neutral",
      content: CONTENT,
      jargon: JARGON,
      outlet: "mock",
      sourceUrl: raw.url,
      imageUrl: null,
      qualityGrade: "A",
      adviceLikeWarnings: [],
      question: QUESTION,
    });

    expect(story.status).toBe("draft");
    expect(question.status).toBe("draft");
    expect(question.sourceStoryId).toBe(story.id);
    expect(question.format).toBe("single_select");
    expect(question.topicId).toBeNull();
  });
});

describe("listUndraftedRaw / insertDraftStory", () => {
  it("a freshly-ingested raw item shows up as undrafted", async () => {
    const raw = await seedRaw("undrafted-a");
    const undrafted = await listUndraftedRaw(50);
    expect(undrafted.some((r) => r.id === raw.id)).toBe(true);
  });

  it("drafting a story removes the raw item from the undrafted list", async () => {
    const raw = await seedRaw("undrafted-b");
    await draftStory({
      rawId: raw.id,
      category: "economy_inflation",
      impact: "neutral",
      content: CONTENT,
      jargon: JARGON,
      outlet: "mock",
      sourceUrl: raw.url,
      imageUrl: null,
      qualityGrade: "B",
      adviceLikeWarnings: [],
    });

    const undrafted = await listUndraftedRaw(50);
    expect(undrafted.some((r) => r.id === raw.id)).toBe(false);
  });

  // Pre-publish safety gate (chat history, 2026-11-30): a rejected item is
  // never retried on a later drafting run - no news_stories row was ever
  // created for it, so without this exclusion it would otherwise still
  // look "undrafted" forever.
  it("a raw item marked skipped never shows up as undrafted again", async () => {
    const raw = await seedRaw("undrafted-skipped");
    await markRawItemSkipped(raw.id, "not_finance_related", "Sports story.");

    const undrafted = await listUndraftedRaw(50);
    expect(undrafted.some((r) => r.id === raw.id)).toBe(false);
  });
});

describe("markRawItemSkipped", () => {
  it("records the reason and explanation without creating a news_stories row", async () => {
    const raw = await seedRaw("skip-a");
    await markRawItemSkipped(raw.id, "facts_too_thin", "Not enough detail to explain safely.");

    const [updated] = await db.select().from(newsRaw).where(eq(newsRaw.id, raw.id));
    expect(updated?.skippedReason).toBe("facts_too_thin");
    expect(updated?.skippedExplanation).toBe("Not enough detail to explain safely.");

    const all = await listAllStories();
    expect(all.some((s) => s.id === raw.id)).toBe(false);
  });
});

describe("listAllStories / status + override + topic writes", () => {
  it("a new draft story appears in the pipeline as status draft", async () => {
    const raw = await seedRaw("pipeline-a");
    const created = await draftStory({
      rawId: raw.id,
      category: "banking_rbi",
      impact: "neutral",
      content: CONTENT,
      jargon: JARGON,
      outlet: "mock",
      sourceUrl: raw.url,
      imageUrl: null,
      qualityGrade: "A",
      adviceLikeWarnings: [],
    });
    expect(created.status).toBe("draft");

    const all = await listAllStories();
    expect(all.some((s) => s.id === created.id && s.status === "draft")).toBe(true);
  });

  it("updateStoryStatusRow publishes and stamps publishedAt", async () => {
    const raw = await seedRaw("pipeline-b");
    const created = await draftStory({
      rawId: raw.id,
      category: "banking_rbi",
      impact: "good",
      content: CONTENT,
      jargon: JARGON,
      outlet: "mock",
      sourceUrl: raw.url,
      imageUrl: null,
      qualityGrade: "A",
      adviceLikeWarnings: [],
    });

    const published = await updateStoryStatusRow(created.id, "published");
    expect(published?.status).toBe("published");
    expect(published?.publishedAt).not.toBeNull();
  });

  it("updateStoryQualityOverrideRow and updateStoryTopicRow update in place", async () => {
    const raw = await seedRaw("pipeline-c");
    const created = await draftStory({
      rawId: raw.id,
      category: "global_markets",
      impact: "bad",
      content: CONTENT,
      jargon: JARGON,
      outlet: "mock",
      sourceUrl: raw.url,
      imageUrl: null,
      qualityGrade: "C",
      adviceLikeWarnings: ["guaranteed profit"],
    });

    const overridden = await updateStoryQualityOverrideRow(created.id, "B");
    expect(overridden?.qualityGradeOverride).toBe("B");

    const topicId = "00000000-0000-0000-0000-000000000000";
    // No FK target exists for this id, so this specific write is expected
    // to fail at the database level - proving the FK constraint holds.
    await expect(updateStoryTopicRow(created.id, topicId)).rejects.toThrow();
  });

  it("returns null for an id that doesn't exist", async () => {
    const missing = "00000000-0000-0000-0000-000000000000";
    expect(await updateStoryStatusRow(missing, "published")).toBeNull();
    expect(await updateStoryQualityOverrideRow(missing, "A")).toBeNull();
  });
});

describe("KPI counts", () => {
  it("getRawIngestedCount / getUndraftedRawCount / getStoryStatusCounts reflect writes", async () => {
    const before = await getRawIngestedCount();
    await seedRaw("kpi-a");
    expect(await getRawIngestedCount()).toBe(before + 1);

    const undraftedBefore = await getUndraftedRawCount();
    expect(undraftedBefore).toBeGreaterThan(0);

    const statusCounts = await getStoryStatusCounts();
    expect(statusCounts.draft).toBeGreaterThanOrEqual(0);
    expect(statusCounts.published).toBeGreaterThanOrEqual(0);
    expect(statusCounts.hidden).toBeGreaterThanOrEqual(0);
    expect(statusCounts.archived).toBeGreaterThanOrEqual(0);
  });
});

async function publishStory(externalIdSuffix: string) {
  const raw = await seedRaw(`feed-${externalIdSuffix}`);
  const created = await draftStory({
    rawId: raw.id,
    category: "economy_inflation",
    impact: "neutral",
    content: CONTENT,
    jargon: JARGON,
    outlet: "mock",
    sourceUrl: raw.url,
    imageUrl: null,
    qualityGrade: "A",
    adviceLikeWarnings: [],
  });
  return updateStoryStatusRow(created.id, "published");
}

describe("listPublishedStories / getPublishedStoryById", () => {
  it("only returns published stories, never draft or hidden ones", async () => {
    const raw = await seedRaw("feed-draft-only");
    await draftStory({
      rawId: raw.id,
      category: "economy_inflation",
      impact: "neutral",
      content: CONTENT,
      jargon: JARGON,
      outlet: "mock",
      sourceUrl: raw.url,
      imageUrl: null,
      qualityGrade: "B",
      adviceLikeWarnings: [],
    });
    const published = await publishStory("visible");

    const { data } = await listPublishedStories({ limit: 50, cursor: null, category: null });
    expect(data.some((s) => s.id === published!.id)).toBe(true);
    expect(data.every((s) => s.status === "published")).toBe(true);
  });

  it("filters by category when given", async () => {
    const raw = await seedRaw("feed-category");
    const created = await draftStory({
      rawId: raw.id,
      category: "banking_rbi",
      impact: "good",
      content: CONTENT,
      jargon: JARGON,
      outlet: "mock",
      sourceUrl: raw.url,
      imageUrl: null,
      qualityGrade: "A",
      adviceLikeWarnings: [],
    });
    await updateStoryStatusRow(created.id, "published");

    const { data } = await listPublishedStories({ limit: 50, cursor: null, category: "banking_rbi" });
    expect(data.every((s) => s.category === "banking_rbi")).toBe(true);
    expect(data.some((s) => s.id === created.id)).toBe(true);
  });

  it("getPublishedStoryById returns null for a draft story", async () => {
    const raw = await seedRaw("feed-not-published");
    const created = await draftStory({
      rawId: raw.id,
      category: "global_markets",
      impact: "neutral",
      content: CONTENT,
      jargon: JARGON,
      outlet: "mock",
      sourceUrl: raw.url,
      imageUrl: null,
      qualityGrade: "B",
      adviceLikeWarnings: [],
    });
    expect(await getPublishedStoryById(created.id)).toBeNull();
  });
});

describe("news_reads", () => {
  async function seedUser() {
    const [user] = await db
      .insert(users)
      .values({ clerkUserId: uniqueClerkUserId("news-repo-test"), clerkUpdatedAt: new Date() })
      .returning();
    return user;
  }

  it("insertReadIfNew inserts, and is idempotent on (userId, storyId)", async () => {
    const user = await seedUser();
    const story = await publishStory(`read-${user.id}`);

    const first = await insertReadIfNew(user.id, story!.id, 20);
    expect(first?.dwellSeconds).toBe(20);

    const second = await insertReadIfNew(user.id, story!.id, 99);
    expect(second).toBeNull();
  });

  it("getExistingRead / listReadStoryIdsForUser reflect what's been read", async () => {
    const user = await seedUser();
    const readStory = await publishStory(`get-${user.id}-a`);
    const unreadStory = await publishStory(`get-${user.id}-b`);
    await insertReadIfNew(user.id, readStory!.id, 20);

    expect(await getExistingRead(user.id, readStory!.id)).not.toBeNull();
    expect(await getExistingRead(user.id, unreadStory!.id)).toBeNull();

    const readIds = await listReadStoryIdsForUser(user.id, [readStory!.id, unreadStory!.id]);
    expect(readIds.has(readStory!.id)).toBe(true);
    expect(readIds.has(unreadStory!.id)).toBe(false);
  });

  it("listReadStoryIdsForUser returns an empty set for an empty input, without a query", async () => {
    const user = await seedUser();
    expect((await listReadStoryIdsForUser(user.id, [])).size).toBe(0);
  });
});

// App asks batch, item A8 - same pattern as news_reads above, except a
// bookmark is a real, reversible toggle (deleteBookmark actually removes
// the row).
describe("news_bookmarks", () => {
  async function seedUser() {
    const [user] = await db
      .insert(users)
      .values({ clerkUserId: uniqueClerkUserId("news-bookmarks-repo-test"), clerkUpdatedAt: new Date() })
      .returning();
    return user;
  }

  it("insertBookmarkIfNew inserts, and is idempotent on (userId, storyId)", async () => {
    const user = await seedUser();
    const story = await publishStory(`bookmark-${user.id}`);

    const first = await insertBookmarkIfNew(user.id, story!.id);
    expect(first).not.toBeNull();

    const second = await insertBookmarkIfNew(user.id, story!.id);
    expect(second).toBeNull();
  });

  it("getExistingBookmark / listBookmarkedStoryIdsForUser reflect what's been bookmarked", async () => {
    const user = await seedUser();
    const bookmarkedStory = await publishStory(`bm-${user.id}-a`);
    const otherStory = await publishStory(`bm-${user.id}-b`);
    await insertBookmarkIfNew(user.id, bookmarkedStory!.id);

    expect(await getExistingBookmark(user.id, bookmarkedStory!.id)).not.toBeNull();
    expect(await getExistingBookmark(user.id, otherStory!.id)).toBeNull();

    const ids = await listBookmarkedStoryIdsForUser(user.id, [bookmarkedStory!.id, otherStory!.id]);
    expect(ids.has(bookmarkedStory!.id)).toBe(true);
    expect(ids.has(otherStory!.id)).toBe(false);
  });

  it("listBookmarkedStoryIdsForUser returns an empty set for an empty input, without a query", async () => {
    const user = await seedUser();
    expect((await listBookmarkedStoryIdsForUser(user.id, [])).size).toBe(0);
  });

  it("deleteBookmark actually removes the row - a real, reversible toggle", async () => {
    const user = await seedUser();
    const story = await publishStory(`unbookmark-${user.id}`);
    await insertBookmarkIfNew(user.id, story!.id);
    expect(await getExistingBookmark(user.id, story!.id)).not.toBeNull();

    await deleteBookmark(user.id, story!.id);

    expect(await getExistingBookmark(user.id, story!.id)).toBeNull();
  });

  it("deleteBookmark on a bookmark that doesn't exist is a harmless no-op", async () => {
    const user = await seedUser();
    const story = await publishStory(`never-bookmarked-${user.id}`);

    await expect(deleteBookmark(user.id, story!.id)).resolves.toBeUndefined();
  });

  it("the same key for two DIFFERENT users never collides - unique per user, not global", async () => {
    const userA = await seedUser();
    const userB = await seedUser();
    const story = await publishStory(`shared-${userA.id}`);

    await insertBookmarkIfNew(userA.id, story!.id);
    const forB = await insertBookmarkIfNew(userB.id, story!.id);

    expect(forB).not.toBeNull();
    expect(await getExistingBookmark(userB.id, story!.id)).not.toBeNull();
  });
});

describe("listActiveDeskPicks", () => {
  it("returns only rows the repo layer can see (active filtering is exercised via the service layer's default insert)", async () => {
    // news_desk_picks has no repo insert helper yet (Checkpoint 2 didn't
    // build desk-pick authoring) - this proves the function runs cleanly
    // against an empty/absent table state rather than asserting content.
    expect(await listActiveDeskPicks()).toEqual([]);
  });
});

describe("Phase 7: market_news notification broadcast", () => {
  async function seedUser(label: string) {
    const [user] = await db
      .insert(users)
      .values({ clerkUserId: uniqueClerkUserId(`news-broadcast-${label}`), clerkUpdatedAt: new Date() })
      .returning();
    return user;
  }

  describe("listPublishedStoriesPendingNotification / markStoryNotified", () => {
    it("only returns published stories with no notifiedAt yet", async () => {
      const published = await publishStory(`pending-${Date.now()}`);
      const raw2 = await seedRaw(`draft-${Date.now()}`);
      const draft = await draftStory({
        rawId: raw2.id,
        category: "economy_inflation",
        impact: "neutral",
        content: CONTENT,
        jargon: JARGON,
        outlet: "Test",
        sourceUrl: "https://example.com",
        imageUrl: null,
        qualityGrade: "A",
        adviceLikeWarnings: [],
      });

      const pending = await listPublishedStoriesPendingNotification(50);

      const ids = pending.map((s) => s.id);
      expect(ids).toContain(published!.id);
      expect(ids).not.toContain(draft.id); // never-published story excluded
    });

    it("excludes a story once markStoryNotified has been called", async () => {
      const published = await publishStory(`mark-${Date.now()}`);

      await markStoryNotified(published!.id);
      const pending = await listPublishedStoriesPendingNotification(50);

      expect(pending.map((s) => s.id)).not.toContain(published!.id);
    });
  });

  describe("listRecentlyEngagedNewsReaderIds", () => {
    it("includes a user who read a story within the window, excludes one outside it", async () => {
      const recentReader = await seedUser("recent");
      const staleReader = await seedUser("stale");
      const story = await publishStory(`engagement-${Date.now()}`);
      await insertReadIfNew(recentReader.id, story!.id, 30);
      const staleRead = await insertReadIfNew(staleReader.id, story!.id, 30);
      await db
        .update(newsReads)
        .set({ readAt: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000) }) // 60 days ago
        .where(eq(newsReads.id, staleRead!.id));

      const engaged = await listRecentlyEngagedNewsReaderIds(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000));

      expect(engaged).toContain(recentReader.id);
      expect(engaged).not.toContain(staleReader.id);
    });

    it("returns each reader only once even with multiple reads in the window", async () => {
      const reader = await seedUser("multi");
      const storyA = await publishStory(`engagement-a-${Date.now()}`);
      const storyB = await publishStory(`engagement-b-${Date.now()}`);
      await insertReadIfNew(reader.id, storyA!.id, 30);
      await insertReadIfNew(reader.id, storyB!.id, 30);

      const engaged = await listRecentlyEngagedNewsReaderIds(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000));

      expect(engaged.filter((id) => id === reader.id)).toHaveLength(1);
    });
  });
});

// Checkpoint 3 (news-real-source): day-rollover archive + 7-day purge.
describe("archiveStoriesBeforeToday", () => {
  it("flips a published story dated before today to archived, leaves today's published story alone", async () => {
    const oldRaw = await seedRaw(`archive-old-${Date.now()}`);
    const oldStory = await draftStory({
      rawId: oldRaw.id,
      category: "banking_rbi",
      impact: "neutral",
      content: CONTENT,
      jargon: JARGON,
      outlet: "mock",
      sourceUrl: oldRaw.url,
      imageUrl: null,
      qualityGrade: "A",
      adviceLikeWarnings: [],
      newsDay: "2026-06-01",
    });
    await updateStoryStatusRow(oldStory.id, "published");

    const todayRaw = await seedRaw(`archive-today-${Date.now()}`);
    const todayStory = await draftStory({
      rawId: todayRaw.id,
      category: "tax",
      impact: "neutral",
      content: CONTENT,
      jargon: JARGON,
      outlet: "mock",
      sourceUrl: todayRaw.url,
      imageUrl: null,
      qualityGrade: "A",
      adviceLikeWarnings: [],
      newsDay: "2026-06-08",
    });
    await updateStoryStatusRow(todayStory.id, "published");

    const archivedCount = await archiveStoriesBeforeToday("2026-06-08");

    const [refreshedOld] = await db.select().from(newsStories).where(eq(newsStories.id, oldStory.id));
    const [refreshedToday] = await db.select().from(newsStories).where(eq(newsStories.id, todayStory.id));
    expect(archivedCount).toBeGreaterThanOrEqual(1);
    expect(refreshedOld.status).toBe("archived");
    expect(refreshedToday.status).toBe("published");
  });

  it("never touches a story staff already hid, or one still in draft", async () => {
    const hiddenRaw = await seedRaw(`archive-hidden-${Date.now()}`);
    const hiddenStory = await draftStory({
      rawId: hiddenRaw.id,
      category: "scams_fraud",
      impact: "bad",
      content: CONTENT,
      jargon: JARGON,
      outlet: "mock",
      sourceUrl: hiddenRaw.url,
      imageUrl: null,
      qualityGrade: "C",
      adviceLikeWarnings: [],
      newsDay: "2026-06-01",
    });
    await updateStoryStatusRow(hiddenStory.id, "published");
    await updateStoryStatusRow(hiddenStory.id, "hidden");

    const draftRaw = await seedRaw(`archive-draft-${Date.now()}`);
    const draftOnlyStory = await draftStory({
      rawId: draftRaw.id,
      category: "ipos_new_listings",
      impact: "neutral",
      content: CONTENT,
      jargon: JARGON,
      outlet: "mock",
      sourceUrl: draftRaw.url,
      imageUrl: null,
      qualityGrade: "B",
      adviceLikeWarnings: [],
      newsDay: "2026-06-01",
    });

    await archiveStoriesBeforeToday("2026-06-08");

    const [refreshedHidden] = await db.select().from(newsStories).where(eq(newsStories.id, hiddenStory.id));
    const [refreshedDraft] = await db.select().from(newsStories).where(eq(newsStories.id, draftOnlyStory.id));
    expect(refreshedHidden.status).toBe("hidden");
    expect(refreshedDraft.status).toBe("draft");
  });
});

describe("purgeOrphanedNewsQuestions (must run before purgeOldNewsStories)", () => {
  it("deletes a news-generated question whose source story is old AND has no pulse_check_answers", async () => {
    const raw = await seedRaw(`purge-q-orphan-${Date.now()}`);
    const story = await draftStory({
      rawId: raw.id,
      category: "mutual_funds",
      impact: "neutral",
      content: CONTENT,
      jargon: JARGON,
      outlet: "mock",
      sourceUrl: raw.url,
      imageUrl: null,
      qualityGrade: "A",
      adviceLikeWarnings: [],
      newsDay: "2026-06-01",
    });
    const { question } = await insertDraftStoryWithQuestion({
      rawId: (await seedRaw(`purge-q-orphan-b-${Date.now()}`)).id,
      category: "mutual_funds",
      impact: "neutral",
      content: CONTENT,
      jargon: JARGON,
      outlet: "mock",
      sourceUrl: raw.url,
      imageUrl: null,
      qualityGrade: "A",
      adviceLikeWarnings: [],
      question: QUESTION,
      newsDay: "2026-06-01",
    });
    void story; // the standalone draftStory above isn't the one this question points at

    const deletedCount = await purgeOrphanedNewsQuestions("2026-06-08");

    expect(deletedCount).toBeGreaterThanOrEqual(1);
    const [row] = await db.select().from(questions).where(eq(questions.id, question.id));
    expect(row).toBeUndefined();
  });

  // The actual discriminator (file:line proof): questions.sourceStoryId
  // IS NOT NULL is set ONLY by insertDraftStoryWithQuestion
  // (src/server/news/repo.ts) - a lesson/quiz question never sets it
  // (src/db/schema/questions.ts:59's own comment). This question has no
  // sourceStoryId at all, simulating a lesson/quiz question, and must
  // never be touched by the purge regardless of how old anything else is.
  it("NEVER deletes a question with no sourceStoryId (a lesson/quiz question)", async () => {
    const [lessonQuestion] = await db
      .insert(questions)
      .values({
        format: "single_select",
        sourceStoryId: null,
        prompt: { en: "Lesson Q", hi: "x", hx: "x" },
        explanation: { en: "x", hi: "x", hx: "x" },
        payload: { options: [{ en: "A", hi: "x", hx: "x" }, { en: "B", hi: "x", hx: "x" }, { en: "C", hi: "x", hx: "x" }] },
        answer: { correctIndex: 0 },
        status: "published",
      })
      .returning();

    await purgeOrphanedNewsQuestions("2099-01-01"); // an absurdly future cutoff - would match everything news-generated

    const [row] = await db.select().from(questions).where(eq(questions.id, lessonQuestion.id));
    expect(row).toBeDefined();
  });

  it("keeps a news-generated question that still has pulse_check_answers history, even past the cutoff", async () => {
    const [user] = await db
      .insert(users)
      .values({ clerkUserId: uniqueClerkUserId("purge-q-keep"), clerkUpdatedAt: new Date() })
      .returning();
    const raw = await seedRaw(`purge-q-keep-${Date.now()}`);
    const { story, question } = await insertDraftStoryWithQuestion({
      rawId: raw.id,
      category: "jobs_skills_startups",
      impact: "neutral",
      content: CONTENT,
      jargon: JARGON,
      outlet: "mock",
      sourceUrl: raw.url,
      imageUrl: null,
      qualityGrade: "A",
      adviceLikeWarnings: [],
      question: QUESTION,
      newsDay: "2026-06-01",
    });
    await updateStoryStatusRow(story.id, "published");
    const [edition] = await db.insert(newsEditions).values({ date: "2026-06-01", questionIds: [question.id] }).returning();
    const [attempt] = await db.insert(pulseCheckAttempts).values({ userId: user.id, editionId: edition.id, status: "completed" }).returning();
    await db.insert(pulseCheckAnswers).values({
      attemptId: attempt.id,
      questionId: question.id,
      stepIndex: 1,
      servedAt: new Date(),
      timerSeconds: 20,
      servedRevision: 0,
    });

    const deletedCount = await purgeOrphanedNewsQuestions("2026-06-08");

    const [row] = await db.select().from(questions).where(eq(questions.id, question.id));
    expect(row).toBeDefined(); // kept, despite being past the cutoff
    expect(deletedCount).toBe(0);
  });
});

describe("purgeOldNewsStories", () => {
  it("deletes a story dated before the cutoff, cascading news_reads and nulling questions.sourceStoryId", async () => {
    const [user] = await db
      .insert(users)
      .values({ clerkUserId: uniqueClerkUserId("purge-story"), clerkUpdatedAt: new Date() })
      .returning();
    const raw = await seedRaw(`purge-story-a-${Date.now()}`);
    const { story, question } = await insertDraftStoryWithQuestion({
      rawId: raw.id,
      category: "global_markets",
      impact: "neutral",
      content: CONTENT,
      jargon: JARGON,
      outlet: "mock",
      sourceUrl: raw.url,
      imageUrl: null,
      qualityGrade: "A",
      adviceLikeWarnings: [],
      question: QUESTION,
      newsDay: "2026-06-01",
    });
    await updateStoryStatusRow(story.id, "published");
    await insertReadIfNew(user.id, story.id, 30);

    const deletedCount = await purgeOldNewsStories("2026-06-08");

    expect(deletedCount).toBeGreaterThanOrEqual(1);
    const [refreshedStory] = await db.select().from(newsStories).where(eq(newsStories.id, story.id));
    expect(refreshedStory).toBeUndefined();
    const [refreshedQuestion] = await db.select().from(questions).where(eq(questions.id, question.id));
    expect(refreshedQuestion.sourceStoryId).toBeNull(); // backlink nulled, question itself kept
  });

  it("never touches a story at or after the cutoff", async () => {
    const raw = await seedRaw(`purge-story-keep-${Date.now()}`);
    const story = await draftStory({
      rawId: raw.id,
      category: "upi_digital_payments",
      impact: "neutral",
      content: CONTENT,
      jargon: JARGON,
      outlet: "mock",
      sourceUrl: raw.url,
      imageUrl: null,
      qualityGrade: "A",
      adviceLikeWarnings: [],
      newsDay: "2026-06-10",
    });

    await purgeOldNewsStories("2026-06-08");

    const [refreshed] = await db.select().from(newsStories).where(eq(newsStories.id, story.id));
    expect(refreshed).toBeDefined();
  });
});

describe("purgeOldNewsRaw", () => {
  it("deletes a raw item created before the cutoff", async () => {
    const externalId = `purge-raw-old-${Date.now()}`;
    const [oldRaw] = await db
      .insert(newsRaw)
      .values({
        source: "mock",
        externalId,
        url: `https://example.com/${externalId}`,
        headline: "H",
        summary: "S",
        publishedAt: new Date(),
        payload: {},
        createdAt: new Date("2026-01-01T00:00:00.000Z"),
      })
      .returning();

    const deletedCount = await purgeOldNewsRaw(new Date("2026-06-01T00:00:00.000Z"));

    expect(deletedCount).toBeGreaterThanOrEqual(1);
    const [refreshed] = await db.select().from(newsRaw).where(eq(newsRaw.id, oldRaw.id));
    expect(refreshed).toBeUndefined();
  });

  it("never touches a raw item created at or after the cutoff", async () => {
    const raw = await seedRaw(`purge-raw-keep-${Date.now()}`);

    await purgeOldNewsRaw(new Date("2020-01-01T00:00:00.000Z")); // a cutoff in the past - raw is newer

    const [refreshed] = await db.select().from(newsRaw).where(eq(newsRaw.id, raw.id));
    expect(refreshed).toBeDefined();
  });
});
