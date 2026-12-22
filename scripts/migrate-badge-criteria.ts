// One-off rewrite of every badges.criteria row still in the
// pre-badge-conditions {type,threshold} shape into the new
// {kind,"conditions"|"external",...} shape (src/server/badges/
// migrate-criteria.ts). DO NOT run this until the badge-conditions deploy
// (the code that understands both shapes) is actually live in production -
// running it early is harmless to THIS script, but there is no reason to
// run it before the code that needs the new shape exists. Safe to re-run.
import "../envConfig";
import { migrateBadgeCriteriaToConditions } from "../src/server/badges/migrate-criteria";

async function main() {
  const { total, alreadyNewShape, migrated } = await migrateBadgeCriteriaToConditions();
  console.log(`Checked ${total} badge(s): ${alreadyNewShape} already on the new shape, ${migrated} migrated.`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
