import { inngest } from "@/lib/inngest";
import { broadcastPendingNewsNotifications } from "@/server/news/service";

// Phase 1 (news-real-source), Checkpoint 3: once a day, not 3x - runs at
// 06:00 IST, an hour after news-daily-edition.ts's 05:00 run, giving that
// job room to finish fetching/drafting/auto-publishing before this looks
// for anything to notify. Only ever notifies a PUBLISHED story once
// (news_stories.notifiedAt), and only engaged readers
// (src/server/news/repo.ts's listRecentlyEngagedNewsReaderIds - learners
// who read news in the last 30 days), never every account. storyLimit
// raised from 5 to 50 (was sized for a 3x/day cadence with a handful of
// stories accumulating between runs) - now that one run covers an entire
// day's auto-published batch (up to 5/category x 10 categories), it needs
// to cover all of it in one go so nothing waits an extra day to notify.
export const newsNotificationBroadcastJob = inngest.createFunction(
  { id: "news-notification-broadcast", triggers: [{ cron: "TZ=Asia/Kolkata 0 6 * * *" }] },
  async ({ step }) => {
    return step.run("broadcast", () =>
      broadcastPendingNewsNotifications({ storyLimit: 50, engagementWindowDays: 30 }),
    );
  },
);
