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
const mockForceSettleContest = vi.fn();
vi.mock("@/server/competitions/service", () => ({
  createCompetitionDraft: (actor: unknown, input: unknown, meta: unknown) =>
    mockCreateCompetitionDraft(actor, input, meta),
  updateCompetitionDraft: (actor: unknown, id: unknown, input: unknown, meta: unknown) =>
    mockUpdateCompetitionDraft(actor, id, input, meta),
  publishCompetition: (actor: unknown, id: unknown, meta: unknown) => mockPublishCompetition(actor, id, meta),
  forceSettleContest: (actor: unknown, id: unknown, price: unknown, meta: unknown) =>
    mockForceSettleContest(actor, id, price, meta),
}));

import {
  createContestDraftAction,
  forceSettleContestAction,
  publishContestAction,
  updateContestDraftAction,
} from "./actions";

const ACTOR = { id: "staff_1" };
const CONTEST_ID = "b3b6c6f0-8f2a-4b8b-9f0a-2b8b8b8b8b8b";
const INSTRUMENT_ID = "c4c7d7f1-9f3b-4c9c-8f1b-3c9c9c9c9c9c";

const VALID_CONTEST_INPUT = {
  name: { en: "RELIANCE Cup", hi: "x", hx: "x" },
  instrumentId: INSTRUMENT_ID,
  windowStart: "2026-10-01T00:00:00.000Z",
  windowEnd: "2026-10-31T00:00:00.000Z",
  criterion: "total_realized_profit",
  entryWindowPct: 50,
  minQualifyingTrades: 3,
  minInvestedVm: 500,
  prizes: [{ rankFrom: 1, rankTo: 10, vmAmount: 500, xpAmount: 50, badgeId: null }],
  rules: { en: "r", hi: "r", hx: "r" },
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("wrong role is rejected", () => {
  it("createContestDraftAction requires competition.create", async () => {
    mockRequireStaff.mockRejectedValueOnce(new AppError("FORBIDDEN", "Missing permission: competition.create"));

    const result = await createContestDraftAction(VALID_CONTEST_INPUT);

    expect(result).toEqual({ ok: false, error: "Missing permission: competition.create" });
    expect(mockCreateCompetitionDraft).not.toHaveBeenCalled();
  });

  it("forceSettleContestAction requires competition.edit", async () => {
    mockRequireStaff.mockRejectedValueOnce(new AppError("FORBIDDEN", "Missing permission: competition.edit"));

    const result = await forceSettleContestAction(CONTEST_ID, { settlementClosingPricePaise: 15_000 });

    expect(result.ok).toBe(false);
    expect(mockForceSettleContest).not.toHaveBeenCalled();
  });
});

describe("happy path", () => {
  beforeEach(() => {
    mockRequireStaff.mockResolvedValue(ACTOR);
  });

  it("createContestDraftAction creates with model='trade_tab' and a 0 virtualCapitalPaise placeholder, then revalidates /admin/contests", async () => {
    mockCreateCompetitionDraft.mockResolvedValueOnce({ id: "contest_1" });

    const result = await createContestDraftAction(VALID_CONTEST_INPUT);

    expect(result).toEqual({ ok: true });
    expect(mockCreateCompetitionDraft).toHaveBeenCalledWith(
      ACTOR,
      expect.objectContaining({ model: "trade_tab", virtualCapitalPaise: 0, criterion: "total_realized_profit" }),
      expect.anything(),
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith("/admin/contests");
  });

  it("rejects windowEnd before windowStart without calling the service", async () => {
    const result = await createContestDraftAction({
      ...VALID_CONTEST_INPUT,
      windowStart: "2026-10-31T00:00:00.000Z",
      windowEnd: "2026-10-01T00:00:00.000Z",
    });

    expect(result.ok).toBe(false);
    expect(mockCreateCompetitionDraft).not.toHaveBeenCalled();
  });

  it("rejects a window shorter than 1 day, with contest-specific wording", async () => {
    const result = await createContestDraftAction({
      ...VALID_CONTEST_INPUT,
      windowStart: "2026-10-01T00:00:00.000Z",
      windowEnd: "2026-10-01T06:00:00.000Z",
    });

    expect(result).toEqual({ ok: false, error: "The contest window must be at least 1 day long" });
    expect(mockCreateCompetitionDraft).not.toHaveBeenCalled();
  });

  it("rejects a prize band extending past rank 10", async () => {
    const result = await createContestDraftAction({
      ...VALID_CONTEST_INPUT,
      prizes: [{ rankFrom: 1, rankTo: 11, vmAmount: 100, badgeId: null }],
    });

    expect(result.ok).toBe(false);
    expect(mockCreateCompetitionDraft).not.toHaveBeenCalled();
  });

  it("rejects an invalid criterion value", async () => {
    const result = await createContestDraftAction({ ...VALID_CONTEST_INPUT, criterion: "not_a_real_criterion" });

    expect(result.ok).toBe(false);
    expect(mockCreateCompetitionDraft).not.toHaveBeenCalled();
  });

  it("updateContestDraftAction updates with model='trade_tab' forced and revalidates", async () => {
    mockUpdateCompetitionDraft.mockResolvedValueOnce({ id: CONTEST_ID });

    const result = await updateContestDraftAction(CONTEST_ID, VALID_CONTEST_INPUT);

    expect(result).toEqual({ ok: true });
    expect(mockUpdateCompetitionDraft).toHaveBeenCalledWith(
      ACTOR,
      CONTEST_ID,
      expect.objectContaining({ model: "trade_tab", virtualCapitalPaise: 0 }),
      expect.anything(),
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith("/admin/contests");
  });

  it("updateContestDraftAction surfaces a service error", async () => {
    mockUpdateCompetitionDraft.mockRejectedValueOnce(
      new AppError("VALIDATION_FAILED", "This competition has started - only its name and rules text can still be edited"),
    );

    const result = await updateContestDraftAction(CONTEST_ID, VALID_CONTEST_INPUT);

    expect(result).toEqual({
      ok: false,
      error: "This competition has started - only its name and rules text can still be edited",
    });
  });

  it("publishContestAction publishes and revalidates /admin/contests", async () => {
    mockPublishCompetition.mockResolvedValueOnce({ id: CONTEST_ID, status: "published" });

    const result = await publishContestAction(CONTEST_ID);

    expect(result).toEqual({ ok: true });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/admin/contests");
  });

  it("forceSettleContestAction rejects a non-positive price without calling the service", async () => {
    const result = await forceSettleContestAction(CONTEST_ID, { settlementClosingPricePaise: 0 });

    expect(result.ok).toBe(false);
    expect(mockForceSettleContest).not.toHaveBeenCalled();
  });

  it("forceSettleContestAction settles with the parsed price and revalidates", async () => {
    mockForceSettleContest.mockResolvedValueOnce({ id: CONTEST_ID, settledAt: new Date() });

    const result = await forceSettleContestAction(CONTEST_ID, { settlementClosingPricePaise: 15_000 });

    expect(result).toEqual({ ok: true });
    expect(mockForceSettleContest).toHaveBeenCalledWith(ACTOR, CONTEST_ID, 15_000, expect.anything());
    expect(mockRevalidatePath).toHaveBeenCalledWith("/admin/contests");
  });

  it("forceSettleContestAction surfaces an already-settled error from the service", async () => {
    mockForceSettleContest.mockRejectedValueOnce(new AppError("VALIDATION_FAILED", "Contest is already settled"));

    const result = await forceSettleContestAction(CONTEST_ID, { settlementClosingPricePaise: 15_000 });

    expect(result).toEqual({ ok: false, error: "Contest is already settled" });
  });
});
