import { logInternalError } from "@/lib/http";
import { inngest } from "@/lib/inngest";
import { listOpenLimitOrdersWithInstrument, matchOpenLimitOrderTx } from "@/server/orders/repo";

// Checkpoint 6 (docs/ARCHITECTURE.md D42). Runs every minute, Mon-Fri,
// across (and slightly around) NSE hours - the cron window is deliberately
// wider than 09:15-15:30 IST since cron can't express holidays or the exact
// :15/:30 boundary; matchOpenLimitOrderTx's own isMarketOpen check is the
// real gate; a tick outside real market hours just finds nothing marketable
// and each order returns "market_closed" cheaply.
// Fans out per-order inside its own step.run(), same "one user's failure
// never blocks another's" reasoning as weeklyReportCardJob - a single
// order's DB error (or a stale/missing price for its symbol) never stops
// the rest of the batch from being attempted this tick; it just stays
// "open" and gets retried on the next one.
// concurrency: { limit: 1 } (D49, docs/ARCHITECTURE.md): a slow run (retries,
// a long candidate list) can still be mid-flight when the next minute's cron
// tick fires - without this, two runs could both list the same open order as
// a candidate and race to fill it. matchOpenLimitOrderTx's own row lock
// (SELECT ... FOR UPDATE, locked before reading status) is what actually
// makes a double-fill impossible even if two runs did overlap; this is
// belt-and-braces so overlapping runs don't happen in the first place -
// cheaper than relying on lock contention every tick.
export const limitOrderMatchingJob = inngest.createFunction(
  {
    id: "limit-order-matching",
    triggers: [{ cron: "TZ=Asia/Kolkata * 9-15 * * 1-5" }],
    concurrency: { limit: 1 },
  },
  async ({ step }) => {
    const candidates = await step.run("list-open-orders", () => listOpenLimitOrdersWithInstrument());

    let filled = 0;
    // arena-update Phase 3 item 2: this used to be folded silently into
    // "not filled" with zero visibility, same gap STEP 0's Arena diagnosis
    // found on the competition-settlement side - counted and logged
    // separately now, distinct from every other reason an order stays open
    // (not marketable yet, halted, margin/holdings shortfall, ...), which
    // are all expected/routine and not worth a line per run.
    let skippedNoPrice = 0;
    for (const { order, instrument } of candidates) {
      const result = await step.run(`match-order-${order.id}`, async () => {
        try {
          return await matchOpenLimitOrderTx(order.id, instrument);
        } catch (err) {
          logInternalError("orders.limit_match_failed", err);
          return { status: "error" as const };
        }
      });
      if (result.status === "filled") filled += 1;
      if (result.status === "price_unavailable") skippedNoPrice += 1;
    }

    if (skippedNoPrice > 0) {
      console.warn(`[orders.limit_match_no_price] skippedNoPrice=${skippedNoPrice} checked=${candidates.length}`);
    }

    return { checked: candidates.length, filled, skippedNoPrice };
  },
);
