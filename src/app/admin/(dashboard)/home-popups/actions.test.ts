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

const mockCreateHomePopupRuleDraft = vi.fn();
const mockUpdateHomePopupRuleDraft = vi.fn();
const mockDeleteHomePopupRuleDraft = vi.fn();
const mockPublishHomePopupRule = vi.fn();
const mockTurnOffHomePopupRule = vi.fn();
const mockPreviewHomePopupRuleAudience = vi.fn();
const mockUpdateHomePopupLimits = vi.fn();
const mockGetHomePopupLimits = vi.fn();
const mockUploadHomePopupRulePicture = vi.fn();
vi.mock("@/server/home-popups/service", () => ({
  createHomePopupRuleDraft: (actor: unknown, input: unknown, meta: unknown) =>
    mockCreateHomePopupRuleDraft(actor, input, meta),
  updateHomePopupRuleDraft: (actor: unknown, input: unknown, meta: unknown) =>
    mockUpdateHomePopupRuleDraft(actor, input, meta),
  deleteHomePopupRuleDraft: (actor: unknown, id: unknown, meta: unknown) =>
    mockDeleteHomePopupRuleDraft(actor, id, meta),
  publishHomePopupRule: (actor: unknown, id: unknown, meta: unknown) => mockPublishHomePopupRule(actor, id, meta),
  turnOffHomePopupRule: (actor: unknown, id: unknown, meta: unknown) => mockTurnOffHomePopupRule(actor, id, meta),
  previewHomePopupRuleAudience: (id: unknown) => mockPreviewHomePopupRuleAudience(id),
  updateHomePopupLimits: (actor: unknown, input: unknown, meta: unknown) =>
    mockUpdateHomePopupLimits(actor, input, meta),
  getHomePopupLimits: () => mockGetHomePopupLimits(),
  uploadHomePopupRulePicture: (actor: unknown, id: unknown, file: unknown, meta: unknown) =>
    mockUploadHomePopupRulePicture(actor, id, file, meta),
}));

import {
  createHomePopupRuleDraftAction,
  deleteHomePopupRuleDraftAction,
  publishHomePopupRuleAction,
  turnOffHomePopupRuleAction,
  updateHomePopupRuleDraftAction,
} from "./actions";

const ACTOR = { id: "staff_1" };
const RULE_ID = "b3b6c6f0-8f2a-4b8b-9f0a-2b8b8b8b8b8b";
const VALID_INPUT = {
  metric: "lessons_completed",
  value: 10,
  title: { en: "10 lessons!", hi: "x", hx: "x" },
  text: { en: "x", hi: "x", hx: "x" },
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("wrong role is rejected", () => {
  it("createHomePopupRuleDraftAction requires home_popup.create", async () => {
    mockRequireStaff.mockRejectedValueOnce(new AppError("FORBIDDEN", "Missing permission: home_popup.create"));

    const result = await createHomePopupRuleDraftAction(VALID_INPUT);

    expect(result).toEqual({ ok: false, error: "Missing permission: home_popup.create" });
    expect(mockCreateHomePopupRuleDraft).not.toHaveBeenCalled();
  });

  it("updateHomePopupRuleDraftAction requires home_popup.edit", async () => {
    mockRequireStaff.mockRejectedValueOnce(new AppError("FORBIDDEN", "Missing permission: home_popup.edit"));

    const result = await updateHomePopupRuleDraftAction({ ...VALID_INPUT, id: RULE_ID });

    expect(result).toEqual({ ok: false, error: "Missing permission: home_popup.edit" });
    expect(mockUpdateHomePopupRuleDraft).not.toHaveBeenCalled();
  });

  it("publishHomePopupRuleAction requires home_popup.edit", async () => {
    mockRequireStaff.mockRejectedValueOnce(new AppError("FORBIDDEN", "Missing permission: home_popup.edit"));

    const result = await publishHomePopupRuleAction({ id: RULE_ID });

    expect(result).toEqual({ ok: false, error: "Missing permission: home_popup.edit" });
    expect(mockPublishHomePopupRule).not.toHaveBeenCalled();
  });

  it("turnOffHomePopupRuleAction requires home_popup.edit", async () => {
    mockRequireStaff.mockRejectedValueOnce(new AppError("FORBIDDEN", "Missing permission: home_popup.edit"));

    const result = await turnOffHomePopupRuleAction({ id: RULE_ID });

    expect(result).toEqual({ ok: false, error: "Missing permission: home_popup.edit" });
    expect(mockTurnOffHomePopupRule).not.toHaveBeenCalled();
  });

  it("deleteHomePopupRuleDraftAction requires home_popup.edit", async () => {
    mockRequireStaff.mockRejectedValueOnce(new AppError("FORBIDDEN", "Missing permission: home_popup.edit"));

    const result = await deleteHomePopupRuleDraftAction({ id: RULE_ID });

    expect(result).toEqual({ ok: false, error: "Missing permission: home_popup.edit" });
    expect(mockDeleteHomePopupRuleDraft).not.toHaveBeenCalled();
  });
});

describe("happy path", () => {
  beforeEach(() => {
    mockRequireStaff.mockResolvedValue(ACTOR);
  });

  it("createHomePopupRuleDraftAction creates and revalidates", async () => {
    mockCreateHomePopupRuleDraft.mockResolvedValueOnce({ id: "rule_1" });

    const result = await createHomePopupRuleDraftAction(VALID_INPUT);

    expect(result).toEqual({ ok: true });
    expect(mockCreateHomePopupRuleDraft).toHaveBeenCalledWith(
      ACTOR,
      expect.objectContaining(VALID_INPUT),
      expect.any(Object),
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith("/admin/home-popups");
  });

  it("publishHomePopupRuleAction returns the skipped-user count", async () => {
    mockPublishHomePopupRule.mockResolvedValueOnce({ rule: { id: RULE_ID }, skippedCount: 3 });

    const result = await publishHomePopupRuleAction({ id: RULE_ID });

    expect(result).toEqual({ ok: true, skippedCount: 3 });
  });

  it("rejects invalid input before calling the service", async () => {
    const result = await createHomePopupRuleDraftAction({ metric: "lessons_completed" });

    expect(result.ok).toBe(false);
    expect(mockCreateHomePopupRuleDraft).not.toHaveBeenCalled();
  });
});
