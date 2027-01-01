import { Badge } from "@/components/ui/badge";

// One consistent status pill for every content/consent/staff status shown
// across the admin - draft/published/in-progress map to the named
// --status-* tokens (src/app/globals.css); anything else (withdrawn,
// refused, inactive, ...) falls back to a plain muted pill. Labels are
// passed in by the caller (already domain-specific text like "draft" or
// "12 in progress"), this only owns the color.
const STATUS_VARIANT = {
  draft: "warning",
  published: "success",
  in_progress: "info",
  completed: "success",
  active: "success",
  consented: "success",
  pending: "info",
  withdrawn: "destructive",
  refused: "destructive",
  declined: "destructive",
  inactive: "muted",
} as const;

export type KnownStatus = keyof typeof STATUS_VARIANT;

// Plain-English labels for the statuses this admin actually shows to staff
// (step 1D Part C #1 - "Published"/"Draft" etc., never the raw lowercase
// DB enum value). Exported so every call site uses the same wording
// through this one shared map, rather than each page writing its own.
export const STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  published: "Published",
  in_progress: "In progress",
  completed: "Completed",
  active: "Active",
  consented: "Consented",
  pending: "Pending",
  withdrawn: "Withdrawn",
  refused: "Refused",
  declined: "Declined",
  inactive: "Inactive",
};

export function StatusBadge({
  status,
  children,
}: {
  status: KnownStatus | (string & {});
  // Optional (step 1D): omit it to get the plain-English STATUS_LABELS
  // wording automatically. Existing callers built before step 1D still
  // pass the raw status as children explicitly - left as-is outside
  // Lessons, since that wording choice is each page's own, not part of
  // this step's scope.
  children?: React.ReactNode;
}) {
  const variant = (STATUS_VARIANT as Record<string, (typeof STATUS_VARIANT)[KnownStatus]>)[status] ?? "muted";
  return <Badge variant={variant}>{children ?? STATUS_LABELS[status] ?? status}</Badge>;
}
