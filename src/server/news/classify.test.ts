import { describe, expect, it } from "vitest";
import { capPerCategory, CATEGORY_KEYWORDS, classifyRawNewsItem } from "./classify";
import type { NewsCategory } from "./schemas";
import type { RawNewsItem } from "./providers/types";

function item(overrides: Partial<RawNewsItem> = {}): RawNewsItem {
  return {
    externalId: "ext_1",
    url: "https://example.com/a",
    headline: "H",
    summary: "S",
    publishedAt: new Date("2026-01-01T00:00:00.000Z"),
    imageUrl: null,
    sourceName: null,
    ...overrides,
  };
}

describe("CATEGORY_KEYWORDS", () => {
  it("has a non-empty keyword list for every one of the 10 categories", () => {
    const categories: NewsCategory[] = [
      "banking_rbi",
      "scams_fraud",
      "economy_inflation",
      "markets_investor_protection",
      "ipos_new_listings",
      "mutual_funds",
      "global_markets",
      "tax",
      "jobs_skills_startups",
      "upi_digital_payments",
    ];
    for (const category of categories) {
      expect(CATEGORY_KEYWORDS[category].length).toBeGreaterThan(0);
    }
  });
});

describe("classifyRawNewsItem", () => {
  it("confirms the queried category when the headline contains one of its keywords", () => {
    const result = classifyRawNewsItem(item({ headline: "RBI holds repo rate steady" }), "banking_rbi");
    expect(result).toBe("banking_rbi");
  });

  it("confirms the queried category when only the summary contains a keyword", () => {
    const result = classifyRawNewsItem(
      item({ headline: "Policy update", summary: "The UPI transaction limit was raised" }),
      "upi_digital_payments",
    );
    expect(result).toBe("upi_digital_payments");
  });

  it("is case-insensitive", () => {
    const result = classifyRawNewsItem(item({ headline: "GST collections hit a record HIGH" }), "tax");
    expect(result).toBe("tax");
  });

  it("returns 'skip' when neither headline nor summary contains any of the queried category's keywords", () => {
    const result = classifyRawNewsItem(
      item({ headline: "Local cricket team wins trophy", summary: "Fans celebrate in the stands" }),
      "banking_rbi",
    );
    expect(result).toBe("skip");
  });

  it("never reassigns to a different category even if another category's keyword is present", () => {
    // Contains "mutual fund" (mutual_funds keyword) but was queried under tax -
    // classifyRawNewsItem only ever confirms-or-skips the QUERIED category.
    const result = classifyRawNewsItem(item({ headline: "Mutual fund house launches new scheme" }), "tax");
    expect(result).toBe("skip");
  });
});

describe("capPerCategory", () => {
  function itemAt(id: string, isoDate: string): RawNewsItem {
    return item({ externalId: id, publishedAt: new Date(isoDate) });
  }

  it("keeps at most `max` items per category, newest first", () => {
    const byCategory = new Map<NewsCategory, RawNewsItem[]>([
      [
        "banking_rbi",
        [
          itemAt("old", "2026-01-01T00:00:00.000Z"),
          itemAt("newest", "2026-01-03T00:00:00.000Z"),
          itemAt("mid", "2026-01-02T00:00:00.000Z"),
        ],
      ],
    ]);

    const capped = capPerCategory(byCategory, 2);

    expect(capped.get("banking_rbi")?.map((i) => i.externalId)).toEqual(["newest", "mid"]);
  });

  it("never invents or pads a category that has fewer than `max` items", () => {
    const byCategory = new Map<NewsCategory, RawNewsItem[]>([["tax", [itemAt("only-one", "2026-01-01T00:00:00.000Z")]]]);

    const capped = capPerCategory(byCategory, 5);

    expect(capped.get("tax")?.length).toBe(1);
  });

  it("omits a category entirely when nothing was found for it, rather than an empty array", () => {
    const byCategory = new Map<NewsCategory, RawNewsItem[]>();
    const capped = capPerCategory(byCategory, 5);
    expect(capped.size).toBe(0);
  });
});
