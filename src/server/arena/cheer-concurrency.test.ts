// Integration test against an in-process PGlite database (src/test/db.ts) -
// the fix for docs/ARCHITECTURE.md D61's cheer daily-cap race: sendCheer now
// locks the receiver's row and wraps insert-cheer + read-caps + credit-XP in
// one transaction, so concurrent cheers from DIFFERENT senders to the SAME
// receiver can no longer each read the daily cap as "not yet reached" and
// each credit past it.
//
// Honesty about what this test can and can't prove (same limitation
// src/server/orders/repo.test.ts already documents for a different
// function): PGlite exposes a SINGLE Postgres connection, so two
// `db.transaction()` calls against one PGlite instance can never genuinely
// interleave - each fully completes before the next one's callback even
// starts. This test therefore can't distinguish "correctly row-locked" from
// "just accidentally wrapped in one transaction with no lock at all" the way
// a real, pooled, multi-connection Postgres could. What it DOES prove,
// honestly: it's a real regression test against the actual bug shape that
// existed before this fix - the OLD code had NO enclosing transaction at
// all (three independent, non-transactional statements: read-the-cap,
// insert-the-cheer, credit-the-XP), so its race window was between separate
// top-level queries, not between two overlapping transactions - and THAT
// shape of race genuinely can (and did, before this fix) manifest even on
// PGlite, since JS's event loop can interleave separately-awaited queries on
// one connection. Reverting sendCheer to that non-transactional shape would
// make this test fail.
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { users, xpEvents } from "@/db/schema";
import { createTestDb, type TestDb } from "@/test/db";
import { uniqueClerkUserId } from "@/test/fixtures";

vi.mock("@/db/client", async () => ({ db: await createTestDb() }));

// Phase 7's cheer_received notification call in sendCheer - mocked out here
// the same way arena/service.test.ts does, since this file's job is proving
// the concurrency fix, not exercising the notifications pipeline (which
// would otherwise pull in @/server/notifications/provider -> @/lib/env
// unmocked in this real-DB integration test).
vi.mock("@/server/notifications/service", () => ({ notifyUser: () => Promise.resolve() }));
// Same reasoning as the notifyUser mock above - sendCheer's new
// captureEvent call (docs/ARCHITECTURE.md D69) would otherwise pull in the
// real @/lib/analytics -> @/lib/env unmocked here too.
vi.mock("@/lib/analytics", () => ({ captureEvent: () => {} }));
// Same reasoning again - this file imports the real ./service (arena),
// which statically imports @/server/badges/service (getMyBadges, used by
// getMyProfile elsewhere in that module, not by sendCheer) - that module's
// own app-ask-A10 @/lib/s3 import would otherwise pull in the real
// @/lib/env unmocked here too, even though this test never calls it.
vi.mock("@/lib/s3", () => ({ getSignedDownloadUrl: () => Promise.resolve(null), uploadObject: () => Promise.resolve() }));
// badge-conditions: @/server/badges/service now also statically imports
// @/lib/inngest (publishBadge's backfill event, not sendCheer's own
// evaluateBadgesForUser call) - same "pulls in the real @/lib/env
// unmocked here too" reasoning as the @/lib/s3 mock above.
vi.mock("@/lib/inngest", () => ({ inngest: { send: () => Promise.resolve() } }));
// Same reasoning again - @/server/badges/evaluators statically imports
// @/server/competitions/repo (the contest_top_n_finishes metric, never
// actually evaluated by sendCheer's own CHEER_SENT_METRICS/
// CHEER_RECEIVED_METRICS scoping), which imports
// @/server/trading/relay-price -> @/lib/redis -> the real @/lib/env.
vi.mock("@/lib/redis", () => ({ getRedisJsonValue: () => Promise.resolve(null) }));
// avatars feature: arena/service.ts now also statically imports
// @/server/avatars/service (resolveAvatarUrlsForUserIds, used by
// buildLeaderboardView/getActivityFeed/getPublicProfile, not by sendCheer) -
// that module's own @/lib/s3 (getCachedSignedDownloadUrl) import would
// otherwise resolve to undefined under the plain @/lib/s3 mock above (which
// only defines getSignedDownloadUrl/uploadObject) if this were ever actually
// called - same "mock the whole irrelevant module" reasoning as every other
// mock in this file.
vi.mock("@/server/avatars/service", () => ({ resolveAvatarUrlsForUserIds: () => Promise.resolve(new Map()) }));
// arena-update Phase 1 item 6: arena/service.ts now also statically imports
// @/server/competitions/service (getMyCompetitionStatus, used by
// getPublicProfile elsewhere in that module, not by sendCheer) - that
// module's own @/lib/redis import (checkRateLimit/TRADE_ORDER_RATE_LIMIT)
// would otherwise pull in the real @/lib/env unmocked here too, same
// reasoning as every mock above.
vi.mock("@/server/competitions/service", () => ({ getMyCompetitionStatus: () => Promise.resolve(null) }));
// arena-update Phase 1 item 9: same reasoning - @/server/portfolio/service
// (used by buildLeaderboardView's myStats block, not by sendCheer)
// statically imports @/server/market/cache, which imports @/lib/redis.
vi.mock("@/server/portfolio/service", () => ({ getPortfolioSummary: () => Promise.resolve({ allTimePnlPaise: 0 }) }));
// arena-update Phase 1 item 7: same reasoning - @/server/pulse-check/service
// (used by getKheloSuggestions, not by sendCheer) statically imports
// @/server/news/service, a deep chain with its own env-dependent imports.
vi.mock("@/server/pulse-check/service", () => ({
  getCurrentPulseCheck: () => Promise.resolve({ editionId: null, alreadyCompletedToday: false, vmEarnedToday: 0 }),
  getPulseCheckScoring: () => Promise.resolve({ dailyVmCap: 0 }),
}));

const { sendCheer } = await import("./service");
const { db } = (await import("@/db/client")) as unknown as { db: TestDb };

afterAll(async () => {
  await db.$client.close();
});

async function makeUser(label: string) {
  const [user] = await db
    .insert(users)
    .values({
      clerkUserId: uniqueClerkUserId(label),
      clerkUpdatedAt: new Date(),
      firstName: "Test",
      lastInitial: "U",
    })
    .returning();
  return user!;
}

async function totalCheerXpFor(userId: string): Promise<number> {
  const rows = await db.select().from(xpEvents).where(eq(xpEvents.userId, userId));
  return rows.filter((r) => r.sourceType === "cheer").reduce((sum, r) => sum + r.amount, 0);
}

const META = { ip: null, userAgent: null };

describe("sendCheer - daily cap under concurrency (docs/ARCHITECTURE.md D61)", () => {
  it("never lets the receiver's daily cheer XP exceed the cap, even with many distinct senders cheering at once", async () => {
    const receiver = await makeUser("cheer-race-receiver");
    // Default settings_kv fallbacks (no row seeded): cheerXpAmount=5,
    // dailyCap=50 - so exactly 10 cheers exhausts the cap. Firing 15
    // DISTINCT senders at once proves the 11th-through-15th are correctly
    // clamped to 0 XP, never allowed to push the total past 50.
    const senderCount = 15;
    const senders = await Promise.all(
      Array.from({ length: senderCount }, (_, i) => makeUser(`cheer-race-sender-${i}`)),
    );

    const results = await Promise.all(senders.map((sender) => sendCheer({ id: sender.id }, receiver.id, META)));

    const totalAwarded = results.reduce((sum, r) => sum + r.xpAwarded, 0);
    const totalInLedger = await totalCheerXpFor(receiver.id);

    expect(totalAwarded).toBeLessThanOrEqual(50);
    expect(totalInLedger).toBeLessThanOrEqual(50);
    expect(totalInLedger).toBe(totalAwarded);
    // Sanity-checks the test actually exercised the cap boundary (some
    // cheers genuinely clamped to 0) rather than just happening to send
    // exactly enough to stay under it by luck.
    expect(results.some((r) => r.xpAwarded === 0 && !r.alreadyCheeredToday)).toBe(true);
  });
});
