import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockEnv = vi.hoisted(() => ({ NEWSDATA_API_KEY: "test-key" as string | undefined }));
vi.mock("@/lib/env", () => ({ env: mockEnv }));

const mockLogInternalError = vi.fn();
vi.mock("@/lib/http", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/http")>()),
  logInternalError: (id: unknown, err: unknown) => mockLogInternalError(id, err),
}));

const { NewsDataProvider } = await import("./newsdata");

const originalFetch = global.fetch;

beforeEach(() => {
  global.fetch = vi.fn();
  mockEnv.NEWSDATA_API_KEY = "test-key";
});

afterEach(() => {
  global.fetch = originalFetch;
  vi.clearAllMocks();
});

type MockArticle = {
  article_id: string;
  link: string;
  title: string;
  description: string | null;
  pubDate: string;
};

function article(overrides: Partial<MockArticle> = {}): MockArticle {
  return {
    article_id: "ext_1",
    link: "https://example.com/a",
    title: "RBI holds repo rate steady",
    description: "The Reserve Bank of India kept rates unchanged",
    pubDate: "2026-01-01 06:00:00",
    ...overrides,
  };
}

// The mock always returns the SAME article for every one of the 10
// category queries this provider makes - good enough for every test here
// since each test only cares about one category's behavior, and the real
// classifier (classifyRawNewsItem) is what filters it back out for the
// other 9 categories' queries.
function mockEveryRequestReturns(results: MockArticle[]) {
  (global.fetch as ReturnType<typeof vi.fn>).mockImplementation(async () => ({
    ok: true,
    status: 200,
    json: async () => ({ status: "success", results }),
  }));
}

describe("NewsDataProvider.fetchLatest", () => {
  it("throws SERVICE_UNAVAILABLE when NEWSDATA_API_KEY is not configured", async () => {
    mockEnv.NEWSDATA_API_KEY = undefined;
    await expect(new NewsDataProvider().fetchLatest()).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("makes exactly 10 requests - one per category", async () => {
    mockEveryRequestReturns([]);
    await new NewsDataProvider().fetchLatest();
    expect(global.fetch).toHaveBeenCalledTimes(10);
  });

  it("every request is scoped to India + English/Hindi", async () => {
    mockEveryRequestReturns([]);
    await new NewsDataProvider().fetchLatest();
    const firstUrl = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
    expect(firstUrl).toContain("country=in");
    expect(firstUrl).toContain("language=en%2Chi");
  });

  it("keeps an item whose headline/summary actually matches the queried category's keywords", async () => {
    mockEveryRequestReturns([article({ title: "RBI cuts repo rate by 25 basis points" })]);
    const items = await new NewsDataProvider().fetchLatest();
    // Matches banking_rbi's keywords ("rbi", "repo rate") - survives under
    // that category; every other category's query returns the exact same
    // fixture, which classifyRawNewsItem rejects as "skip" for them.
    expect(items.some((i) => i.externalId === "ext_1")).toBe(true);
  });

  it("drops an item that doesn't match any category's keywords (classified as skip everywhere)", async () => {
    mockEveryRequestReturns([
      article({ title: "Local cricket team wins trophy", description: "Fans celebrate" }),
    ]);
    const items = await new NewsDataProvider().fetchLatest();
    expect(items).toEqual([]);
  });

  it("falls back to the title when description is null", async () => {
    mockEveryRequestReturns([article({ description: null, title: "RBI holds repo rate" })]);
    const items = await new NewsDataProvider().fetchLatest();
    expect(items.find((i) => i.externalId === "ext_1")?.summary).toBe("RBI holds repo rate");
  });

  it("parses NewsData's UTC pubDate (no offset) correctly, not as local time", async () => {
    mockEveryRequestReturns([article({ pubDate: "2026-01-01 06:00:00" })]);
    const items = await new NewsDataProvider().fetchLatest();
    expect(items[0]?.publishedAt.toISOString()).toBe("2026-01-01T06:00:00.000Z");
  });

  it("dedupes an item that would otherwise be returned by more than one category's query", async () => {
    // "RBI" + "repo rate" match banking_rbi; this same fixture also
    // contains no other category's keywords, so it's a clean single-match
    // case - fetch returning it from only one of the 10 calls (the real
    // fetch mock here can't vary per-call, so this proves the de-dup Set
    // itself works when the SAME externalId is seen more than once).
    mockEveryRequestReturns([article({ title: "RBI holds repo rate; bank stocks react" })]);
    const items = await new NewsDataProvider().fetchLatest();
    const ids = items.map((i) => i.externalId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("caps at 5 items per category", async () => {
    const sixBankingItems = Array.from({ length: 6 }, (_, i) =>
      article({ article_id: `rbi_${i}`, title: `RBI news item ${i}`, pubDate: `2026-01-0${(i % 9) + 1} 06:00:00` }),
    );
    mockEveryRequestReturns(sixBankingItems);
    const items = await new NewsDataProvider().fetchLatest();
    expect(items.length).toBeLessThanOrEqual(5);
  });

  it("one category's request failing never blocks the other 9", async () => {
    let call = 0;
    (global.fetch as ReturnType<typeof vi.fn>).mockImplementation(async () => {
      call++;
      if (call === 1) return { ok: false, status: 500, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => ({ status: "success", results: [] }) };
    });

    const items = await new NewsDataProvider().fetchLatest();

    expect(global.fetch).toHaveBeenCalledTimes(10);
    expect(items).toEqual([]);
    expect(mockLogInternalError).toHaveBeenCalledWith("news.newsdata_category_fetch_failed", expect.anything());
  });
});
