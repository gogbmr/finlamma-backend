// Publishes every currently-DRAFT home popup rule through the same service
// function the Admin "Publish" button uses (publishHomePopupRule) - never a
// direct status UPDATE - so the skip-already-qualifying-users backfill and
// the home_popups.rule_published activity log entry both happen exactly as
// they would from /admin/home-popups.
//
// Before publishing anything, it also fixes the "First story read" draft's
// Hindi text (it said "samaachaar kahani", corrected to "khabar") to match
// scripts/seed-home-popup-rules.ts's corrected copy - via
// updateHomePopupRuleDraft, the same function the admin editor's Save
// button uses, never a direct SQL UPDATE.
//
// Any draft missing a title/text/button in en/hi/hx, or failing one of the
// schema's cross-field rules (metricParam required for
// contest_top_n_finish, minDaysBetweenRepeats required when repeatable, a
// profit metric's button must stay on portfolio/none, a date window must be
// ordered) is left untouched and listed - never published half-valid.
//
// SAFE BY DEFAULT: dry run (no writes, prints the text-fix diff and every
// candidate's audience-skip count) unless run with --apply. Idempotent -
// publishHomePopupRule itself rejects a rule that isn't status='draft' (and
// updateHomePopupRuleDraft the same), so a second run finds nothing left to
// do.
//
// Run via `npx tsx scripts/oneoff/publish-home-popup-drafts.ts` (dry run) or
// `npx tsx scripts/oneoff/publish-home-popup-drafts.ts --apply`.
import "../../envConfig";
import { eq } from "drizzle-orm";
import { db } from "../../src/db/client";
import { homePopupRules } from "../../src/db/schema";
import type { HomePopupRuleRow } from "../../src/server/home-popups/repo";
import { PROFIT_METRICS, isRepeatableMetric } from "../../src/server/home-popups/schemas";
import {
  previewHomePopupRuleAudience,
  publishHomePopupRule,
  updateHomePopupRuleDraft,
} from "../../src/server/home-popups/service";
import { findMissingLocalizedText } from "../../src/server/shared/schemas";

// The only active staff row (role super_admin) - the founder's own admin
// account, used to attribute the text fix and every publish in the
// activity log (publishedBy / logActivity's actorId).
const ACTOR = { id: "d8db1463-2c7f-4cd9-8533-9357ffd40be9" };
const META = { ip: null, userAgent: "publish-home-popup-drafts.ts" };

const NEWS_STORIES_READ_HI_FIX = {
  oldHi: "आपने अपनी पहली समाचार कहानी पढ़ी।",
  newHi: "आपने अपनी पहली खबर पढ़ ली।",
};

function missingFieldsFor(rule: HomePopupRuleRow): string[] {
  return [
    ...findMissingLocalizedText(rule.title, "title"),
    ...findMissingLocalizedText(rule.text, "text"),
    ...(rule.buttonLabel ? findMissingLocalizedText(rule.buttonLabel, "buttonLabel") : ["buttonLabel (missing entirely)"]),
  ];
}

function conditionIssuesFor(rule: HomePopupRuleRow): string[] {
  const issues: string[] = [];
  if (rule.metric === "contest_top_n_finish" && typeof rule.metricParam !== "number") {
    issues.push("contest_top_n_finish requires metricParam (the rank N)");
  }
  if (rule.repeatable && !isRepeatableMetric(rule.metric)) {
    issues.push("repeatable=true on a non-repeatable metric");
  }
  if (rule.repeatable && typeof rule.minDaysBetweenRepeats !== "number") {
    issues.push("repeatable rule missing minDaysBetweenRepeats");
  }
  if (
    PROFIT_METRICS.has(rule.metric) &&
    rule.buttonDestination != null &&
    rule.buttonDestination !== "portfolio" &&
    rule.buttonDestination !== "none"
  ) {
    issues.push("profit metric's button must stay on portfolio or none");
  }
  if (rule.startDate && rule.endDate && rule.startDate >= rule.endDate) {
    issues.push("startDate is not before endDate");
  }
  return issues;
}

async function fixNewsStoriesReadText(apply: boolean): Promise<void> {
  const [row] = await db
    .select()
    .from(homePopupRules)
    .where(eq(homePopupRules.metric, "news_stories_read"))
    .limit(1);

  if (!row || row.status !== "draft") {
    console.log(`[text-fix] skip - no draft news_stories_read row found (status: ${row?.status ?? "none"})`);
    return;
  }
  if (row.text.hi === NEWS_STORIES_READ_HI_FIX.newHi) {
    console.log(`[text-fix] already correct - "${row.text.hi}"`);
    return;
  }

  console.log(
    `[text-fix] news_stories_read (${row.id}) text.hi:\n  old: "${row.text.hi}"\n  new: "${NEWS_STORIES_READ_HI_FIX.newHi}"`,
  );
  if (!apply) return;

  await updateHomePopupRuleDraft(
    ACTOR,
    {
      id: row.id,
      metric: row.metric,
      value: row.value,
      metricParam: row.metricParam,
      repeatable: row.repeatable,
      minDaysBetweenRepeats: row.minDaysBetweenRepeats,
      position: row.position,
      title: row.title,
      text: { ...row.text, hi: NEWS_STORIES_READ_HI_FIX.newHi },
      buttonLabel: row.buttonLabel,
      pictureKey: row.pictureKey,
      buttonDestination: row.buttonDestination,
      priority: row.priority,
      startDate: row.startDate,
      endDate: row.endDate,
    },
    META,
  );
  console.log("[text-fix] applied.");
}

async function main() {
  const apply = process.argv.includes("--apply");

  await fixNewsStoriesReadText(apply);
  console.log("");

  const drafts = await db.select().from(homePopupRules).where(eq(homePopupRules.status, "draft"));
  console.log(`${drafts.length} draft rule(s) found.\n`);

  const valid: HomePopupRuleRow[] = [];
  const invalid: { rule: HomePopupRuleRow; issues: string[] }[] = [];
  for (const rule of drafts) {
    const issues = [...missingFieldsFor(rule), ...conditionIssuesFor(rule)];
    if (issues.length > 0) invalid.push({ rule, issues });
    else valid.push(rule);
  }

  if (invalid.length > 0) {
    console.log(`Leaving ${invalid.length} incomplete draft(s) untouched:`);
    for (const { rule, issues } of invalid) {
      console.log(`  - ${rule.metric} (value=${rule.value}, id=${rule.id}): ${issues.join("; ")}`);
    }
    console.log("");
  }

  console.log(`${valid.length} valid draft(s) to publish:\n`);
  for (const rule of valid) {
    const { wouldSeeCount } = await previewHomePopupRuleAudience(rule.id);
    console.log(
      `  - ${rule.metric} (value=${rule.value}${rule.metricParam ? `, metricParam=${rule.metricParam}` : ""}): ` +
        `${wouldSeeCount} user(s) already qualify and will be marked skipped at publish.`,
    );
  }

  if (!apply) {
    console.log("\nDry run only - nothing was written. Re-run with --apply to publish these rules.");
    return;
  }

  console.log("");
  let published = 0;
  let totalSkipped = 0;
  for (const rule of valid) {
    const { skippedCount } = await publishHomePopupRule(ACTOR, rule.id, META);
    published++;
    totalSkipped += skippedCount;
    console.log(`[publish] ${rule.metric} (value=${rule.value}) - ${skippedCount} user(s) marked skipped.`);
  }
  console.log(`\nPublished ${published} rule(s), ${totalSkipped} skip-backfill row(s) written in total.`);
}

if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
