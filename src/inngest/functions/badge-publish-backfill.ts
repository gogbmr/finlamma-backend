import { logInternalError } from "@/lib/http";
import { inngest } from "@/lib/inngest";
import { backfillBadgeForAllActiveUsers } from "@/server/badges/service";

const SYSTEM_META = { ip: null, userAgent: null };

// badge-conditions: fired by publishBadge (src/server/badges/service.ts)
// right after a badge goes live - awards every ALREADY-qualifying active
// user immediately, instead of making them wait for their next trigger or
// the next daily sweep. Checks every active user (not just recently-active
// ones, unlike badge-daily-evaluation.ts) since this only runs once per
// publish, not every day.
export const badgePublishBackfillJob = inngest.createFunction(
  { id: "badge-publish-backfill", triggers: [{ event: "badges/published" }] },
  async ({ event, step }) => {
    const { badgeId } = event.data as { badgeId: string };
    const result = await step.run("backfill", async () => {
      try {
        return await backfillBadgeForAllActiveUsers(badgeId, SYSTEM_META);
      } catch (err) {
        logInternalError("badges.publish_backfill_failed", err);
        return { awarded: 0 };
      }
    });
    return { badgeId, ...result };
  },
);
