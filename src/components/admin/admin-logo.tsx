"use client";

import Image from "next/image";
import { useTheme } from "next-themes";

// The existing Finlamma "F" mark (public/brand/fmark*.png, already shipped
// for the public site - nothing new created or downloaded), swapped for
// its lighter variant on a dark sidebar so it stays visible against
// --admin-sidebar-bg, matching the reference screenshot's logo treatment.
export function AdminLogo() {
  const { resolvedTheme } = useTheme();
  // resolvedTheme is undefined until next-themes resolves the real theme
  // client-side - see theme-toggle.tsx's comment for why that doubles as
  // our mounted flag instead of a separate useState/useEffect pair.
  const mounted = resolvedTheme !== undefined;
  const isDark = mounted && resolvedTheme === "dark";

  return (
    <Image
      src={isDark ? "/brand/fmark-light.png" : "/brand/fmark.png"}
      alt=""
      width={28}
      height={28}
      className="h-7 w-7 shrink-0"
      priority
    />
  );
}
