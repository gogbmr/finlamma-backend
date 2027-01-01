"use client";

import { useEffect, useState } from "react";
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
//
// Step 1E: the active theme isn't available on the server (next-themes'
// own docs) - passing resolvedTheme into Sonner's `theme` prop directly
// risks the same kind of server/client mismatch theme-toggle.tsx had, if
// Sonner bakes it into an SSR'd attribute. Guarded with the same
// useState+useEffect mounted flag so the first client render matches the
// server (both "light"), with the real theme applied only after mount.
export function AdminToaster() {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setMounted(true), []);

  return (
    <Toaster
      richColors
      position="top-right"
      theme={mounted && resolvedTheme === "dark" ? "dark" : "light"}
      toastOptions={{
        classNames: { toast: "rounded-xl border border-admin-border shadow-lg" },
      }}
    />
  );
}
