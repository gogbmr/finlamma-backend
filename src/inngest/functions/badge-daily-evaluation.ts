import { logInternalError } from "@/lib/http";
import { inngest } from "@/lib/inngest";
import { evaluateAllBadgesForUser } from "@/server/badges/service";
import { istDateString } from "@/lib/ist-date";
import { listUserIdsActiveOnDate } from "@/server/session-time/repo";

const SYSTEM_META = { ip: null, userAgent: null };

// badge-conditions: the correctness backstop every trigger's own
// `relevantMetrics` scoping relies on - catches a badge that a trigger's
// narrower metric list missed (or a window boundary that only rolled over
// since the user's last activity, e.g. a "this week" condition the day the
// week resets), within at most a day. Scoped to users active in the last 3
// IST days rather than every user ever - the same recently-active
// candidate set session-goal-notifications.ts already uses, bounded so this
// job's cost doesn't grow with the whole historical user base. The
// publish-time backfill (badge-publish-backfill.ts) is the one job that
// deliberately checks EVERY active user instead, since that only runs once
// per badge, not daily. Fans out per-user inside its own step.run(), same
// "one user's failure never blocks another's" shape as weeklyReportCardJob.
export const badgeDailyEvaluationJob = inngest.createFunction(
  { id: "badge-daily-evaluation", triggers: [{ cron: "TZ=Asia/Kolkata 0 3 * * *" }] },
  async ({ step }) => {
    const todayIst = istDateString();
    const recentDates = [0, 1, 2].map((daysAgo) => {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() - daysAgo);
      return istDateString(d);
    });

    // Sequential, not Promise.all (rule 15) - only 3 calls, once a day, not
    // worth a concurrency-limit helper for.
    const userIds = await step.run("list-recently-active-users", async () => {
      const seen = new Set<string>();
      for (const date of recentDates) {
        for (const id of await listUserIdsActiveOnDate(date)) seen.add(id);
      }
      return [...seen];
    });

    let evaluated = 0;
    for (const userId of userIds) {
      await step.run(`evaluate-${userId}`, async () => {
        try {
          await evaluateAllBadgesForUser(userId, SYSTEM_META);
          evaluated++;
        } catch (err) {
          logInternalError("badges.daily_evaluation_failed", err);
        }
      });
    }

    return { checked: userIds.length, evaluated, asOfIst: todayIst };
  },
);
