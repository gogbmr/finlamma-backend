import { listAllBadges, setBadgeCriteriaRaw } from "./repo";
import { BadgeCriteriaSchema, normalizeBadgeCriteria } from "./schemas";

// badge-conditions: the one-off, post-deploy rewrite of every
// `badges.criteria` row still in the pre-badge-conditions {type,threshold}
// shape into the new {kind,...} shape - DO NOT run this until the code
// that reads/writes both shapes (normalizeBadgeCriteria and everything
// built on it) is actually live in production. Run via
// `pnpm migrate:badge-criteria` (scripts/migrate-badge-criteria.ts).
//
// Safe to run more than once: a row already in the new shape is left
// untouched (BadgeCriteriaSchema already parses it, so it's skipped before
// any write), and normalizeBadgeCriteria's output for a given legacy row is
// always the same value, so a retried/partial run never produces a
// different result the second time.
export async function migrateBadgeCriteriaToConditions(): Promise<{
  total: number;
  alreadyNewShape: number;
  migrated: number;
}> {
  const rows = await listAllBadges();
  let alreadyNewShape = 0;
  let migrated = 0;

  for (const row of rows) {
    if (BadgeCriteriaSchema.safeParse(row.criteria).success) {
      alreadyNewShape++;
      continue;
    }
    const next = normalizeBadgeCriteria(row.criteria); // throws on a shape neither old nor new - a real bug to stop and look at
    await setBadgeCriteriaRaw(row.id, next);
    migrated++;
  }

  return { total: rows.length, alreadyNewShape, migrated };
}
