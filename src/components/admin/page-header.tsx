import Image from "next/image";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { ComponentType, ReactNode } from "react";
import { GlassIconChip } from "@/components/admin/glass";

// One consistent header for every admin page (docs/admin-ui-master-spec.md
// §5): a plain breadcrumb above a purple banner holding the icon, title,
// description and primary action. The banner uses the brand's raw violet
// scale (--brand-violet-900/600, src/app/globals.css), not the theme-aware
// --admin-* tokens - it's deliberately the SAME purple gradient in both
// light and dark mode (matching the approved reference screenshot, which
// shows an identical banner in both), not something that should repaint
// when the rest of the page does.
export function PageHeader({
  breadcrumbs,
  icon: Icon,
  title,
  description,
  action,
  showArtwork = true,
}: {
  breadcrumbs: { label: string; href?: string }[];
  icon?: ComponentType<{ className?: string }>;
  title: string;
  description?: string;
  action?: ReactNode;
  // Off for a page whose banner wouldn't read well with the castle art
  // (none currently) - the gradient alone still looks like a finished,
  // deliberate design on its own, per the founder's instruction.
  showArtwork?: boolean;
}) {
  return (
    <div className="space-y-2.5">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-xs text-muted-foreground">
        {breadcrumbs.map((crumb, i) => (
          <span key={i} className="flex items-center gap-1">
            {i > 0 && <ChevronRight className="h-3 w-3" aria-hidden />}
            {crumb.href ? (
              <Link href={crumb.href} className="hover:text-foreground hover:underline">
                {crumb.label}
              </Link>
            ) : (
              <span className={i === breadcrumbs.length - 1 ? "font-medium text-foreground" : ""}>
                {crumb.label}
              </span>
            )}
          </span>
        ))}
      </nav>

      {/* Deliberately a subtle, narrow-range gradient (spec section 2: "Avoid
          excessive gradients") between two DARK tones only - both ends stay
          darker than --admin-primary's own #7c3aed, so the primary action
          button never blends into the banner's right edge regardless of
          where it sits. */}
      <div
        className="relative overflow-hidden rounded-xl bg-gradient-to-r px-6 py-5"
        style={{ backgroundImage: "linear-gradient(to right, #2d1a5c, #3d2470)" }}
      >
        {showArtwork && (
          <Image
            src="/brand/page-header-castle.png"
            alt=""
            fill
            sizes="(min-width: 1280px) 1200px, 100vw"
            className="object-cover object-right [mask-image:linear-gradient(to_left,black_30%,transparent_78%)] [-webkit-mask-image:linear-gradient(to_left,black_30%,transparent_78%)]"
          />
        )}
        {/* A flat veil under the text column only, independent of whatever
            the artwork's exact pixels are at any given width - belt and
            suspenders for "never reduces text readability" alongside the
            mask fade above. */}
        <div className="from-brand-violet-900 absolute inset-y-0 left-0 w-2/3 bg-gradient-to-r to-transparent" aria-hidden />

        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            {Icon && (
              <GlassIconChip icon={Icon} className="h-11 w-11 rounded-xl" iconClassName="h-5 w-5" />
            )}
            <div className="space-y-0.5">
              <h1 className="text-2xl font-semibold tracking-tight text-white">{title}</h1>
              {description && (
                <p className="max-w-md text-sm" style={{ color: "#E9E4F2" }}>
                  {description}
                </p>
              )}
            </div>
          </div>
          {/* One main action per page (docs/admin-design-system.md) - callers
              put their primary (default/purple) Button first and any
              secondary outline buttons after it, in this same slot. */}
          {action && <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div>}
        </div>
      </div>
    </div>
  );
}
