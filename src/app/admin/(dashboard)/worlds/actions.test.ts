import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";

const mockRequireStaff = vi.fn();
const mockRequireStaffAny = vi.fn();
vi.mock("@/lib/auth", () => ({
  requireStaff: (permission: unknown) => mockRequireStaff(permission),
  requireStaffAny: (permissions: unknown) => mockRequireStaffAny(permissions),
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
}));

const mockRevalidatePath = vi.fn();
vi.mock("next/cache", () => ({
  revalidatePath: (path: unknown) => mockRevalidatePath(path),
}));

const mockCreateWorldDraft = vi.fn();
const mockUpdateWorldDraft = vi.fn();
const mockDeleteWorld = vi.fn();
const mockHotfixWorld = vi.fn();
const mockReorderWorld = vi.fn();
const mockPublishWorld = vi.fn();
const mockUnpublishWorld = vi.fn();
const mockUploadWorldArt = vi.fn();
const mockUploadWorldBackgroundImage = vi.fn();
const mockRemoveWorldBackgroundImage = vi.fn();
vi.mock("@/server/worlds/service", () => ({
  createWorldDraft: (actor: unknown, input: unknown, meta: unknown) =>
    mockCreateWorldDraft(actor, input, meta),
  updateWorldDraft: (actor: unknown, input: unknown, meta: unknown) =>
    mockUpdateWorldDraft(actor, input, meta),
  deleteWorld: (actor: unknown, id: unknown, meta: unknown) => mockDeleteWorld(actor, id, meta),
  hotfixWorld: (actor: unknown, input: unknown, meta: unknown) => mockHotfixWorld(actor, input, meta),
  reorderWorld: (actor: unknown, id: unknown, newOrder: unknown, meta: unknown) =>
    mockReorderWorld(actor, id, newOrder, meta),
  publishWorld: (actor: unknown, id: unknown, meta: unknown) => mockPublishWorld(actor, id, meta),
  unpublishWorld: (actor: unknown, id: unknown, meta: unknown) =>
    mockUnpublishWorld(actor, id, meta),
  uploadWorldArt: (actor: unknown, id: unknown, file: unknown, meta: unknown) =>
    mockUploadWorldArt(actor, id, file, meta),
  uploadWorldBackgroundImage: (actor: unknown, id: unknown, file: unknown, meta: unknown) =>
    mockUploadWorldBackgroundImage(actor, id, file, meta),
  removeWorldBackgroundImage: (actor: unknown, id: unknown, meta: unknown) =>
    mockRemoveWorldBackgroundImage(actor, id, meta),
}));

import {
  createWorldDraftAction,
  deleteWorldAction,
  hotfixWorldAction,
  publishWorldAction,
  removeWorldBackgroundImageAction,
  reorderWorldAction,
  unpublishWorldAction,
  updateWorldDraftAction,
  uploadWorldArtAction,
  uploadWorldBackgroundImageAction,
} from "./actions";

const ACTOR = { id: "staff_1" };
const WORLD_ID = "11111111-1111-4111-8111-111111111111";
const MENTOR_ID = "22222222-2222-4222-8222-222222222222";
const VALID_INPUT = {
  order: 1,
  title: { en: "Money World", hi: "मनी वर्ल्ड", hx: "Money World" },
  tagline: { en: "en", hi: "hi", hx: "hx" },
  theme: "#7C3AED",
  displayXpTarget: 5,
  mentorId: MENTOR_ID,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("wrong role is rejected", () => {
  it("createWorldDraftAction: requires world.create", async () => {
    mockRequireStaff.mockRejectedValueOnce(new AppError("FORBIDDEN", "Missing permission: world.create"));

    const result = await createWorldDraftAction(VALID_INPUT);

    expect(result).toEqual({ ok: false, error: "Missing permission: world.create" });
    expect(mockRequireStaff).toHaveBeenCalledWith("world.create");
    expect(mockCreateWorldDraft).not.toHaveBeenCalled();
  });

  it("updateWorldDraftAction: requires world.edit", async () => {
    mockRequireStaff.mockRejectedValueOnce(new AppError("FORBIDDEN", "Missing permission: world.edit"));

    const result = await updateWorldDraftAction({ id: WORLD_ID, ...VALID_INPUT });

    expect(result.ok).toBe(false);
    expect(mockUpdateWorldDraft).not.toHaveBeenCalled();
  });

  it("reorderWorldAction: requires world.edit or world.delete", async () => {
    mockRequireStaffAny.mockRejectedValueOnce(
      new AppError("FORBIDDEN", "Missing permission: one of world.edit, world.delete"),
    );

    const result = await reorderWorldAction({ id: WORLD_ID, newOrder: 2 });

    expect(result.ok).toBe(false);
    expect(mockRequireStaffAny).toHaveBeenCalledWith(["world.edit", "world.delete"]);
    expect(mockReorderWorld).not.toHaveBeenCalled();
  });

  it("publishWorldAction: requires world.delete, not world.edit", async () => {
    mockRequireStaff.mockRejectedValueOnce(new AppError("FORBIDDEN", "Missing permission: world.delete"));

    const result = await publishWorldAction({ id: WORLD_ID });

    expect(result.ok).toBe(false);
    expect(mockRequireStaff).toHaveBeenCalledWith("world.delete");
    expect(mockPublishWorld).not.toHaveBeenCalled();
  });

  it("unpublishWorldAction: requires world.delete", async () => {
    mockRequireStaff.mockRejectedValueOnce(new AppError("FORBIDDEN", "Missing permission: world.delete"));

    const result = await unpublishWorldAction({ id: WORLD_ID });

    expect(result.ok).toBe(false);
    expect(mockUnpublishWorld).not.toHaveBeenCalled();
  });

  it("uploadWorldArtAction: requires world.edit or world.delete", async () => {
    mockRequireStaffAny.mockRejectedValueOnce(
      new AppError("FORBIDDEN", "Missing permission: one of world.edit, world.delete"),
    );
    const formData = new FormData();
    formData.set("id", WORLD_ID);
    formData.set("file", new File([new Uint8Array([1, 2, 3])], "art.png", { type: "image/png" }));

    const result = await uploadWorldArtAction(formData);

    expect(result.ok).toBe(false);
    expect(mockRequireStaffAny).toHaveBeenCalledWith(["world.edit", "world.delete"]);
    expect(mockUploadWorldArt).not.toHaveBeenCalled();
  });

  it("hotfixWorldAction: requires world.delete, not world.edit", async () => {
    mockRequireStaff.mockRejectedValueOnce(new AppError("FORBIDDEN", "Missing permission: world.delete"));

    const result = await hotfixWorldAction({
      id: WORLD_ID,
      title: VALID_INPUT.title,
      tagline: VALID_INPUT.tagline,
    });

    expect(result.ok).toBe(false);
    expect(mockRequireStaff).toHaveBeenCalledWith("world.delete");
    expect(mockHotfixWorld).not.toHaveBeenCalled();
  });

  it("uploadWorldBackgroundImageAction: requires world.edit or world.delete", async () => {
    mockRequireStaffAny.mockRejectedValueOnce(
      new AppError("FORBIDDEN", "Missing permission: one of world.edit, world.delete"),
    );
    const formData = new FormData();
    formData.set("id", WORLD_ID);
    formData.set("file", new File([new Uint8Array([1, 2, 3])], "bg.png", { type: "image/png" }));

    const result = await uploadWorldBackgroundImageAction(formData);

    expect(result.ok).toBe(false);
    expect(mockRequireStaffAny).toHaveBeenCalledWith(["world.edit", "world.delete"]);
    expect(mockUploadWorldBackgroundImage).not.toHaveBeenCalled();
  });

  it("removeWorldBackgroundImageAction: requires world.edit or world.delete", async () => {
    mockRequireStaffAny.mockRejectedValueOnce(
      new AppError("FORBIDDEN", "Missing permission: one of world.edit, world.delete"),
    );

    const result = await removeWorldBackgroundImageAction({ id: WORLD_ID });

    expect(result.ok).toBe(false);
    expect(mockRequireStaffAny).toHaveBeenCalledWith(["world.edit", "world.delete"]);
    expect(mockRemoveWorldBackgroundImage).not.toHaveBeenCalled();
  });

  // Gated on world.delete, not world.edit - deletion is stronger and
  // irreversible, the same trust bar as unpublishing (D25, docs/ARCHITECTURE.md).
  it("deleteWorldAction: requires world.delete, not world.edit", async () => {
    mockRequireStaff.mockRejectedValueOnce(new AppError("FORBIDDEN", "Missing permission: world.delete"));

    const result = await deleteWorldAction({ id: WORLD_ID });

    expect(result.ok).toBe(false);
    expect(mockRequireStaff).toHaveBeenCalledWith("world.delete");
    expect(mockDeleteWorld).not.toHaveBeenCalled();
  });
});

describe("happy paths", () => {
  beforeEach(() => {
    mockRequireStaff.mockResolvedValue(ACTOR);
    mockRequireStaffAny.mockResolvedValue(ACTOR);
  });

  it("createWorldDraftAction creates and revalidates", async () => {
    mockCreateWorldDraft.mockResolvedValueOnce({ id: WORLD_ID });

    const result = await createWorldDraftAction(VALID_INPUT);

    expect(result).toEqual({ ok: true });
    expect(mockCreateWorldDraft).toHaveBeenCalledWith(ACTOR, VALID_INPUT, expect.any(Object));
    expect(mockRevalidatePath).toHaveBeenCalledWith("/admin/worlds");
  });

  it("createWorldDraftAction rejects invalid input (bad mentorId) without calling the service", async () => {
    const result = await createWorldDraftAction({ ...VALID_INPUT, mentorId: "not-a-uuid" });

    expect(result.ok).toBe(false);
    expect(mockCreateWorldDraft).not.toHaveBeenCalled();
  });

  it("publishWorldAction publishes and revalidates", async () => {
    mockPublishWorld.mockResolvedValueOnce({ id: WORLD_ID, status: "published" });

    const result = await publishWorldAction({ id: WORLD_ID });

    expect(result).toEqual({ ok: true });
    expect(mockPublishWorld).toHaveBeenCalledWith(ACTOR, WORLD_ID, expect.any(Object));
    expect(mockRevalidatePath).toHaveBeenCalledWith("/admin/worlds");
  });

  it("publishWorldAction surfaces the mentor-not-published error to the caller", async () => {
    mockPublishWorld.mockRejectedValueOnce(
      new AppError("CONFLICT", 'Cannot publish: mentor "Father Lamma" is not published yet'),
    );

    const result = await publishWorldAction({ id: WORLD_ID });

    expect(result).toEqual({
      ok: false,
      error: 'Cannot publish: mentor "Father Lamma" is not published yet',
    });
  });

  it("unpublishWorldAction unpublishes and revalidates", async () => {
    mockUnpublishWorld.mockResolvedValueOnce({ id: WORLD_ID, status: "draft" });

    const result = await unpublishWorldAction({ id: WORLD_ID });

    expect(result).toEqual({ ok: true });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/admin/worlds");
  });

  it("reorderWorldAction moves and revalidates", async () => {
    mockReorderWorld.mockResolvedValueOnce({ id: WORLD_ID, order: 2 });

    const result = await reorderWorldAction({ id: WORLD_ID, newOrder: 2 });

    expect(result).toEqual({ ok: true });
    expect(mockReorderWorld).toHaveBeenCalledWith(ACTOR, WORLD_ID, 2, expect.any(Object));
    expect(mockRevalidatePath).toHaveBeenCalledWith("/admin/worlds");
  });

  it("reorderWorldAction surfaces an out-of-range error to the caller", async () => {
    mockReorderWorld.mockRejectedValueOnce(
      new AppError("VALIDATION_FAILED", "newOrder must be between 1 and 3 (the current number of worlds)"),
    );

    const result = await reorderWorldAction({ id: WORLD_ID, newOrder: 99 });

    expect(result).toEqual({
      ok: false,
      error: "newOrder must be between 1 and 3 (the current number of worlds)",
    });
  });

  it("uploadWorldArtAction rejects when no file is provided, without calling the service", async () => {
    const formData = new FormData();
    formData.set("id", WORLD_ID);

    const result = await uploadWorldArtAction(formData);

    expect(result.ok).toBe(false);
    expect(mockUploadWorldArt).not.toHaveBeenCalled();
  });

  it("uploadWorldArtAction reads the raw file bytes and passes them through, ignoring the client's declared type", async () => {
    mockUploadWorldArt.mockResolvedValueOnce({ id: WORLD_ID, artKey: `worlds/${WORLD_ID}/art.png` });
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
    const formData = new FormData();
    formData.set("id", WORLD_ID);
    formData.set("file", new File([bytes], "art.gif", { type: "image/gif" }));

    const result = await uploadWorldArtAction(formData);

    expect(result).toEqual({ ok: true });
    expect(mockUploadWorldArt).toHaveBeenCalledWith(
      ACTOR,
      WORLD_ID,
      { body: Buffer.from(bytes) },
      expect.any(Object),
    );
  });

  it("uploadWorldBackgroundImageAction rejects when no file is provided, without calling the service", async () => {
    const formData = new FormData();
    formData.set("id", WORLD_ID);

    const result = await uploadWorldBackgroundImageAction(formData);

    expect(result.ok).toBe(false);
    expect(mockUploadWorldBackgroundImage).not.toHaveBeenCalled();
  });

  it("uploadWorldBackgroundImageAction uploads, revalidates and surfaces a null dimension warning", async () => {
    mockUploadWorldBackgroundImage.mockResolvedValueOnce({
      world: { id: WORLD_ID, backgroundImageKey: `worlds/${WORLD_ID}/background/new.png` },
      dimensionWarning: null,
    });
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
    const formData = new FormData();
    formData.set("id", WORLD_ID);
    formData.set("file", new File([bytes], "bg.png", { type: "image/png" }));

    const result = await uploadWorldBackgroundImageAction(formData);

    expect(result).toEqual({ ok: true, warning: null });
    expect(mockUploadWorldBackgroundImage).toHaveBeenCalledWith(
      ACTOR,
      WORLD_ID,
      { body: Buffer.from(bytes) },
      expect.any(Object),
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith("/admin/worlds");
  });

  it("uploadWorldBackgroundImageAction passes through a non-null dimension warning without failing the upload", async () => {
    mockUploadWorldBackgroundImage.mockResolvedValueOnce({
      world: { id: WORLD_ID },
      dimensionWarning: "This image is 358x475 - smaller than the recommended 1080x1920 and may look blurry on some phones.",
    });
    const formData = new FormData();
    formData.set("id", WORLD_ID);
    formData.set("file", new File([new Uint8Array([1, 2, 3])], "bg.gif", { type: "image/gif" }));

    const result = await uploadWorldBackgroundImageAction(formData);

    expect(result).toEqual({
      ok: true,
      warning: "This image is 358x475 - smaller than the recommended 1080x1920 and may look blurry on some phones.",
    });
  });

  it("uploadWorldBackgroundImageAction surfaces a VALIDATION_FAILED error (e.g. SVG/size) to the caller", async () => {
    mockUploadWorldBackgroundImage.mockRejectedValueOnce(
      new AppError("VALIDATION_FAILED", "Background image must be a valid PNG, JPEG, WebP or GIF image"),
    );
    const formData = new FormData();
    formData.set("id", WORLD_ID);
    formData.set("file", new File([new Uint8Array([1, 2, 3])], "bg.svg", { type: "image/svg+xml" }));

    const result = await uploadWorldBackgroundImageAction(formData);

    expect(result).toEqual({
      ok: false,
      error: "Background image must be a valid PNG, JPEG, WebP or GIF image",
    });
  });

  it("removeWorldBackgroundImageAction removes and revalidates", async () => {
    mockRemoveWorldBackgroundImage.mockResolvedValueOnce({ id: WORLD_ID, backgroundImageKey: null });

    const result = await removeWorldBackgroundImageAction({ id: WORLD_ID });

    expect(result).toEqual({ ok: true });
    expect(mockRemoveWorldBackgroundImage).toHaveBeenCalledWith(ACTOR, WORLD_ID, expect.any(Object));
    expect(mockRevalidatePath).toHaveBeenCalledWith("/admin/worlds");
  });

  it("hotfixWorldAction hotfixes and revalidates", async () => {
    mockHotfixWorld.mockResolvedValueOnce({ id: WORLD_ID, status: "published" });

    const result = await hotfixWorldAction({
      id: WORLD_ID,
      title: VALID_INPUT.title,
      tagline: VALID_INPUT.tagline,
    });

    expect(result).toEqual({ ok: true });
    expect(mockHotfixWorld).toHaveBeenCalledWith(
      ACTOR,
      { id: WORLD_ID, title: VALID_INPUT.title, tagline: VALID_INPUT.tagline },
      expect.any(Object),
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith("/admin/worlds");
  });

  it("deleteWorldAction deletes and revalidates", async () => {
    mockDeleteWorld.mockResolvedValueOnce({ id: WORLD_ID });

    const result = await deleteWorldAction({ id: WORLD_ID });

    expect(result).toEqual({ ok: true });
    expect(mockDeleteWorld).toHaveBeenCalledWith(ACTOR, WORLD_ID, expect.any(Object));
    expect(mockRevalidatePath).toHaveBeenCalledWith("/admin/worlds");
  });

  it("deleteWorldAction surfaces the has-lessons block to the caller", async () => {
    mockDeleteWorld.mockRejectedValueOnce(
      new AppError("CONFLICT", "Cannot delete: this world still has 2 lesson(s) - delete or move them first"),
    );

    const result = await deleteWorldAction({ id: WORLD_ID });

    expect(result).toEqual({
      ok: false,
      error: "Cannot delete: this world still has 2 lesson(s) - delete or move them first",
    });
  });
});

// D25 (docs/ARCHITECTURE.md): theme is a validated hex color, not a fixed
// enum of prototype themes - any staff-created world needs a real hex value.
describe("theme hex validation", () => {
  beforeEach(() => {
    mockRequireStaff.mockResolvedValue(ACTOR);
  });

  it("rejects a non-hex theme value without calling the service", async () => {
    const result = await createWorldDraftAction({ ...VALID_INPUT, theme: "purple" });

    expect(result.ok).toBe(false);
    expect(mockCreateWorldDraft).not.toHaveBeenCalled();
  });

  it("rejects a 3-digit shorthand hex (not the required 6-digit form)", async () => {
    const result = await createWorldDraftAction({ ...VALID_INPUT, theme: "#FFF" });

    expect(result.ok).toBe(false);
    expect(mockCreateWorldDraft).not.toHaveBeenCalled();
  });

  it("accepts a valid 6-digit hex color", async () => {
    mockCreateWorldDraft.mockResolvedValueOnce({ id: WORLD_ID });

    const result = await createWorldDraftAction({ ...VALID_INPUT, theme: "#00ff00" });

    expect(result).toEqual({ ok: true });
    expect(mockCreateWorldDraft).toHaveBeenCalled();
  });
});

// Phase 3b: code builds a certificate id (FL-<code>-<year>-<seq>) - exactly
// 2 uppercase letters, optional at the schema level (nullable at the column
// level too - see src/db/schema/worlds.ts) but required by
// validateWorldForPublish for a NEW publish.
describe("world code validation", () => {
  beforeEach(() => {
    mockRequireStaff.mockResolvedValue(ACTOR);
  });

  it("rejects a lowercase code", async () => {
    const result = await createWorldDraftAction({ ...VALID_INPUT, code: "mw" });

    expect(result.ok).toBe(false);
    expect(mockCreateWorldDraft).not.toHaveBeenCalled();
  });

  it("rejects a code that isn't exactly 2 letters", async () => {
    const result = await createWorldDraftAction({ ...VALID_INPUT, code: "MWX" });

    expect(result.ok).toBe(false);
    expect(mockCreateWorldDraft).not.toHaveBeenCalled();
  });

  it("accepts omitting code entirely", async () => {
    mockCreateWorldDraft.mockResolvedValueOnce({ id: WORLD_ID });

    const result = await createWorldDraftAction(VALID_INPUT);

    expect(result).toEqual({ ok: true });
  });

  it("accepts a valid 2-letter code", async () => {
    mockCreateWorldDraft.mockResolvedValueOnce({ id: WORLD_ID });

    const result = await createWorldDraftAction({ ...VALID_INPUT, code: "MW" });

    expect(result).toEqual({ ok: true });
    expect(mockCreateWorldDraft).toHaveBeenCalled();
  });
});
