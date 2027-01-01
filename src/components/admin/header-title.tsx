"use client";

import { usePathname } from "next/navigation";
import { getActiveNavLabel } from "@/components/admin/admin-nav";
import type { AdminNavVisibility } from "@/lib/admin/nav-visibility";

// "A clean top header with the page title" (docs/admin-design-system.md) -
// a Server Component layout can't read the current pathname on its own, so
// this one small piece is a Client Component, deriving the label from the
// exact same nav config (`getActiveNavLabel`) the sidebar's own active-item
// highlight already uses, never a second copy of the section list.
export function HeaderTitle({ visibility }: { visibility: AdminNavVisibility }) {
  const pathname = usePathname();
  const label = getActiveNavLabel(visibility, pathname);
  if (!label) return null;
  return <h1 className="hidden text-base font-semibold text-foreground sm:block">{label}</h1>;
}
