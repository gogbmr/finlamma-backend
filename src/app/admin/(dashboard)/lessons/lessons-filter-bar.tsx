"use client";

import { CircleCheck, Globe2, Shapes } from "lucide-react";
import { useRouter, usePathname } from "next/navigation";
import { buildAdminListHref, type AdminListUrlState } from "@/components/admin/data-table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { LocalizedText } from "@/server/shared/schemas";
import { KIND_LABELS } from "./lessons-table";

export const ALL_WORLDS = "all";

type StatusFilter = "draft" | "published" | null;

const STATUS_SELECT_OPTIONS: { value: string; label: string }[] = [
  { value: "all", label: "All statuses" },
  { value: "draft", label: "Draft" },
  { value: "published", label: "Published" },
];

const KIND_SELECT_OPTIONS: { value: string; label: string }[] = [
  { value: "all", label: "All kinds" },
  ...Object.entries(KIND_LABELS).map(([value, label]) => ({ value, label })),
];

type WorldOption = { id: string; order: number; title: LocalizedText };

// One open row, thin dividers, no outer box or per-dropdown border - the
// approved reference screenshot wins over the master spec's default
// "dropdown has its own subtle border" here (docs/admin-design-system.md).
// Hover/hover and keyboard focus states are still clear (bg-accent on
// hover, the shared focus ring on focus-visible) even without a resting
// border.
const BORDERLESS_TRIGGER =
  "h-auto w-auto gap-2 rounded-md border-none bg-transparent px-2 py-1.5 shadow-none hover:bg-accent focus:ring-2 focus:ring-ring";

// Replaces the old per-world "chip" link row (page.tsx) and the status/
// kind chip-link rows (lessons-table.tsx) with three dropdown selects,
// grouped together above the table. Every change navigates via
// buildAdminListHref (same URL-state-of-truth convention as every other
// admin list) - q/sort/dir/pageSize carry over, page resets to 1.
export function LessonsFilterBar({
  worlds,
  worldId,
  kind,
  status,
  q,
  sort,
  dir,
  pageSize,
}: {
  worlds: WorldOption[];
  worldId: string;
  kind: string | null;
  status: StatusFilter;
  q: string;
  sort: string | null;
  dir: "asc" | "desc";
  pageSize: number;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const state: AdminListUrlState = { q, sort, dir, pageSize };

  function go(extraParams: Record<string, string>) {
    router.push(buildAdminListHref(pathname, state, {}, extraParams));
  }

  return (
    <div className="divide-border flex flex-wrap items-center divide-x">
      <div className="flex items-center gap-2 py-1 pr-4">
        <Globe2 className="text-muted-foreground h-4 w-4 shrink-0" aria-hidden />
        <span className="text-muted-foreground text-sm">World</span>
        <Select
          value={worldId}
          onValueChange={(value) => go({ worldId: value, kind: kind ?? "all", status: status ?? "all" })}
        >
          <SelectTrigger className={BORDERLESS_TRIGGER}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_WORLDS}>All worlds</SelectItem>
            {worlds.map((w) => (
              <SelectItem key={w.id} value={w.id}>
                {w.order}. {w.title.en || "(untitled)"}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex items-center gap-2 px-4 py-1">
        <CircleCheck className="text-muted-foreground h-4 w-4 shrink-0" aria-hidden />
        <span className="text-muted-foreground text-sm">Status</span>
        <Select
          value={status ?? "all"}
          onValueChange={(value) => go({ worldId, kind: kind ?? "all", status: value })}
        >
          <SelectTrigger className={BORDERLESS_TRIGGER}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STATUS_SELECT_OPTIONS.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex items-center gap-2 pl-4 py-1">
        <Shapes className="text-muted-foreground h-4 w-4 shrink-0" aria-hidden />
        <span className="text-muted-foreground text-sm">Kind</span>
        <Select
          value={kind ?? "all"}
          onValueChange={(value) => go({ worldId, kind: value, status: status ?? "all" })}
        >
          <SelectTrigger className={BORDERLESS_TRIGGER}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {KIND_SELECT_OPTIONS.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
