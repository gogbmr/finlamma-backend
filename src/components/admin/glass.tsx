import { Inter } from "next/font/google";
import type { ComponentType, ReactNode } from "react";
import { cn } from "@/lib/cn";

// Site-wide admin surface styling. Glassmorphism (blur/transparency/
// gradient-through) was removed in the admin redesign, step 1
// (docs/admin-design-system.md) - the founder's direction for this pass is
// "professional admin tool... solid light surfaces, strong contrast,
// comfortable for long work," the opposite of the old liquid-glass look.
// Every admin page under src/app/admin/(dashboard) still imports these same
// names (GLASS_PANEL/glassPanel(), etc.) - only deliberately NOT renamed,
// so this one file + the CSS classes it points at
// (src/app/globals.css's .admin-glass-panel/-subtle/-chrome, now solid
// cards) is the only place that needed to change. Don't fork a second copy
// of any of these per domain.
export const GLASS_PANEL = "admin-glass-panel";

// A slightly less prominent variant for panels nested inside another panel
// (a sticky save bar, a reorder box, a KPI tile inside a console) - same
// card, a filled --muted background instead of --card so nesting still
// reads as a visually distinct layer.
export const GLASS_PANEL_SUBTLE = "admin-glass-panel-subtle";

// Chrome level - the sidebar and top bar. Its own class (not merged into
// GLASS_PANEL) in case the chrome ever needs to diverge from the content
// panels again later.
export const GLASS_CHROME = "admin-glass-chrome";

export function glassPanel(className?: string) {
  return cn(GLASS_PANEL, className);
}

export function glassPanelSubtle(className?: string) {
  return cn(GLASS_PANEL_SUBTLE, className);
}

export function glassChrome(className?: string) {
  return cn(GLASS_CHROME, className);
}

// Font for the whole admin dashboard, scoped the same way it was during
// the worlds trial: the brand sheet (src/app/layout.tsx's comment) makes
// Poppins the one deliberate typeface for the public-facing site, so this
// does NOT touch that - Inter loads as its own font here and is applied via
// className on AdminGlassBackground's wrapper, which sets `font-family` on
// that subtree only (plain CSS inheritance), without changing <body>'s
// Poppins for the homepage/legal pages outside admin. Inter is the same
// face Linear/Vercel/GitHub/Stripe use for dense admin UI, built for
// small-size legibility in a way a display/brand face usually isn't.
const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600", "700"] });
export const ADMIN_GLASS_FONT_CLASS = inter.className;

// A small "icon chip" - a soft violet gradient tile behind a lucide icon,
// used wherever a plain `bg-secondary` chip felt flat. Still lucide-react
// (already a dependency, the same set shadcn/ui ships with and already used
// everywhere in admin) - this is a presentation upgrade (gradient + a soft
// shadow, consistent sizing), not a different icon library.
export function GlassIconChip({
  icon: Icon,
  className,
  iconClassName = "h-4 w-4",
}: {
  icon: ComponentType<{ className?: string }>;
  className?: string;
  // Every existing call site uses the h-4 w-4 default - only page-header's
  // noticeably bigger chip (h-10 w-10, matching its pre-glass size) needs
  // a proportionally bigger icon to match.
  iconClassName?: string;
}) {
  return (
    <span
      className={cn(
        "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-brand-violet-600 to-brand-violet-900 text-white shadow-[0_2px_8px_rgba(76,34,187,0.35)]",
        className,
      )}
    >
      <Icon className={iconClassName} />
    </span>
  );
}

// Background wrapper behind admin page content. Previously painted a
// gradient plus several blurred color blobs for the glass panels to show
// through - removed with glassmorphism itself; a flat, solid --background
// fill is what "solid light surfaces, strong contrast" actually calls for.
// Kept as its own component (not deleted) so every existing page's
// `<AdminGlassBackground>` wrapper and the Inter font-class it applies to
// the admin subtree both keep working with no per-page change.
export function AdminGlassBackground({ children }: { children: ReactNode }) {
  return <div className={cn(ADMIN_GLASS_FONT_CLASS, "relative bg-background")}>{children}</div>;
}
