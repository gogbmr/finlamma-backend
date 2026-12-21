import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { env } from "@/lib/env";
import { logInternalError } from "@/lib/http";

// Created lazily inside getRedisClient() (not at module scope) so importing
// this file doesn't require UPSTASH_REDIS_REST_URL/TOKEN to be configured
// yet - same lazy pattern as getS3Config() in src/lib/s3.ts. Unlike S3
// though, callers here decide fail-open vs fail-closed for themselves (see
// checkRateLimit's `failOpen` option) rather than this file always throwing
// when unconfigured - a learning endpoint's rate limit is a defense-in-depth
// guard, not something that should take the whole endpoint down if ops
// forgot a Redis var, whereas a future money-spending endpoint (reward
// claims, trading) needs the opposite: refuse rather than risk unlimited
// spend when the guard itself can't be checked.
function getRedisClient(): Redis | null {
  if (!env.UPSTASH_REDIS_REST_URL || !env.UPSTASH_REDIS_REST_TOKEN) return null;
  return new Redis({ url: env.UPSTASH_REDIS_REST_URL, token: env.UPSTASH_REDIS_REST_TOKEN });
}

// Hard ceiling on a single Redis round trip from getOrSetJsonCache below.
// @upstash/redis is a plain REST client (fetch() under the hood) with no
// built-in request timeout, so a configured-but-unreachable/slow endpoint
// (wrong URL, Upstash-side outage, blocked egress from Vercel) can leave
// `redis.get()`/`redis.set()` pending forever. This is what actually hit
// production on 2026-11-28: GET /api/v1/worlds timed out after Vercel's own
// 300s function limit instead of falling through to a fresh S3 sign - see
// docs/STATUS.md. The existing try/catch around each call doesn't help
// against this failure mode: it only catches a rejection, never an
// unresolved promise that's just sitting there.
const CACHE_OP_TIMEOUT_MS = 300;

function withTimeout<T>(promise: PromiseLike<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

// The first two ":"-separated segments of a cache key (e.g.
// "s3:signed-url:worlds/w1/art.webp" -> "s3:signed-url") - every call site's
// key starts with a fixed, non-sensitive namespace; everything after that is
// dropped so a logged line can never contain an S3 object key, user id, or
// other per-request value.
function cacheKeyPrefix(key: string): string {
  return key.split(":").slice(0, 2).join(":");
}

// One scannable line per cache-op failure, so a Vercel log search for
// "[redis-cache]" shows whether Redis was actually the culprit behind a slow
// request - deliberately separate from logInternalError's full stack trace
// below (that's for error tracking; this is for "was it Redis, and for how
// long" at a glance). Never includes the key beyond its namespace prefix,
// the error's own message, or any value - just the three facts that matter
// for triage.
function logCacheOpOutcome(prefix: string, err: unknown, elapsedMs: number): void {
  const status = err instanceof Error && err.message.includes("timed out") ? "timeout" : "error";
  console.warn(`[redis-cache] ${prefix} ${status} after ${elapsedMs}ms`);
}

// Generic raw read, used by src/server/trading/relay-price.ts to read the
// relay's live tick (`px:<SYMBOL>:NSE`, docs/ARCHITECTURE.md D40) - a plain
// pass-through with no caching/TTL logic of its own (unlike
// getOrSetJsonCache below), since this key's freshness/staleness is
// exactly what the trading domain needs to judge itself, not something
// this generic helper should paper over. Returns null on both "key
// doesn't exist" and "Redis unreachable/unconfigured" - the caller can't
// tell those apart from this function alone, which is intentional: for a
// money-moving read, both cases must be treated identically (refuse the
// order), so collapsing them here removes a branch a caller could get
// wrong.
export async function getRedisJsonValue<T>(key: string): Promise<T | null> {
  const redis = getRedisClient();
  if (!redis) return null;
  try {
    return await redis.get<T>(key);
  } catch (err) {
    logInternalError("redis.get_failed", err);
    return null;
  }
}

// Generic raw write with a TTL, the write-side counterpart to
// getRedisJsonValue above - same "no caching/TTL logic baked in beyond what
// the caller asks for" shape as that function. market-data-dev
// (owner-approved, internal testing only): this is what lets
// src/inngest/functions/dev-live-price-sweep.ts write `px:<SYMBOL>:NSE`
// (docs/ARCHITECTURE.md D40 - normally the market relay's exclusive write
// path) when, and only when, MARKET_DATA_PROVIDER=dev-live. Never throws -
// an unconfigured/unreachable Redis just means the sweep's write silently
// doesn't happen this tick (the next relay price read then correctly sees
// "missing", PRICE_UNAVAILABLE, same fail-closed behavior as if the relay
// itself were down), logged so the gap is visible without ever being this
// caller's problem to handle specially.
export async function setRedisJsonValue<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
  const redis = getRedisClient();
  if (!redis) return;
  try {
    await redis.set(key, value, { ex: ttlSeconds });
  } catch (err) {
    logInternalError("redis.set_failed", err);
  }
}

export type RateLimitWindow = `${number} ms` | `${number} s` | `${number} m` | `${number} h` | `${number} d`;

export type RateLimitConfig = {
  requests: number;
  window: RateLimitWindow;
  // Namespaces this limiter's keys in Redis so unrelated call sites (or a
  // future money-spending limiter reusing the same Redis database) never
  // collide - see @upstash/ratelimit's own `prefix` option.
  prefix: string;
};

export type RateLimitResult = {
  allowed: boolean;
  // false when Redis is unconfigured, or a check against it failed/timed
  // out - lets a caller distinguish "genuinely under the limit" from
  // "couldn't check", which matters for anything that must fail closed.
  configured: boolean;
};

// Sliding-window check for `identifier` (always a user id here - never an
// IP, matching src/lib/http.ts's requestMeta rule that x-forwarded-for is
// informational-only and never used for auth/rate-limit decisions, since a
// client behind a proxy can supply it). `failOpen: true` (learning
// endpoints, per docs/ROADMAP.md's Phase 3 rate-limiting item) allows the
// request through when Redis is unconfigured or the check itself throws,
// logging so the gap is visible without ever blocking every learner over an
// ops config issue. `failOpen: false` (money-spending endpoints - reward
// claims, later trading) does the opposite: refuses the request whenever
// the limit genuinely can't be verified, on the theory that an unbounded
// spend vector is worse than a rare false-positive block.
export async function checkRateLimit(
  identifier: string,
  config: RateLimitConfig,
  failOpen: boolean,
): Promise<RateLimitResult> {
  const redis = getRedisClient();
  if (!redis) {
    if (!failOpen) return { allowed: false, configured: false };
    console.warn(`[redis] UPSTASH_REDIS_REST_URL/TOKEN not configured - rate limit "${config.prefix}" skipped`);
    return { allowed: true, configured: false };
  }

  try {
    const ratelimit = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(config.requests, config.window),
      prefix: config.prefix,
    });
    const { success } = await ratelimit.limit(identifier);
    return { allowed: success, configured: true };
  } catch (err) {
    if (!failOpen) {
      logInternalError("redis.ratelimit_check_failed", err);
      return { allowed: false, configured: true };
    }
    logInternalError("redis.ratelimit_check_failed_fail_open", err);
    return { allowed: true, configured: true };
  }
}

// Non-fatal health check: a real PING against Redis, never throws. Mirrors
// src/app/api/v1/health/route.ts's other "ok"/"missing"-shaped checks
// (checkStorageConfigured, etc.) - "unreachable" (configured but a live
// ping failed) is distinguished from "unconfigured" (no env vars at all)
// since they point at different fixes (an outage vs. a missing var).
export async function checkRedisReachable(): Promise<"ok" | "unreachable" | "unconfigured"> {
  const redis = getRedisClient();
  if (!redis) return "unconfigured";
  try {
    await redis.ping();
    return "ok";
  } catch (err) {
    logInternalError("health.redis_check_failed", err);
    return "unreachable";
  }
}

// Shared by the lesson step serve/answer endpoints (docs/ROADMAP.md Phase
// 3's first item, docs/STATUS.md 2026-09-22 phase-2b-audit entry) - the two
// endpoints a learner naturally alternates between while working through a
// lesson. 30 requests/10s per user is generous for legitimate fast-paced
// quiz play (a multi-choice question answered in 1-2s is normal) while
// still stopping a tight scripted loop from farming XP once Phase 3
// Checkpoint 2 wires real crediting. Not precision-tuned - revisit once
// real usage data exists, the same way docs/ECONOMY.md treats its reward
// values as a starting point, not a permanent constant.
export const LESSON_STEP_RATE_LIMIT: RateLimitConfig = {
  requests: 30,
  window: "10 s",
  prefix: "ratelimit:lesson-step",
};

// Same shape and reasoning as LESSON_STEP_RATE_LIMIT above, for Pulse
// Check's serve/answer/finish endpoints (Phase 5 Checkpoint 4) - a
// similarly reward-bearing, fast-paced quiz flow.
export const PULSE_CHECK_STEP_RATE_LIMIT: RateLimitConfig = {
  requests: 30,
  window: "10 s",
  prefix: "ratelimit:pulse-check-step",
};

// src/server/rewards/service.ts's claimReward - a money-spending endpoint,
// so this is always called with failOpen: false (src/lib/redis.ts's own
// checkRateLimit doc comment names reward claims as exactly the case that
// needs this). A generous-but-real cap: legitimate use is a handful of
// claims ever, not a tight per-second budget like the lesson-step limiter.
export const REWARD_CLAIM_RATE_LIMIT: RateLimitConfig = {
  requests: 10,
  window: "60 s",
  prefix: "ratelimit:reward-claim",
};

// watchlist-update - a plain preference list, never money/XP, so this
// fails OPEN like LESSON_STEP_RATE_LIMIT (an unconfigured/unreachable
// Redis must never block a learner from managing their own watchlist) -
// unlike TRADE_ORDER_RATE_LIMIT/SIP_CREATE_RATE_LIMIT below, which guard
// real spend. 20 writes/60s per user is generous for legitimate add/remove
// activity while still stopping a scripted loop from hammering the add/
// remove endpoints.
export const WATCHLIST_WRITE_RATE_LIMIT: RateLimitConfig = {
  requests: 20,
  window: "60 s",
  prefix: "ratelimit:watchlist-write",
};

// PATCH /me/avatar - a cosmetic preference, never money/XP, so this fails
// OPEN like WATCHLIST_WRITE_RATE_LIMIT above. 20 writes/60s per user is
// generous for a learner trying on a few avatars in a row while still
// stopping a scripted loop from hammering the endpoint.
export const AVATAR_WRITE_RATE_LIMIT: RateLimitConfig = {
  requests: 20,
  window: "60 s",
  prefix: "ratelimit:avatar-write",
};

// Post-Checkpoint-9 security audit (docs/ARCHITECTURE.md D49 area): stock
// and fund order placement are money-spending endpoints with no prior rate
// limit at all - always failOpen: false, same reasoning as
// REWARD_CLAIM_RATE_LIMIT. 20 requests/60s per user is generous for
// legitimate active trading (reacting to a fast-moving price, placing a few
// orders in quick succession) while still stopping a scripted loop from
// spamming the order book or hammering the relay price lookup.
export const TRADE_ORDER_RATE_LIMIT: RateLimitConfig = {
  requests: 20,
  window: "60 s",
  prefix: "ratelimit:trade-order",
};

// SIP *creation* only (POST /trade/funds/sip) - a learner sets up a handful
// of recurring plans, ever, not a tight per-second budget like order
// placement. Pausing/resuming/cancelling an existing plan isn't
// money-moving (no ledger write) so it isn't rate-limited here.
export const SIP_CREATE_RATE_LIMIT: RateLimitConfig = {
  requests: 10,
  window: "60 s",
  prefix: "ratelimit:sip-create",
};

// Doubt Zone (Phase 7) - a burst guard on top of the daily message caps
// (settings_kv "doubt_zone_safety", built dynamically at the call site
// with checkRateLimit's generic config since those caps are admin-tunable
// numbers, not fixed constants like this one). Always failOpen: false -
// every message triggers a real Anthropic API call (a safety classify call
// plus, unless flagged, a full reply call), so this is cost-bearing the
// same way trade/order placement is. 8 messages/60s per user is generous
// for a real back-and-forth conversation while stopping a scripted loop
// from running up the API bill.
export const DOUBT_ZONE_MESSAGE_RATE_LIMIT: RateLimitConfig = {
  requests: 8,
  window: "60 s",
  prefix: "ratelimit:doubt-zone-message",
};

// POST /api/track (docs/ARCHITECTURE.md D69) - the one deliberate exception
// to this file's own "never IP for rate-limit decisions" rule above. That
// rule is about not substituting a spoofable IP for a real per-user
// identity when one already exists; this endpoint has no identity at all
// (the public marketing homepage, no session/account), so IP is the only
// signal available at all, used purely to raise the cost of a scripted
// flood - never to make a fairness/auth decision about a specific learner.
// Always failOpen: true (same as LESSON_STEP_RATE_LIMIT) - this is
// telemetry, not money or an abuse-sensitive write, so an unconfigured/
// unreachable Redis must never block the homepage. 20/60s per IP is
// generous for a real visitor (one homepage_viewed, a couple of badge
// taps) while still stopping a tight scripted loop.
export const HOMEPAGE_TRACK_RATE_LIMIT: RateLimitConfig = {
  requests: 20,
  window: "60 s",
  prefix: "ratelimit:homepage-track",
};

// Generic read-through JSON cache, used by src/server/market/cache.ts to
// avoid calling the market-data vendor (rate-limited, credit-metered) on
// every request. Always fails OPEN like the rate limiter above - a cache is
// a performance optimization, not a safety control, so an unconfigured or
// unreachable Redis must never block a quote/candle request, only make it
// slower (falls through to calling `compute` directly every time).
export async function getOrSetJsonCache<T>(
  key: string,
  ttlSeconds: number,
  compute: () => Promise<T>,
): Promise<T> {
  const redis = getRedisClient();
  if (!redis) return compute();

  const prefix = cacheKeyPrefix(key);

  const readStart = Date.now();
  try {
    const cached = await withTimeout(redis.get<T>(key), CACHE_OP_TIMEOUT_MS, "redis.get");
    if (cached !== null && cached !== undefined) return cached;
  } catch (err) {
    logCacheOpOutcome(prefix, err, Date.now() - readStart);
    logInternalError("redis.cache_read_failed", err);
  }

  const value = await compute();

  const writeStart = Date.now();
  try {
    await withTimeout(redis.set(key, value, { ex: ttlSeconds }), CACHE_OP_TIMEOUT_MS, "redis.set");
  } catch (err) {
    logCacheOpOutcome(prefix, err, Date.now() - writeStart);
    logInternalError("redis.cache_write_failed", err);
  }

  return value;
}
