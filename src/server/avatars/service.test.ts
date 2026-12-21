import { beforeEach, describe, expect, it, vi } from "vitest";

const mockCountUsersForAvatarIds = vi.fn();
const mockCountUsersWithAvatarId = vi.fn();
const mockDeleteAvatarRow = vi.fn();
const mockGetAvatarById = vi.fn();
const mockGetAvatarSelectionForUserIds = vi.fn();
const mockGetDefaultAvatar = vi.fn();
const mockGetNextSortOrder = vi.fn();
const mockInsertAvatar = vi.fn();
const mockListActiveAvatarsOrdered = vi.fn();
const mockListAllAvatarsForAdmin = vi.fn();
const mockMoveAvatarToPosition = vi.fn();
const mockSetAvatarImageKey = vi.fn();
const mockSetDefaultAvatarRow = vi.fn();
const mockSetUserAvatarId = vi.fn();
const mockUpdateAvatarRow = vi.fn();

const { FakeAvatarOrderConflictError } = vi.hoisted(() => ({
  FakeAvatarOrderConflictError: class extends Error {},
}));

vi.mock("./repo", () => ({
  AvatarOrderConflictError: FakeAvatarOrderConflictError,
  countUsersForAvatarIds: (ids: unknown) => mockCountUsersForAvatarIds(ids),
  countUsersWithAvatarId: (id: unknown) => mockCountUsersWithAvatarId(id),
  deleteAvatarRow: (id: unknown) => mockDeleteAvatarRow(id),
  getAvatarById: (id: unknown) => mockGetAvatarById(id),
  getAvatarSelectionForUserIds: (ids: unknown) => mockGetAvatarSelectionForUserIds(ids),
  getDefaultAvatar: () => mockGetDefaultAvatar(),
  getNextSortOrder: () => mockGetNextSortOrder(),
  insertAvatar: (input: unknown) => mockInsertAvatar(input),
  listActiveAvatarsOrdered: () => mockListActiveAvatarsOrdered(),
  listAllAvatarsForAdmin: () => mockListAllAvatarsForAdmin(),
  moveAvatarToPosition: (id: unknown, newOrder: unknown) => mockMoveAvatarToPosition(id, newOrder),
  setAvatarImageKey: (id: unknown, imageKey: unknown) => mockSetAvatarImageKey(id, imageKey),
  setDefaultAvatarRow: (id: unknown) => mockSetDefaultAvatarRow(id),
  setUserAvatarId: (userId: unknown, avatarId: unknown) => mockSetUserAvatarId(userId, avatarId),
  updateAvatarRow: (id: unknown, input: unknown) => mockUpdateAvatarRow(id, input),
}));

const mockLogActivity = vi.fn();
vi.mock("@/lib/activity-log", () => ({
  logActivity: (input: unknown) => mockLogActivity(input),
}));

const mockCheckRateLimit = vi.fn();
vi.mock("@/lib/redis", () => ({
  AVATAR_WRITE_RATE_LIMIT: { requests: 20, window: "60 s", prefix: "ratelimit:avatar-write" },
  checkRateLimit: (id: unknown, config: unknown, failOpen: unknown) => mockCheckRateLimit(id, config, failOpen),
}));

const mockGetCachedSignedDownloadUrl = vi.fn();
const mockGetSignedDownloadUrl = vi.fn();
const mockUploadObject = vi.fn();
vi.mock("@/lib/s3", () => ({
  getCachedSignedDownloadUrl: (key: unknown) => mockGetCachedSignedDownloadUrl(key),
  getSignedDownloadUrl: (key: unknown) => mockGetSignedDownloadUrl(key),
  uploadObject: (key: unknown, body: unknown, contentType: unknown) => mockUploadObject(key, body, contentType),
}));

import {
  createAvatar,
  deleteAvatar,
  getActiveAvatarsForApp,
  getAvatarUsageCount,
  listAvatarsForAdmin,
  replaceAvatarImage,
  reorderAvatar,
  resolveAvatarUrlsForUserIds,
  setDefaultAvatar,
  setMyAvatar,
  updateAvatar,
} from "./service";

const META = { ip: "1.2.3.4", userAgent: "test-agent" };
const ACTOR = { id: "staff_1" };
const NAME = { en: "Panda", hi: "पांडा", hx: "Panda" };

function avatarRow(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "avatar_1",
    name: NAME,
    imageKey: "avatars/a1.png",
    sortOrder: 1,
    active: true,
    isDefault: false,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    ...overrides,
  };
}

// 300x300, well under the 300KB cap - same minimal-but-real-header technique
// as src/lib/image.test.ts, just inlined here since this file tests the
// VALIDATION rules (size/type/square), not the header parser itself.
function makeSquarePng(size: number) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.from([0, 0, 0, 13]),
    Buffer.from("IHDR", "ascii"),
    ihdr,
  ]);
}

function makeNonSquarePng(width: number, height: number) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.from([0, 0, 0, 13]),
    Buffer.from("IHDR", "ascii"),
    ihdr,
  ]);
}

const SQUARE_PNG = makeSquarePng(256);
const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);

beforeEach(() => {
  vi.clearAllMocks();
  mockCheckRateLimit.mockResolvedValue({ allowed: true, configured: true });
  mockGetCachedSignedDownloadUrl.mockImplementation(async (key: string) => `https://signed.example/${key}`);
  mockGetSignedDownloadUrl.mockImplementation(async (key: string) => `https://signed.example/${key}`);
});

describe("createAvatar", () => {
  it("uploads the sniffed bytes and inserts a row at the next sort position", async () => {
    mockGetNextSortOrder.mockResolvedValueOnce(5);
    mockInsertAvatar.mockResolvedValueOnce(avatarRow({ sortOrder: 5 }));

    const created = await createAvatar(ACTOR, { name: NAME }, { body: SQUARE_PNG }, META);

    expect(mockUploadObject).toHaveBeenCalledWith(
      expect.stringMatching(/^avatars\/.+\.png$/),
      SQUARE_PNG,
      "image/png",
    );
    expect(mockInsertAvatar).toHaveBeenCalledWith(
      expect.objectContaining({ name: NAME, sortOrder: 5 }),
    );
    expect(created.sortOrder).toBe(5);
    expect(mockLogActivity).toHaveBeenCalledWith(expect.objectContaining({ action: "avatar.created" }));
  });

  it("rejects an image over 300KB", async () => {
    const oversized = Buffer.concat([SQUARE_PNG, Buffer.alloc(300 * 1024)]);
    await expect(createAvatar(ACTOR, { name: NAME }, { body: oversized }, META)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    expect(mockUploadObject).not.toHaveBeenCalled();
  });

  it("rejects a JPEG - only PNG/WebP are allowed for avatars", async () => {
    await expect(createAvatar(ACTOR, { name: NAME }, { body: JPEG_BYTES }, META)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
  });

  it("rejects a non-square image", async () => {
    const wide = makeNonSquarePng(400, 200);
    await expect(createAvatar(ACTOR, { name: NAME }, { body: wide }, META)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    expect(mockUploadObject).not.toHaveBeenCalled();
  });

  it("maps a sortOrder race to a clean CONFLICT", async () => {
    mockGetNextSortOrder.mockResolvedValueOnce(5);
    mockInsertAvatar.mockRejectedValueOnce(Object.assign(new Error("dup"), { code: "23505" }));

    await expect(createAvatar(ACTOR, { name: NAME }, { body: SQUARE_PNG }, META)).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });
});

describe("updateAvatar", () => {
  it("updates name/active for a non-default avatar", async () => {
    mockGetAvatarById.mockResolvedValueOnce(avatarRow({ isDefault: false }));
    mockUpdateAvatarRow.mockResolvedValueOnce(avatarRow({ active: false }));

    const updated = await updateAvatar(ACTOR, { id: "avatar_1", name: NAME, active: false }, META);

    expect(updated.active).toBe(false);
    expect(mockLogActivity).toHaveBeenCalledWith(expect.objectContaining({ action: "avatar.updated" }));
  });

  it("rejects deactivating the current default avatar", async () => {
    mockGetAvatarById.mockResolvedValueOnce(avatarRow({ isDefault: true }));

    await expect(
      updateAvatar(ACTOR, { id: "avatar_1", name: NAME, active: false }, META),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(mockUpdateAvatarRow).not.toHaveBeenCalled();
  });

  it("allows editing the default avatar's name/active:true without touching isDefault", async () => {
    mockGetAvatarById.mockResolvedValueOnce(avatarRow({ isDefault: true }));
    mockUpdateAvatarRow.mockResolvedValueOnce(avatarRow({ isDefault: true, name: { en: "New", hi: "x", hx: "x" } }));

    const updated = await updateAvatar(
      ACTOR,
      { id: "avatar_1", name: { en: "New", hi: "x", hx: "x" }, active: true },
      META,
    );
    expect(updated.name.en).toBe("New");
  });

  it("throws NOT_FOUND for a nonexistent avatar", async () => {
    mockGetAvatarById.mockResolvedValueOnce(null);
    await expect(updateAvatar(ACTOR, { id: "nope", name: NAME, active: true }, META)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});

describe("replaceAvatarImage", () => {
  it("uploads a new key and never deletes the old one", async () => {
    mockGetAvatarById.mockResolvedValueOnce(avatarRow({ imageKey: "avatars/old.png" }));
    mockSetAvatarImageKey.mockResolvedValueOnce(avatarRow({ imageKey: "avatars/new.webp" }));

    const updated = await replaceAvatarImage(ACTOR, "avatar_1", { body: SQUARE_PNG }, META);

    expect(updated.imageKey).toBe("avatars/new.webp");
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "avatar.image_replaced",
        metadata: expect.objectContaining({ previousImageKey: "avatars/old.png" }),
      }),
    );
  });

  it("throws NOT_FOUND for a nonexistent avatar", async () => {
    mockGetAvatarById.mockResolvedValueOnce(null);
    await expect(replaceAvatarImage(ACTOR, "nope", { body: SQUARE_PNG }, META)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});

describe("setDefaultAvatar", () => {
  it("sets an active avatar as default", async () => {
    mockGetAvatarById.mockResolvedValueOnce(avatarRow({ active: true }));
    mockSetDefaultAvatarRow.mockResolvedValueOnce(avatarRow({ isDefault: true }));

    const updated = await setDefaultAvatar(ACTOR, "avatar_1", META);

    expect(updated.isDefault).toBe(true);
    expect(mockLogActivity).toHaveBeenCalledWith(expect.objectContaining({ action: "avatar.default_set" }));
  });

  it("rejects making an inactive avatar the default", async () => {
    mockGetAvatarById.mockResolvedValueOnce(avatarRow({ active: false }));

    await expect(setDefaultAvatar(ACTOR, "avatar_1", META)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    expect(mockSetDefaultAvatarRow).not.toHaveBeenCalled();
  });

  it("throws NOT_FOUND for a nonexistent avatar", async () => {
    mockGetAvatarById.mockResolvedValueOnce(null);
    await expect(setDefaultAvatar(ACTOR, "nope", META)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("deleteAvatar", () => {
  it("deletes a non-default avatar and logs how many users fell back to the default", async () => {
    mockGetAvatarById.mockResolvedValueOnce(avatarRow({ isDefault: false }));
    mockCountUsersWithAvatarId.mockResolvedValueOnce(3);
    mockDeleteAvatarRow.mockResolvedValueOnce(avatarRow());

    await deleteAvatar(ACTOR, "avatar_1", META);

    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.objectContaining({ action: "avatar.deleted", metadata: expect.objectContaining({ usersFellBackToDefault: 3 }) }),
    );
  });

  it("rejects deleting the current default avatar", async () => {
    mockGetAvatarById.mockResolvedValueOnce(avatarRow({ isDefault: true }));

    await expect(deleteAvatar(ACTOR, "avatar_1", META)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(mockDeleteAvatarRow).not.toHaveBeenCalled();
  });

  it("maps a concurrent order change to a clean CONFLICT", async () => {
    mockGetAvatarById.mockResolvedValueOnce(avatarRow({ isDefault: false }));
    mockCountUsersWithAvatarId.mockResolvedValueOnce(0);
    mockDeleteAvatarRow.mockRejectedValueOnce(new FakeAvatarOrderConflictError());

    await expect(deleteAvatar(ACTOR, "avatar_1", META)).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("throws NOT_FOUND for a nonexistent avatar", async () => {
    mockGetAvatarById.mockResolvedValueOnce(null);
    await expect(deleteAvatar(ACTOR, "nope", META)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("getAvatarUsageCount", () => {
  it("delegates straight to the repo count", async () => {
    mockCountUsersWithAvatarId.mockResolvedValueOnce(7);
    expect(await getAvatarUsageCount("avatar_1")).toBe(7);
  });
});

describe("reorderAvatar", () => {
  it("validates newOrder against the current avatar count", async () => {
    mockListAllAvatarsForAdmin.mockResolvedValueOnce([avatarRow(), avatarRow({ id: "a2" })]);
    await expect(reorderAvatar(ACTOR, "avatar_1", 5, META)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    expect(mockMoveAvatarToPosition).not.toHaveBeenCalled();
  });

  it("moves the avatar and logs the change", async () => {
    mockListAllAvatarsForAdmin.mockResolvedValueOnce([avatarRow(), avatarRow({ id: "a2" })]);
    mockMoveAvatarToPosition.mockResolvedValueOnce(avatarRow({ sortOrder: 2 }));

    const moved = await reorderAvatar(ACTOR, "avatar_1", 2, META);
    expect(moved.sortOrder).toBe(2);
    expect(mockLogActivity).toHaveBeenCalledWith(expect.objectContaining({ action: "avatar.reordered" }));
  });

  it("maps a transaction conflict to a clean CONFLICT", async () => {
    mockListAllAvatarsForAdmin.mockResolvedValueOnce([avatarRow(), avatarRow({ id: "a2" })]);
    mockMoveAvatarToPosition.mockRejectedValueOnce(Object.assign(new Error("deadlock"), { code: "40P01" }));

    await expect(reorderAvatar(ACTOR, "avatar_1", 2, META)).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("throws NOT_FOUND when the avatar doesn't exist", async () => {
    mockListAllAvatarsForAdmin.mockResolvedValueOnce([avatarRow()]);
    mockMoveAvatarToPosition.mockResolvedValueOnce(null);

    await expect(reorderAvatar(ACTOR, "nope", 1, META)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("setMyAvatar", () => {
  const USER = { id: "user_1" };

  it("sets the chosen avatar and returns its signed URL", async () => {
    mockGetAvatarById.mockResolvedValueOnce(avatarRow({ id: "avatar_1", imageKey: "avatars/a1.png" }));

    const result = await setMyAvatar(USER, { avatarId: "avatar_1" }, META);

    expect(mockSetUserAvatarId).toHaveBeenCalledWith("user_1", "avatar_1");
    expect(result).toEqual({ avatarId: "avatar_1", avatarUrl: "https://signed.example/avatars/a1.png" });
    expect(mockLogActivity).toHaveBeenCalledWith(expect.objectContaining({ action: "user.avatar_set" }));
  });

  it("rejects an inactive avatar", async () => {
    mockGetAvatarById.mockResolvedValueOnce(avatarRow({ active: false }));
    await expect(setMyAvatar(USER, { avatarId: "avatar_1" }, META)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(mockSetUserAvatarId).not.toHaveBeenCalled();
  });

  it("rejects a nonexistent avatar", async () => {
    mockGetAvatarById.mockResolvedValueOnce(null);
    await expect(setMyAvatar(USER, { avatarId: "nope" }, META)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("is rate-limited", async () => {
    mockCheckRateLimit.mockResolvedValueOnce({ allowed: false, configured: true });
    await expect(setMyAvatar(USER, { avatarId: "avatar_1" }, META)).rejects.toMatchObject({ code: "RATE_LIMITED" });
    expect(mockGetAvatarById).not.toHaveBeenCalled();
  });
});

describe("resolveAvatarUrlsForUserIds", () => {
  it("resolves a user's own avatar when they picked one", async () => {
    mockGetAvatarSelectionForUserIds.mockResolvedValueOnce(
      new Map([["u1", { avatarId: "a1", imageKey: "avatars/a1.png" }]]),
    );
    mockGetDefaultAvatar.mockResolvedValueOnce(avatarRow({ id: "default", imageKey: "avatars/default.png" }));

    const result = await resolveAvatarUrlsForUserIds(["u1"]);
    expect(result.get("u1")).toBe("https://signed.example/avatars/a1.png");
  });

  it("falls back to the default avatar's image for a user with none chosen", async () => {
    mockGetAvatarSelectionForUserIds.mockResolvedValueOnce(new Map([["u1", { avatarId: null, imageKey: null }]]));
    mockGetDefaultAvatar.mockResolvedValueOnce(avatarRow({ id: "default", imageKey: "avatars/default.png" }));

    const result = await resolveAvatarUrlsForUserIds(["u1"]);
    expect(result.get("u1")).toBe("https://signed.example/avatars/default.png");
  });

  it("returns null when no avatar exists at all - never a crash", async () => {
    mockGetAvatarSelectionForUserIds.mockResolvedValueOnce(new Map([["u1", { avatarId: null, imageKey: null }]]));
    mockGetDefaultAvatar.mockResolvedValueOnce(null);

    const result = await resolveAvatarUrlsForUserIds(["u1"]);
    expect(result.get("u1")).toBeNull();
  });

  it("signs each distinct image key only once, even when many users share the default", async () => {
    mockGetAvatarSelectionForUserIds.mockResolvedValueOnce(
      new Map([
        ["u1", { avatarId: null, imageKey: null }],
        ["u2", { avatarId: null, imageKey: null }],
        ["u3", { avatarId: "a3", imageKey: "avatars/a3.png" }],
      ]),
    );
    mockGetDefaultAvatar.mockResolvedValueOnce(avatarRow({ id: "default", imageKey: "avatars/default.png" }));

    const result = await resolveAvatarUrlsForUserIds(["u1", "u2", "u3"]);

    expect(result.get("u1")).toBe("https://signed.example/avatars/default.png");
    expect(result.get("u2")).toBe("https://signed.example/avatars/default.png");
    expect(result.get("u3")).toBe("https://signed.example/avatars/a3.png");
    // Deduped: one sign call for the shared default key, one for a3's own key.
    expect(mockGetCachedSignedDownloadUrl).toHaveBeenCalledTimes(2);
  });

  it("returns an empty map for an empty input without calling the repo", async () => {
    const result = await resolveAvatarUrlsForUserIds([]);
    expect(result.size).toBe(0);
    expect(mockGetAvatarSelectionForUserIds).not.toHaveBeenCalled();
  });
});

describe("getActiveAvatarsForApp", () => {
  it("marks isDefault on whichever avatar is currently the default", async () => {
    mockListActiveAvatarsOrdered.mockResolvedValueOnce([
      avatarRow({ id: "a1", imageKey: "avatars/a1.png" }),
      avatarRow({ id: "a2", imageKey: "avatars/a2.png" }),
    ]);
    mockGetDefaultAvatar.mockResolvedValueOnce(avatarRow({ id: "a2" }));

    const result = await getActiveAvatarsForApp();
    expect(result.find((a) => a.id === "a1")?.isDefault).toBe(false);
    expect(result.find((a) => a.id === "a2")?.isDefault).toBe(true);
  });
});

describe("listAvatarsForAdmin", () => {
  it("attaches a batched usage count and a plain (non-cached) signed URL per avatar", async () => {
    mockListAllAvatarsForAdmin.mockResolvedValueOnce([avatarRow({ id: "a1" }), avatarRow({ id: "a2" })]);
    mockCountUsersForAvatarIds.mockResolvedValueOnce(new Map([["a1", 4]]));

    const result = await listAvatarsForAdmin();
    expect(result.find((a) => a.id === "a1")?.usageCount).toBe(4);
    expect(result.find((a) => a.id === "a2")?.usageCount).toBe(0);
    expect(mockGetSignedDownloadUrl).toHaveBeenCalled();
    expect(mockGetCachedSignedDownloadUrl).not.toHaveBeenCalled();
  });
});
