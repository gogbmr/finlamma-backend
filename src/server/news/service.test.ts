import { beforeEach, describe, expect, it, vi } from "vitest";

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

const mockFindAdviceLikePhrases = vi.fn();
vi.mock("@/server/trading/advice-language", () => ({
  findAdviceLikePhrases: (text: unknown) => mockFindAdviceLikePhrases(text),
}));

// home-popups: markNewsStoryRead's post-read evaluateHomePopupsForUser call -
// mocked for the same "don't pull in the real db-backed module, unrelated
// to news reads" reasoning as the other mocks in this file.
const mockEvaluateHomePopupsForUser = vi.fn();
vi.mock("@/server/home-popups/service", () => ({
  NEWS_READ_HOME_POPUP_METRICS: ["news_stories_read"],
  evaluateHomePopupsForUser: (user: unknown, opts: unknown) => mockEvaluateHomePopupsForUser(user, opts),
}));

const mockPublishQuestionRowBySystem = vi.fn();
vi.mock("@/server/questions/repo", () => ({
  publishQuestionRowBySystem: (id: unknown) => mockPublishQuestionRowBySystem(id),
}));

const mockUploadObject = vi.fn();
const mockDeleteObject = vi.fn();
const mockGetCachedSignedDownloadUrl = vi.fn();
vi.mock("@/lib/s3", () => ({
  uploadObject: (key: unknown, body: unknown, contentType: unknown) => mockUploadObject(key, body, contentType),
  deleteObject: (key: unknown) => mockDeleteObject(key),
  getCachedSignedDownloadUrl: (key: unknown) => mockGetCachedSignedDownloadUrl(key),
}));

const mockDraftNewsStoryFromRaw = vi.fn();
vi.mock("./ai", () => ({
  draftNewsStoryFromRaw: (raw: unknown) => mockDraftNewsStoryFromRaw(raw),
}));

const mockFetchLatest = vi.fn();
const mockGetNewsProvider = vi.fn();
const mockGetNewsProviderKind = vi.fn();
vi.mock("./providers", () => ({
  getNewsProvider: () => mockGetNewsProvider(),
  getNewsProviderKind: () => mockGetNewsProviderKind(),
}));

const mockDeleteBookmark = vi.fn();
const mockGetExistingBookmark = vi.fn();
const mockGetExistingRead = vi.fn();
const mockGetPublishedStoryById = vi.fn();
const mockGetRawIngestedCount = vi.fn();
const mockGetStoryById = vi.fn();
const mockGetStoryStatusCounts = vi.fn();
const mockGetUndraftedRawCount = vi.fn();
const mockInsertBookmarkIfNew = vi.fn();
const mockInsertDraftStoryWithQuestion = vi.fn();
const mockInsertRawItemsIfNew = vi.fn();
const mockInsertReadIfNew = vi.fn();
const mockListActiveDeskPicks = vi.fn();
const mockListAllStories = vi.fn();
const mockListBookmarkedStoryIdsForUser = vi.fn();
const mockListPublishedStories = vi.fn();
const mockListPublishedStoriesPendingNotification = vi.fn();
const mockListReadStoryIdsForUser = vi.fn();
const mockListRecentlyEngagedNewsReaderIds = vi.fn();
const mockListRecentNewsEvents = vi.fn();
const mockListUndraftedRaw = vi.fn();
const mockGetNewsDraftFailureCounts = vi.fn();
const mockMarkRawItemSkipped = vi.fn();
const mockMarkStoryNotified = vi.fn();
const mockRecordDraftFailure = vi.fn();
const mockUpdateStoryQualityOverrideRow = vi.fn();
const mockUpdateStoryStatusRow = vi.fn();
const mockUpdateStoryTopicRow = vi.fn();
vi.mock("./repo", () => ({
  deleteBookmark: (userId: unknown, storyId: unknown) => mockDeleteBookmark(userId, storyId),
  getExistingBookmark: (userId: unknown, storyId: unknown) => mockGetExistingBookmark(userId, storyId),
  getExistingRead: (userId: unknown, storyId: unknown) => mockGetExistingRead(userId, storyId),
  getNewsDraftFailureCounts: () => mockGetNewsDraftFailureCounts(),
  getPublishedStoryById: (id: unknown) => mockGetPublishedStoryById(id),
  getRawIngestedCount: () => mockGetRawIngestedCount(),
  getStoryById: (id: unknown) => mockGetStoryById(id),
  getStoryStatusCounts: () => mockGetStoryStatusCounts(),
  getUndraftedRawCount: () => mockGetUndraftedRawCount(),
  insertBookmarkIfNew: (userId: unknown, storyId: unknown) => mockInsertBookmarkIfNew(userId, storyId),
  insertDraftStoryWithQuestion: (input: unknown) => mockInsertDraftStoryWithQuestion(input),
  insertRawItemsIfNew: (source: unknown, items: unknown) => mockInsertRawItemsIfNew(source, items),
  insertReadIfNew: (userId: unknown, storyId: unknown, dwell: unknown) =>
    mockInsertReadIfNew(userId, storyId, dwell),
  listActiveDeskPicks: () => mockListActiveDeskPicks(),
  listAllStories: () => mockListAllStories(),
  listBookmarkedStoryIdsForUser: (userId: unknown, ids: unknown) => mockListBookmarkedStoryIdsForUser(userId, ids),
  listPublishedStories: (opts: unknown) => mockListPublishedStories(opts),
  listPublishedStoriesPendingNotification: (limit: unknown) => mockListPublishedStoriesPendingNotification(limit),
  listReadStoryIdsForUser: (userId: unknown, ids: unknown) => mockListReadStoryIdsForUser(userId, ids),
  listRecentlyEngagedNewsReaderIds: (since: unknown) => mockListRecentlyEngagedNewsReaderIds(since),
  listRecentNewsEvents: (limit: unknown) => mockListRecentNewsEvents(limit),
  listUndraftedRaw: (limit: unknown) => mockListUndraftedRaw(limit),
  markRawItemSkipped: (rawId: unknown, reason: unknown, explanation: unknown) =>
    mockMarkRawItemSkipped(rawId, reason, explanation),
  markStoryNotified: (id: unknown) => mockMarkStoryNotified(id),
  recordDraftFailure: (rawId: unknown, errorSummary: unknown) => mockRecordDraftFailure(rawId, errorSummary),
  updateStoryQualityOverrideRow: (id: unknown, v: unknown) => mockUpdateStoryQualityOverrideRow(id, v),
  updateStoryStatusRow: (id: unknown, v: unknown) => mockUpdateStoryStatusRow(id, v),
  updateStoryTopicRow: (id: unknown, v: unknown) => mockUpdateStoryTopicRow(id, v),
}));

const mockNotifyUser = vi.fn();
vi.mock("@/server/notifications/service", () => ({
  notifyUser: (...args: unknown[]) => mockNotifyUser(...args),
}));

import { LlmRateLimitedError } from "@/server/llm/types";
import {
  bookmarkNewsStory,
  broadcastPendingNewsNotifications,
  draftOneRawItem,
  draftPendingStories,
  getNewsDeskPicksForApp,
  getNewsFeed,
  getNewsImageSettings,
  getNewsKpisForAdmin,
  getNewsQuizGeneratorSettings,
  getNewsStoryDetail,
  ingestLatestNews,
  markNewsStoryRead,
  removeNewsCategoryDefaultImage,
  removeNewsGenericDefaultImage,
  unbookmarkNewsStory,
  updateNewsQuizGeneratorSettings,
  updateNewsStoryStatusForAdmin,
  updateUsePublisherPhotos,
  uploadNewsCategoryDefaultImage,
  uploadNewsGenericDefaultImage,
} from "./service";
import { DEFAULT_NEWS_IMAGE_SETTINGS, DEFAULT_NEWS_QUIZ_GENERATOR_SETTINGS, type NewsQuizGeneratorSettings } from "./schemas";

const ACTOR = { id: "staff_1" };
const META = { ip: "1.2.3.4", userAgent: "test-agent" };

beforeEach(() => {
  vi.clearAllMocks();
  mockFindAdviceLikePhrases.mockReturnValue([]);
  // No bookmarks by default - existing feed/detail tests below don't need
  // to know about the A8 bookmark field at all.
  mockListBookmarkedStoryIdsForUser.mockResolvedValue(new Set());
  mockGetExistingBookmark.mockResolvedValue(null);
  // Default: first recorded failure (never triggers the "give up after 2"
  // skip path by itself) - tests that care about the give-up threshold
  // override this explicitly.
  mockRecordDraftFailure.mockResolvedValue(1);
  // news-images: a bare vi.fn() returns undefined, not a Promise - the
  // real deleteObject's .catch() cleanup call needs something awaitable.
  mockDeleteObject.mockResolvedValue(undefined);
  // fix-pulse-check-edition: succeeds by default - tests covering the
  // failure path (the question wasn't a draft when auto-publish ran)
  // override this explicitly.
  mockPublishQuestionRowBySystem.mockResolvedValue({ id: "q_1", status: "published" });
});

describe("ingestLatestNews", () => {
  it("pulls from the configured provider and inserts dedup'd, tagged with the actual provider kind", async () => {
    mockGetNewsProvider.mockReturnValue({ fetchLatest: mockFetchLatest });
    mockGetNewsProviderKind.mockReturnValue("newsdata");
    mockFetchLatest.mockResolvedValueOnce([{ externalId: "a" }]);
    mockInsertRawItemsIfNew.mockResolvedValueOnce([{ id: "raw_1" }]);

    const result = await ingestLatestNews();

    expect(result).toEqual({ inserted: 1 });
    // Proves the source tag comes from getNewsProviderKind(), never a
    // hardcoded "mock" - a real NewsData.io item must never be mislabeled.
    expect(mockInsertRawItemsIfNew).toHaveBeenCalledWith("newsdata", [{ externalId: "a" }]);
  });
});

const RAW_ITEM = {
  id: "raw_1",
  source: "mock",
  externalId: "a",
  url: "https://example.com/a",
  headline: "H",
  summary: "S",
  publishedAt: new Date("2026-09-28T04:00:00.000Z"),
  imageUrl: null,
  sourceName: null,
  draftAttempts: 0,
};

const DRAFT_OUTPUT = {
  content: {
    headline: { en: "H", hi: "H", hx: "H" },
    summary: {
      en: "This is a longer summary with well over fifteen separate words in it, on purpose, for the A-grade test case.",
      hi: "S",
      hx: "S",
    },
    body: [
      { en: "Para 1.", hi: "x", hx: "x" },
      { en: "Para 2.", hi: "x", hx: "x" },
    ],
  },
  jargon: { term: { en: "repo rate", hi: "x", hx: "x" }, explanation: { en: "x", hi: "x", hx: "x" } },
  category: "banking_rbi",
  impact: "neutral",
  question: {
    prompt: { en: "What did the RBI do?", hi: "x", hx: "x" },
    options: [
      { en: "Held the rate", hi: "x", hx: "x" },
      { en: "Raised the rate", hi: "x", hx: "x" },
      { en: "Cut the rate", hi: "x", hx: "x" },
    ],
    correctIndex: 0,
    explanation: { en: "The RBI held rates steady.", hi: "x", hx: "x" },
  },
};

describe("draftPendingStories", () => {
  it("drafts every pending raw item, quality-grading and advice-checking each one", async () => {
    mockListUndraftedRaw.mockResolvedValueOnce([RAW_ITEM]);
    mockDraftNewsStoryFromRaw.mockResolvedValueOnce({ rejected: false, draft: DRAFT_OUTPUT });
    mockInsertDraftStoryWithQuestion.mockResolvedValueOnce({ story: { id: "story_1" }, question: { id: "q_1" } });

    const result = await draftPendingStories(10);

    expect(result).toEqual({ drafted: 1, skipped: 0, failed: 0 });
    expect(mockInsertDraftStoryWithQuestion).toHaveBeenCalledWith(
      expect.objectContaining({
        rawId: "raw_1",
        category: "banking_rbi",
        outlet: "mock",
        qualityGrade: "A", // 2 paragraphs, has jargon, long-enough summary, no advice warnings
        adviceLikeWarnings: [],
        question: DRAFT_OUTPUT.question,
      }),
    );
    // fix-pulse-check-edition: the bundled question must go live in the
    // SAME moment as its story - otherwise listTodaysEligibleQuestions-
    // ByCategory (pulse-check/repo.ts) silently excludes it from every
    // day's edition forever (the real incident this traces to).
    expect(mockPublishQuestionRowBySystem).toHaveBeenCalledWith("q_1");
  });

  it("logs loudly (never throws) if the bundled question somehow wasn't a draft when auto-publish ran", async () => {
    mockListUndraftedRaw.mockResolvedValueOnce([RAW_ITEM]);
    mockDraftNewsStoryFromRaw.mockResolvedValueOnce({ rejected: false, draft: DRAFT_OUTPUT });
    mockInsertDraftStoryWithQuestion.mockResolvedValueOnce({ story: { id: "story_1" }, question: { id: "q_1" } });
    mockPublishQuestionRowBySystem.mockResolvedValueOnce(null);

    const result = await draftPendingStories(10);

    expect(result).toEqual({ drafted: 1, skipped: 0, failed: 0 });
    expect(mockLogInternalError).toHaveBeenCalledWith("news.question_publish_failed", expect.any(Error));
  });

  it("one item's AI failure is logged and skipped - never blocks the rest of the batch", async () => {
    mockListUndraftedRaw.mockResolvedValueOnce([RAW_ITEM, { ...RAW_ITEM, id: "raw_2", externalId: "b" }]);
    mockDraftNewsStoryFromRaw.mockRejectedValueOnce(new Error("model refused"));
    mockDraftNewsStoryFromRaw.mockResolvedValueOnce({ rejected: false, draft: DRAFT_OUTPUT, usage: { promptTokens: 1, completionTokens: 1 } });
    mockInsertDraftStoryWithQuestion.mockResolvedValueOnce({ story: { id: "story_2" }, question: { id: "q_2" } });

    const result = await draftPendingStories(10);

    expect(result).toEqual({ drafted: 1, skipped: 0, failed: 1 });
    expect(mockLogInternalError).toHaveBeenCalledWith("news.draft_failed", expect.any(Error));
    // fix-news-groq-drafting item 6: the failure is recorded on the raw row,
    // not just console-logged - this is what lets us give up after 2.
    expect(mockRecordDraftFailure).toHaveBeenCalledWith("raw_1", "model refused");
    // First recorded failure (mockRecordDraftFailure default returns 1) -
    // not yet at the give-up threshold, so the item stays pending, not
    // marked skipped.
    expect(mockMarkRawItemSkipped).not.toHaveBeenCalled();
  });

  it("gives up after 2 recorded draft failures, marking the raw item skipped with reason draft_failed", async () => {
    mockListUndraftedRaw.mockResolvedValueOnce([RAW_ITEM]);
    mockDraftNewsStoryFromRaw.mockRejectedValueOnce(new Error("model refused again"));
    mockRecordDraftFailure.mockResolvedValueOnce(2);

    const result = await draftPendingStories(10);

    expect(result).toEqual({ drafted: 0, skipped: 0, failed: 1 });
    expect(mockMarkRawItemSkipped).toHaveBeenCalledWith("raw_1", "draft_failed", "model refused again");
  });

  // fix-news-groq-drafting item 4: a 429 must reach Inngest's own step
  // retry/backoff, not be swallowed into a silent "failed" the way every
  // other draft error is - this is the exact bug the daily job's pacing
  // depends on being fixed.
  it("propagates a rate-limit error instead of catching it, so the caller's own retry can handle it", async () => {
    mockDraftNewsStoryFromRaw.mockRejectedValueOnce(new LlmRateLimitedError());

    await expect(draftOneRawItem(RAW_ITEM, "2026-12-01")).rejects.toBeInstanceOf(LlmRateLimitedError);
    expect(mockRecordDraftFailure).not.toHaveBeenCalled();
    expect(mockMarkRawItemSkipped).not.toHaveBeenCalled();
  });

  it("caps the quality grade at C when an advice-like phrase is found", async () => {
    mockListUndraftedRaw.mockResolvedValueOnce([RAW_ITEM]);
    mockDraftNewsStoryFromRaw.mockResolvedValueOnce({ rejected: false, draft: DRAFT_OUTPUT });
    mockFindAdviceLikePhrases.mockReturnValueOnce(["guaranteed profit"]);
    mockInsertDraftStoryWithQuestion.mockResolvedValueOnce({ story: { id: "story_1" }, question: { id: "q_1" } });

    await draftPendingStories(10);

    expect(mockInsertDraftStoryWithQuestion).toHaveBeenCalledWith(
      expect.objectContaining({ qualityGrade: "C", adviceLikeWarnings: ["guaranteed profit"] }),
    );
  });

  // Pre-publish safety gate (chat history, 2026-11-30).
  it("a rejected item is marked skipped with its reason, never drafted or published", async () => {
    mockListUndraftedRaw.mockResolvedValueOnce([RAW_ITEM]);
    mockDraftNewsStoryFromRaw.mockResolvedValueOnce({
      rejected: true,
      reason: "not_finance_related",
      explanation: "Sports story.",
    });

    const result = await draftPendingStories(10);

    expect(result).toEqual({ drafted: 0, skipped: 1, failed: 0 });
    expect(mockMarkRawItemSkipped).toHaveBeenCalledWith("raw_1", "not_finance_related", "Sports story.");
    expect(mockInsertDraftStoryWithQuestion).not.toHaveBeenCalled();
  });

  it("a rejected item never reaches the advice-language scan or quality grading", async () => {
    mockListUndraftedRaw.mockResolvedValueOnce([RAW_ITEM]);
    mockDraftNewsStoryFromRaw.mockResolvedValueOnce({
      rejected: true,
      reason: "facts_too_thin",
      explanation: "Not enough detail.",
    });

    await draftPendingStories(10);

    expect(mockFindAdviceLikePhrases).not.toHaveBeenCalled();
  });
});

describe("getNewsKpisForAdmin", () => {
  it("combines status counts with ingested/undrafted totals and the failure/skip breakdown", async () => {
    mockGetStoryStatusCounts.mockResolvedValueOnce({ draft: 2, published: 3, hidden: 1, archived: 5 });
    mockGetRawIngestedCount.mockResolvedValueOnce(10);
    mockGetUndraftedRawCount.mockResolvedValueOnce(4);
    mockGetNewsDraftFailureCounts.mockResolvedValueOnce({
      pendingRetryCount: 1,
      draftFailedCount: 2,
      budgetExhaustedCount: 3,
    });

    const kpis = await getNewsKpisForAdmin();

    expect(kpis).toEqual({
      ingestedCount: 10,
      undraftedCount: 4,
      draftCount: 2,
      publishedCount: 3,
      hiddenCount: 1,
      archivedCount: 5,
      pendingRetryCount: 1,
      draftFailedCount: 2,
      budgetExhaustedCount: 3,
    });
  });
});

describe("updateNewsStoryStatusForAdmin", () => {
  it("updates and logs previous/next status", async () => {
    mockGetStoryById.mockResolvedValueOnce({ id: "story_1", status: "draft" });
    mockUpdateStoryStatusRow.mockResolvedValueOnce({ id: "story_1", status: "published" });

    const result = await updateNewsStoryStatusForAdmin(ACTOR, "story_1", "published", META);

    expect(result.status).toBe("published");
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "news.story_status_updated",
        metadata: { previous: "draft", next: "published" },
      }),
    );
  });

  it("throws NOT_FOUND when the story doesn't exist", async () => {
    mockGetStoryById.mockResolvedValueOnce(null);

    await expect(updateNewsStoryStatusForAdmin(ACTOR, "nope", "published", META)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(mockUpdateStoryStatusRow).not.toHaveBeenCalled();
  });
});

describe("news quiz generator settings", () => {
  it("getNewsQuizGeneratorSettings falls back to defaults when unset", async () => {
    mockGetSettingJson.mockResolvedValueOnce(null);

    expect(await getNewsQuizGeneratorSettings()).toEqual(DEFAULT_NEWS_QUIZ_GENERATOR_SETTINGS);
  });

  it("updateNewsQuizGeneratorSettings persists and logs previous/next", async () => {
    mockGetSettingJson.mockResolvedValueOnce(null);
    const next = { ...DEFAULT_NEWS_QUIZ_GENERATOR_SETTINGS, questionCount: 12 };

    const result = await updateNewsQuizGeneratorSettings(ACTOR, next, META);

    expect(result).toEqual(next);
    expect(mockSetSettingJson).toHaveBeenCalledWith("news_quiz_generator", next, expect.any(String));
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({ action: "news.quiz_generator_settings_updated" }),
    );
  });

  // App asks batch, section B: the News Desk's own "toggle" gate.
  // enable-all-formats branch: all 7 real formats are app-renderable now
  // (see the it.each below), so this gate is exercised with values outside
  // the real enum - standing in for whatever gets added next before the
  // app ships a renderer for it - rather than real formats that would now
  // legitimately succeed. The `as` cast bypasses the enum's TS type
  // deliberately, same as the real gate accepting a plain `string[]` at
  // runtime - a defense-in-depth check doesn't get to assume its input was
  // already validated.
  it("refuses to enable a format the app doesn't support yet, naming it", async () => {
    const next = { ...DEFAULT_NEWS_QUIZ_GENERATOR_SETTINGS, enabledFormats: ["single_select", "not_a_real_format"] as NewsQuizGeneratorSettings["enabledFormats"] };

    await expect(updateNewsQuizGeneratorSettings(ACTOR, next, META)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      details: { unsupportedFormats: ["not_a_real_format"] },
    });
    expect(mockSetSettingJson).not.toHaveBeenCalled();
  });

  it("names every unsupported format, not just the first", async () => {
    const next = { ...DEFAULT_NEWS_QUIZ_GENERATOR_SETTINGS, enabledFormats: ["not_a_real_format", "also_not_real"] as unknown as NewsQuizGeneratorSettings["enabledFormats"] };

    await expect(updateNewsQuizGeneratorSettings(ACTOR, next, META)).rejects.toMatchObject({
      details: { unsupportedFormats: ["not_a_real_format", "also_not_real"] },
    });
  });

  it("still allows saving enabledFormats: ['single_select']", async () => {
    mockGetSettingJson.mockResolvedValueOnce(null);
    const next = { ...DEFAULT_NEWS_QUIZ_GENERATOR_SETTINGS, enabledFormats: ["single_select"] as NewsQuizGeneratorSettings["enabledFormats"] };

    const result = await updateNewsQuizGeneratorSettings(ACTOR, next, META);

    expect(result).toEqual(next);
  });

  // enable-all-formats branch: widened from just single_select - every
  // real format can now be enabled in Pulse Check's daily pool.
  it.each(["ordering", "sort_buckets", "fill_blank", "match_pairs", "spot_mistake", "number_guess"])(
    "still allows enabling %s",
    async (format) => {
      mockGetSettingJson.mockResolvedValueOnce(null);
      const next = { ...DEFAULT_NEWS_QUIZ_GENERATOR_SETTINGS, enabledFormats: [format] as NewsQuizGeneratorSettings["enabledFormats"] };

      const result = await updateNewsQuizGeneratorSettings(ACTOR, next, META);

      expect(result).toEqual(next);
    },
  );
});

const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

describe("news image settings", () => {
  describe("getNewsImageSettings", () => {
    it("falls back to defaults (usePublisherPhotos: true) when unseeded", async () => {
      mockGetSettingJson.mockResolvedValueOnce(null);

      expect(await getNewsImageSettings()).toEqual(DEFAULT_NEWS_IMAGE_SETTINGS);
    });
  });

  describe("updateUsePublisherPhotos", () => {
    it("flips the switch, preserving the existing image keys, and logs before/after", async () => {
      const current = { ...DEFAULT_NEWS_IMAGE_SETTINGS, usePublisherPhotos: true };
      mockGetSettingJson.mockResolvedValueOnce(current).mockResolvedValueOnce(current);

      const result = await updateUsePublisherPhotos(ACTOR, false, META);

      expect(result).toEqual({ ...current, usePublisherPhotos: false });
      expect(mockSetSettingJson).toHaveBeenCalledWith(
        "news_image_settings",
        { ...current, usePublisherPhotos: false },
        expect.any(String),
      );
      expect(mockLogActivity).toHaveBeenCalledWith(
        expect.objectContaining({ action: "news.use_publisher_photos_updated" }),
      );
    });
  });

  describe("uploadNewsCategoryDefaultImage", () => {
    it("rejects a file over 1MB", async () => {
      const oversized = Buffer.concat([PNG_BYTES, Buffer.alloc(1024 * 1024)]);

      await expect(
        uploadNewsCategoryDefaultImage(ACTOR, "banking_rbi", { body: oversized }, META),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
      expect(mockUploadObject).not.toHaveBeenCalled();
    });

    it("rejects a file that doesn't sniff as PNG/JPEG/WebP (byte-sniffed, not by extension/Content-Type)", async () => {
      const notAnImage = Buffer.from("<svg onload=alert(1)>");

      await expect(
        uploadNewsCategoryDefaultImage(ACTOR, "banking_rbi", { body: notAnImage }, META),
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
      expect(mockUploadObject).not.toHaveBeenCalled();
    });

    it("uploads under a category-scoped key, saves it, and cleans up the previous object", async () => {
      const current = { ...DEFAULT_NEWS_IMAGE_SETTINGS, categoryDefaultImageKeys: { ...DEFAULT_NEWS_IMAGE_SETTINGS.categoryDefaultImageKeys, banking_rbi: "news/category-defaults/banking_rbi/old.png" } };
      mockGetSettingJson.mockResolvedValueOnce(current).mockResolvedValueOnce(current);

      const result = await uploadNewsCategoryDefaultImage(ACTOR, "banking_rbi", { body: PNG_BYTES }, META);

      expect(mockUploadObject).toHaveBeenCalledWith(
        expect.stringMatching(/^news\/category-defaults\/banking_rbi\/.+\.png$/),
        PNG_BYTES,
        "image/png",
      );
      expect(result.categoryDefaultImageKeys.banking_rbi).toMatch(/^news\/category-defaults\/banking_rbi\/.+\.png$/);
      expect(mockDeleteObject).toHaveBeenCalledWith("news/category-defaults/banking_rbi/old.png");
    });
  });

  describe("removeNewsCategoryDefaultImage", () => {
    it("clears the key and deletes the S3 object", async () => {
      const current = { ...DEFAULT_NEWS_IMAGE_SETTINGS, categoryDefaultImageKeys: { ...DEFAULT_NEWS_IMAGE_SETTINGS.categoryDefaultImageKeys, banking_rbi: "news/category-defaults/banking_rbi/old.png" } };
      mockGetSettingJson.mockResolvedValueOnce(current).mockResolvedValueOnce(current);

      const result = await removeNewsCategoryDefaultImage(ACTOR, "banking_rbi", META);

      expect(result.categoryDefaultImageKeys.banking_rbi).toBeNull();
      expect(mockDeleteObject).toHaveBeenCalledWith("news/category-defaults/banking_rbi/old.png");
    });
  });

  describe("uploadNewsGenericDefaultImage / removeNewsGenericDefaultImage", () => {
    it("uploads under the generic key and saves it", async () => {
      mockGetSettingJson.mockResolvedValueOnce(DEFAULT_NEWS_IMAGE_SETTINGS).mockResolvedValueOnce(DEFAULT_NEWS_IMAGE_SETTINGS);

      const result = await uploadNewsGenericDefaultImage(ACTOR, { body: PNG_BYTES }, META);

      expect(mockUploadObject).toHaveBeenCalledWith(expect.stringMatching(/^news\/generic-default\/.+\.png$/), PNG_BYTES, "image/png");
      expect(result.genericDefaultImageKey).toMatch(/^news\/generic-default\/.+\.png$/);
    });

    it("removing clears the key and deletes the object", async () => {
      const current = { ...DEFAULT_NEWS_IMAGE_SETTINGS, genericDefaultImageKey: "news/generic-default/old.png" };
      mockGetSettingJson.mockResolvedValueOnce(current).mockResolvedValueOnce(current);

      const result = await removeNewsGenericDefaultImage(ACTOR, META);

      expect(result.genericDefaultImageKey).toBeNull();
      expect(mockDeleteObject).toHaveBeenCalledWith("news/generic-default/old.png");
    });
  });
});

const PUBLISHED_STORY = {
  id: "story_1",
  content: {
    headline: { en: "H", hi: "H", hx: "H" },
    summary: { en: "S", hi: "S", hx: "S" },
    body: [{ en: "word ".repeat(40), hi: "x", hx: "x" }], // 40 words -> 20s min read
  },
  jargon: { term: { en: "repo rate", hi: "x", hx: "x" }, explanation: { en: "x", hi: "x", hx: "x" } },
  category: "banking_rbi",
  impact: "neutral",
  outlet: "mock",
  sourceUrl: "https://example.com/a",
  featured: false,
  publishedAt: new Date("2026-09-28T04:00:00.000Z"),
  createdAt: new Date("2026-09-28T03:00:00.000Z"),
};

describe("getNewsFeed", () => {
  it("marks read stories from listReadStoryIdsForUser and shapes each preview", async () => {
    mockListPublishedStories.mockResolvedValueOnce({ data: [PUBLISHED_STORY], nextCursor: null });
    mockListReadStoryIdsForUser.mockResolvedValueOnce(new Set(["story_1"]));

    const result = await getNewsFeed("user_1", { limit: 20, cursor: null, category: null });

    expect(result.data).toHaveLength(1);
    expect(result.data[0]).toMatchObject({ id: "story_1", category: "banking_rbi", read: true });
    expect(result.nextCursor).toBeNull();
  });

  it("a story not in the read set shows read: false", async () => {
    mockListPublishedStories.mockResolvedValueOnce({ data: [PUBLISHED_STORY], nextCursor: null });
    mockListReadStoryIdsForUser.mockResolvedValueOnce(new Set());

    const result = await getNewsFeed("user_1", { limit: 20, cursor: null, category: null });

    expect(result.data[0].read).toBe(false);
  });

  // App asks batch, item A8.
  it("marks bookmarked stories from listBookmarkedStoryIdsForUser", async () => {
    mockListPublishedStories.mockResolvedValueOnce({ data: [PUBLISHED_STORY], nextCursor: null });
    mockListReadStoryIdsForUser.mockResolvedValueOnce(new Set());
    mockListBookmarkedStoryIdsForUser.mockResolvedValueOnce(new Set(["story_1"]));

    const result = await getNewsFeed("user_1", { limit: 20, cursor: null, category: null });

    expect(result.data[0].bookmarked).toBe(true);
  });

  it("a story not in the bookmarked set shows bookmarked: false", async () => {
    mockListPublishedStories.mockResolvedValueOnce({ data: [PUBLISHED_STORY], nextCursor: null });
    mockListReadStoryIdsForUser.mockResolvedValueOnce(new Set());

    const result = await getNewsFeed("user_1", { limit: 20, cursor: null, category: null });

    expect(result.data[0].bookmarked).toBe(false);
  });

  // news-images item 4: publisher photo -> category default -> generic
  // default -> null, with imageSource/imageCredit reflecting exactly
  // which one won.
  describe("image resolution", () => {
    beforeEach(() => {
      mockListReadStoryIdsForUser.mockResolvedValue(new Set());
    });

    it("uses the publisher photo when the switch is on and the story has one, crediting the outlet", async () => {
      mockGetSettingJson.mockResolvedValueOnce({ ...DEFAULT_NEWS_IMAGE_SETTINGS, usePublisherPhotos: true });
      mockListPublishedStories.mockResolvedValueOnce({
        data: [{ ...PUBLISHED_STORY, imageUrl: "https://cdn.example.com/photo.jpg" }],
        nextCursor: null,
      });

      const result = await getNewsFeed("user_1", { limit: 20, cursor: null, category: null });

      expect(result.data[0]).toMatchObject({
        imageUrl: "https://cdn.example.com/photo.jpg",
        imageSource: "publisher",
        imageCredit: "mock",
      });
      expect(mockGetCachedSignedDownloadUrl).not.toHaveBeenCalled();
    });

    // The user's explicit requirement: the kill switch must be absolute.
    it("never returns a publisher URL when the switch is off, even if the story has one", async () => {
      mockGetSettingJson.mockResolvedValueOnce({ ...DEFAULT_NEWS_IMAGE_SETTINGS, usePublisherPhotos: false });
      mockListPublishedStories.mockResolvedValueOnce({
        data: [{ ...PUBLISHED_STORY, imageUrl: "https://cdn.example.com/photo.jpg" }],
        nextCursor: null,
      });

      const result = await getNewsFeed("user_1", { limit: 20, cursor: null, category: null });

      expect(result.data[0].imageUrl).not.toBe("https://cdn.example.com/photo.jpg");
      expect(result.data[0].imageSource).not.toBe("publisher");
    });

    it("falls back to the category default when the switch is off", async () => {
      mockGetSettingJson.mockResolvedValueOnce({
        ...DEFAULT_NEWS_IMAGE_SETTINGS,
        usePublisherPhotos: false,
        categoryDefaultImageKeys: { ...DEFAULT_NEWS_IMAGE_SETTINGS.categoryDefaultImageKeys, banking_rbi: "news/category-defaults/banking_rbi/key.png" },
      });
      mockGetCachedSignedDownloadUrl.mockResolvedValueOnce("https://signed.example/banking.png");
      mockListPublishedStories.mockResolvedValueOnce({
        data: [{ ...PUBLISHED_STORY, imageUrl: "https://cdn.example.com/photo.jpg" }],
        nextCursor: null,
      });

      const result = await getNewsFeed("user_1", { limit: 20, cursor: null, category: null });

      expect(result.data[0]).toMatchObject({
        imageUrl: "https://signed.example/banking.png",
        imageSource: "category_default",
        imageCredit: null,
      });
      expect(mockGetCachedSignedDownloadUrl).toHaveBeenCalledWith("news/category-defaults/banking_rbi/key.png");
    });

    it("falls back to the generic default when there's no publisher photo and no category default", async () => {
      mockGetSettingJson.mockResolvedValueOnce({
        ...DEFAULT_NEWS_IMAGE_SETTINGS,
        usePublisherPhotos: true,
        genericDefaultImageKey: "news/generic-default/key.png",
      });
      mockGetCachedSignedDownloadUrl.mockResolvedValueOnce("https://signed.example/generic.png");
      mockListPublishedStories.mockResolvedValueOnce({ data: [PUBLISHED_STORY], nextCursor: null });

      const result = await getNewsFeed("user_1", { limit: 20, cursor: null, category: null });

      expect(result.data[0]).toMatchObject({
        imageUrl: "https://signed.example/generic.png",
        imageSource: "generic_default",
        imageCredit: null,
      });
    });

    it("is null, with a null imageSource, when nothing is available at all", async () => {
      mockGetSettingJson.mockResolvedValueOnce(DEFAULT_NEWS_IMAGE_SETTINGS);
      mockListPublishedStories.mockResolvedValueOnce({ data: [PUBLISHED_STORY], nextCursor: null });

      const result = await getNewsFeed("user_1", { limit: 20, cursor: null, category: null });

      expect(result.data[0]).toMatchObject({ imageUrl: null, imageSource: null, imageCredit: null });
    });
  });

  // Data-quality fix: a row whose `content` doesn't satisfy the contract
  // (however it got that way - direct SQL, a future write path that
  // forgets to validate, ...) must never ship `headline: undefined` to the
  // app. It's skipped and logged instead, and the rest of the page still
  // renders.
  it("skips a story with a malformed content shape and logs it, instead of shipping it broken", async () => {
    const malformedStory = { ...PUBLISHED_STORY, id: "story_bad", content: { headline: { en: "H" } } };
    mockListPublishedStories.mockResolvedValueOnce({
      data: [malformedStory, PUBLISHED_STORY],
      nextCursor: null,
    });
    mockListReadStoryIdsForUser.mockResolvedValueOnce(new Set());

    const result = await getNewsFeed("user_1", { limit: 20, cursor: null, category: null });

    expect(result.data).toHaveLength(1);
    expect(result.data[0].id).toBe("story_1");
    expect(mockLogInternalError).toHaveBeenCalledWith(
      "news.invalid_story_content_skipped",
      expect.objectContaining({ message: expect.stringContaining("story_bad") }),
    );
  });

  it("a headline that's merely blank (not missing) is also skipped", async () => {
    const blankHeadlineStory = {
      ...PUBLISHED_STORY,
      id: "story_blank",
      content: { ...PUBLISHED_STORY.content, headline: { en: "", hi: "H", hx: "H" } },
    };
    mockListPublishedStories.mockResolvedValueOnce({ data: [blankHeadlineStory], nextCursor: null });
    mockListReadStoryIdsForUser.mockResolvedValueOnce(new Set());

    const result = await getNewsFeed("user_1", { limit: 20, cursor: null, category: null });

    expect(result.data).toHaveLength(0);
  });
});

describe("getNewsStoryDetail", () => {
  it("returns full detail including a computed minReadSeconds", async () => {
    mockGetPublishedStoryById.mockResolvedValueOnce(PUBLISHED_STORY);
    mockGetExistingRead.mockResolvedValueOnce(null);

    const result = await getNewsStoryDetail("user_1", "story_1");

    expect(result.minReadSeconds).toBe(20);
    expect(result.read).toBe(false);
    expect(result.bookmarked).toBe(false);
    // news-images: same resolution as getNewsFeed (covered in depth
    // there) - this just confirms the detail endpoint is wired to it too.
    expect(result.imageUrl).toBeNull();
    expect(result.imageSource).toBeNull();
  });

  it("resolves a publisher photo here too, when the switch is on and the story has one", async () => {
    mockGetSettingJson.mockResolvedValueOnce({ ...DEFAULT_NEWS_IMAGE_SETTINGS, usePublisherPhotos: true });
    mockGetPublishedStoryById.mockResolvedValueOnce({ ...PUBLISHED_STORY, imageUrl: "https://cdn.example.com/photo.jpg" });
    mockGetExistingRead.mockResolvedValueOnce(null);

    const result = await getNewsStoryDetail("user_1", "story_1");

    expect(result).toMatchObject({
      imageUrl: "https://cdn.example.com/photo.jpg",
      imageSource: "publisher",
      imageCredit: "mock",
    });
  });

  it("reports bookmarked: true once a bookmark exists (app ask A8)", async () => {
    mockGetPublishedStoryById.mockResolvedValueOnce(PUBLISHED_STORY);
    mockGetExistingRead.mockResolvedValueOnce(null);
    mockGetExistingBookmark.mockResolvedValueOnce({ id: "bookmark_1" });

    const result = await getNewsStoryDetail("user_1", "story_1");

    expect(result.bookmarked).toBe(true);
  });

  it("throws NOT_FOUND for a draft/hidden/nonexistent story", async () => {
    mockGetPublishedStoryById.mockResolvedValueOnce(null);

    await expect(getNewsStoryDetail("user_1", "nope")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  // Data-quality fix: same guard as the feed, applied to a single story -
  // treated as not found (never a raw crash reading story.content.body
  // below) and logged so the bad row surfaces.
  it("throws NOT_FOUND (not a crash) for a story with a malformed content shape, and logs it", async () => {
    mockGetPublishedStoryById.mockResolvedValueOnce({ ...PUBLISHED_STORY, content: { headline: { en: "H" } } });

    await expect(getNewsStoryDetail("user_1", "story_1")).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(mockLogInternalError).toHaveBeenCalledWith(
      "news.invalid_story_content_skipped",
      expect.any(Error),
    );
  });
});

// App asks batch, item A8.
describe("bookmarkNewsStory", () => {
  it("bookmarks and returns { bookmarked: true }", async () => {
    mockGetPublishedStoryById.mockResolvedValueOnce(PUBLISHED_STORY);

    const result = await bookmarkNewsStory({ id: "user_1" }, "story_1");

    expect(result).toEqual({ bookmarked: true });
    expect(mockInsertBookmarkIfNew).toHaveBeenCalledWith("user_1", "story_1");
  });

  it("is idempotent - bookmarking an already-bookmarked story still returns { bookmarked: true }", async () => {
    mockGetPublishedStoryById.mockResolvedValueOnce(PUBLISHED_STORY);
    mockInsertBookmarkIfNew.mockResolvedValueOnce(null); // conflict - already bookmarked

    const result = await bookmarkNewsStory({ id: "user_1" }, "story_1");

    expect(result).toEqual({ bookmarked: true });
  });

  it("throws NOT_FOUND for a draft/hidden/nonexistent story", async () => {
    mockGetPublishedStoryById.mockResolvedValueOnce(null);

    await expect(bookmarkNewsStory({ id: "user_1" }, "nope")).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(mockInsertBookmarkIfNew).not.toHaveBeenCalled();
  });
});

describe("unbookmarkNewsStory", () => {
  it("removes the bookmark and returns { bookmarked: false }", async () => {
    const result = await unbookmarkNewsStory({ id: "user_1" }, "story_1");

    expect(result).toEqual({ bookmarked: false });
    expect(mockDeleteBookmark).toHaveBeenCalledWith("user_1", "story_1");
  });

  it("is idempotent - unbookmarking a story that isn't bookmarked still returns { bookmarked: false }, never an error", async () => {
    await expect(unbookmarkNewsStory({ id: "user_1" }, "story_1")).resolves.toEqual({ bookmarked: false });
  });
});

describe("markNewsStoryRead", () => {
  it("rejects with NEWS_READ_TOO_SOON when dwellSeconds is below the computed minimum", async () => {
    mockGetPublishedStoryById.mockResolvedValueOnce(PUBLISHED_STORY);
    mockGetExistingRead.mockResolvedValueOnce(null);

    await expect(markNewsStoryRead({ id: "user_1" }, "story_1", 5, META)).rejects.toMatchObject({
      code: "NEWS_READ_TOO_SOON",
    });
    expect(mockInsertReadIfNew).not.toHaveBeenCalled();
  });

  it("records the read and logs it when dwellSeconds meets the minimum", async () => {
    mockGetPublishedStoryById.mockResolvedValueOnce(PUBLISHED_STORY);
    mockGetExistingRead.mockResolvedValueOnce(null);
    mockInsertReadIfNew.mockResolvedValueOnce({ id: "read_1" });

    const result = await markNewsStoryRead({ id: "user_1" }, "story_1", 20, META);

    expect(result).toEqual({ read: true, alreadyRead: false });
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({ action: "news.story_read", metadata: { dwellSeconds: 20 } }),
    );
  });

  it("is idempotent - a repeat call for an already-read story returns alreadyRead: true, no new log", async () => {
    mockGetPublishedStoryById.mockResolvedValueOnce(PUBLISHED_STORY);
    mockGetExistingRead.mockResolvedValueOnce({ id: "read_1" });

    const result = await markNewsStoryRead({ id: "user_1" }, "story_1", 20, META);

    expect(result).toEqual({ read: true, alreadyRead: true });
    expect(mockInsertReadIfNew).not.toHaveBeenCalled();
    expect(mockLogActivity).not.toHaveBeenCalled();
  });

  it("throws NOT_FOUND for a story that isn't published", async () => {
    mockGetPublishedStoryById.mockResolvedValueOnce(null);

    await expect(markNewsStoryRead({ id: "user_1" }, "nope", 20, META)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});

describe("getNewsDeskPicksForApp", () => {
  it("passes through to the repo", async () => {
    mockListActiveDeskPicks.mockResolvedValueOnce([{ id: "pick_1" }]);

    expect(await getNewsDeskPicksForApp()).toHaveLength(1);
  });
});

describe("broadcastPendingNewsNotifications", () => {
  const STORY = {
    id: "story_1",
    content: {
      headline: { en: "H", hi: "H", hx: "H" },
      summary: { en: "S", hi: "S", hx: "S" },
    },
  };

  it("does nothing (never queries readers) when no story is pending", async () => {
    mockListPublishedStoriesPendingNotification.mockResolvedValueOnce([]);

    const result = await broadcastPendingNewsNotifications({ storyLimit: 5, engagementWindowDays: 30 });

    expect(mockListRecentlyEngagedNewsReaderIds).not.toHaveBeenCalled();
    expect(result).toEqual({ storiesNotified: 0, pushesSent: 0 });
  });

  it("notifies every engaged reader with the story's own headline/summary as title/body, then marks it notified", async () => {
    mockListPublishedStoriesPendingNotification.mockResolvedValueOnce([STORY]);
    mockListRecentlyEngagedNewsReaderIds.mockResolvedValueOnce(["u1", "u2"]);

    const result = await broadcastPendingNewsNotifications({ storyLimit: 5, engagementWindowDays: 30 });

    expect(mockNotifyUser).toHaveBeenCalledWith(
      "u1",
      "market_news",
      { title: STORY.content.headline, body: STORY.content.summary },
      { newsStoryId: "story_1" },
    );
    expect(mockNotifyUser).toHaveBeenCalledWith(
      "u2",
      "market_news",
      { title: STORY.content.headline, body: STORY.content.summary },
      { newsStoryId: "story_1" },
    );
    expect(mockMarkStoryNotified).toHaveBeenCalledWith("story_1");
    expect(result).toEqual({ storiesNotified: 1, pushesSent: 2 });
  });

  it("still marks a story notified even with zero engaged readers", async () => {
    mockListPublishedStoriesPendingNotification.mockResolvedValueOnce([STORY]);
    mockListRecentlyEngagedNewsReaderIds.mockResolvedValueOnce([]);

    const result = await broadcastPendingNewsNotifications({ storyLimit: 5, engagementWindowDays: 30 });

    expect(mockNotifyUser).not.toHaveBeenCalled();
    expect(mockMarkStoryNotified).toHaveBeenCalledWith("story_1");
    expect(result).toEqual({ storiesNotified: 1, pushesSent: 0 });
  });
});
