"use client";

import { useTheme } from "next-themes";
import { Toaster } from "sonner";

// Sonner renders in place (not portaled to document.body), so as long as
// this stays inside the admin dashboard layout's own tree (itself inside
// .admin-shell), its CSS-variable-driven colors already theme correctly.
// What it does NOT pick up on its own is the in-app light/dark toggle -
// Sonner's own `theme` prop only auto-detects OS `prefers-color-scheme`,
// which would disagree with a staff member who manually picked a theme
// that differs from their OS setting. Reading next-themes' resolvedTheme
// here keeps the two in sync.
export function AdminToaster() {
  const { resolvedTheme } = useTheme();
  return (
    <Toaster
      richColors
      position="top-right"
      theme={resolvedTheme === "dark" ? "dark" : "light"}
      toastOptions={{
        classNames: { toast: "rounded-xl border border-admin-border shadow-lg" },
      }}
    />
  );
}
