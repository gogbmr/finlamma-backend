import { logInternalError } from "@/lib/http";
import { inngest } from "@/lib/inngest";
import { evaluateBadgesForUser, ORDER_FILL_METRICS } from "@/server/badges/service";
import {
  evaluateHomePopupsForUser,
  ORDER_FILL_HOME_POPUP_METRICS,
  syncBadgeEarnedPopupsForUser,
} from "@/server/home-popups/service";
import { listOpenLimitOrdersWithInstrument, matchOpenLimitOrderTx } from "@/server/orders/repo";
import { listForceDisabledUserIds } from "@/server/trading/repo";

const SYSTEM_META = { ip: null, userAgent: null };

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
    const allCandidates = await step.run("list-open-orders", () => listOpenLimitOrdersWithInstrument());

    // trading-control-charts: one query for the whole tick, never per-order
    // (rule 15's spirit applies to job-level fan-out, not just a literal
    // Promise.all) - a force_disabled user's open orders are already
    // cancelled synchronously the moment they're disabled
    // (setUserTradingAccess), so this only ever matters for the rare case
    // of an order opened, then the user disabled, inside the same minute.
    const disabledUserIdList = await step.run("list-disabled-users", () => listForceDisabledUserIds());
    const disabledUserIds = new Set(disabledUserIdList);
    const candidates = allCandidates.filter(({ order }) => !disabledUserIds.has(order.userId));
    const skippedDisabled = allCandidates.length - candidates.length;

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

      // badge-conditions: runs AFTER matchOpenLimitOrderTx's own
      // transaction already committed the fill - best-effort, same
      // isolated reasoning as every other evaluateBadgesForUser call site.
      if (result.status === "filled") {
        let newlyUnlockedBadges: Awaited<ReturnType<typeof evaluateBadgesForUser>> = [];
        try {
          newlyUnlockedBadges = await evaluateBadgesForUser({ id: order.userId }, SYSTEM_META, {
            relevantMetrics: ORDER_FILL_METRICS,
          });
        } catch (err) {
          logInternalError("badges.evaluate_failed", err);
        }
        try {
          await evaluateHomePopupsForUser(
            { id: order.userId },
            {
              relevantMetrics: ORDER_FILL_HOME_POPUP_METRICS,
              trigger: { filledOrder: { side: result.order.side, realizedPnlPaise: result.order.realizedPnlPaise } },
            },
          );
          await syncBadgeEarnedPopupsForUser(order.userId, newlyUnlockedBadges);
        } catch (err) {
          logInternalError("home_popups.evaluate_failed", err);
        }
      }
    }

    if (skippedNoPrice > 0) {
      console.warn(`[orders.limit_match_no_price] skippedNoPrice=${skippedNoPrice} checked=${candidates.length}`);
    }

    return { checked: candidates.length, filled, skippedNoPrice, skippedDisabled };
  },
);
