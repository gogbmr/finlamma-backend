import { inngest } from "@/lib/inngest";
import { settleDueContests } from "@/server/competitions/service";

// arena-contests Phase 2. Same daily-sweep shape as competition-settlement.ts
// (contests aren't all calendar-aligned either - windowEnd is admin-set per
// contest) and the same two-level idempotency (OUTER: competitions.settledAt,
// claimed atomically; INNER: competition_prizes' own unique index). The one
// real difference from the sandbox sweep: settleDueContests also checks each
// contest's own effective last trading day's market close (amendment b -
// weekend/holiday windowEnd anchors to the prior trading day's close) before
// actually settling it, so a contest whose windowEnd lands mid-trading-day
// isn't settled against an intraday price. Running at 00:45 IST (same time
// as the sandbox sweep) gives a trading day's 15:30 IST close ~9 hours of
// margin before this runs.
export const contestSettlementJob = inngest.createFunction(
  { id: "contest-settlement", triggers: [{ cron: "TZ=Asia/Kolkata 45 0 * * *" }] },
  async ({ step }) => {
    return step.run("settle-due-contests", () => settleDueContests());
  },
);
