"use client";

import { Moon, Sun } from "lucide-react";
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
  // next-themes only resolves the real theme after mount (it has to read
  // localStorage/matchMedia client-side) - resolvedTheme is undefined
  // until then, which doubles as a mounted flag with no extra
  // useState/useEffect of our own (an effect that just calls setState
  // synchronously on mount is a lint error here, react-hooks/set-state-in-
  // effect - it causes a avoidable extra render). Rendering both buttons
  // un-highlighted until mounted avoids a server/client markup mismatch.
  const mounted = resolvedTheme !== undefined;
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
          !isDark ? "bg-admin-primary text-admin-primary-foreground" : "text-admin-muted-icon hover:text-admin-fg",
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
          isDark ? "bg-admin-primary text-admin-primary-foreground" : "text-admin-muted-icon hover:text-admin-fg",
        )}
      >
        <Moon className="h-3.5 w-3.5" aria-hidden />
      </button>
    </div>
  );
}
