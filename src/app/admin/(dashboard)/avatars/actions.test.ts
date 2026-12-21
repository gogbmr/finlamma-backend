import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";

const mockRequireStaff = vi.fn();
vi.mock("@/lib/auth", () => ({
  requireStaff: (permission: unknown) => mockRequireStaff(permission),
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
}));

const mockRevalidatePath = vi.fn();
vi.mock("next/cache", () => ({
  revalidatePath: (path: unknown) => mockRevalidatePath(path),
}));

const mockCreateAvatar = vi.fn();
const mockUpdateAvatar = vi.fn();
const mockReplaceAvatarImage = vi.fn();
const mockSetDefaultAvatar = vi.fn();
const mockDeleteAvatar = vi.fn();
const mockReorderAvatar = vi.fn();
vi.mock("@/server/avatars/service", () => ({
  createAvatar: (actor: unknown, input: unknown, file: unknown, meta: unknown) =>
    mockCreateAvatar(actor, input, file, meta),
  updateAvatar: (actor: unknown, input: unknown, meta: unknown) => mockUpdateAvatar(actor, input, meta),
  replaceAvatarImage: (actor: unknown, id: unknown, file: unknown, meta: unknown) =>
    mockReplaceAvatarImage(actor, id, file, meta),
  setDefaultAvatar: (actor: unknown, id: unknown, meta: unknown) => mockSetDefaultAvatar(actor, id, meta),
  deleteAvatar: (actor: unknown, id: unknown, meta: unknown) => mockDeleteAvatar(actor, id, meta),
  reorderAvatar: (actor: unknown, id: unknown, newOrder: unknown, meta: unknown) =>
    mockReorderAvatar(actor, id, newOrder, meta),
}));

import {
  createAvatarAction,
  deleteAvatarAction,
  replaceAvatarImageAction,
  reorderAvatarAction,
  setDefaultAvatarAction,
  updateAvatarAction,
} from "./actions";

const ACTOR = { id: "staff_1" };
const AVATAR_ID = "b3b6c6f0-8f2a-4b8b-9f0a-2b8b8b8b8b8b";
const VALID_NAME = { en: "Panda", hi: "पांडा", hx: "Panda" };

beforeEach(() => {
  vi.clearAllMocks();
});

describe("wrong role is rejected", () => {
  it("createAvatarAction: requires avatar.create", async () => {
    mockRequireStaff.mockRejectedValueOnce(new AppError("FORBIDDEN", "Missing permission: avatar.create"));
    const formData = new FormData();
    formData.set("name.en", VALID_NAME.en);
    formData.set("name.hi", VALID_NAME.hi);
    formData.set("name.hx", VALID_NAME.hx);
    formData.set("file", new File([new Uint8Array([1, 2, 3])], "a.png", { type: "image/png" }));

    const result = await createAvatarAction(formData);

    expect(result).toEqual({ ok: false, error: "Missing permission: avatar.create" });
    expect(mockRequireStaff).toHaveBeenCalledWith("avatar.create");
    expect(mockCreateAvatar).not.toHaveBeenCalled();
  });

  it("updateAvatarAction: requires avatar.edit", async () => {
    mockRequireStaff.mockRejectedValueOnce(new AppError("FORBIDDEN", "Missing permission: avatar.edit"));

    const result = await updateAvatarAction({ id: AVATAR_ID, name: VALID_NAME, active: true });

    expect(result.ok).toBe(false);
    expect(mockRequireStaff).toHaveBeenCalledWith("avatar.edit");
    expect(mockUpdateAvatar).not.toHaveBeenCalled();
  });

  it("replaceAvatarImageAction: requires avatar.edit", async () => {
    mockRequireStaff.mockRejectedValueOnce(new AppError("FORBIDDEN", "Missing permission: avatar.edit"));
    const formData = new FormData();
    formData.set("id", AVATAR_ID);
    formData.set("file", new File([new Uint8Array([1, 2, 3])], "a.png", { type: "image/png" }));

    const result = await replaceAvatarImageAction(formData);

    expect(result.ok).toBe(false);
    expect(mockReplaceAvatarImage).not.toHaveBeenCalled();
  });

  it("setDefaultAvatarAction: requires avatar.edit", async () => {
    mockRequireStaff.mockRejectedValueOnce(new AppError("FORBIDDEN", "Missing permission: avatar.edit"));

    const result = await setDefaultAvatarAction({ id: AVATAR_ID });

    expect(result.ok).toBe(false);
    expect(mockSetDefaultAvatar).not.toHaveBeenCalled();
  });

  it("reorderAvatarAction: requires avatar.edit", async () => {
    mockRequireStaff.mockRejectedValueOnce(new AppError("FORBIDDEN", "Missing permission: avatar.edit"));

    const result = await reorderAvatarAction({ id: AVATAR_ID, newOrder: 2 });

    expect(result.ok).toBe(false);
    expect(mockReorderAvatar).not.toHaveBeenCalled();
  });

  it("deleteAvatarAction: requires avatar.delete, not avatar.edit", async () => {
    mockRequireStaff.mockRejectedValueOnce(new AppError("FORBIDDEN", "Missing permission: avatar.delete"));

    const result = await deleteAvatarAction({ id: AVATAR_ID });

    expect(result.ok).toBe(false);
    expect(mockRequireStaff).toHaveBeenCalledWith("avatar.delete");
    expect(mockDeleteAvatar).not.toHaveBeenCalled();
  });
});

describe("happy paths", () => {
  beforeEach(() => {
    mockRequireStaff.mockResolvedValue(ACTOR);
  });

  it("createAvatarAction creates and revalidates", async () => {
    mockCreateAvatar.mockResolvedValueOnce({ id: AVATAR_ID });
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
    const formData = new FormData();
    formData.set("name.en", VALID_NAME.en);
    formData.set("name.hi", VALID_NAME.hi);
    formData.set("name.hx", VALID_NAME.hx);
    // Deliberately mislabeled - same "never trust the client's declared
    // type" reasoning as uploadMentorArtAction's own test: the real
    // byte-sniff/size/square checks live in createAvatar itself
    // (src/server/avatars/service.test.ts), this only proves the raw bytes
    // pass through untouched.
    formData.set("file", new File([bytes], "a.gif", { type: "image/gif" }));

    const result = await createAvatarAction(formData);

    expect(result).toEqual({ ok: true });
    expect(mockCreateAvatar).toHaveBeenCalledWith(
      ACTOR,
      { name: VALID_NAME },
      { body: Buffer.from(bytes) },
      expect.any(Object),
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith("/admin/avatars");
  });

  it("createAvatarAction rejects when no file is provided, without calling the service", async () => {
    const formData = new FormData();
    formData.set("name.en", VALID_NAME.en);
    formData.set("name.hi", VALID_NAME.hi);
    formData.set("name.hx", VALID_NAME.hx);

    const result = await createAvatarAction(formData);

    expect(result.ok).toBe(false);
    expect(mockCreateAvatar).not.toHaveBeenCalled();
  });

  it("createAvatarAction rejects an incomplete name without calling the service", async () => {
    const formData = new FormData();
    formData.set("name.en", "Panda");
    formData.set("name.hi", "");
    formData.set("name.hx", "Panda");
    formData.set("file", new File([new Uint8Array([1, 2, 3])], "a.png", { type: "image/png" }));

    const result = await createAvatarAction(formData);

    expect(result.ok).toBe(false);
    expect(mockCreateAvatar).not.toHaveBeenCalled();
  });

  it("updateAvatarAction updates and revalidates", async () => {
    mockUpdateAvatar.mockResolvedValueOnce({ id: AVATAR_ID, active: false });

    const result = await updateAvatarAction({ id: AVATAR_ID, name: VALID_NAME, active: false });

    expect(result).toEqual({ ok: true });
    expect(mockUpdateAvatar).toHaveBeenCalledWith(
      ACTOR,
      { id: AVATAR_ID, name: VALID_NAME, active: false },
      expect.any(Object),
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith("/admin/avatars");
  });

  it("updateAvatarAction surfaces the deactivate-the-default block to the caller", async () => {
    mockUpdateAvatar.mockRejectedValueOnce(
      new AppError("CONFLICT", "Cannot deactivate the default avatar - make another avatar the default first"),
    );

    const result = await updateAvatarAction({ id: AVATAR_ID, name: VALID_NAME, active: false });

    expect(result).toEqual({
      ok: false,
      error: "Cannot deactivate the default avatar - make another avatar the default first",
    });
  });

  it("replaceAvatarImageAction uploads and revalidates", async () => {
    mockReplaceAvatarImage.mockResolvedValueOnce({ id: AVATAR_ID, imageKey: "avatars/new.webp" });
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    const formData = new FormData();
    formData.set("id", AVATAR_ID);
    formData.set("file", new File([bytes], "a.png", { type: "image/png" }));

    const result = await replaceAvatarImageAction(formData);

    expect(result).toEqual({ ok: true });
    expect(mockReplaceAvatarImage).toHaveBeenCalledWith(
      ACTOR,
      AVATAR_ID,
      { body: Buffer.from(bytes) },
      expect.any(Object),
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith("/admin/avatars");
  });

  it("setDefaultAvatarAction sets the default and revalidates", async () => {
    mockSetDefaultAvatar.mockResolvedValueOnce({ id: AVATAR_ID, isDefault: true });

    const result = await setDefaultAvatarAction({ id: AVATAR_ID });

    expect(result).toEqual({ ok: true });
    expect(mockSetDefaultAvatar).toHaveBeenCalledWith(ACTOR, AVATAR_ID, expect.any(Object));
    expect(mockRevalidatePath).toHaveBeenCalledWith("/admin/avatars");
  });

  it("setDefaultAvatarAction surfaces the inactive-avatar block to the caller", async () => {
    mockSetDefaultAvatar.mockRejectedValueOnce(
      new AppError("VALIDATION_FAILED", "Activate this avatar before making it the default"),
    );

    const result = await setDefaultAvatarAction({ id: AVATAR_ID });

    expect(result).toEqual({ ok: false, error: "Activate this avatar before making it the default" });
  });

  it("reorderAvatarAction reorders and revalidates", async () => {
    mockReorderAvatar.mockResolvedValueOnce({ id: AVATAR_ID, sortOrder: 3 });

    const result = await reorderAvatarAction({ id: AVATAR_ID, newOrder: 3 });

    expect(result).toEqual({ ok: true });
    expect(mockReorderAvatar).toHaveBeenCalledWith(ACTOR, AVATAR_ID, 3, expect.any(Object));
    expect(mockRevalidatePath).toHaveBeenCalledWith("/admin/avatars");
  });

  it("deleteAvatarAction deletes and revalidates", async () => {
    mockDeleteAvatar.mockResolvedValueOnce({ id: AVATAR_ID });

    const result = await deleteAvatarAction({ id: AVATAR_ID });

    expect(result).toEqual({ ok: true });
    expect(mockDeleteAvatar).toHaveBeenCalledWith(ACTOR, AVATAR_ID, expect.any(Object));
    expect(mockRevalidatePath).toHaveBeenCalledWith("/admin/avatars");
  });

  it("deleteAvatarAction surfaces the default-avatar block to the caller", async () => {
    mockDeleteAvatar.mockRejectedValueOnce(
      new AppError("CONFLICT", "The default avatar can't be deleted - make another avatar the default first"),
    );

    const result = await deleteAvatarAction({ id: AVATAR_ID });

    expect(result).toEqual({
      ok: false,
      error: "The default avatar can't be deleted - make another avatar the default first",
    });
  });
});
