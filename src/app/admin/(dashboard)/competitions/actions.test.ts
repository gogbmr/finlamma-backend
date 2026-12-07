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

const mockCreateCompetitionDraft = vi.fn();
const mockUpdateCompetitionDraft = vi.fn();
const mockPublishCompetition = vi.fn();
const mockUpdateCompetitionSettingsForAdmin = vi.fn();
vi.mock("@/server/competitions/service", () => ({
  createCompetitionDraft: (actor: unknown, input: unknown, meta: unknown) =>
    mockCreateCompetitionDraft(actor, input, meta),
  updateCompetitionDraft: (actor: unknown, id: unknown, input: unknown, meta: unknown) =>
    mockUpdateCompetitionDraft(actor, id, input, meta),
  publishCompetition: (actor: unknown, id: unknown, meta: unknown) => mockPublishCompetition(actor, id, meta),
  updateCompetitionSettingsForAdmin: (actor: unknown, input: unknown, meta: unknown) =>
    mockUpdateCompetitionSettingsForAdmin(actor, input, meta),
}));

import {
  createCompetitionDraftAction,
  publishCompetitionAction,
  updateCompetitionDraftAction,
  updateCompetitionSettingsAction,
} from "./actions";

const ACTOR = { id: "staff_1" };
const COMPETITION_ID = "b3b6c6f0-8f2a-4b8b-9f0a-2b8b8b8b8b8b";
const INSTRUMENT_ID = "c4c7d7f1-9f3b-4c9c-8f1b-3c9c9c9c9c9c";

const VALID_DRAFT_INPUT = {
  name: { en: "October Cup", hi: "x", hx: "x" },
  instrumentId: INSTRUMENT_ID,
  virtualCapitalPaise: 10_000_000,
  windowStart: "2026-10-01T00:00:00.000Z",
  windowEnd: "2026-10-31T00:00:00.000Z",
  prizes: [
    { rankFrom: 1, rankTo: 1, vmAmount: 5000, badgeId: null },
    { rankFrom: 2, rankTo: 3, vmAmount: 2000, badgeId: null },
    { rankFrom: 4, rankTo: 10, vmAmount: 500, badgeId: null },
  ],
  rules: { en: "r", hi: "r", hx: "r" },
};

const VALID_SETTINGS_INPUT = { minQualifyingTrades: 5, maxTrades: 10, entryWindowPct: 50 };

beforeEach(() => {
  vi.clearAllMocks();
});

describe("wrong role is rejected", () => {
  it("createCompetitionDraftAction requires competition.create", async () => {
    mockRequireStaff.mockRejectedValueOnce(new AppError("FORBIDDEN", "Missing permission: competition.create"));

    const result = await createCompetitionDraftAction(VALID_DRAFT_INPUT);

    expect(result).toEqual({ ok: false, error: "Missing permission: competition.create" });
    expect(mockCreateCompetitionDraft).not.toHaveBeenCalled();
  });

  it("updateCompetitionSettingsAction requires competition.edit", async () => {
    mockRequireStaff.mockRejectedValueOnce(new AppError("FORBIDDEN", "Missing permission: competition.edit"));

    const result = await updateCompetitionSettingsAction(VALID_SETTINGS_INPUT);

    expect(result.ok).toBe(false);
    expect(mockUpdateCompetitionSettingsForAdmin).not.toHaveBeenCalled();
  });
});

describe("happy path", () => {
  beforeEach(() => {
    mockRequireStaff.mockResolvedValue(ACTOR);
  });

  it("createCompetitionDraftAction creates and revalidates", async () => {
    mockCreateCompetitionDraft.mockResolvedValueOnce({ id: "comp_1" });

    const result = await createCompetitionDraftAction(VALID_DRAFT_INPUT);

    expect(result).toEqual({ ok: true });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/admin/competitions");
  });

  it("createCompetitionDraftAction rejects windowEnd before windowStart without calling the service", async () => {
    const result = await createCompetitionDraftAction({
      ...VALID_DRAFT_INPUT,
      windowStart: "2026-10-31T00:00:00.000Z",
      windowEnd: "2026-10-01T00:00:00.000Z",
    });

    expect(result.ok).toBe(false);
    expect(mockCreateCompetitionDraft).not.toHaveBeenCalled();
  });

  // arena-update Phase 2 item 11.
  it("rejects a window shorter than 1 day", async () => {
    const result = await createCompetitionDraftAction({
      ...VALID_DRAFT_INPUT,
      windowStart: "2026-10-01T00:00:00.000Z",
      windowEnd: "2026-10-01T12:00:00.000Z",
    });

    expect(result).toEqual({ ok: false, error: "The competition window must be at least 1 day long" });
    expect(mockCreateCompetitionDraft).not.toHaveBeenCalled();
  });

  it("rejects prize bands that don't start at rank 1", async () => {
    const result = await createCompetitionDraftAction({
      ...VALID_DRAFT_INPUT,
      prizes: [
        { rankFrom: 2, rankTo: 3, vmAmount: 2000, badgeId: null },
        { rankFrom: 4, rankTo: 10, vmAmount: 500, badgeId: null },
      ],
    });

    expect(result).toEqual({ ok: false, error: "Prize bands must start at rank 1" });
    expect(mockCreateCompetitionDraft).not.toHaveBeenCalled();
  });

  it("rejects prize bands with a gap", async () => {
    const result = await createCompetitionDraftAction({
      ...VALID_DRAFT_INPUT,
      prizes: [
        { rankFrom: 1, rankTo: 1, vmAmount: 5000, badgeId: null },
        { rankFrom: 3, rankTo: 10, vmAmount: 500, badgeId: null }, // skips rank 2
      ],
    });

    expect(result.ok).toBe(false);
    expect(mockCreateCompetitionDraft).not.toHaveBeenCalled();
  });

  it("rejects overlapping prize bands", async () => {
    const result = await createCompetitionDraftAction({
      ...VALID_DRAFT_INPUT,
      prizes: [
        { rankFrom: 1, rankTo: 3, vmAmount: 5000, badgeId: null },
        { rankFrom: 2, rankTo: 10, vmAmount: 500, badgeId: null }, // overlaps ranks 2-3
      ],
    });

    expect(result.ok).toBe(false);
    expect(mockCreateCompetitionDraft).not.toHaveBeenCalled();
  });

  // arena-update Phase 3 item 1: competitions get their own, higher VM
  // ceiling (MAX_COMPETITION_PRIZE_VM = 10000) than reward_rules/badges/
  // Arena (all still MAX_REWARD_AMOUNT = 5000, unchanged).
  it("accepts a prize band up to MAX_COMPETITION_PRIZE_VM (10000), above the shared MAX_REWARD_AMOUNT", async () => {
    mockCreateCompetitionDraft.mockResolvedValueOnce({ id: COMPETITION_ID });

    const result = await createCompetitionDraftAction({
      ...VALID_DRAFT_INPUT,
      prizes: [
        { rankFrom: 1, rankTo: 1, vmAmount: 10_000, badgeId: null },
        { rankFrom: 2, rankTo: 3, vmAmount: 2000, badgeId: null },
        { rankFrom: 4, rankTo: 10, vmAmount: 500, badgeId: null },
      ],
    });

    expect(result).toEqual({ ok: true });
    expect(mockCreateCompetitionDraft).toHaveBeenCalled();
  });

  it("rejects a prize band above MAX_COMPETITION_PRIZE_VM (10000)", async () => {
    const result = await createCompetitionDraftAction({
      ...VALID_DRAFT_INPUT,
      prizes: [
        { rankFrom: 1, rankTo: 1, vmAmount: 10_001, badgeId: null },
        { rankFrom: 2, rankTo: 3, vmAmount: 2000, badgeId: null },
        { rankFrom: 4, rankTo: 10, vmAmount: 500, badgeId: null },
      ],
    });

    expect(result.ok).toBe(false);
    expect(mockCreateCompetitionDraft).not.toHaveBeenCalled();
  });

  it("updateCompetitionDraftAction updates and revalidates", async () => {
    mockUpdateCompetitionDraft.mockResolvedValueOnce({ id: COMPETITION_ID });

    const result = await updateCompetitionDraftAction(COMPETITION_ID, VALID_DRAFT_INPUT);

    expect(result).toEqual({ ok: true });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/admin/competitions");
  });

  it("updateCompetitionDraftAction surfaces a not-found error from the service", async () => {
    mockUpdateCompetitionDraft.mockRejectedValueOnce(
      new AppError("NOT_FOUND", "Draft competition not found (or already published)"),
    );

    const result = await updateCompetitionDraftAction(COMPETITION_ID, VALID_DRAFT_INPUT);

    expect(result).toEqual({ ok: false, error: "Draft competition not found (or already published)" });
  });

  it("publishCompetitionAction publishes and revalidates", async () => {
    mockPublishCompetition.mockResolvedValueOnce({ id: COMPETITION_ID, status: "published" });

    const result = await publishCompetitionAction(COMPETITION_ID);

    expect(result).toEqual({ ok: true });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/admin/competitions");
  });

  it("updateCompetitionSettingsAction rejects maxTrades below minQualifyingTrades without calling the service", async () => {
    const result = await updateCompetitionSettingsAction({ minQualifyingTrades: 10, maxTrades: 5, entryWindowPct: 50 });

    expect(result.ok).toBe(false);
    expect(mockUpdateCompetitionSettingsForAdmin).not.toHaveBeenCalled();
  });

  it("updateCompetitionSettingsAction updates and revalidates", async () => {
    mockUpdateCompetitionSettingsForAdmin.mockResolvedValueOnce(VALID_SETTINGS_INPUT);

    const result = await updateCompetitionSettingsAction(VALID_SETTINGS_INPUT);

    expect(result).toEqual({ ok: true });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/admin/competitions");
  });
});
