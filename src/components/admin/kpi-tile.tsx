import type { ComponentType } from "react";
import { cn } from "@/lib/cn";
import { GLASS_PANEL } from "@/components/admin/glass";

// Shared stat card for every admin console that shows a row of numbers
// (Ops, Analytics, News Desk, Lessons) - replaces each page's own
// copy-pasted `rounded-lg border bg-card p-4` div. A small colored icon
// tile to the left (tone matches the metric's meaning - purple for a
// plain count, green/amber/blue for success/warning/info-flavored ones,
// docs/admin-ui-master-spec.md §12) plus label+value stacked to its right,
// compact height (72-90px).
const TONE_CLASSES: Record<"primary" | "success" | "warning" | "info", string> = {
  primary: "bg-admin-primary/10 text-admin-primary",
  success: "bg-admin-success-bg text-admin-success-text",
  warning: "bg-admin-warning-bg text-admin-warning-text",
  info: "bg-admin-info-bg text-admin-info-text",
};

export function KpiTile({
  icon: Icon,
  label,
  value,
  hint,
  tone = "primary",
}: {
  icon?: ComponentType<{ className?: string }>;
  label: string;
  value: string;
  hint?: string;
  tone?: "primary" | "success" | "warning" | "info";
}) {
  return (
    <div className={cn(GLASS_PANEL, "flex items-center gap-3 p-4")}>
      {Icon && (
        <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-lg", TONE_CLASSES[tone])}>
          <Icon className="h-5 w-5" />
        </span>
      )}
      <div className="min-w-0">
        <p className="text-muted-foreground text-xs font-medium">{label}</p>
        <p className="text-foreground text-xl font-bold">{value}</p>
        {hint && <p className="text-muted-foreground mt-0.5 text-xs">{hint}</p>}
      </div>
    </div>
  );
}

// A row of KpiTiles - four across on a laptop-width screen, matching the
// approved reference screenshot (docs/admin-redesign-audit.md's visual
// reference). Every tile is equal weight here (no single "hero" stat) -
// unlike the single most-important-number consoles (Ops/Analytics), a
// Total/Published/Drafts/Worlds row reads as one set of related counts,
// not one headline plus supporting detail.
export function KpiTileGrid({
  tiles,
}: {
  tiles: {
    icon?: ComponentType<{ className?: string }>;
    label: string;
    value: string;
    hint?: string;
    tone?: "primary" | "success" | "warning" | "info";
  }[];
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {tiles.map((tile) => (
        <KpiTile key={tile.label} {...tile} />
      ))}
    </div>
  );
}
