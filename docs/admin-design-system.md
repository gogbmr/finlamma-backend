# Admin design system (step 1)

Built with the `ui-ux-pro-max` skill for direction/reasoning; the founder's rules below, and
everything already in `CLAUDE.md`, override the skill's advice wherever they conflict. This
covers the foundation built in this step; it will grow as later phases redesign more pages.

## Direction

Professional admin tool for internal staff, not a consumer/game UI (that stays on the public
site and the mobile app). Purple accent (the existing brand violet), solid light surfaces,
strong contrast, comfortable for long work sessions. Designed for laptop widths 1280-1536px; no
mobile-specific layout work this step (the existing `lg:` sidebar-collapse/drawer behavior is
untouched and still works, just not redesigned).

## Glassmorphism removed

The admin dashboard's previous "liquid glass" look (blurred, translucent, gradient-through
panels) is gone. Every admin surface is now a solid card: `var(--card)` background, a plain
`var(--border)` border, a subtle shadow, no `backdrop-filter`.

**How it was done without touching ~130 individual page files**: every admin page already reached
the look through three shared exports in `src/components/admin/glass.tsx` -
`GLASS_PANEL`/`GLASS_PANEL_SUBTLE`/`GLASS_CHROME` (class names) and the `AdminGlassBackground`
wrapper component - which in turn point at three CSS classes in `src/app/globals.css`
(`.admin-glass-panel`/`.admin-glass-panel-subtle`/`.admin-glass-chrome`). Both files were edited
in place, keeping every exported name identical:
- The three CSS classes were redefined solid (no gradient, no `backdrop-filter`) - same names,
  same radius, new rule bodies. The old `@supports`/`prefers-reduced-transparency` blur-fallback
  code was removed as dead (nothing left to fall back from).
- `AdminGlassBackground` no longer paints a gradient + blurred color blobs behind page content;
  it's now a flat `bg-background` wrapper (still applies the Inter font to the admin subtree, via
  `ADMIN_GLASS_FONT_CLASS`, exactly as before).
- `GlassIconChip` (the small violet gradient icon tile used in page headers/KPI tiles) was kept
  as-is - a solid gradient fill, no transparency/blur, which reads as a brand accent, not
  glassmorphism.

The public website (`src/app/page.tsx`, the homepage/legal pages) was never touched - it never
imported anything from `src/components/admin/`, and its own marketing tokens/motion in
`globals.css` are a separate, untouched section of that file.

**The only blur left anywhere in admin** is the dimmed backdrop behind a `ConfirmDialog`/
`ConfirmChangesDialog` (Radix AlertDialog's overlay, `src/components/ui/alert-dialog.tsx`:
`bg-foreground/40 backdrop-blur-[1px]`) - exactly the rule asked for. The mobile nav drawer's
overlay (`src/components/admin/sheet.tsx`) had a 1px blur too; removed, since drawer scrims aren't
the one blur this redesign keeps.

## Components built or improved this step

All in `src/components/ui/` (generic primitives) or `src/components/admin/` (admin-specific),
following the existing shadcn-style conventions (`cn()`, Radix primitives, CVA for variants,
Tailwind v4 `data-[state=...]` selectors - no `tailwindcss-animate` plugin, this project doesn't
have it).

**New primitives** (`src/components/ui/`): `tabs.tsx`, `checkbox.tsx`, `switch.tsx`,
`radio-group.tsx`, `popover.tsx`, `tooltip.tsx`, `dropdown-menu.tsx`, `command.tsx` (cmdk wrapper),
`combobox.tsx` (`Combobox` - a searchable single-select built on Popover + Command; the
"picked by name, not pasted id" control used in Part C's question/mentor pickers. Generic, reused
by any future page that needs "pick one of many by name").

**Promoted from the Lessons editor into shared admin components** (same visual/behavioral
contract, just reusable now): `src/components/admin/section-card.tsx` (`SectionCard` - a form's
named, icon-labelled section group) and `src/components/admin/sticky-action-bar.tsx`
(`StickyActionBar` - the bottom bar that keeps Save/Cancel/Publish reachable without scrolling to
the end of a long form).

**New, domain-agnostic renderer**: `src/components/admin/question-render.tsx` (`QuestionAnswerView`
+ `QuestionCard`) - renders a question's payload/answer in plain language for all 7 question
formats (single_select, ordering, sort_buckets, fill_blank, match_pairs, spot_mistake,
number_guess), with the correct answer clearly marked. Built with no Lessons-specific import, so
the Questions domain's own View page can reuse it in a later phase instead of its current raw-JSON
panel.

**Already existed, left as-is (solid-compatible once the tokens changed)**: `PageHeader`
(breadcrumb + icon + title + action slot), `DataTable` + its URL-state sort/search/pagination
helpers, `KpiTile`/`KpiTileGrid`, `StatusBadge`, `EmptyState`, `PageSkeleton`/`AdminListSkeleton`,
`AdminPageError`, `Forbidden`, `AdminSidebar`/`MobileNavDrawer`.

**One fix applied to the shared `DataTable`** (`src/components/admin/data-table.tsx`): a
clickable row (`onRowClick`) is now keyboard-operable - `tabIndex=0`, `role="button"`,
`onKeyDown` (Enter/Space), and a visible focus ring. This was a mouse-only affordance before; the
fix applies to every page built on `DataTable`, not just Lessons (coach-notes, contests,
competitions, badges, instruments, rewards tables all pick it up automatically).

**Staff's own identity in the header** (`src/app/admin/(dashboard)/layout.tsx`) now shows the
signed-in staff member's email instead of their raw Clerk user id - the same "never show an
internal id to a non-developer" rule applied globally, since this header renders on every admin
page.

## Detail-page layout, form sections, loading/empty/error states

- **Detail-page layout**: `SectionCard` stacks (Basics → Text → Content, per the Lessons View/Edit
  pages) is the pattern - a `Card`-like block with an icon-labelled header, used for both a
  read-only detail view and an editable form section.
- **Form sections with sticky Save bar**: `SectionCard` for each group, `StickyActionBar` pinned to
  the bottom holding Save/Cancel/Publish/Unpublish/Preview and an "Unsaved changes" indicator.
- **Searchable select**: `Combobox` (`src/components/ui/combobox.tsx`) - type to filter, shows a
  secondary "description" line (e.g. a question's format and draft/published state), never the
  underlying id.
- **Loading/empty/error states**: unchanged components (`PageSkeleton`/`AdminListSkeleton`,
  `EmptyState`, `AdminPageError`), now rendering on the new solid surfaces automatically.

## ConfirmDialog - one dialog, delete and discard-changes alike

`src/components/admin/confirm-dialog.tsx`'s `ConfirmDialog` (already existed, unchanged API) is
now the only confirmation surface Lessons uses, for both cases the task asked about:

- **Delete** (`src/app/admin/(dashboard)/lessons/lesson-delete-button.tsx`, new): same
  `deleteLessonAction` the Lessons list page's own delete button already called, reachable from
  the lesson's own View page too.
- **Discard unsaved changes**: `useUnsavedChangesGuard` in `lesson-editor.tsx` was rewritten to
  intercept a same-page link click while the form is dirty and show `ConfirmDialog` instead of
  `window.confirm(...)` (the browser's own tab-close/reload prompt is untouched - there's no
  custom-dialog equivalent for that one, it's not a `window.confirm()` call this codebase
  controls).

**Remaining `window.confirm(...)` call sites for a later phase** (11 files, same "discard unsaved
changes" pattern, plus one "discard a draft rule" in Home Popups):
`worlds/world-editor.tsx`, `mentors/mentor-editor.tsx`, `questions/question-editor.tsx`,
`badges/badge-editor.tsx`, `coach-notes/coach-note-editor.tsx`,
`competitions/competitions-editor.tsx`, `contests/contests-editor.tsx`,
`rewards/reward-editor.tsx`, `instruments/instrument-editor.tsx`,
`home-popups/home-popup-editor.tsx`.

## Packages added

All eight pre-approved in the task, none substituted: `@radix-ui/react-tabs`,
`@radix-ui/react-checkbox`, `@radix-ui/react-switch`, `@radix-ui/react-radio-group`,
`@radix-ui/react-popover`, `@radix-ui/react-tooltip`, `@radix-ui/react-dropdown-menu`, `cmdk`.
No other dependency was added or upgraded.

## What's still raw/glass/inconsistent (known, deferred)

- The "Advanced: view stored JSON" panel pattern still exists on 8 other domains' editors/views
  (Worlds, Badges, Questions, Mentors, Coach Notes) - removed only from Lessons this step.
- `docs/admin-redesign-audit.md` has the full UUID/slug/JSON exposure list, including the Staff
  table's Clerk-ID-first column and the Consent page's free-text user-id lookup - neither touched
  this step (Lessons only).
