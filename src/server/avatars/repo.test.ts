// Integration test against an in-process PGlite database (src/test/db.ts),
// not a mock - proves the real unique constraints (sort_order, the
// avatars_single_default_idx partial unique index) and genuine
// two-phase-sentinel reorder behavior actually hold at the database level.
// Never touches the real Supabase database (see @/db/client's NODE_ENV=test
// guard). src/server/avatars/service.test.ts covers the service layer with
// this repo mocked out.
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { users } from "@/db/schema";
import { createTestDb, type TestDb } from "@/test/db";
import { uniqueClerkUserId } from "@/test/fixtures";

vi.mock("@/db/client", async () => ({ db: await createTestDb() }));

const {
  AvatarOrderConflictError,
  countUsersForAvatarIds,
  countUsersWithAvatarId,
  deleteAvatarRow,
  getAvatarById,
  getAvatarSelectionForUserIds,
  getDefaultAvatar,
  getNextSortOrder,
  insertAvatar,
  listActiveAvatarsOrdered,
  listAllAvatarsForAdmin,
  moveAvatarToPosition,
  setAvatarImageKey,
  setDefaultAvatarRow,
  setUserAvatarId,
  updateAvatarRow,
} = await import("./repo");
const { db } = (await import("@/db/client")) as unknown as { db: TestDb };

afterAll(async () => {
  await db.$client.close();
});

// A fresh block per test file run, same "never collide across tests sharing
// one PGlite table" reasoning as src/server/worlds/repo.test.ts's
// uniqueOrder - every avatar created here gets a sortOrder from this
// ever-incrementing counter, so two tests' sequential blocks never overlap.
let nextOrder = 100_000;
function uniqueOrder() {
  return nextOrder++;
}

const TEST_NAME = { en: "Panda", hi: "पांडा", hx: "Panda" };

async function avatarInput(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    name: TEST_NAME,
    imageKey: `avatars/test-${randomUUID()}.png`,
    sortOrder: uniqueOrder(),
    ...overrides,
  };
}

// Creates `count` avatars at consecutive sortOrder values, returned in
// ascending order - mirrors src/server/worlds/repo.test.ts's
// makeSequentialWorlds exactly.
async function makeSequentialAvatars(count: number) {
  const result = [];
  for (let i = 0; i < count; i++) {
    result.push(await insertAvatar(await avatarInput()));
  }
  return result;
}

async function makeUser(overrides: Partial<{ avatarId: string | null }> = {}) {
  const [user] = await db
    .insert(users)
    .values({
      clerkUserId: uniqueClerkUserId("avatars-repo-user"),
      clerkUpdatedAt: new Date(),
      avatarId: overrides.avatarId,
    })
    .returning();
  return user;
}

describe("insertAvatar / getAvatarById / listAllAvatarsForAdmin / listActiveAvatarsOrdered", () => {
  it("creates an avatar, active by default", async () => {
    const created = await insertAvatar(await avatarInput());
    expect(created.active).toBe(true);
    expect(created.isDefault).toBe(false);
    expect((await getAvatarById(created.id))?.id).toBe(created.id);
  });

  it("rejects a duplicate sortOrder", async () => {
    const order = uniqueOrder();
    await insertAvatar(await avatarInput({ sortOrder: order }));
    await expect(insertAvatar(await avatarInput({ sortOrder: order }))).rejects.toThrow();
  });

  it("listActiveAvatarsOrdered excludes inactive avatars and orders by sortOrder", async () => {
    const [a1, a2, a3] = await makeSequentialAvatars(3);
    await updateAvatarRow(a2!.id, { name: TEST_NAME, active: false });

    const active = await listActiveAvatarsOrdered();
    const ids = active.map((a) => a.id);
    expect(ids).toContain(a1!.id);
    expect(ids).not.toContain(a2!.id);
    expect(ids).toContain(a3!.id);
    const i1 = ids.indexOf(a1!.id);
    const i3 = ids.indexOf(a3!.id);
    expect(i1).toBeLessThan(i3);
  });

  it("listAllAvatarsForAdmin includes inactive avatars too", async () => {
    const [a1] = await makeSequentialAvatars(1);
    await updateAvatarRow(a1!.id, { name: TEST_NAME, active: false });

    const all = await listAllAvatarsForAdmin();
    expect(all.map((a) => a.id)).toContain(a1!.id);
  });
});

describe("getNextSortOrder", () => {
  it("returns one past the current max", async () => {
    const [, , last] = await makeSequentialAvatars(3);
    expect(await getNextSortOrder()).toBe(last!.sortOrder + 1);
  });
});

describe("updateAvatarRow / setAvatarImageKey", () => {
  it("updates name and active", async () => {
    const created = await insertAvatar(await avatarInput());
    const updated = await updateAvatarRow(created.id, {
      name: { en: "Astronaut", hi: "अंतरिक्ष यात्री", hx: "Astronaut" },
      active: false,
    });
    expect(updated?.name.en).toBe("Astronaut");
    expect(updated?.active).toBe(false);
  });

  it("returns null for a nonexistent avatar", async () => {
    expect(await updateAvatarRow(randomUUID(), { name: TEST_NAME, active: true })).toBeNull();
  });

  it("replaces the image key without touching other fields", async () => {
    const created = await insertAvatar(await avatarInput());
    const newKey = `avatars/test-${randomUUID()}.webp`;
    const updated = await setAvatarImageKey(created.id, newKey);
    expect(updated?.imageKey).toBe(newKey);
    expect(updated?.name).toEqual(created.name);
  });
});

describe("setDefaultAvatarRow", () => {
  it("sets the default and unsets whichever avatar held it before", async () => {
    const [a1, a2] = await makeSequentialAvatars(2);
    await setDefaultAvatarRow(a1!.id);
    expect((await getAvatarById(a1!.id))?.isDefault).toBe(true);

    await setDefaultAvatarRow(a2!.id);
    expect((await getAvatarById(a1!.id))?.isDefault).toBe(false);
    expect((await getAvatarById(a2!.id))?.isDefault).toBe(true);
    expect((await getDefaultAvatar())?.id).toBe(a2!.id);
  });

  it("is a no-op when the avatar is already the default", async () => {
    const [a1] = await makeSequentialAvatars(1);
    await setDefaultAvatarRow(a1!.id);
    const result = await setDefaultAvatarRow(a1!.id);
    expect(result?.id).toBe(a1!.id);
    expect(result?.isDefault).toBe(true);
  });

  it("returns null for a nonexistent avatar", async () => {
    expect(await setDefaultAvatarRow(randomUUID())).toBeNull();
  });

  it("never leaves two avatars marked default at once - the partial unique index holds even across repeated sets", async () => {
    const avatars5 = await makeSequentialAvatars(5);
    for (const a of avatars5) {
      await setDefaultAvatarRow(a.id);
    }
    const all = await listAllAvatarsForAdmin();
    const defaults = all.filter((a) => a.isDefault);
    expect(defaults.length).toBe(1);
    expect(defaults[0]!.id).toBe(avatars5[4]!.id);
  });
});

describe("moveAvatarToPosition", () => {
  it("swaps two adjacent avatars", async () => {
    const [a1, a2, a3] = await makeSequentialAvatars(3);
    const [order1, order2, order3] = [a1!.sortOrder, a2!.sortOrder, a3!.sortOrder];

    const moved = await moveAvatarToPosition(a2!.id, order3);

    expect(moved?.sortOrder).toBe(order3);
    const [freshA1, freshA2, freshA3] = await Promise.all([
      getAvatarById(a1!.id),
      getAvatarById(a2!.id),
      getAvatarById(a3!.id),
    ]);
    expect(freshA1?.sortOrder).toBe(order1); // untouched
    expect(freshA2?.sortOrder).toBe(order3); // moved into A3's old slot
    expect(freshA3?.sortOrder).toBe(order2); // shifted back into A2's old slot
  });

  it("moves an avatar from the last position to the first, shifting everyone else back one", async () => {
    const avatars7 = await makeSequentialAvatars(7);
    const orders = avatars7.map((a) => a.sortOrder);
    const last = avatars7[6]!;

    const moved = await moveAvatarToPosition(last.id, orders[0]!);

    expect(moved?.sortOrder).toBe(orders[0]);
    const fresh = await Promise.all(avatars7.map((a) => getAvatarById(a.id)));
    expect(fresh[6]?.sortOrder).toBe(orders[0]);
    for (let i = 0; i < 6; i++) {
      expect(fresh[i]?.sortOrder).toBe(orders[i + 1]);
    }
    const finalOrders = fresh.map((a) => a!.sortOrder);
    expect(new Set(finalOrders).size).toBe(finalOrders.length);
  });

  it("is a no-op when the avatar is already at the target position", async () => {
    const [a1] = await makeSequentialAvatars(1);
    const moved = await moveAvatarToPosition(a1!.id, a1!.sortOrder);
    expect(moved?.sortOrder).toBe(a1!.sortOrder);
  });

  it("returns null for a nonexistent avatar", async () => {
    expect(await moveAvatarToPosition(randomUUID(), 1)).toBeNull();
  });

  // Two concurrent moves on non-overlapping windows - proves the
  // shift-in-transaction approach doesn't corrupt the unique sortOrder index
  // under real concurrency. Same reasoning and PGlite single-connection
  // caveat as src/server/worlds/repo.test.ts's equivalent test.
  it("stays unique under two concurrent moves on non-overlapping avatars", async () => {
    const avatars5 = await makeSequentialAvatars(5);
    const orders = avatars5.map((a) => a.sortOrder);

    const results = await Promise.allSettled([
      moveAvatarToPosition(avatars5[0]!.id, orders[1]!), // swap positions 1<->2
      moveAvatarToPosition(avatars5[3]!.id, orders[4]!), // swap positions 4<->5
    ]);
    for (const r of results) expect(r.status).toBe("fulfilled");

    const fresh = await Promise.all(avatars5.map((a) => getAvatarById(a.id)));
    expect(fresh[0]?.sortOrder).toBe(orders[1]);
    expect(fresh[1]?.sortOrder).toBe(orders[0]);
    expect(fresh[2]?.sortOrder).toBe(orders[2]); // untouched middle avatar
    expect(fresh[3]?.sortOrder).toBe(orders[4]);
    expect(fresh[4]?.sortOrder).toBe(orders[3]);
    const finalOrders = fresh.map((a) => a!.sortOrder);
    expect(new Set(finalOrders).size).toBe(5);
  });
});

describe("deleteAvatarRow", () => {
  it("deletes an avatar and closes the resulting gap in sortOrder", async () => {
    const avatars5 = await makeSequentialAvatars(5);
    const orders = avatars5.map((a) => a.sortOrder);

    const deleted = await deleteAvatarRow(avatars5[2]!.id);
    expect(deleted?.id).toBe(avatars5[2]!.id);

    const fresh = await Promise.all(
      [avatars5[0]!, avatars5[1]!, avatars5[3]!, avatars5[4]!].map((a) => getAvatarById(a.id)),
    );
    expect(fresh[0]?.sortOrder).toBe(orders[0]);
    expect(fresh[1]?.sortOrder).toBe(orders[1]);
    expect(fresh[2]?.sortOrder).toBe(orders[3]! - 1); // shifted down into the gap
    expect(fresh[3]?.sortOrder).toBe(orders[4]! - 1);
  });

  it("returns null for a nonexistent avatar", async () => {
    expect(await deleteAvatarRow(randomUUID())).toBeNull();
  });

  it("exports AvatarOrderConflictError for the service layer to map to a clean CONFLICT", () => {
    expect(new AvatarOrderConflictError()).toBeInstanceOf(Error);
  });
});

describe("countUsersWithAvatarId / countUsersForAvatarIds", () => {
  it("counts how many users currently have a given avatarId", async () => {
    const [a1, a2] = await makeSequentialAvatars(2);
    await makeUser({ avatarId: a1!.id });
    await makeUser({ avatarId: a1!.id });
    await makeUser({ avatarId: a2!.id });

    expect(await countUsersWithAvatarId(a1!.id)).toBe(2);
    expect(await countUsersWithAvatarId(a2!.id)).toBe(1);
  });

  it("returns 0 for an avatar nobody has - never a missing-key crash", async () => {
    const [a1] = await makeSequentialAvatars(1);
    expect(await countUsersWithAvatarId(a1!.id)).toBe(0);
  });

  it("countUsersForAvatarIds batches the same counts for several avatars in one call", async () => {
    const [a1, a2, a3] = await makeSequentialAvatars(3);
    await makeUser({ avatarId: a1!.id });
    await makeUser({ avatarId: a1!.id });
    await makeUser({ avatarId: a2!.id });

    const counts = await countUsersForAvatarIds([a1!.id, a2!.id, a3!.id]);
    expect(counts.get(a1!.id)).toBe(2);
    expect(counts.get(a2!.id)).toBe(1);
    expect(counts.get(a3!.id) ?? 0).toBe(0); // absent key, not a fabricated 0 stored in the map
  });
});

describe("getAvatarSelectionForUserIds / setUserAvatarId", () => {
  it("resolves each user's chosen avatarId and imageKey via a left join", async () => {
    const [a1] = await makeSequentialAvatars(1);
    const userWithAvatar = await makeUser({ avatarId: a1!.id });
    const userWithoutAvatar = await makeUser();

    const selection = await getAvatarSelectionForUserIds([userWithAvatar.id, userWithoutAvatar.id]);

    expect(selection.get(userWithAvatar.id)).toEqual({ avatarId: a1!.id, imageKey: a1!.imageKey });
    expect(selection.get(userWithoutAvatar.id)).toEqual({ avatarId: null, imageKey: null });
  });

  it("setUserAvatarId writes the FK and is reflected by a later selection read", async () => {
    const [a1] = await makeSequentialAvatars(1);
    const user = await makeUser();

    const updated = await setUserAvatarId(user.id, a1!.id);
    expect(updated?.avatarId).toBe(a1!.id);

    const selection = await getAvatarSelectionForUserIds([user.id]);
    expect(selection.get(user.id)?.avatarId).toBe(a1!.id);
  });
});
