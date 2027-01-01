import { UserButton } from "@clerk/nextjs";
import { auth, currentUser } from "@clerk/nextjs/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { getStaffMember } from "@/lib/auth";
import { withTimingAndTimeout } from "@/lib/admin-diagnostics";
import { computeAdminNavVisibility } from "@/lib/admin/nav-visibility";
import { getRoleById } from "@/server/staff/repo";
import { getMarketControls } from "@/server/trading/service";
import { AdminLogo } from "@/components/admin/admin-logo";
import { AdminSidebar, type AdminNavVisibility } from "@/components/admin/admin-nav";
import { AdminToaster } from "@/components/admin/admin-toaster";
import { HeaderTitle } from "@/components/admin/header-title";
import { MobileNavDrawer } from "@/components/admin/mobile-nav-drawer";
import { ThemeToggle } from "@/components/admin/theme-toggle";
import { ADMIN_GLASS_FONT_CLASS, GLASS_CHROME } from "@/components/admin/glass";
import { cn } from "@/lib/cn";

// Deliberate, permanent safety net - not left over from the D72 incident
// investigation (docs/STATUS.md 2026-10-06/07 has the full account). A
// 300s hang here (Vercel's function timeout) is a bad failure mode
// regardless of cause, so every admin page load fails fast and loud
// instead, whatever eventually breaks this path next. See
// src/lib/admin-diagnostics.ts for the timing/timeout mechanics - with
// only the 2 queries below wrapped (not the 23 this shell used to make),
// the logging it produces is cheap, not noise.
const ADMIN_SHELL_TIMEOUT_MS = 15_000;

// A thrown error here is NOT caught by ./error.tsx - Next.js error
// boundaries never catch an error thrown by the layout.tsx in their own
// route segment, only by page.tsx/nested layouts below it (confirmed
// against this Next version's own docs,
// node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/
// error.md: "It does not wrap the layout.js ... above it in the same
// segment"). There's no admin-level or root error.tsx/global-error.tsx
// either, so an uncaught throw here would fall through to Next's generic
// default error page - diagnosable only from server logs, not from what
// staff actually see. Caught explicitly below instead, so a timeout/auth
// failure renders a clear, dedicated panel - deliberately NOT the sidebar/
// visibility render path, so there is no way to reach a half-permissioned
// admin shell.
function AdminShellFailure({ error }: { error: unknown }) {
  const message = error instanceof Error ? error.message : "Unknown error";
  return (
    <div className="bg-background flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
      <div className="max-w-md space-y-2">
        <h1 className="text-foreground text-lg font-semibold">
          Admin couldn&apos;t load
        </h1>
        <p className="text-muted-foreground text-sm">{message}</p>
        <p className="text-muted-foreground text-xs">
          Refresh to try again. If this keeps happening, check the server logs
          for [admin-shell] timing entries - see docs/STATUS.md.
        </p>
      </div>
    </div>
  );
}

export default async function DashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  let staff: Awaited<ReturnType<typeof getStaffMember>>;
  try {
    staff = await withTimingAndTimeout(
      "getStaffMember (auth())",
      getStaffMember(),
      ADMIN_SHELL_TIMEOUT_MS,
    );
  } catch (err) {
    return <AdminShellFailure error={err} />;
  }

  if (!staff) {
    // Distinguish "not signed in" (send to sign-in) from "signed in but not
    // an active staff member" (would loop back here if redirected to
    // sign-in) - only check auth() again in this rarer branch.
    const { userId } = await auth();
    if (!userId) redirect("/admin/sign-in");

    return (
      <div className="bg-background flex min-h-screen items-center justify-center p-6">
        <div className="max-w-sm text-center">
          <h1 className="text-foreground text-lg font-semibold">
            Access denied
          </h1>
          <p className="text-muted-foreground mt-2 text-sm">
            Your account isn&apos;t set up as an active staff member yet. Ask a
            super admin to add you.
          </p>
          <div className="mt-4 flex justify-center">
            <UserButton />
          </div>
        </div>
      </div>
    );
  }

  // Mirrors each page's own requireStaff()/roleHasPermission() gate, purely
  // to decide what to show in the nav - hiding a link here never grants
  // access, and every page still independently re-checks the same
  // permission server-side regardless of what's rendered. Caught the same
  // way as the staff lookup above, for the same reason: a timeout/rejection
  // here must never fall through to a sidebar render with some permissions
  // resolved and others missing - it renders the dedicated failure panel
  // instead, never the nav/visibility JSX below.
  //
  // Used to be 22 separate roleHasPermission() round trips - see
  // docs/ARCHITECTURE.md D72 and docs/STATUS.md's 2026-10-06/07 incident
  // writeup for the full history (a concurrency limiter was tried first
  // and still wasn't enough under cross-request pool contention; the real
  // fix was removing the 22 round trips entirely). getPermissionKeysForRole
  // returns every permission key the role holds in one query; getRoleById
  // runs alongside it - 2 queries total, comfortably under max: 4, no
  // limiter needed here.
  let visibility: AdminNavVisibility;
  let role: Awaited<ReturnType<typeof getRoleById>>;
  try {
    [visibility, role] = await withTimingAndTimeout(
      "permission keys + role (2 queries, was 23)",
      Promise.all([
        computeAdminNavVisibility(staff.roleId),
        getRoleById(staff.roleId),
      ]),
      ADMIN_SHELL_TIMEOUT_MS,
    );
  } catch (err) {
    return <AdminShellFailure error={err} />;
  }

  // Persistent halt banner (docs/ARCHITECTURE.md D47, founder's requirement
  // 2: "make it obvious in the UI when a halt is active"). Shown on EVERY
  // admin page, not just the Ops console itself, and to every staff member
  // who can see the admin shell at all - a halt affects every learner, so
  // hiding it from staff without ops.view would be exactly the kind of
  // "silent" halt the founder asked to rule out. Fails safe (banner just
  // doesn't render) rather than breaking the ENTIRE admin shell if this one
  // read has a transient problem - every other admin page has nothing to do
  // with trading and shouldn't become unreachable because of it. A stuck
  // halt is still independently surfaced by GET /api/v1/health's
  // tradingHalt field regardless of whether this particular read succeeds.
  const globalHalt = await getMarketControls()
    .then((controls) => controls.globalHalt)
    .catch(() => false);

  // Step 1D Part B #1: the header must never show a raw Clerk id - real
  // name first (an admin-only read via Clerk's own currentUser(), since
  // staff_members has no name column of its own, only email/gender/phone/
  // address), then the denormalized email already on staff_members, then a
  // plain "Staff member" fallback. Fails open to that same fallback chain
  // (never the id) if the Clerk call itself errors - a transient Clerk API
  // hiccup must not break the whole admin shell over a label.
  const clerkUser = await currentUser().catch(() => null);
  const staffFullName = clerkUser
    ? [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(" ") || null
    : null;
  const staffDisplayName = staffFullName || staff.email || "Staff member";

  return (
    <div className={cn(ADMIN_GLASS_FONT_CLASS, "bg-background min-h-screen")}>
      {/* richColors' own per-type (success/error/warning) background colors
          are semantic and stay exactly as they are. No blur - the
          ConfirmDialog backdrop is the only blurred surface allowed
          (docs/admin-design-system.md). */}
      <AdminToaster />
      <div className="flex min-h-screen">
        <aside
          className={cn(
            GLASS_CHROME,
            "hidden w-[225px] shrink-0 flex-col gap-1 px-3 py-5 lg:flex",
          )}
        >
          <div className="mb-5 flex items-center gap-2.5 px-3">
            <AdminLogo />
            <div className="leading-tight">
              <p className="text-admin-fg text-base font-bold tracking-tight">FINLAMMA</p>
              <p className="text-admin-muted-text text-[11px] font-medium">Admin Dashboard</p>
            </div>
          </div>
          <AdminSidebar visibility={visibility} />
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Header + halt banner stick together as one unit (sticky on
              this wrapper, not each element separately) so their combined
              height is always what content scrolls under - no hardcoded
              pixel offset to keep in sync if either one's height changes
              at a given breakpoint. z-30 keeps it above page content but
              below the mobile drawer's overlay/content (z-50). */}
          <div className="sticky top-0 z-30">
            <header
              className={cn(
                GLASS_CHROME,
                "flex h-[56px] items-center justify-between gap-4 px-4 lg:px-6",
              )}
            >
              <div className="flex items-center gap-3">
                {/* No logo here (step 1D Part B #4) - the sidebar already
                    has one, and MobileNavDrawer's own trigger covers the
                    narrow-width case the logo used to stand in for. */}
                <MobileNavDrawer visibility={visibility} />
                {/* Small purple vertical accent before the page title
                    (docs/admin-ui-master-spec.md §4B), then the current
                    section's name - the "page title" shown in the top
                    header. */}
                <span className="bg-admin-primary hidden h-5 w-1 rounded-full sm:block" aria-hidden />
                <HeaderTitle visibility={visibility} />
              </div>
              <div className="ml-auto flex items-center gap-3">
                {/* No notification bell: no staff-facing notification
                    feature exists yet (docs/admin-redesign-audit.md) - a
                    bell here would be decorative, which the founder
                    explicitly ruled out. */}
                <ThemeToggle />
                <div className="hidden text-right sm:block">
                  {/* The admin isn't a developer - never the raw Clerk id
                      (step 1D Part B #1, docs/admin-design-system.md): real
                      name first, then email, then a plain "Staff member" -
                      staffDisplayName above already resolved that chain. */}
                  <p className="text-admin-fg text-sm font-medium">{staffDisplayName}</p>
                  <p className="text-admin-muted-text text-xs">{role?.name ?? "Staff"}</p>
                </div>
                <UserButton />
              </div>
            </header>
            {globalHalt && (
              <div className="bg-destructive text-destructive-foreground flex items-center justify-center gap-2 px-4 py-2 text-center text-sm font-semibold">
                GLOBAL TRADING HALT ACTIVE — no learner can place an order right
                now.
                {visibility.opsConsole && (
                  <Link
                    href="/admin/ops"
                    className="underline underline-offset-2"
                  >
                    Resolve in Ops Console
                  </Link>
                )}
              </div>
            )}
          </div>
          <main className="flex-1 p-5 lg:p-8">{children}</main>
        </div>
      </div>
    </div>
  );
}
