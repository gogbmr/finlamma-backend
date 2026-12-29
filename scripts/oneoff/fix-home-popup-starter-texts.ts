// One-off: brings the LIVE database's home-popups starter-set drafts in
// line with the corrected copy in scripts/seed-home-popup-rules.ts
// (removed "V Money"/"वी मनी" next to {{amount}}, स्ट्रीक not लकीर, the
// world/pulse-check/XP/badge/contest copy fixes, and migrates the "first
// booked profit" rule from booked_profit_total to booked_profit_one_sale),
// then inserts the 5 new starter rules as drafts.
//
// SAFE BY DEFAULT (--apply to write) and safe to run twice: every UPDATE is
// scoped to `status = 'draft'` and matched by identity (metric+value+
// metricParam) - first by the OLD identity (so the very first run finds
// the pre-fix row), falling back to the NEW identity (so a second run,
// which already moved the row to its new identity, still finds it and
// just re-applies the same content, a no-op). Every INSERT is guarded by
// "does a row with this identity already exist at all" first, so it can
// never create a duplicate. Never touches a row that's been published or
// turned off.
import "../../envConfig";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "../../src/db/client";
import { homePopupRules } from "../../src/db/schema";
import { STARTER_RULES } from "../seed-home-popup-rules";
import type { HomePopupMetric } from "../../src/server/home-popups/schemas";

type Identity = { metric: HomePopupMetric; value: number; metricParam: number | null };

// The one rule whose IDENTITY changed (index into STARTER_RULES, 0-based) -
// everything else touched below only changed its copy, not its identity.
const OLD_IDENTITY_OVERRIDE: Record<number, Identity> = {
  18: { metric: "booked_profit_total", value: 1, metricParam: null }, // -> booked_profit_one_sale / 100
};

// STARTER_RULES indices that correspond to an EXISTING draft row to fix.
// Everything in STARTER_RULES not listed here (and not in NEW_INDICES) is
// unchanged from the original starter set - left alone.
const FIX_INDICES = [0, 1, 2, 3, 6, 8, 10, 11, 12, 14, 15, 18, 19];
const NEW_INDICES = [21, 22, 23, 24, 25];

function identityOf(rule: (typeof STARTER_RULES)[number]): Identity {
  return { metric: rule.metric, value: rule.value, metricParam: rule.metricParam ?? null };
}

async function findDraftRow(identity: Identity) {
  const [row] = await db
    .select()
    .from(homePopupRules)
    .where(
      and(
        eq(homePopupRules.metric, identity.metric),
        eq(homePopupRules.value, identity.value),
        identity.metricParam != null
          ? eq(homePopupRules.metricParam, identity.metricParam)
          : isNull(homePopupRules.metricParam),
        eq(homePopupRules.status, "draft"),
      ),
    )
    .limit(1);
  return row ?? null;
}

async function ruleExistsAnyStatus(identity: Identity): Promise<boolean> {
  const [row] = await db
    .select({ id: homePopupRules.id })
    .from(homePopupRules)
    .where(
      and(
        eq(homePopupRules.metric, identity.metric),
        eq(homePopupRules.value, identity.value),
        identity.metricParam != null
          ? eq(homePopupRules.metricParam, identity.metricParam)
          : isNull(homePopupRules.metricParam),
      ),
    )
    .limit(1);
  return row != null;
}

async function main() {
  const apply = process.argv.includes("--apply");
  let fixed = 0;
  let fixSkipped = 0;
  let inserted = 0;
  let insertSkipped = 0;

  for (const i of FIX_INDICES) {
    const rule = STARTER_RULES[i]!;
    const newIdentity = identityOf(rule);
    const oldIdentity = OLD_IDENTITY_OVERRIDE[i] ?? newIdentity;

    const row = (await findDraftRow(oldIdentity)) ?? (await findDraftRow(newIdentity));
    if (!row) {
      console.warn(`[skip] #${i + 1} ${rule.metric} - no matching DRAFT row (already published/turned off, or never existed)`);
      fixSkipped++;
      continue;
    }

    console.log(`[fix] #${i + 1} ${rule.metric} (row ${row.id})`);
    if (apply) {
      await db
        .update(homePopupRules)
        .set({
          metric: rule.metric,
          value: rule.value,
          metricParam: rule.metricParam ?? null,
          repeatable: rule.repeatable ?? false,
          minDaysBetweenRepeats: rule.minDaysBetweenRepeats ?? null,
          buttonDestination: rule.buttonDestination,
          title: rule.title,
          text: rule.text,
          buttonLabel: rule.buttonLabel,
        })
        .where(and(eq(homePopupRules.id, row.id), eq(homePopupRules.status, "draft")));
    }
    fixed++;
  }

  for (const i of NEW_INDICES) {
    const rule = STARTER_RULES[i]!;
    const identity = identityOf(rule);
    if (await ruleExistsAnyStatus(identity)) {
      console.log(`[skip] #${i + 1} ${rule.metric} already exists`);
      insertSkipped++;
      continue;
    }

    console.log(`[insert] #${i + 1} ${rule.metric}`);
    if (apply) {
      await db.insert(homePopupRules).values({
        metric: rule.metric,
        value: rule.value,
        metricParam: rule.metricParam ?? null,
        repeatable: rule.repeatable ?? false,
        minDaysBetweenRepeats: rule.minDaysBetweenRepeats ?? null,
        position: "bottom",
        title: rule.title,
        text: rule.text,
        buttonLabel: rule.buttonLabel,
        buttonDestination: rule.buttonDestination,
        priority: 0,
        status: "draft",
      });
    }
    inserted++;
  }

  console.log(
    `\n${apply ? "Applied" : "Would apply"}: ${fixed} fix(es) (${fixSkipped} skipped - no draft row found), ` +
      `${inserted} insert(s) (${insertSkipped} skipped - already existed). Nothing was published.`,
  );
}

if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
