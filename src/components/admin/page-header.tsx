import Image from "next/image";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { ComponentType, ReactNode } from "react";
import { GlassIconChip } from "@/components/admin/glass";

// One consistent header for every admin page (docs/admin-ui-master-spec.md
// §5): a plain breadcrumb above a banner holding the icon, title,
// description and primary action.
//
// Step 1D correction: the banner is NOT identical in both modes (an
// earlier reading of the reference screenshot was wrong - light and dark
// actually show two different treatments there). It now uses the
// theme-aware --admin-* tokens via the .admin-glass-panel-style indirection,
// through a dedicated .admin-page-banner class (globals.css) rather than
// an inline style, so light and dark can each set their own
// background-image: light is a white-to-pale-lavender gradient
// (--admin-card-bg -> --admin-surface-elevated) with dark text; dark
// starts from --admin-bg itself - the same color as the page behind it, so
// the banner has no visible edge/seam - fading into --admin-surface-elevated
// in the corner where the artwork sits, with light text (--foreground
// already flips between a dark and a light value via the admin-shell
// indirection, so text-foreground/text-muted-foreground need no banner-
// specific override). The artwork's own mask-fade (below) still guarantees
// it never reduces text/button legibility in either mode.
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
      <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-xs text-admin-muted-text">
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

      <div className="admin-page-banner relative overflow-hidden rounded-xl px-6 py-5">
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
            mask fade above. Uses the banner's own background color (not a
            brand-violet tint) so it disappears seamlessly into the
            gradient it sits on, in both light and dark mode. */}
        <div className="admin-page-banner-veil absolute inset-y-0 left-0 w-2/3" aria-hidden />

        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            {Icon && (
              <GlassIconChip icon={Icon} className="h-11 w-11 rounded-xl" iconClassName="h-5 w-5" />
            )}
            <div className="space-y-0.5">
              <h1 className="text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
              {description && <p className="max-w-md text-sm text-muted-foreground">{description}</p>}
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
