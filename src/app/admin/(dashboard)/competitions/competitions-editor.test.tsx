// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CompetitionsEditor } from "./competitions-editor";

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/competitions",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const mockUpdateCompetitionDraftAction = vi.fn();
vi.mock("./actions", () => ({
  createCompetitionDraftAction: vi.fn(),
  publishCompetitionAction: vi.fn(),
  updateCompetitionDraftAction: (id: string, input: unknown) => mockUpdateCompetitionDraftAction(id, input),
  updateCompetitionSettingsAction: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

type TestCompetition = {
  id: string;
  name: { en: string; hi: string; hx: string };
  instrumentId: string;
  virtualCapitalPaise: number;
  windowStart: string;
  windowEnd: string;
  prizes: { rankFrom: number; rankTo: number; vmAmount: number; badgeId: string | null }[];
  rules: { en: string; hi: string; hx: string };
  status: "draft" | "published";
  settledAt: string | null;
  unsettledReason: "no_entries" | "no_qualifying_entries" | "likely_no_price" | null;
};

const COMPETITION: TestCompetition = {
  id: "comp-1",
  name: { en: "October Trading Cup", hi: "x", hx: "x" },
  instrumentId: "instrument-1",
  virtualCapitalPaise: 10_000_000, // ₹1,00,000
  windowStart: "2026-10-01T00:00:00.000Z",
  windowEnd: "2026-10-31T00:00:00.000Z",
  prizes: [
    { rankFrom: 1, rankTo: 1, vmAmount: 5000, badgeId: null },
    { rankFrom: 2, rankTo: 3, vmAmount: 2000, badgeId: null },
    { rankFrom: 4, rankTo: 10, vmAmount: 500, badgeId: null },
  ],
  rules: { en: "Trade responsibly", hi: "x", hx: "x" },
  status: "draft",
  settledAt: null,
  unsettledReason: null,
};

const SETTINGS = { minQualifyingTrades: 5, maxTrades: 10, entryWindowPct: 50 };

function renderEditor(overrides: { competition?: TestCompetition } = {}) {
  const competition = overrides.competition ?? COMPETITION;
  return render(
    <CompetitionsEditor
      competitions={[competition]}
      total={1}
      page={1}
      pageCount={1}
      pageSize={20}
      q=""
      sort={null}
      dir="asc"
      status={null}
      instruments={[{ id: "instrument-1", symbol: "RELIANCE", name: "Reliance Industries" }]}
      badges={[{ id: "badge-1", name: { en: "Champion", hi: "x", hx: "x" } }]}
      settings={SETTINGS}
      vmIssuanceMultiplier={1}
    />,
  );
}

describe("CompetitionsEditor - Task 7 confirm-before-save", () => {
  it("Cancel on the confirm dialog sends nothing - the action is never called", async () => {
    const user = userEvent.setup();
    renderEditor();

    const capitalInput = screen.getByDisplayValue("100000");
    await user.clear(capitalInput);
    await user.type(capitalInput, "150000");
    await user.click(screen.getByRole("button", { name: "Save" }));

    const dialog = await screen.findByRole("alertdialog");
    // virtualCapitalPaise is explicitly NOT V Money (D57) - must show as
    // plain rupees, never "V Money".
    expect(within(dialog).getByText(/Virtual capital/)).toBeInTheDocument();
    expect(within(dialog).getByText(/₹1,50,000/)).toBeInTheDocument();
    expect(within(dialog).queryByText(/₹1,50,000 V Money/)).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    expect(mockUpdateCompetitionDraftAction).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("confirming the dialog calls the action with the converted paise value", async () => {
    mockUpdateCompetitionDraftAction.mockResolvedValueOnce({ ok: true });
    const user = userEvent.setup();
    renderEditor();

    const capitalInput = screen.getByDisplayValue("100000");
    await user.clear(capitalInput);
    await user.type(capitalInput, "150000");
    await user.click(screen.getByRole("button", { name: "Save" }));

    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(mockUpdateCompetitionDraftAction).toHaveBeenCalledWith(
      "comp-1",
      expect.objectContaining({ virtualCapitalPaise: 15_000_000 }),
    );
  });

  it("shows a real V Money prize change labelled 'V Money', distinct from the plain-rupee capital line", async () => {
    const user = userEvent.setup();
    renderEditor();

    const firstPrizeInput = screen.getByDisplayValue("5000");
    await user.clear(firstPrizeInput);
    await user.type(firstPrizeInput, "6000");
    await user.click(screen.getByRole("button", { name: "Save" }));

    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText(/1st prize/)).toBeInTheDocument();
    expect(within(dialog).getByText(/₹6,000 V Money/)).toBeInTheDocument();
  });
});

// arena-update Phase 2 item 11.
describe("CompetitionsEditor - structural field locking", () => {
  it("leaves every field editable for a draft competition, even with a past windowStart", () => {
    renderEditor({ competition: { ...COMPETITION, status: "draft", windowStart: "2020-01-01T00:00:00.000Z" } });

    expect(screen.getByDisplayValue("100000")).not.toBeDisabled();
    expect(screen.queryByText(/instrument, virtual capital, window and prizes are locked/)).not.toBeInTheDocument();
  });

  it("leaves every field editable for a published competition whose window hasn't started yet", () => {
    const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    renderEditor({ competition: { ...COMPETITION, status: "published", windowStart: future } });

    expect(screen.getByDisplayValue("100000")).not.toBeDisabled();
  });

  it("locks instrument/capital/window/prizes once a published competition's window has started, but not name/rules", () => {
    const past = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    renderEditor({ competition: { ...COMPETITION, status: "published", windowStart: past } });

    expect(screen.getByText(/instrument, virtual capital, window and prizes are locked/)).toBeInTheDocument();
    expect(screen.getByDisplayValue("100000")).toBeDisabled();
    expect(screen.getByDisplayValue("5000")).toBeDisabled();
    expect(screen.getByDisplayValue("October Trading Cup")).not.toBeDisabled();
    expect(screen.getByDisplayValue("Trade responsibly")).not.toBeDisabled();
    // A published, already-started competition has no Publish button at all.
    expect(screen.queryByRole("button", { name: "Publish" })).not.toBeInTheDocument();
  });
});

// arena-update Phase 2 item 11.
describe("CompetitionsEditor - publish confirmation", () => {
  it("shows the maximum total payout at the current multiplier and the attached badges before publishing", async () => {
    const user = userEvent.setup();
    renderEditor({
      competition: {
        ...COMPETITION,
        prizes: [
          { rankFrom: 1, rankTo: 1, vmAmount: 5000, badgeId: "badge-1" },
          { rankFrom: 2, rankTo: 3, vmAmount: 2000, badgeId: null },
          { rankFrom: 4, rankTo: 10, vmAmount: 500, badgeId: null },
        ],
      },
    });

    await user.click(screen.getByRole("button", { name: "Publish" }));

    const dialog = await screen.findByRole("alertdialog");
    // 1*5000 + 2*2000 + 7*500 = 12,500, x1 multiplier.
    expect(within(dialog).getByText(/₹12,500 V Money/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Champion/)).toBeInTheDocument();
  });
});
