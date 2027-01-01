"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { AlertTriangle, Target, Trophy } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo } from "react";
import {
  DataTable,
  DataTablePagination,
  DataTableSearchForm,
  DataTableSortHeader,
  type AdminListUrlState,
} from "@/components/admin/data-table";
import { EmptyState } from "@/components/admin/empty-state";
import { StatusBadge } from "@/components/admin/status-badge";
import { cn } from "@/lib/cn";
import type { LocalizedText } from "@/server/shared/schemas";

type StatusFilter = "draft" | "published" | null;

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: null, label: "All" },
  { value: "draft", label: "Draft" },
  { value: "published", label: "Published" },
];

function statusFilterHref(pathname: string, state: AdminListUrlState, status: StatusFilter): string {
  const sp = new URLSearchParams();
  if (state.q) sp.set("q", state.q);
  if (state.sort) sp.set("sort", state.sort);
  if (state.dir === "desc") sp.set("dir", "desc");
  if (state.pageSize !== 20) sp.set("pageSize", String(state.pageSize));
  if (status) sp.set("status", status);
  const qs = sp.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

const CRITERION_LABEL: Record<"roi_pct" | "win_rate_pct" | "total_realized_profit", string> = {
  roi_pct: "ROI %",
  win_rate_pct: "Win rate %",
  total_realized_profit: "Realized P&L",
};

type UnsettledReason = "mock_provider_in_production" | "price_fetch_failed" | "missing_closing_bar" | "pending" | null;

export type ContestTableRow = {
  id: string;
  name: LocalizedText;
  windowStart: string;
  windowEnd: string;
  criterion: "roi_pct" | "win_rate_pct" | "total_realized_profit";
  status: "draft" | "published";
  settledAt: string | null;
  unsettledReason: UnsettledReason;
};

// arena-contests Phase 2 fix: the daily sweep's own, honest reason for not
// having auto-settled yet - read from the most recent logged
// "contests.settlement_skipped" activity_logs row (see
// getLatestContestSettlementSkipReason, repo.ts), not guessed at render
// time. "pending" means no attempt has been logged yet (today's sweep
// hasn't run, or the contest isn't settlement-ready yet).
const UNSETTLED_REASON_LABEL: Record<Exclude<UnsettledReason, null>, string> = {
  mock_provider_in_production: "the Mock market data provider is active in production - auto-settlement refuses to run against fabricated prices",
  price_fetch_failed: "the last daily-candle fetch from the market data provider failed",
  missing_closing_bar: "no daily bar was found for this contest's effective last trading day",
  pending: "no settlement attempt has run yet",
};

export function ContestsTable({
  rows,
  total,
  page,
  pageCount,
  pageSize,
  q,
  sort,
  dir,
  status,
  selectedId,
  onSelect,
}: {
  rows: ContestTableRow[];
  total: number;
  page: number;
  pageCount: number;
  pageSize: number;
  q: string;
  sort: string | null;
  dir: "asc" | "desc";
  status: StatusFilter;
  selectedId: string | "new";
  onSelect: (id: string) => void;
}) {
  const pathname = usePathname();
  const state: AdminListUrlState = { q, sort, dir, pageSize };

  const columns = useMemo<ColumnDef<ContestTableRow, unknown>[]>(
    () => [
      {
        id: "name",
        header: () => <DataTableSortHeader label="Name" field="name" pathname={pathname} state={state} />,
        cell: ({ row }) => row.original.name.en || "(untitled)",
      },
      {
        id: "criterion",
        header: "Criterion",
        cell: ({ row }) => (
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <Target className="size-3" />
            {CRITERION_LABEL[row.original.criterion]}
          </span>
        ),
      },
      {
        id: "windowStart",
        header: () => <DataTableSortHeader label="Starts" field="windowStart" pathname={pathname} state={state} />,
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            {new Date(row.original.windowStart).toLocaleDateString("en-IN")}
          </span>
        ),
      },
      {
        id: "windowEnd",
        header: () => <DataTableSortHeader label="Ends" field="windowEnd" pathname={pathname} state={state} />,
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            {new Date(row.original.windowEnd).toLocaleDateString("en-IN")}
          </span>
        ),
      },
      {
        id: "status",
        header: () => <DataTableSortHeader label="Status" field="status" pathname={pathname} state={state} />,
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <StatusBadge status={row.original.status}>{row.original.status}</StatusBadge>
            {row.original.settledAt ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-admin-success/40 bg-admin-success-bg px-2 py-0.5 text-[11px] font-medium text-admin-success-text">
                Settled
              </span>
            ) : (
              row.original.status === "published" &&
              new Date(row.original.windowEnd) < new Date() && (
                <span
                  className="inline-flex items-center gap-1 rounded-full border border-admin-warning/40 bg-admin-warning-bg px-2 py-0.5 text-[11px] font-medium text-admin-warning-text"
                  title={
                    `Window ended ${new Date(row.original.windowEnd).toLocaleDateString("en-IN")} - not yet settled` +
                    (row.original.unsettledReason ? ` - ${UNSETTLED_REASON_LABEL[row.original.unsettledReason]}` : "")
                  }
                >
                  <AlertTriangle className="size-3" />
                  Unsettled since {new Date(row.original.windowEnd).toLocaleDateString("en-IN")}
                  {row.original.unsettledReason && row.original.unsettledReason !== "pending" && " - needs force-settle"}
                </span>
              )
            )}
          </div>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pathname, q, sort, dir, pageSize],
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-4 text-sm">
          {STATUS_OPTIONS.map((opt) => (
            <Link
              key={opt.label}
              href={statusFilterHref(pathname, state, opt.value)}
              className={cn(
                status === opt.value ? "font-semibold text-foreground underline" : "text-muted-foreground hover:underline",
              )}
            >
              {opt.label}
            </Link>
          ))}
        </div>
        <DataTableSearchForm pathname={pathname} state={state} placeholder="Search name…" />
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={Trophy}
          title={q ? "No contests match your search" : "No contests yet"}
          description={q ? `Nothing matched "${q}" - try a different name.` : "Create the first one below."}
        />
      ) : (
        <>
          <DataTable
            columns={columns}
            data={rows}
            getRowId={(r) => r.id}
            selectedRowId={selectedId === "new" ? null : selectedId}
            onRowClick={(r) => onSelect(r.id)}
          />
          <DataTablePagination pathname={pathname} state={state} page={page} pageCount={pageCount} total={total} noun="contests" />
        </>
      )}
    </div>
  );
}
