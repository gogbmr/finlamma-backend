import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { logInternalError } from "@/lib/http";
import { CATEGORY_KEYWORDS, capPerCategory, classifyRawNewsItem } from "../classify";
import type { NewsCategory } from "../schemas";
import { PublisherImageUrlSchema } from "../schemas";
import type { NewsProvider, RawNewsItem } from "./types";

const NEWSDATA_LATEST_URL = "https://newsdata.io/api/1/latest";
const CATEGORY_ORDER = Object.keys(CATEGORY_KEYWORDS) as NewsCategory[];

type NewsDataArticle = {
  article_id: string;
  link: string;
  title: string;
  description: string | null;
  pubDate: string; // "YYYY-MM-DD HH:MM:SS", always UTC per pubDateTZ - see parsePubDate below
  // news-images: confirmed present on our plan via a real test call
  // (see the PR description for a full sample response) - nullable, the
  // publisher's own article photo.
  image_url?: string | null;
  // The human-readable publisher name ("The Times Of India") - source_id
  // ("toi") is the fallback when this is absent, since it's at least a
  // stable short label, never the provider key this file's own NewsProvider
  // implementation is tagged with ("newsdata").
  source_name?: string | null;
  source_id?: string | null;
};

// news-images: validates+normalizes a vendor image URL to what
// RawNewsItem.imageUrl promises (https-only, sane length) or null - never
// throws, since one article's bad/missing image must never block
// ingesting the rest of the batch.
function resolveImageUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const parsed = PublisherImageUrlSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

// news-images: source_name -> source_id -> the article URL's own domain
// (NewsData always includes `link`, so this never actually falls through
// to null in practice) - resolved ONCE here, where the full raw article is
// still in scope, never re-derived downstream. This becomes the story's
// outlet at draft time (service.ts), replacing the old always-"newsdata"
// value with the real publisher a learner is reading.
function resolveSourceName(article: NewsDataArticle): string | null {
  if (article.source_name) return article.source_name;
  if (article.source_id) return article.source_id;
  try {
    return new URL(article.link).hostname;
  } catch {
    return null;
  }
}

type NewsDataResponse = {
  status: string;
  results?: NewsDataArticle[];
};

// NewsData.io's pubDate has no "T"/"Z"/offset (e.g. "2026-05-04 06:08:09")
// and Node's Date parser treats that shape as LOCAL time, not UTC - but
// NewsData's own pubDateTZ field (not fetched here, not needed) confirms
// it's always UTC. Force the correct interpretation explicitly rather than
// let it silently drift by the server's local offset.
function parsePubDate(pubDate: string): Date {
  return new Date(`${pubDate.replace(" ", "T")}Z`);
}

// One query per category (10 total, 1 NewsData.io credit each - see
// Checkpoint 2's credit accounting in chat) - country=in + language=en,hi
// so every query is already scoped to India, English/Hindi coverage before
// the keyword match even runs. `q` ORs this category's keywords together;
// NewsData's `q` matches title/content/URL/meta, which is intentionally
// loose - classifyRawNewsItem below is what actually confirms relevance
// against just the headline/description text, never trusted from the
// query match alone.
function buildQueryUrl(category: NewsCategory): string {
  const q = CATEGORY_KEYWORDS[category].join(" OR ");
  const params = new URLSearchParams({
    apikey: env.NEWSDATA_API_KEY ?? "",
    country: "in",
    language: "en,hi",
    q,
    size: "10",
  });
  return `${NEWSDATA_LATEST_URL}?${params.toString()}`;
}

async function fetchCategoryCandidates(category: NewsCategory): Promise<RawNewsItem[]> {
  const response = await fetch(buildQueryUrl(category));
  if (!response.ok) {
    throw new Error(`NewsData.io returned ${response.status} for category "${category}"`);
  }
  const body = (await response.json()) as NewsDataResponse;
  if (body.status !== "success" || !body.results) {
    throw new Error(`NewsData.io response for category "${category}" was not a success: ${JSON.stringify(body)}`);
  }

  const items: RawNewsItem[] = body.results.map((article) => ({
    externalId: article.article_id,
    url: article.link,
    headline: article.title,
    summary: article.description ?? article.title,
    publishedAt: parsePubDate(article.pubDate),
    imageUrl: resolveImageUrl(article.image_url),
    sourceName: resolveSourceName(article),
  }));
  return items.filter((item) => classifyRawNewsItem(item, category) === category);
}

// D50 (docs/ARCHITECTURE.md), Phase 1 (news-real-source): the real vendor.
// Classification and the 5/category cap both happen in here, before
// fetchLatest() ever returns - the same "a provider's job is to hand back
// raw items, vendor-specific fetching/filtering stays inside it" contract
// MockNewsProvider already satisfies (ingestLatestNews, service.ts, never
// changes regardless of which provider is configured). news_raw therefore
// never accumulates more than 50 candidates/day even before drafting.
export class NewsDataProvider implements NewsProvider {
  async fetchLatest(): Promise<RawNewsItem[]> {
    if (!env.NEWSDATA_API_KEY) {
      throw new AppError("SERVICE_UNAVAILABLE", "NEWSDATA_API_KEY is not configured");
    }

    const byCategory = new Map<NewsCategory, RawNewsItem[]>();
    const seenExternalIds = new Set<string>();

    for (const category of CATEGORY_ORDER) {
      let candidates: RawNewsItem[];
      try {
        candidates = await fetchCategoryCandidates(category);
      } catch (err) {
        // One category's fetch failing never blocks the other 9 - same
        // "one bad item never blocks the batch" pattern as
        // draftPendingStories (service.ts). That category contributes 0
        // items today; never padded or invented.
        logInternalError("news.newsdata_category_fetch_failed", err);
        continue;
      }

      const fresh = candidates.filter((item) => !seenExternalIds.has(item.externalId));
      for (const item of fresh) seenExternalIds.add(item.externalId);
      if (fresh.length > 0) byCategory.set(category, fresh);
    }

    const capped = capPerCategory(byCategory, 5);
    return [...capped.values()].flat();
  }
}
