"use client";

import type { ColumnDef } from "@tanstack/react-table";
import {
  BookOpen,
  Drama,
  Eye,
  Film,
  HelpCircle,
  MessageSquareText,
  Pencil,
  PlayCircle,
  Swords,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  DataTable,
  DataTablePagination,
  DataTableSearchForm,
  DataTableSortHeader,
  type AdminListUrlState,
} from "@/components/admin/data-table";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { EmptyState } from "@/components/admin/empty-state";
import { glassPanel } from "@/components/admin/glass";
import { StatusBadge } from "@/components/admin/status-badge";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { LocalizedText } from "@/server/shared/schemas";
import { deleteLessonAction } from "./actions";

// One icon per lesson kind - used for both the Kind badge and the
// thumbnail fallback tile (no lesson has a real stored image - there is no
// thumbnail field in the schema, and this redesign adds no new DB field -
// so every row uses this tile; the real-image branch below is future-safe
// dead code until one is added).
export const KIND_ICONS: Record<string, LucideIcon> = {
  video: Film,
  story: BookOpen,
  quiz: HelpCircle,
  boss_quiz: Swords,
  role_play: Drama,
  doubt_zone: MessageSquareText,
};

export const KIND_LABELS: Record<string, string> = {
  video: "Video",
  story: "Story",
  quiz: "Quiz",
  boss_quiz: "Boss Quiz",
  role_play: "Role Play",
  doubt_zone: "Doubt Zone",
};

export type LessonTableRow = {
  id: string;
  worldId: string;
  worldTitle?: LocalizedText;
  chapter: number;
  step: number;
  kind: string;
  title: LocalizedText;
  status: "draft" | "published";
};

// Lessons' master list for the currently-selected world filter (view/edit
// icons navigate to their own pages, Delete opens a confirm dialog right
// here - same Actions-column pattern as worlds/worlds-table.tsx). The
// world/status/kind filter controls themselves now live in
// lessons-filter-bar.tsx, above this table; this component only needs
// worldId/kind/status to carry them through every sort/search/pager link
// unchanged. showWorldColumn renders an extra "World" column (only
// meaningful when the "All worlds" filter is active and rows span more
// than one world).
export function LessonsTable({
  worldId,
  rows,
  total,
  page,
  pageCount,
  pageSize,
  q,
  sort,
  dir,
  kind,
  status,
  canEdit,
  canDelete,
  showWorldColumn,
}: {
  worldId: string;
  rows: LessonTableRow[];
  total: number;
  page: number;
  pageCount: number;
  pageSize: number;
  q: string;
  sort: string | null;
  dir: "asc" | "desc";
  kind: string | null;
  status: "draft" | "published" | null;
  canEdit: boolean;
  canDelete: boolean;
  showWorldColumn: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const state: AdminListUrlState = { q, sort, dir, pageSize };
  // Same "always explicit" URL scheme as lessons-filter-bar.tsx - kind/
  // status are "all" rather than omitted when unset, so every link (sort,
  // search, pager, filter dropdown) produces the same querystring shape.
  const extraParams = useMemo(
    () => ({ worldId, kind: kind ?? "all", status: status ?? "all" }),
    [worldId, kind, status],
  );

  const [isPending, startTransition] = useTransition();
  const [pendingDelete, setPendingDelete] = useState<LessonTableRow | null>(null);

  function confirmDelete() {
    if (!pendingDelete) return;
    const { id, title } = pendingDelete;
    startTransition(async () => {
      const result = await deleteLessonAction({ id });
      setPendingDelete(null);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`"${title.en || id}" deleted`);
    });
  }

  const columns = useMemo<ColumnDef<LessonTableRow, unknown>[]>(
    () => [
      {
        id: "chapter",
        header: () => (
          <DataTableSortHeader
            label="Chapter"
            field="chapter"
            pathname={pathname}
            state={state}
            extraParams={extraParams}
          />
        ),
        cell: ({ row }) => (
          <span className="bg-admin-primary text-admin-primary-foreground inline-flex h-6 w-6 items-center justify-center rounded-md text-xs font-semibold">
            {row.original.chapter}
          </span>
        ),
      },
      {
        id: "step",
        header: () => (
          <DataTableSortHeader
            label="Step"
            field="step"
            pathname={pathname}
            state={state}
            extraParams={extraParams}
          />
        ),
        cell: ({ row }) => <span className="font-mono text-xs">{row.original.step}</span>,
      },
      {
        id: "title",
        header: "Title",
        cell: ({ row }) => {
          const Icon = KIND_ICONS[row.original.kind] ?? BookOpen;
          const isVideo = row.original.kind === "video";
          return (
            <div className="flex items-center gap-3">
              {/* No lesson has a real stored thumbnail (no such DB field) -
                  every row shows this clean kind-icon tile instead, per
                  the founder's instruction. */}
              <span className="bg-admin-surface-elevated text-admin-primary relative flex h-10 w-10 shrink-0 items-center justify-center rounded-lg">
                <Icon className="h-5 w-5" aria-hidden />
                {isVideo && (
                  <PlayCircle
                    className="text-admin-primary-foreground absolute -right-1 -bottom-1 h-4 w-4 rounded-full bg-admin-primary"
                    aria-hidden
                  />
                )}
              </span>
              <span className="font-medium">{row.original.title.en || "(untitled)"}</span>
            </div>
          );
        },
      },
      ...(showWorldColumn
        ? [
            {
              id: "world",
              header: "World",
              cell: ({ row }: { row: { original: LessonTableRow } }) => (
                <span className="text-xs text-muted-foreground">
                  {row.original.worldTitle?.en || "—"}
                </span>
              ),
            } satisfies ColumnDef<LessonTableRow, unknown>,
          ]
        : []),
      {
        id: "kind",
        header: () => (
          <DataTableSortHeader
            label="Kind"
            field="kind"
            pathname={pathname}
            state={state}
            extraParams={extraParams}
          />
        ),
        cell: ({ row }) => {
          const Icon = KIND_ICONS[row.original.kind] ?? BookOpen;
          return (
            <span className="bg-admin-primary/10 text-admin-primary inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium">
              <Icon className="h-3 w-3" aria-hidden />
              {KIND_LABELS[row.original.kind] ?? row.original.kind}
            </span>
          );
        },
      },
      {
        id: "status",
        header: () => (
          <DataTableSortHeader
            label="Status"
            field="status"
            pathname={pathname}
            state={state}
            extraParams={extraParams}
          />
        ),
        cell: ({ row }) => (
          <StatusBadge status={row.original.status}>{row.original.status}</StatusBadge>
        ),
      },
      {
        id: "actions",
        header: () => <span className="sr-only">Actions</span>,
        cell: ({ row }) => (
          // Row click navigates to View (below) - stop propagation here so
          // these icon buttons (and the Link navigations inside View/Edit)
          // never race against that row-level navigation. TooltipProvider
          // is hoisted once around the whole table below, not per row.
          <>
            <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="ghost" size="icon" asChild>
                    <Link
                      href={`/admin/lessons/${row.original.id}`}
                      aria-label={`View ${row.original.title.en || row.original.id}`}
                    >
                      <Eye className="h-4 w-4" />
                    </Link>
                  </Button>
                </TooltipTrigger>
                <TooltipContent>View</TooltipContent>
              </Tooltip>
              {(canEdit || canDelete) && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button variant="ghost" size="icon" asChild>
                      <Link
                        href={`/admin/lessons/${row.original.id}/edit`}
                        aria-label={`Edit ${row.original.title.en || row.original.id}`}
                      >
                        <Pencil className="h-4 w-4" />
                      </Link>
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Edit</TooltipContent>
                </Tooltip>
              )}
              {canDelete && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Delete ${row.original.title.en || row.original.id}`}
                      onClick={() => setPendingDelete(row.original)}
                    >
                      <Trash2 className="text-destructive h-4 w-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Delete</TooltipContent>
                </Tooltip>
              )}
            </div>
          </>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pathname, worldId, q, sort, dir, pageSize, kind, status, showWorldColumn, canEdit, canDelete],
  );

  return (
    <div className="space-y-4">
      <div className={glassPanel("space-y-4 p-6")}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <BookOpen className="text-admin-primary h-4 w-4" aria-hidden />
            Lesson List ({total})
          </h2>
          {/* No separate "filter" icon button next to search, unlike the
              reference screenshot - every filter it would open (world,
              status, kind) already has its own always-visible control in
              LessonsFilterBar above; a second button opening the same
              three controls again would be decorative, which the founder
              explicitly ruled out ("must do something useful, otherwise
              leave it out"). */}
          <DataTableSearchForm
            pathname={pathname}
            state={state}
            placeholder="Search title…"
            extraParams={extraParams}
          />
        </div>

        {rows.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title={q ? "No lessons match your search" : "No lessons in this world yet"}
            description={
              q
                ? `Nothing matched "${q}" - try a different title.`
                : "A staff member with lesson.create can create the first one."
            }
          />
        ) : (
          <TooltipProvider delayDuration={300}>
            <DataTable
              columns={columns}
              data={rows}
              getRowId={(r) => r.id}
              onRowClick={(row) => router.push(`/admin/lessons/${row.id}`)}
            />
            <DataTablePagination
              pathname={pathname}
              state={state}
              page={page}
              pageCount={pageCount}
              total={total}
              noun="lessons"
              extraParams={extraParams}
            />
          </TooltipProvider>
        )}
      </div>

      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        title="Delete this lesson?"
        description={
          <>
            This permanently removes &quot;{pendingDelete?.title.en || pendingDelete?.id}&quot;.
            Only possible while it&apos;s a draft - a published lesson must be unpublished first.
            This cannot be undone.
          </>
        }
        confirmLabel={isPending ? "Deleting…" : "Delete"}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
