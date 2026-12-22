import { listAllBadges, setBadgeCriteriaRaw } from "./repo";
import { BadgeCriteriaSchema, normalizeBadgeCriteria, type BadgeCriteria } from "./schemas";

export type BadgeCriteriaMigrationChange = {
  id: string;
  name: string;
  before: unknown;
  after: BadgeCriteria;
};

// badge-conditions: the one-off, post-deploy rewrite of every
// `badges.criteria` row still in the pre-badge-conditions {type,threshold}
// shape into the new {kind,...} shape - DO NOT run this until the code
// that reads/writes both shapes (normalizeBadgeCriteria and everything
// built on it) is actually live in production. Run via
// `pnpm migrate:badge-criteria` (scripts/migrate-badge-criteria.ts),
// `--dry-run` first to see every before/after without writing anything.
//
// Safe to run more than once: a row already in the new shape is left
// untouched (BadgeCriteriaSchema already parses it, so it's skipped before
// any write), and normalizeBadgeCriteria's output for a given legacy row is
// always the same value, so a retried/partial run never produces a
// different result the second time.
export async function migrateBadgeCriteriaToConditions(opts: { dryRun?: boolean } = {}): Promise<{
  total: number;
  alreadyNewShape: number;
  migrated: number;
  changes: BadgeCriteriaMigrationChange[];
}> {
  const rows = await listAllBadges();
  let alreadyNewShape = 0;
  const changes: BadgeCriteriaMigrationChange[] = [];

  for (const row of rows) {
    if (BadgeCriteriaSchema.safeParse(row.criteria).success) {
      alreadyNewShape++;
      continue;
    }
    const next = normalizeBadgeCriteria(row.criteria); // throws on a shape neither old nor new - a real bug to stop and look at
    changes.push({ id: row.id, name: row.name.en, before: row.criteria, after: next });
    if (!opts.dryRun) {
      await setBadgeCriteriaRaw(row.id, next);
    }
  }

  return { total: rows.length, alreadyNewShape, migrated: changes.length, changes };
}
