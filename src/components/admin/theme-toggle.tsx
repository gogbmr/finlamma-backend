"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { cn } from "@/lib/cn";

// Compact two-state light/dark toggle (docs/admin-ui-master-spec.md §4B) -
// the selected side gets a solid purple background, the other stays plain.
// `system` is still how a staff member's preference starts (next-themes'
// own defaultTheme, src/app/layout.tsx) - clicking either button here
// always sets an explicit choice from then on, same as any other admin app
// with a visible two-state switch (there's no third "system" button to
// click, matching the image reference).
export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  // Step 1E fix: step 1C used "resolvedTheme !== undefined" as a
  // mounted flag to avoid an extra useState/useEffect pair, assuming the
  // very first CLIENT render also sees resolvedTheme as undefined (same as
  // the server). That assumption doesn't hold reliably - with a theme
  // already saved, the real, reported bug was aria-checked/className
  // differing between server and client on first paint. next-themes' own
  // docs ("Avoid Hydration Mismatch") prescribe exactly the classic
  // useState(false) + useEffect(() => setMounted(true), []) pattern below
  // instead, which is what actually guarantees the first client render
  // matches the server (both render the neutral, un-highlighted state),
  // with the real theme applied only after mount. A mount-only flag
  // effect is the one case where setting state synchronously in an effect
  // is correct and necessary - react-hooks/set-state-in-effect is a useful
  // general heuristic, not a rule this specific, library-documented
  // pattern should bend to.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setMounted(true), []);

  const isDark = mounted && resolvedTheme === "dark";

  return (
    <div
      role="radiogroup"
      aria-label="Theme"
      className="flex items-center gap-0.5 rounded-full border border-admin-border bg-admin-bg-secondary p-0.5"
    >
      <button
        type="button"
        role="radio"
        aria-checked={mounted ? !isDark : undefined}
        aria-label="Light mode"
        title="Light mode"
        onClick={() => setTheme("light")}
        className={cn(
          "flex h-6 w-6 items-center justify-center rounded-full transition-colors",
          mounted && !isDark
            ? "bg-admin-primary text-admin-primary-foreground"
            : "text-admin-muted-icon hover:text-admin-fg",
        )}
      >
        <Sun className="h-3.5 w-3.5" aria-hidden />
      </button>
      <button
        type="button"
        role="radio"
        aria-checked={mounted ? isDark : undefined}
        aria-label="Dark mode"
        title="Dark mode"
        onClick={() => setTheme("dark")}
        className={cn(
          "flex h-6 w-6 items-center justify-center rounded-full transition-colors",
          mounted && isDark
            ? "bg-admin-primary text-admin-primary-foreground"
            : "text-admin-muted-icon hover:text-admin-fg",
        )}
      >
        <Moon className="h-3.5 w-3.5" aria-hidden />
      </button>
    </div>
  );
}
