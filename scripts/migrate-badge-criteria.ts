// One-off rewrite of every badges.criteria row still in the
// pre-badge-conditions {type,threshold} shape into the new
// {kind,"conditions"|"external",...} shape (src/server/badges/
// migrate-criteria.ts). DO NOT run this until the badge-conditions deploy
// (the code that understands both shapes) is actually live in production -
// running it early is harmless to THIS script, but there is no reason to
// run it before the code that needs the new shape exists. Safe to re-run.
// Run with --dry-run first to see every before/after without writing
// anything.
import "../envConfig";
import { migrateBadgeCriteriaToConditions } from "../src/server/badges/migrate-criteria";

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const { total, alreadyNewShape, migrated, changes } = await migrateBadgeCriteriaToConditions({ dryRun });

  for (const c of changes) {
    console.log(`${dryRun ? "[would migrate]" : "[migrated]"} ${c.id} "${c.name}"`);
    console.log(`  before: ${JSON.stringify(c.before)}`);
    console.log(`  after:  ${JSON.stringify(c.after)}`);
  }

  console.log(
    `Checked ${total} badge(s): ${alreadyNewShape} already on the new shape, ${migrated} ${dryRun ? "would be migrated" : "migrated"}.`,
  );
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
