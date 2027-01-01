import type { ComponentType, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { GLASS_PANEL, GlassIconChip } from "@/components/admin/glass";

// One consistent "grouped section" card for a long admin form (Basics,
// Text, Content, ...) - promoted out of the Lessons editor so every other
// detail/edit page can reuse the exact same section chrome instead of a
// per-page copy (docs/admin-design-system.md).
export function SectionCard({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon?: ComponentType<{ className?: string }>;
  children: ReactNode;
}) {
  return (
    <div className={cn(GLASS_PANEL, "space-y-4 p-6")}>
      <h3 className="flex items-center gap-2.5 text-xs font-semibold tracking-widest text-muted-foreground uppercase">
        {Icon && <GlassIconChip icon={Icon} className="h-6 w-6 rounded-md" />}
        {title}
      </h3>
      {children}
    </div>
  );
}
