import { getRedisJsonValue, setRedisJsonValue } from "@/lib/redis";

// market-data-dev (owner-approved, internal testing only). Lets
// GET /api/v1/health/details show whether the dev-live sweep
// (src/inngest/functions/dev-live-price-sweep.ts) is actually running and
// writing prices right now, the same kind of outside-visible diagnostic
// checkRelayPriceFreshness already gives for the real relay. Stored in
// Redis, not the database - this is throwaway operational status, not
// data anything needs to query or join against.
const STATUS_KEY = "market:dev-live:status";

// Long enough to comfortably survive a skipped tick of the sweep's 1-minute
// cron, short enough that a genuinely stopped sweep (or a provider switched
// back to mock/twelvedata) reports back to "never fetched" within a few
// minutes instead of showing a stale timestamp indefinitely.
const STATUS_TTL_SECONDS = 300;

export type DevLiveProviderStatus = { lastFetchAt: string; source: "yahoo" };

export async function recordDevLiveProviderFetch(source: "yahoo"): Promise<void> {
  await setRedisJsonValue<DevLiveProviderStatus>(STATUS_KEY, { lastFetchAt: new Date().toISOString(), source }, STATUS_TTL_SECONDS);
}

export async function getDevLiveProviderStatus(): Promise<DevLiveProviderStatus | null> {
  return getRedisJsonValue<DevLiveProviderStatus>(STATUS_KEY);
}
