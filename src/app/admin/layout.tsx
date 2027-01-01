import { ClerkProvider } from "@clerk/nextjs";
import type { ReactNode } from "react";
import { AdminShell } from "@/components/admin/admin-portal";

// Clerk's own screens (sign-in, UserButton's dropdown) inside /admin must
// match the admin theme too (docs/admin-ui-master-spec.md). Every value
// here is a CSS var() reference, not a literal hex - Clerk writes these
// straight through to its own --clerk-* custom properties, so they're
// resolved at paint time from wherever Clerk actually renders (including
// its own internal popovers), always picking up the current light/dark
// --admin-* value with no extra wiring (see
// https://clerk.com/docs/guides/customizing-clerk/appearance-prop/variables
// - "Use CSS variables in React layout and styles"). No @clerk/themes
// package needed.
const CLERK_APPEARANCE = {
  variables: {
    colorPrimary: "var(--admin-primary)",
    colorPrimaryForeground: "var(--admin-primary-foreground)",
    colorBackground: "var(--admin-card-bg)",
    colorForeground: "var(--admin-fg)",
    colorMutedForeground: "var(--admin-muted-text)",
    colorMuted: "var(--admin-bg-secondary)",
    colorInput: "var(--admin-input-bg)",
    colorInputForeground: "var(--admin-fg)",
    colorBorder: "var(--admin-border)",
    colorRing: "var(--admin-focus-ring)",
    colorDanger: "var(--admin-danger)",
    colorSuccess: "var(--admin-success)",
    colorWarning: "var(--admin-warning)",
    borderRadius: "0.5rem",
  },
};

// Scoped to the /admin subtree only - the public homepage under (public)
// never needs Clerk context. See docs/ARCHITECTURE.md decision D2a: this is
// the STAFF Clerk application (NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY /
// CLERK_SECRET_KEY), the only one that ever holds a session cookie on this
// domain.
export default function AdminLayout({ children }: { children: ReactNode }) {
  // afterSignOutUrl lives on the provider, not on <UserButton> - Clerk moved
  // it here in a past major version (UserButton no longer accepts redirect
  // override props).
  return (
    <ClerkProvider afterSignOutUrl="/admin/sign-in" appearance={CLERK_APPEARANCE}>
      <AdminShell>{children}</AdminShell>
    </ClerkProvider>
  );
}
