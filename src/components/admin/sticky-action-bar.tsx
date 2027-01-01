import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { GLASS_PANEL_SUBTLE } from "@/components/admin/glass";

// Sticky bottom bar for a long form's Save/Cancel/Publish row - promoted
// out of the Lessons editor (docs/admin-design-system.md) so every other
// admin edit page can reuse the same "actions always reachable without
// scrolling to the very bottom" pattern.
export function StickyActionBar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        GLASS_PANEL_SUBTLE,
        "sticky bottom-0 z-10 flex flex-wrap items-center gap-2.5 px-5 py-4 shadow-[0_-4px_12px_rgba(0,0,0,0.04)]",
        className,
      )}
    >
      {children}
    </div>
  );
}
