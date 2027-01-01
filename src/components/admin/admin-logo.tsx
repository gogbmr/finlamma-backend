import Image from "next/image";

// The existing Finlamma "F" mark (public/brand/fmark*.png, already shipped
// for the public site - nothing new created or downloaded), swapped for
// its lighter variant on a dark sidebar so it stays visible against
// --admin-sidebar-bg, matching the reference screenshot's logo treatment.
//
// Step 1E fix: this used to pick one <Image> via useTheme()'s
// resolvedTheme, which caused a real hydration mismatch with a saved dark
// theme (server has no theme to read, so it always rendered fmark.png;
// the client's first render could already resolve to dark and render
// fmark-light.png instead - server and client output literally
// disagreeing, which is exactly what React's hydration check catches).
// Fixed by rendering BOTH images always (identical output on server and
// client - nothing for hydration to disagree about) and letting plain CSS
// pick the visible one from the .dark class next-themes' own blocking
// script already sets on <html> before first paint - no React/JS theme
// check at all, so there's nothing left that could diverge. No longer a
// client component for the same reason - nothing here depends on state.
export function AdminLogo() {
  return (
    <span className="relative inline-block h-7 w-7 shrink-0">
      <Image src="/brand/fmark.png" alt="" width={28} height={28} className="h-7 w-7 dark:hidden" priority />
      <Image
        src="/brand/fmark-light.png"
        alt=""
        width={28}
        height={28}
        className="absolute inset-0 hidden h-7 w-7 dark:block"
        priority
      />
    </span>
  );
}
