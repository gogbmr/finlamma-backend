import { logInternalError } from "@/lib/http";
import { inngest } from "@/lib/inngest";
import { istDateString } from "@/lib/ist-date";
import { evaluateAllHomePopupsForUser } from "@/server/home-popups/service";
import { listUserIdsActiveOnDate } from "@/server/session-time/repo";

// home-popups: the correctness backstop every trigger's own relevantMetrics
// scoping relies on - catches a milestone a trigger's narrower metric list
// missed, within at most a day. Same shape as badge-daily-evaluation.ts:
// scoped to users active in the last 3 IST days, fans out per-user inside
// its own step.run() so one user's failure never blocks another's. The 3
// GET-only metrics (return-after-break, both daily-goal metrics) and
// badge_earned_count are never touched by this sweep - see
// src/server/home-popups/service.ts's GET_ONLY_METRICS comment for why.
export const homePopupDailyEvaluationJob = inngest.createFunction(
  { id: "home-popup-daily-evaluation", triggers: [{ cron: "TZ=Asia/Kolkata 15 3 * * *" }] },
  async ({ step }) => {
    const todayIst = istDateString();
    const recentDates = [0, 1, 2].map((daysAgo) => {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() - daysAgo);
      return istDateString(d);
    });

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
          await evaluateAllHomePopupsForUser(userId);
          evaluated++;
        } catch (err) {
          logInternalError("home_popups.daily_evaluation_failed", err);
        }
      });
    }

    return { checked: userIds.length, evaluated, asOfIst: todayIst };
  },
);
