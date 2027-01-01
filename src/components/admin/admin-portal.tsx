"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ADMIN_GLASS_FONT_CLASS } from "@/components/admin/glass";
import { cn } from "@/lib/cn";

// Dialogs, dropdowns, tooltips and popovers all portal to document.body by
// default (Radix's own behavior) - outside whatever DOM subtree React
// rendered them from. The admin theme's dark-mode CSS variables are scoped
// to .admin-shell (see globals.css's ".admin-shell { --card: var(--admin-card-bg); ... }"
// block) so that a public page sharing the same ui/* primitives (the legal
// page's Select, the consent pages' inputs) can never pick up the admin's
// theme or dark mode - those pages never render .admin-shell at all. That
// same scoping means a portaled admin dialog/dropdown, left at its default
// body target, would miss the .admin-shell ancestor and render with the
// PUBLIC light defaults even while the rest of the admin page is dark.
//
// This context carries a reference to the .admin-shell DOM node itself, so
// every portal-based ui/* primitive (alert-dialog, popover, dropdown-menu,
// tooltip, select, sheet) can target it as their Portal's `container` -
// making the portaled content a real DOM descendant of .admin-shell, so it
// inherits the scoped variables correctly. Outside admin (no provider in
// the tree), `useAdminPortalContainer()` returns null, and every primitive
// falls back to `container={undefined}` - Radix's own default
// (document.body) - so public pages are completely unaffected.
const AdminPortalContext = createContext<HTMLDivElement | null>(null);

export function useAdminPortalContainer(): HTMLDivElement | null {
  return useContext(AdminPortalContext);
}

// Wraps the whole /admin subtree (sign-in and the dashboard alike - see
// src/app/admin/layout.tsx). `display: contents` so this wrapper never
// participates in layout/flexbox itself - it exists purely to (a) carry
// the `admin-shell` class the CSS scoping above keys off, (b) give
// portal-based primitives a real DOM node to target, and (c, step 1D) set
// the Inter font class ONCE for the whole subtree - every page previously
// applied ADMIN_GLASS_FONT_CLASS itself via AdminGlassBackground/the
// dashboard chrome, which left sign-in (outside those) on the public
// site's Poppins by mistake. Re-applying the same class lower down (those
// call sites are left as-is) is harmless - cn() just repeats an identical
// class, not a conflict.
export function AdminShell({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [container, setContainer] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    setContainer(ref.current);
  }, []);

  return (
    <div ref={ref} className={cn("admin-shell contents", ADMIN_GLASS_FONT_CLASS)}>
      <AdminPortalContext.Provider value={container}>{children}</AdminPortalContext.Provider>
    </div>
  );
}
