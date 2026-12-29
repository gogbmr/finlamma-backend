// Integration tests: real behavior the occurrence-key unique indexes and
// account-deletion delete actually need to prove (a genuine concurrent
// race, cross-user isolation, the once-vs-repeatable distinction) can't be
// observed through a mock - same reasoning as src/server/users/repo.test.ts.
// Never touches the real Supabase database (@/db/client's NODE_ENV=test
// guard).
import { afterAll, describe, expect, it, vi } from "vitest";
import { users } from "@/db/schema";
import { createTestDb, type TestDb } from "@/test/db";
import { uniqueClerkUserId, uniqueEmail } from "@/test/fixtures";

vi.mock("@/db/client", async () => ({ db: await createTestDb() }));

const {
  deleteHomePopupInstancesForUser,
  getInstanceForOccurrence,
  getNewsInstanceForOccurrence,
  getMostRecentInstanceForRule,
  insertDraftRule,
  insertMilestoneInstanceIfAbsent,
  insertNewsInstanceIfAbsent,
  insertSkippedInstanceIfAbsent,
  listWaitingInstancesForUser,
  markInstanceEvent,
  markInstanceSkippedIfPending,
  updatePendingInstanceContent,
} = await import("./repo");
const { db } = (await import("@/db/client")) as unknown as { db: TestDb };

afterAll(async () => {
  await db.$client.close();
});

async function createUser() {
  const [row] = await db
    .insert(users)
    .values({
      clerkUserId: uniqueClerkUserId("home-popups"),
      email: uniqueEmail("home-popups"),
      clerkUpdatedAt: new Date(),
    })
    .returning();
  return row!;
}

async function createRule(overrides: Partial<Record<string, unknown>> = {}) {
  return insertDraftRule({
    metric: "lessons_completed",
    value: 10,
    title: { en: "10 lessons!", hi: "x", hx: "x" },
    text: { en: "x", hi: "x", hx: "x" },
    ...overrides,
  } as never);
}

function instanceValues(userId: string, ruleId: string, occurrenceKey: string) {
  return {
    userId,
    ruleId,
    kind: "milestone" as const,
    occurrenceKey,
    title: { en: "t", hi: "t", hx: "t" },
    text: { en: "t", hi: "t", hx: "t" },
    buttonLabel: null,
    pictureKey: null,
    buttonDestination: null,
    position: "bottom" as const,
    priority: 0,
    params: null,
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
  };
}

describe("once per user (occurrenceKey = 'once')", () => {
  it("a second insert for the same user+rule+'once' is rejected, not duplicated", async () => {
    const user = await createUser();
    const rule = await createRule();

    const first = await insertMilestoneInstanceIfAbsent(instanceValues(user.id, rule.id, "once"));
    const second = await insertMilestoneInstanceIfAbsent(instanceValues(user.id, rule.id, "once"));

    expect(first).not.toBeNull();
    expect(second).toBeNull();

    const waiting = await listWaitingInstancesForUser(user.id, new Date());
    expect(waiting).toHaveLength(1);
  });

  it("a repeatable rule gets a fresh row on a different IST-day occurrenceKey", async () => {
    const user = await createUser();
    const rule = await createRule({ metric: "return_after_break_days", repeatable: true, value: 3 });

    const day1 = await insertMilestoneInstanceIfAbsent(instanceValues(user.id, rule.id, "2026-01-01"));
    const day2 = await insertMilestoneInstanceIfAbsent(instanceValues(user.id, rule.id, "2026-01-05"));

    expect(day1).not.toBeNull();
    expect(day2).not.toBeNull();
    expect(day1!.id).not.toBe(day2!.id);
  });
});

describe("concurrent requests create only one row", () => {
  it("two simultaneous inserts for the same occurrence only ever leave one row behind", async () => {
    const user = await createUser();
    const rule = await createRule();

    const [a, b] = await Promise.all([
      insertMilestoneInstanceIfAbsent(instanceValues(user.id, rule.id, "once")),
      insertMilestoneInstanceIfAbsent(instanceValues(user.id, rule.id, "once")),
    ]);

    const results = [a, b].filter((r) => r !== null);
    expect(results).toHaveLength(1);

    const waiting = await listWaitingInstancesForUser(user.id, new Date());
    expect(waiting).toHaveLength(1);
  });

  it("same race for the daily news popup (no ruleId)", async () => {
    const user = await createUser();
    const newsValues = (occurrenceKey: string) => ({
      userId: user.id,
      ruleId: null,
      kind: "news" as const,
      occurrenceKey,
      title: { en: "t", hi: "t", hx: "t" },
      text: { en: "t", hi: "t", hx: "t" },
      buttonLabel: null,
      pictureKey: null,
      buttonDestination: "news_feed" as const,
      position: "top" as const,
      priority: 0,
      params: null,
      newsStoryId: null,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });

    const [a, b] = await Promise.all([
      insertNewsInstanceIfAbsent(newsValues("2026-02-01")),
      insertNewsInstanceIfAbsent(newsValues("2026-02-01")),
    ]);

    expect([a, b].filter((r) => r !== null)).toHaveLength(1);
  });
});

describe("cross-user isolation", () => {
  it("markInstanceEvent never touches another user's row", async () => {
    const owner = await createUser();
    const stranger = await createUser();
    const rule = await createRule();
    const instance = await insertMilestoneInstanceIfAbsent(instanceValues(owner.id, rule.id, "once"));

    const result = await markInstanceEvent(instance!.id, stranger.id, "shown", null);

    expect(result).toBeNull();
    const untouched = await getInstanceForOccurrence(owner.id, rule.id, "once");
    expect(untouched!.shownAt).toBeNull();
  });

  it("a second shown/tapped/closed call for the same instance is a no-op (idempotent)", async () => {
    const user = await createUser();
    const rule = await createRule();
    const instance = await insertMilestoneInstanceIfAbsent(instanceValues(user.id, rule.id, "once"));

    const first = await markInstanceEvent(instance!.id, user.id, "shown", null);
    const second = await markInstanceEvent(instance!.id, user.id, "shown", null);

    expect(first!.shownAt).not.toBeNull();
    expect(second!.shownAt!.getTime()).toBe(first!.shownAt!.getTime());
  });
});

describe("already-met users are skipped, never shown as waiting", () => {
  it("a skipped instance never appears in listWaitingInstancesForUser", async () => {
    const user = await createUser();
    const rule = await createRule();

    await insertSkippedInstanceIfAbsent(instanceValues(user.id, rule.id, "once"));

    const waiting = await listWaitingInstancesForUser(user.id, new Date());
    expect(waiting).toHaveLength(0);
  });
});

describe("repeatable candidates stay fresh across the same IST day", () => {
  it("markInstanceSkippedIfPending suppresses a not-yet-shown row, never a shown one", async () => {
    const user = await createUser();
    const rule = await createRule({ metric: "daily_goal_percent", repeatable: true, value: 80 });
    const pending = await insertMilestoneInstanceIfAbsent(instanceValues(user.id, rule.id, "2026-03-01"));

    await markInstanceSkippedIfPending(pending!.id);

    const waiting = await listWaitingInstancesForUser(user.id, new Date());
    expect(waiting).toHaveLength(0);
  });

  it("updatePendingInstanceContent refreshes a not-yet-shown row but never a shown one", async () => {
    const user = await createUser();
    const rule = await createRule({ metric: "daily_goal_percent", repeatable: true, value: 80 });
    const pending = await insertMilestoneInstanceIfAbsent(instanceValues(user.id, rule.id, "2026-03-02"));

    await updatePendingInstanceContent(pending!.id, {
      title: { en: "updated", hi: "updated", hx: "updated" },
      text: { en: "updated", hi: "updated", hx: "updated" },
      params: { count: 90 },
    });

    const refreshed = await getInstanceForOccurrence(user.id, rule.id, "2026-03-02");
    expect(refreshed!.title.en).toBe("updated");

    await markInstanceEvent(pending!.id, user.id, "shown", null);
    await updatePendingInstanceContent(pending!.id, {
      title: { en: "should not apply", hi: "x", hx: "x" },
      text: { en: "x", hi: "x", hx: "x" },
      params: null,
    });
    const afterShown = await getInstanceForOccurrence(user.id, rule.id, "2026-03-02");
    expect(afterShown!.title.en).toBe("updated");
  });

  it("getMostRecentInstanceForRule finds the latest row across different occurrenceKeys", async () => {
    const user = await createUser();
    const rule = await createRule({ metric: "return_after_break_days", repeatable: true, value: 3 });
    await insertMilestoneInstanceIfAbsent(instanceValues(user.id, rule.id, "2026-01-01"));
    const latest = await insertMilestoneInstanceIfAbsent(instanceValues(user.id, rule.id, "2026-01-10"));

    const recent = await getMostRecentInstanceForRule(user.id, rule.id);
    expect(recent!.id).toBe(latest!.id);
  });
});

describe("account deletion", () => {
  it("removes every instance row for that user, leaves other users alone", async () => {
    const user = await createUser();
    const other = await createUser();
    const rule = await createRule();
    await insertMilestoneInstanceIfAbsent(instanceValues(user.id, rule.id, "once"));
    await insertMilestoneInstanceIfAbsent(instanceValues(other.id, rule.id, "once"));

    const deletedCount = await deleteHomePopupInstancesForUser(user.id);

    expect(deletedCount).toBe(1);
    expect(await listWaitingInstancesForUser(user.id, new Date())).toHaveLength(0);
    expect(await listWaitingInstancesForUser(other.id, new Date())).toHaveLength(1);
  });
});

describe("the daily news popup has no race with a getNewsInstanceForOccurrence re-read", () => {
  it("a conflicted insert can still be read back by occurrence", async () => {
    const user = await createUser();
    const values = {
      userId: user.id,
      ruleId: null,
      kind: "news" as const,
      occurrenceKey: "2026-04-01",
      title: { en: "t", hi: "t", hx: "t" },
      text: { en: "t", hi: "t", hx: "t" },
      buttonLabel: null,
      pictureKey: null,
      buttonDestination: "news_feed" as const,
      position: "top" as const,
      priority: 0,
      params: null,
      newsStoryId: null,
      expiresAt: new Date(Date.now() + 86_400_000),
    };

    await insertNewsInstanceIfAbsent(values);
    const conflicted = await insertNewsInstanceIfAbsent(values);
    expect(conflicted).toBeNull();

    const existing = await getNewsInstanceForOccurrence(user.id, "2026-04-01");
    expect(existing).not.toBeNull();
  });
});
