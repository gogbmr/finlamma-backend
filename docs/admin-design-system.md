# Admin design system (step 1C - light/dark theme + master spec)

Priority order for this and every future admin-UI step: this step's own prompt > CLAUDE.md >
`docs/admin-ui-master-spec.md` (the founder-approved design spec) + the approved reference
screenshot (`ui_file/screens/admin/`) > the `ui-ux-pro-max` skill. The skill was used this step
only to check accessibility/table/form/navigation conventions against the spec, never to propose
a different visual direction - see step 1B's section below for what it said and what was
rejected (still accurate, unchanged this step).

## Part A - Theme architecture

### The core problem and why it's not "just add next-themes"

`next-themes` always toggles its class/attribute on `<html>` - there is no supported "scope to a
subtree" option (confirmed against its own docs: a nested `ThemeProvider` is ignored entirely,
"ignores nested ThemeProviders"). That's a problem here because `<html>` is shared by the ENTIRE
app - the public homepage, the legal pages, the parent-consent pages, and the admin dashboard all
render under the one root layout. The founder's rule is that the public site must never change in
either theme, including when moving between it and admin, and localStorage (where next-themes
keeps the saved choice) is shared per-origin - so a visitor who toggled admin dark mode will have
`.dark` applied to `<html>` on their very next page load anywhere on the site, public pages
included, not just admin.

**The fix**: every existing shared token (`--background`, `--foreground`, `--card`, `--primary`,
`--muted-foreground`, `--border`, ... - the full shadcn-shaped set in `src/app/globals.css`, used
by both admin and a few public pages' shared `ui/*` components) is left **completely untouched**
at `:root` - no `.dark` override exists for any of them at the root level, so `.dark` being
present on `<html>` has **zero effect** on anything using them, anywhere. A **new**, separate set
of `--admin-*` tokens (light value at `:root`, dark value under `.dark`) carries the actual
theme-reactive colors. A single indirection rule -

```css
.admin-shell {
  --background: var(--admin-bg);
  --foreground: var(--admin-fg);
  --card: var(--admin-card-bg);
  /* ...every other shared token, same pattern... */
}
```

- makes every *existing* admin component (already built on `bg-card`, `text-muted-foreground`,
`bg-primary`, etc.) pick up the new admin tokens **with no per-component edit**, but *only* inside
`.admin-shell` - a wrapper that exists solely in `src/app/admin/layout.tsx`, never on a public
page. A public page sharing the same `ui/*` primitive (the legal page's language `Select`, the
consent pages' inputs) never renders `.admin-shell`, so it always falls back to the original
`:root` values, regardless of what `<html>`'s class says.

### The portal problem this creates, and its fix

Dialogs, dropdowns, tooltips and selects all portal to `document.body` by default (Radix's own
behavior) - outside whatever subtree React rendered them from, which means outside `.admin-shell`
too. Left alone, an admin dialog opened from deep inside the dashboard would render with the
**public** light defaults even while the rest of the page is dark (missing its `.admin-shell`
ancestor). The fix: `src/components/admin/admin-portal.tsx` exports `AdminShell` (wraps the whole
`/admin` subtree, sign-in included) and `useAdminPortalContainer()`, a context carrying a
reference to that wrapper's real DOM node. Every portal-based primitive
(`alert-dialog.tsx`, `popover.tsx`, `dropdown-menu.tsx`, `tooltip.tsx`, `select.tsx`,
`admin/sheet.tsx`) now passes `container={useAdminPortalContainer() ?? undefined}` to its Radix
`Portal` - targeting `.admin-shell` when one exists (always true in admin), falling back to
Radix's own `document.body` default when it doesn't (every public page using the same `Select`).
Sonner's `<Toaster>` needed no such fix - it renders in place, not via its own portal, so keeping
it inside the dashboard layout (itself inside `.admin-shell`) was enough; `admin-toaster.tsx`
syncs its own `theme` prop to next-themes' `resolvedTheme` so Sonner's internal light/dark
palette never disagrees with an explicit in-app choice that differs from the OS preference.

Clerk's own screens (sign-in, `UserButton`'s dropdown) needed a third approach, since Clerk isn't
a Radix primitive: its `appearance.variables` accept plain `var(--admin-*)` string references
(confirmed against Clerk's own docs - "Use CSS variables in React layout and styles"), resolved
at paint time wherever Clerk actually renders. Since `--admin-*` tokens are defined globally
(`:root`/`.dark`, not `.admin-shell`-scoped), this works correctly regardless of where Clerk
portals its own UI, with no extra container plumbing - see `src/app/admin/layout.tsx`'s
`CLERK_APPEARANCE` constant. No `@clerk/themes` package needed.

### Setup

- `src/app/layout.tsx`: one `<ThemeProvider attribute="class" defaultTheme="system" enableSystem
  storageKey="finlamma-theme">` wraps the whole app (next-themes' own requirement - it has to be
  this high up for its no-flash injected script to work), `<html suppressHydrationWarning>` per
  next-themes' own documented requirement.
- `src/app/globals.css`: `@custom-variant dark (&:where(.dark, .dark *));` switches Tailwind's
  `dark:` utility variant from its v4 default (`prefers-color-scheme` media query) to the same
  class next-themes toggles, so the two can never disagree (this project had 6 files using a bare
  `dark:` utility before step 1C - all since replaced with semantic tokens instead, see below, so
  in practice nothing currently uses the `dark:` variant, but it's wired correctly for whenever
  something does).
- **CSP**: none exists in this project (checked `next.config.ts`, `src/middleware.ts` - no
  `Content-Security-Policy` header is set anywhere), so next-themes' injected inline script needs
  no `nonce`. If a CSP is added later, pass the same nonce to both the header and
  `ThemeProvider`'s `nonce` prop.

### Final color tokens

No color in the spec was changed - every value below is exactly `docs/admin-ui-master-spec.md`
§3's palette, except the four the founder flagged as too pale for 4.5:1 body text on white
(muted text, success, warning, info) - those keep their spec value under an `-icon`/plain name
for icon and accent use, with a separate, darkened `-text` pair added for actual text, computed to
the nearest passing shade (HSL lightness search, same luminance formula WCAG 2.x contrast uses).

| Token (light / dark) | Light hex | Dark hex | Used for |
|---|---|---|---|
| `--admin-bg` | `#FFFFFF` | `#0B0719` | Page background |
| `--admin-bg-secondary` | `#F8F7FC` | `#110B25` | Secondary background |
| `--admin-sidebar-bg` | `#FFFFFF` | `#100A22` | Sidebar (distinct from card in dark mode) |
| `--admin-card-bg` | `#FFFFFF` | `#17102D` | Cards, popovers |
| `--admin-surface-elevated` | `#F7F4FF` | `#1E153B` | Elevated surfaces, secondary badges |
| `--admin-primary` | `#7C3AED` | `#7C3AED` | Primary purple |
| `--admin-primary-hover` | `#6D28D9` | `#9333EA` | Hover darken (light) / lighten (dark) |
| `--admin-primary-active` | `#7C3AED` | `#8B35F5` | Active sidebar item |
| `--admin-highlight` | `#A78BFA` | `#A78BFA` | Purple highlight, dark-mode focus ring |
| `--admin-fg` | `#171329` | `#F8F7FF` | Primary text |
| `--admin-fg-secondary` | `#514A65` | `#B9B2CE` | Secondary text |
| `--admin-muted-icon` | `#817A91` | `#89819F` | Muted **icon/accent only** - too pale for text |
| `--admin-muted-text` | `#6C657A` (5.56:1) | `#89819F` (5.39:1, already safe) | Muted **text** |
| `--admin-border` | `#E9E4F2` | `#30234B` | Borders |
| `--admin-success` / `-text` / `-bg` | `#16A34A` / `#117F3A` (5.10:1) / `#DCFCE7` | `#22C55E` / same / `#113822` (5.72:1) | Published badge, success |
| `--admin-warning` / `-text` / `-bg` | `#D97706` / `#A75C05` (4.85:1) / `#FFFBEB` | `#FBBF24` / same / `#3A2A0A` (8.30:1) | Draft badge, warning |
| `--admin-danger` / `-text` / `-bg` | `#DC2626` / same (4.60:1) / `#FEF8F8` | `#EF4444` / same (4.99:1) / `#24090C` | Destructive, error |
| `--admin-info` / `-text` / `-bg` | `#0284C7` / `#0275B0` (4.58:1) / `#EAF6FE` | `#38BDF8` / same (6.94:1) / `#0B2A3D` | In-progress badge, info |

All pass 4.5:1 for the text role they're actually used in; the plain `-icon`/base values are never
used for body text, only icon fills and badge/tint accents (which only need 3:1, already true).

## Part B - Shell and shared parts (matching the approved reference screenshot)

The reference screenshot (`ui_file/screens/admin/FINLAMMA Lessons Dashboard_ Dark and Light
Modes.png`, dark on top / light below, the Lessons list) is the primary visual source for
everything it shows; the master spec fills in what it doesn't (View/Edit/New/Delete, dialogs,
tabs, other pages).

- **Sidebar** (~225px, `w-[225px]`): the existing Finlamma "F" mark (`public/brand/fmark.png` /
  `fmark-light.png` - already-shipped assets, nothing created or downloaded), swapped per theme by
  the new `AdminLogo` client component, "FINLAMMA" + "Admin Dashboard" stacked underneath -
  matching the image, not the previous side-by-side "FinLamma Admin" badge. Groups regrouped into
  the founder's exact 5: **Content** (Worlds, Lessons, Questions, Mentors, Avatars, News Desk),
  **Engagement** (Contests, Competitions, Badges, Rewards, Coach Notes, Home Popups), **Trading**
  (Instruments, Ops Console), **People & Operations** (Consent, Doubt Zone, Staff, Roles, Activity
  Log), **System** (Analytics, Legal, Settings) - every one of `AdminNavVisibility`'s 22 flags
  appears in exactly one group (test: `admin-nav.test.tsx`). Active item: solid
  `--admin-primary-active` background (a distinct, slightly brighter purple from the base primary
  in dark mode, per the spec's own two separate tokens), `shadow-sm`. Collapsible groups (chevron,
  already built), collapsible rail with tooltips (already built, step 1B) - unchanged this step.
- **Header** (`h-[56px]`): purple vertical accent bar + the current section's name on the left
  (`HeaderTitle`, derived from the same nav config the sidebar's active-item highlight uses, so
  the two can never disagree) - this intentionally repeats the page header's own title below it,
  matching the reference image (which does the same), not "the same title twice in a distracting
  way" - the top header's version is small, plain text; the page header's is the large hero
  moment. Right side: `ThemeToggle` (sun/moon, purple-filled selected side), then the staff
  member's real name/email + role + Clerk's `<UserButton>` (avatar + account dropdown) - **no
  notification bell**, since no staff-facing notification feature exists anywhere in
  `src/server/notifications/**` (that domain is 100% learner-facing push notifications; a bell
  here would be decorative, which the founder explicitly ruled out).
- **Page header**: a purple banner (darker, narrow-range gradient - not the primary purple itself,
  so the primary action button never blends into the banner's edge; spec §2 also says to avoid
  "excessive gradients") holding the icon, title, description and action - no border, no
  surrounding card (spec §5: "do not place the breadcrumb and page heading inside an unnecessary
  bordered card" - the breadcrumb sits above the banner, plain and muted, exactly as in the
  image). The approved castle artwork (found at
  `ui_file/screens/news_page_ui/Twilight Castle Above Misty Mountains.png`, copied - not
  created/downloaded - to `public/brand/page-header-castle.png`) sits on the right, masked to fade
  to transparent toward the text, plus a flat gradient veil under the text column as a second,
  pixel-independent guarantee that text stays readable regardless of the artwork underneath.
  `showArtwork` defaults to `true` but can be turned off per page - the gradient alone "looks
  finished when empty," per the founder's instruction. Same banner in both themes (uses the brand's
  raw violet scale, not the theme-reactive admin tokens - intentional, matching the screenshot,
  which shows an identical banner in both modes).
- **Stat cards**: `KpiTile`/`KpiTileGrid` rebuilt with a colored icon tile (tone: primary/success/
  warning/info) to the left of label+value, compact height, four equal-weight cards in a row (no
  more "first tile is bigger" emphasis logic - the reference image shows all four equal). Used by
  Lessons' Total/Published/Drafts/Worlds (real counts, computed server-side, not the reference
  image's example numbers) and automatically restyled on Ops/Analytics/News Desk too, since they
  already import the same shared component.
- **Filters**: one open row (`divide-x`, no outer box, no per-dropdown border) - the image wins
  over the spec's "dropdown has its own subtle border" here, exactly as instructed. Each filter is
  icon + label + a borderless `Select` trigger; hover (`hover:bg-accent`) and keyboard focus
  (`focus:ring-2`) stay clearly visible despite no resting border.
- **List heading + toolbar**: "Lesson List (N)" with a book icon, search on the right. **No
  separate filter button** - every filter it would open (world/status/kind) already has its own
  always-visible control in the row above; a second button opening the same three controls again
  would be decorative, which the founder's instruction explicitly rules out ("must do something
  useful, otherwise leave it out").
- **Table**: tinted header row, sort arrows (already built), a purple chapter **chip** (was plain
  text), a thumbnail **tile** per row (no lesson has a real stored image - there's no thumbnail
  field in the schema and this step adds no new DB field - so every row shows a clean per-kind
  icon tile, with a small play-icon overlay for video lessons), a Kind **badge** with its own icon
  (was plain text), View/Edit/Delete icon buttons now wrapped in `Tooltip` (was only a native
  `title=` attribute). Pagination added in the same style (the reference image doesn't show it,
  since its 25-row example fits on one page, but the spec calls for it and `DataTablePagination`
  already existed).
- **Buttons/inputs/selects/badges/cards/tabs/dialogs/tooltips/toasts/skeleton/empty/error
  states**: all already share one set of primitives (`src/components/ui/*` +
  `src/components/admin/*`) from steps 1/1B; this step's only change to them was the theme/portal
  wiring above - no new visual inconsistency introduced.
- **Compact spacing, no outer page container**: the Lessons page and its filter bar were already
  free of an outer "whole page" box from step 1B; this step removed the filter bar's own
  bordered-card wrapper specifically (see Filters above).
- **Sticky Save bar never hides a focused field**: `scroll-padding-bottom: 6rem` added to `html`
  (the real scrolling element - the admin shell has no separate inner scroll container, so this
  has to live there, not on `.admin-shell` itself) - harmless on the public site, which has no
  sticky bottom bar for it to matter to.

## Part C - Lessons (the finished sample)

List (stat cards with real counts, open filter row, toolbar, tinted/chipped/thumbnailed/
tooltipped table, pagination), View (playable video, quiz questions/options/correct answers/
explanations via `QuestionAnswerView`, gated on `question.view`), New, Edit (Combobox pickers, no
raw ids), Delete (`ConfirmDialog`, blocked server-side when real learner history exists) - see
step 1B's report for what was already built; this step's additions are the theme/portal wiring
(automatic, no Lessons-specific code) plus the List page's visual rework above. One more raw-JSON
spot found and fixed in step 1B's own follow-up: the Preview modal.

## Part D - Every other admin page: what it automatically got vs. still needs

Every admin `page.tsx` except the bare `/admin` landing redirect already uses the shared
`PageHeader` + `AdminGlassBackground` (confirmed by grep - `(dashboard)/page.tsx` is the one
exception, and it renders nothing but a server-side redirect). Because `.admin-shell`'s token
indirection is applied centrally in `globals.css`/`glass.tsx`, **every one of those pages now
themes correctly in light and dark mode already, with no per-page edit** - including picking up
the new page-header banner/castle artwork automatically, since they all call the same
`PageHeader` component. The hardcoded-color sweep (raw Tailwind palette colors - amber/emerald/sky
- bypassing the semantic tokens) covered the **entire** `src/app/admin` tree, not just Lessons:
33 occurrences across 15 files, all replaced with `--admin-warning`/`-success`/`-info` tokens (see
git history on this commit for the full file list) - confirmed zero remain anywhere in admin.

What's still **content**-level work (explicitly out of scope this step - "do not redesign their
content yet"), grouped into batches of 2-3 menus for a later phase:

| Batch | Menus | Still needs |
|---|---|---|
| 1 | Worlds, Questions, Mentors | Open-row filter bar (currently boxed `Select`s, like Lessons was); chip/thumbnail/badge table cells; tooltips on row-action icons |
| 2 | Avatars, News Desk | Same table/filter polish; News Desk's own KPI row already gets the new `KpiTile` styling automatically |
| 3 | Contests, Competitions, Badges | Table/filter polish; Competitions/Contests' existing pill badges (already migrated off raw Tailwind colors this step) could adopt the new chip/icon-tile pattern |
| 4 | Rewards, Coach Notes, Home Popups | Table/filter polish; Home Popups' and Roles' raw hand-rolled `<table>` elements (flagged in `docs/admin-redesign-audit.md`) still bypass the shared `Table`/`DataTable` components entirely - a real gap, not just a styling one |
| 5 | Instruments, Ops Console | Ops' KPI tiles already re-theme automatically; its own sub-panels (risk thresholds, symbol master) still need the open-filter/table polish |
| 6 | Consent, Doubt Zone | Table/filter polish; Consent's free-text user-id lookup (flagged in the audit) still needs a name-search Combobox instead |
| 7 | Staff, Roles, Activity Log | Staff table's Clerk-ID-first column (flagged in the audit) still needs reordering to lead with email/name |
| 8 | Analytics, Legal, Settings | Settings' 9-editor single-scroll layout (flagged in the earlier UI/UX pass) still needs tabs or section navigation; Legal/Analytics mostly need table/filter polish only |

Also still deferred from step 1B, unchanged: the `window.confirm(...)` sites in 10 editors
(`worlds`, `mentors`, `questions`, `badges`, `coach-notes`, `competitions`, `contests`, `rewards`,
`instruments`, `home-popups`), and those same domains' raw-JSON "Advanced" panels.

## Spec section compliance

| Spec section | Status | Reason |
|---|---|---|
| §1 Project overview | Done | No functional/API/schema change; existing routes preserved |
| §2 Design philosophy | Done | Minimal, purple-accent, no glass/excessive gradients/mascots |
| §3 Colour system | Done | Full light/dark token set, §A above, with AA-safe text variants |
| §4A Sidebar | Done | 225px, logo+subtitle stacked, 5 groups, collapsible+tooltips |
| §4B Header | Done | 56px, accent+title, theme toggle, name/role/avatar - no bell (no feature to back it) |
| §4C Main content | Done | Compact padding, no outer bordered container |
| §5 Page header | Done | Borderless banner, castle artwork, breadcrumb separate |
| §6 Typography | Done | Inter, existing scale from step 1B |
| §7 Buttons | Done | From step 1B; states unchanged, now theme-reactive |
| §8 Inputs | Done | From step 1B; now theme-reactive |
| §9 Labels/forms | Done | Unchanged, already compliant |
| §10 Dropdowns | Partly done | Lessons' filters go borderless per the image; other pages' dropdowns keep the spec's bordered default (Part D) |
| §11 Links | Done | Unchanged, already compliant |
| §12 Cards/statistics | Done | New `KpiTile` icon-tile style, real counts on Lessons |
| §13 Tables | Partly done | Lessons fully redone (chip/thumbnail/badge/tooltip); other domains still plain (Part D) |
| §14 Status badges | Done | Theme-reactive via `.admin-shell`'s `--status-*` indirection |
| §15 Images/media | Partly done | Lessons' thumbnail fallback done; no domain has a real stored thumbnail to test the real-image branch |
| §16 Modals | Done | `ConfirmDialog`, themed, portal-container-corrected |
| §17 Tooltips | Done | New `Tooltip` primitive, used on Lessons' row actions |
| §18 Notifications/toasts | Done | Sonner, theme-synced; no bell added (no feature) |
| §19 Icons | Done | lucide-react throughout, unchanged |
| §20 Spacing | Done | From step 1B, 4px-based scale |
| §21 Responsive | Deferred | Explicitly out of scope this step (laptop only, 1280-1536px) |
| §22 Light/dark consistency | Done | Same layout/dimensions/typography in both themes, only color differs |
| §23 Next.js implementation | Done | App Router, existing structure, no new client-heavy patterns |
| §24 Accessibility | Done | Focus rings, ARIA labels, `scroll-padding-bottom` fix; "Focus Not Obscured" risk closed |
| §25 Performance | Done | No new unnecessary client components; theme read is a single context |
| §26 Final rules | Partly done | Global design system + Lessons done; "every module" still pending (Part D's batches) |

## Packages added

`next-themes` only, this step (the one pre-approved package). Step 1B's eight Radix
primitives + `cmdk` remain the only others added across this whole redesign.
