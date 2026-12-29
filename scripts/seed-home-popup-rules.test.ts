import { describe, expect, it, vi } from "vitest";

// seed-home-popup-rules.ts imports the real `db` client (and
// `../envConfig`) for its own --apply path - this file only ever reads its
// exported STARTER_RULES array, so the DB client is mocked away rather
// than pulling in a real Postgres connection / @/lib/env validation.
vi.mock("../src/db/client", () => ({ db: {} }));

const { STARTER_RULES } = await import("./seed-home-popup-rules");

const LANGS = ["en", "hi", "hx"] as const;

describe("home popup starter set copy", () => {
  it("never spells out V Money/VM/वी मनी right after an {{amount}} placeholder - the app draws its own symbol", () => {
    const offenders: string[] = [];
    for (const rule of STARTER_RULES) {
      for (const lang of LANGS) {
        for (const field of ["title", "text"] as const) {
          const value = rule[field][lang];
          if (/\{\{amount\}\}\s*(V\s*Money|VM|वी\s*मनी)/i.test(value)) {
            offenders.push(`${rule.metric} (${rule.value}) [${lang}].${field}: "${value}"`);
          }
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("the contest top-N rule writes the rank in plain text, never a {{count}} placeholder", () => {
    const rule = STARTER_RULES.find((r) => r.metric === "contest_top_n_finish");
    expect(rule).toBeDefined();
    for (const lang of LANGS) {
      expect(rule!.text[lang]).not.toContain("{{count}}");
      expect(rule!.text[lang]).toMatch(/10/);
      expect(rule!.title[lang]).toMatch(/10/);
    }
  });

  it("the badge-earned rule names the badge via {{badgeName}} in every language", () => {
    const rule = STARTER_RULES.find((r) => r.metric === "badge_earned_count");
    expect(rule).toBeDefined();
    for (const lang of LANGS) {
      expect(rule!.text[lang]).toContain("{{badgeName}}");
    }
  });

  it("the first-booked-profit rule is booked_profit_one_sale, at least ₹1 (100 paise)", () => {
    const rule = STARTER_RULES.find((r) => r.title.en === "Booked your first profit!");
    expect(rule?.metric).toBe("booked_profit_one_sale");
    expect(rule?.value).toBe(100);
  });

  it("no hi/hx text uses the informal \"tum\" pronoun", () => {
    const offenders: string[] = [];
    for (const rule of STARTER_RULES) {
      for (const lang of ["hi", "hx"] as const) {
        for (const field of ["title", "text", "buttonLabel"] as const) {
          const value = rule[field][lang];
          if (/तुम|\btum\b|\btumne\b/i.test(value)) {
            offenders.push(`${rule.metric} (${rule.value}) [${lang}].${field}: "${value}"`);
          }
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("every rule has non-empty title/text/buttonLabel in all 3 languages", () => {
    for (const rule of STARTER_RULES) {
      for (const lang of LANGS) {
        expect(rule.title[lang].trim()).not.toBe("");
        expect(rule.text[lang].trim()).not.toBe("");
        expect(rule.buttonLabel[lang].trim()).not.toBe("");
      }
    }
  });

  it("the starter set has no duplicate (metric, value, metricParam) identity", () => {
    const seen = new Set<string>();
    for (const rule of STARTER_RULES) {
      const key = `${rule.metric}:${rule.value}:${rule.metricParam ?? "null"}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
    }
  });

  it("includes the 5 newly added rules", () => {
    const metrics = STARTER_RULES.map((r) => r.metric);
    expect(metrics).toContain("daily_goal_completed");
    expect(metrics).toContain("daily_goal_percent");
    expect(metrics).toContain("news_stories_read");
    expect(metrics).toContain("chapters_cleared");
    expect(metrics).toContain("contest_joined");
  });
});
