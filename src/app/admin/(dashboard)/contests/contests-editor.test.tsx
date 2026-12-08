// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ContestsEditor } from "./contests-editor";

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/contests",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const mockUpdateContestDraftAction = vi.fn();
const mockForceSettleContestAction = vi.fn();
vi.mock("./actions", () => ({
  createContestDraftAction: vi.fn(),
  publishContestAction: vi.fn(),
  updateContestDraftAction: (id: string, input: unknown) => mockUpdateContestDraftAction(id, input),
  forceSettleContestAction: (id: string, input: unknown) => mockForceSettleContestAction(id, input),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

type TestContest = {
  id: string;
  name: { en: string; hi: string; hx: string };
  instrumentId: string;
  windowStart: string;
  windowEnd: string;
  criterion: "roi_pct" | "win_rate_pct" | "total_realized_profit";
  entryWindowPct: number;
  minQualifyingTrades: number;
  minInvestedVm: number;
  prizes: { rankFrom: number; rankTo: number; vmAmount: number; xpAmount?: number; badgeId: string | null }[];
  rules: { en: string; hi: string; hx: string };
  status: "draft" | "published";
  settledAt: string | null;
  settlementClosingPricePaise: number | null;
  unsettledReason: "mock_provider_in_production" | "price_fetch_failed" | "missing_closing_bar" | "pending" | null;
};

const CONTEST: TestContest = {
  id: "contest-1",
  name: { en: "RELIANCE Cup", hi: "x", hx: "x" },
  instrumentId: "instrument-1",
  windowStart: "2026-10-01T00:00:00.000Z",
  windowEnd: "2026-10-31T00:00:00.000Z",
  criterion: "total_realized_profit",
  entryWindowPct: 50,
  minQualifyingTrades: 3,
  minInvestedVm: 500,
  prizes: [
    { rankFrom: 1, rankTo: 1, vmAmount: 5000, xpAmount: 500, badgeId: "badge-1" },
    { rankFrom: 2, rankTo: 10, vmAmount: 1000, xpAmount: 100, badgeId: null },
  ],
  rules: { en: "Trade responsibly", hi: "x", hx: "x" },
  status: "draft",
  settledAt: null,
  settlementClosingPricePaise: null,
  unsettledReason: null,
};

function renderEditor(overrides: { contest?: TestContest } = {}) {
  const contest = overrides.contest ?? CONTEST;
  return render(
    <ContestsEditor
      contests={[contest]}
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
      vmIssuanceMultiplier={1}
    />,
  );
}

describe("ContestsEditor - ROI criterion caveat", () => {
  // Radix's Select dropdown needs a pointer-capture shim this project's
  // jsdom test environment doesn't set up anywhere (no existing admin test
  // interacts with a combobox either) - so this renders with each
  // criterion already selected, rather than driving the open/select
  // interaction itself.
  it("shows no gaming caveat for the default (non-roi_pct) criterion", () => {
    renderEditor();
    expect(screen.queryByText(/Gameable/)).not.toBeInTheDocument();
  });

  it("shows the gaming caveat when a contest's criterion is roi_pct", () => {
    renderEditor({ contest: { ...CONTEST, criterion: "roi_pct" } });
    expect(screen.getByText(/Gameable/)).toBeInTheDocument();
  });
});

describe("ContestsEditor - structural field locking", () => {
  it("leaves every field editable for a draft contest, even with a past windowStart", () => {
    renderEditor({ contest: { ...CONTEST, status: "draft", windowStart: "2020-01-01T00:00:00.000Z" } });

    expect(screen.getByDisplayValue("50")).not.toBeDisabled(); // entryWindowPct
    expect(screen.queryByText(/instrument, window, criterion, qualification settings and/)).not.toBeInTheDocument();
  });

  it("locks structural fields once a published contest's window has started, but not name/rules", () => {
    const past = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    renderEditor({ contest: { ...CONTEST, status: "published", windowStart: past } });

    expect(screen.getByText(/instrument, window, criterion, qualification settings and/)).toBeInTheDocument();
    expect(screen.getByDisplayValue("3")).toBeDisabled(); // minQualifyingTrades
    expect(screen.getByDisplayValue("RELIANCE Cup")).not.toBeDisabled();
    expect(screen.getByDisplayValue("Trade responsibly")).not.toBeDisabled();
    expect(screen.queryByRole("button", { name: "Publish" })).not.toBeInTheDocument();
  });
});

describe("ContestsEditor - publish confirmation shows both VM and XP totals", () => {
  it("shows the maximum total VM and XP payout at the current multiplier before publishing", async () => {
    const user = userEvent.setup();
    renderEditor();

    await user.click(screen.getByRole("button", { name: "Publish" }));

    const dialog = await screen.findByRole("alertdialog");
    // VM: 1*5000 + 9*1000 = 14,000, x1 multiplier.
    expect(within(dialog).getByText(/₹14,000 V Money/)).toBeInTheDocument();
    // XP: 1*500 + 9*100 = 1,400, never multiplied.
    expect(within(dialog).getByText(/1,400 XP/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Champion/)).toBeInTheDocument();
  });
});

describe("ContestsEditor - force-settle gating", () => {
  it("hides the force-settle control for a contest still mid-window", () => {
    const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    renderEditor({ contest: { ...CONTEST, status: "published", windowEnd: future } });

    expect(screen.queryByText("Force-settle with manual closing price")).not.toBeInTheDocument();
  });

  it("hides the force-settle control once already settled", () => {
    const past = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    renderEditor({
      contest: { ...CONTEST, status: "published", windowEnd: past, settledAt: past, settlementClosingPricePaise: 15_000 },
    });

    expect(screen.queryByText("Force-settle with manual closing price")).not.toBeInTheDocument();
    expect(screen.getByText(/at a closing price of/)).toBeInTheDocument();
  });

  it("shows the force-settle control for a published, ended, unsettled contest and submits the entered price", async () => {
    const past = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    mockForceSettleContestAction.mockResolvedValueOnce({ ok: true });
    const user = userEvent.setup();
    renderEditor({ contest: { ...CONTEST, status: "published", windowEnd: past } });

    const forceSettleLabel = screen.getByText("Force-settle with manual closing price");
    const forceSettleSection = forceSettleLabel.closest("div")!;
    const priceInput = within(forceSettleSection).getByRole("spinbutton");
    await user.clear(priceInput);
    await user.type(priceInput, "150");
    await user.click(within(forceSettleSection).getByRole("button", { name: "Force-settle" }));

    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Force-settle" }));

    expect(mockForceSettleContestAction).toHaveBeenCalledWith("contest-1", { settlementClosingPricePaise: 15_000 });
  });

  it("shows the logged skip reason next to the force-settle control", () => {
    const past = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    renderEditor({
      contest: { ...CONTEST, status: "published", windowEnd: past, unsettledReason: "missing_closing_bar" },
    });

    expect(screen.getByText(/No daily bar was found for this contest's effective last trading day/)).toBeInTheDocument();
  });
});
