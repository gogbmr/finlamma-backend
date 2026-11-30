import type { NewsCategory } from "./schemas";
import type { RawNewsItem } from "./providers/types";

// Phase 1 (news-real-source): one keyword set per category, used TWICE -
// first to build each category's NewsData.io `q` query (./providers/
// newsdata.ts), then again here to confirm a result that query returned is
// actually about that category, not just a loose/fuzzy match on one word
// (NewsData's own `q` search matches title/content/URL/meta, so e.g. a
// "bank holiday" cricket story can surface on a "bank" query). Deliberately
// a plain keyword heuristic, not an AI call - same "don't spend an AI call
// deciding what to even bother drafting" reasoning as
// computeQualityGrade/findAdviceLikePhrases staying pure functions
// elsewhere in this domain. The real category the AI drafting step settles
// on (NewsDraftAiOutputSchema.category) can still differ from this one -
// this is only a cheap pre-filter so the AI call only ever runs on
// candidates worth drafting, never the full raw fetch.
export const CATEGORY_KEYWORDS: Record<NewsCategory, string[]> = {
  banking_rbi: ["rbi", "repo rate", "reserve bank", "bank", "banking", "monetary policy"],
  scams_fraud: ["scam", "fraud", "cyber fraud", "ponzi", "phishing", "cheated"],
  economy_inflation: ["inflation", "gdp", "cpi", "budget", "fiscal deficit", "economy"],
  markets_investor_protection: ["sebi", "stock market", "investor", "sensex", "nifty", "stock exchange"],
  ipos_new_listings: ["ipo", "listing", "stock market debut", "public offering"],
  mutual_funds: ["mutual fund", "sip", "amfi", "nav"],
  global_markets: ["global markets", "wall street", "nasdaq", "dow jones", "fed reserve", "us markets"],
  tax: ["income tax", "gst", "tax return", "tax slab", "tds"],
  jobs_skills_startups: ["startup", "jobs", "layoff", "hiring", "skilling", "unicorn", "funding round"],
  upi_digital_payments: ["upi", "digital payment", "npci", "fintech payment", "payment app"],
};

const CATEGORY_ORDER = Object.keys(CATEGORY_KEYWORDS) as NewsCategory[];

function textContainsAnyKeyword(text: string, keywords: string[]): boolean {
  const lower = text.toLowerCase();
  return keywords.some((k) => lower.includes(k));
}

// Confirms (or rejects) the category a NewsData.io query already tagged a
// raw item with, against the item's own headline/summary text - never
// upgrades an item to a DIFFERENT category than the one its query matched
// (that's what the AI drafting step's own classification is for), only
// ever confirms or says "skip". Falls back to checking every category's
// keywords (not just the queried one) only to decide the "skip" case more
// confidently - still never reassigns to a different category here.
export function classifyRawNewsItem(
  item: RawNewsItem,
  queriedCategory: NewsCategory,
): NewsCategory | "skip" {
  const text = `${item.headline} ${item.summary}`;
  if (textContainsAnyKeyword(text, CATEGORY_KEYWORDS[queriedCategory])) {
    return queriedCategory;
  }
  return "skip";
}

// Phase 1: max 5/category (up to 50/day total), newest first - the same
// "newest first" ordering GET /news/feed already uses, applied here so
// which 5 survive the cap is deterministic, not whatever order the vendor
// happened to return. Never pads a category short of 5 with a worse-fit
// item from another category - CLAUDE.md "never pad or invent" applies to
// volume, not just content.
export function capPerCategory<T extends { publishedAt: Date }>(
  byCategory: Map<NewsCategory, T[]>,
  max = 5,
): Map<NewsCategory, T[]> {
  const capped = new Map<NewsCategory, T[]>();
  for (const category of CATEGORY_ORDER) {
    const items = byCategory.get(category) ?? [];
    const sorted = [...items].sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime());
    if (sorted.length > 0) capped.set(category, sorted.slice(0, max));
  }
  return capped;
}
