import { Forbidden } from "@/components/admin/forbidden";
import { PageHeader } from "@/components/admin/page-header";
import { AdminGlassBackground, glassPanel } from "@/components/admin/glass";
import { getStaffMember } from "@/lib/auth";
import { paginateRows, readPageParams } from "@/lib/admin/paginate";
import { DB_CONCURRENCY_LIMIT, runWithConcurrencyLimit } from "@/lib/concurrency-limit";
import { getSignedDownloadUrl } from "@/lib/s3";
import { roleHasPermission } from "@/server/staff/repo";
import { listAllBadges } from "@/server/badges/repo";
import { listAllInstruments } from "@/server/trading/repo";
import { getUnsettledContestReasons, listCompetitionsForAdminService } from "@/server/competitions/service";
import { getVmIssuanceMultiplier } from "@/server/economy/service";
import { ContestsEditor } from "./contests-editor";

type ContestRow = {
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
  imageUrl: string | null;
};

const CONTEST_SORT_COMPARATORS: Record<string, (a: ContestRow, b: ContestRow) => number> = {
  name: (a, b) => a.name.en.localeCompare(b.name.en),
  windowStart: (a, b) => a.windowStart.localeCompare(b.windowStart),
  windowEnd: (a, b) => a.windowEnd.localeCompare(b.windowEnd),
  status: (a, b) => a.status.localeCompare(b.status),
};

function contestSearchText(c: ContestRow): string {
  return `${c.name.en} ${c.name.hi} ${c.name.hx}`;
}

type StatusFilter = "draft" | "published" | null;

function parseStatusFilter(raw: string | string[] | undefined): StatusFilter {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value === "draft" || value === "published" ? value : null;
}

// arena-contests Phase 2. A separate page from /admin/competitions (the
// legacy 'sandbox' Monthly Competition) rather than a tab inside it - the
// two models have genuinely different fields (criterion, qualification
// settings, up to 10 individual prize bands vs. 3 fixed groups) and no
// shared workflow, same reasoning the API layer already keeps them as
// separate route trees. Reuses the sandbox model's own
// competition.view/create/edit permissions (no new permission key) -
// contests are still rows in the same `competitions` table, just a
// different `model` value.
export default async function ContestsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
} = {}) {
  const staff = await getStaffMember();
  if (!staff) {
    return <Forbidden message="Staff sign-in required." />;
  }

  const canView = await roleHasPermission(staff.roleId, "competition.view");
  if (!canView) {
    return <Forbidden message="You don't have permission to view Contests. Only super_admin does." />;
  }

  // 3 DB-querying calls - runWithConcurrencyLimit, not a bare Promise.all
  // (CLAUDE.md rule 15).
  const [allCompetitions, instruments, badges, vmIssuanceMultiplier] = await runWithConcurrencyLimit(
    [
      () => listCompetitionsForAdminService(),
      () => listAllInstruments(),
      () => listAllBadges(),
      () => getVmIssuanceMultiplier(),
    ],
    DB_CONCURRENCY_LIMIT,
  );

  const contestsOnly = allCompetitions.filter((c) => c.model === "trade_tab");
  const unsettledIds = contestsOnly
    .filter((c) => c.status === "published" && c.settledAt === null && c.windowEnd < new Date())
    .map((c) => c.id);
  const unsettledReasons = await getUnsettledContestReasons(unsettledIds);

  // The only async work per row is getSignedDownloadUrl (S3, not Postgres).
  // promise-all-db-concurrency-ok: S3-backed, not a Postgres query.
  const mappedContests: ContestRow[] = await Promise.all(
    contestsOnly.map(async (c) => ({
      id: c.id,
      name: c.name,
      instrumentId: c.instrumentId,
      windowStart: c.windowStart.toISOString(),
      windowEnd: c.windowEnd.toISOString(),
      criterion: c.criterion ?? "total_realized_profit",
      entryWindowPct: c.entryWindowPct ?? 100,
      minQualifyingTrades: c.minQualifyingTrades ?? 1,
      minInvestedVm: c.minInvestedVm ?? 0,
      prizes: c.prizes,
      rules: c.rules,
      status: c.status,
      settledAt: c.settledAt ? c.settledAt.toISOString() : null,
      settlementClosingPricePaise: c.settlementClosingPricePaise,
      unsettledReason: unsettledReasons.get(c.id) ?? null,
      imageUrl: c.imageKey ? await getSignedDownloadUrl(c.imageKey) : null,
    })),
  );

  const params = searchParams ? await searchParams : {};
  const pageState = readPageParams(params, {
    allowedSorts: Object.keys(CONTEST_SORT_COMPARATORS),
  });
  const statusFilter = parseStatusFilter(params.status);

  const paged = paginateRows(mappedContests, {
    search: pageState.q,
    searchText: contestSearchText,
    filter: statusFilter ? (c) => c.status === statusFilter : undefined,
    sort: pageState.sort,
    dir: pageState.dir,
    comparators: CONTEST_SORT_COMPARATORS,
    page: pageState.page,
    pageSize: pageState.pageSize,
  });

  return (
    <AdminGlassBackground>
      <div className="space-y-3">
        <div className={glassPanel("px-5 py-4")}>
          <PageHeader
            breadcrumbs={[{ label: "Admin", href: "/admin" }, { label: "Contests" }]}
            title="Contests"
          />
        </div>

        <ContestsEditor
          contests={paged.rows}
          total={paged.total}
          page={paged.page}
          pageCount={paged.pageCount}
          pageSize={paged.pageSize}
          q={pageState.q}
          sort={pageState.sort}
          dir={pageState.dir}
          status={statusFilter}
          instruments={instruments.map((i) => ({ id: i.id, symbol: i.symbol, name: i.name }))}
          badges={badges.map((b) => ({ id: b.id, name: b.name }))}
          vmIssuanceMultiplier={vmIssuanceMultiplier}
        />
      </div>
    </AdminGlassBackground>
  );
}
