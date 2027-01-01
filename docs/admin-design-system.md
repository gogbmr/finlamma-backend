# Admin design system (step 1B)

Researched with the `ui-ux-pro-max` skill (commands and results below); the founder's rules,
CLAUDE.md, and the existing Finlamma brand override the skill's advice wherever they conflict -
most visibly on color and typography, both rejected below in favor of the existing brand tokens.

## Skill commands run and what they said

All run from `.claude/skills/ui-ux-pro-max` with `python scripts/search.py ...`.

### 1. Design system search

```
python scripts/search.py "education fintech admin dashboard internal tool" --design-system --variance 3 --density 8 -p "Finlamma Admin"
```

- **Pattern - accepted**: *App Shell (Sidebar + Filterable Data Table + Detail Panel)*: sidebar/top
  nav, filter & search bar, KPI/status strip, primary data table, detail panel. This is exactly the
  shape the admin already has (sidebar, `DataTable` with search/sort/pagination, a View/detail
  page per entity) - confirms the structure, didn't require inventing a new one.
- **Style - accepted**: *Minimalism & Swiss Style* - "clean, simple, spacious, functional, white
  space, high contrast, geometric, sans-serif, grid-based, essential... enterprise apps,
  dashboards... professional tools." This is the direction behind every spacing/hierarchy change
  in Part C below.
- **Colors - rejected**: the skill returned a dark theme (`background #0F172A`, `primary #1E293B`,
  accent `#22C55E` green). The founder's brief is a **light**, **purple**-accented admin, using
  Finlamma's own existing brand tokens - the skill has no notion of this brand, so its palette was
  never going to match and isn't used anywhere. See "Final colors" below for what's actually used.
- **Typography - rejected**: *Fira Code / Fira Sans* ("dashboard, data, analytics, code,
  technical"). Admin already uses Inter (`src/components/admin/glass.tsx`'s
  `ADMIN_GLASS_FONT_CLASS`), which covers the same "clean dashboard" mood without a code-editor
  connotation or pulling in a second Google Font. Kept Inter, did not switch.
- **Pre-delivery checklist - accepted and checked against**: contrast 4.5:1 (see below), visible
  focus states (already true - every interactive primitive uses `focus-visible:ring-2`), no emoji
  icons (already true - lucide-react throughout).

### 2. Domain searches

```
python scripts/search.py "data table sortable filterable pagination" --domain ux -n 4
python scripts/search.py "form sections validation sticky save" --domain ux -n 4
python scripts/search.py "sidebar navigation grouped active item" --domain ux -n 4
python scripts/search.py "focus visible contrast keyboard" --domain ux -n 4
```

- **Tables**: "overflow-x-auto wrapper" for responsive overflow - already true (`Table`'s own
  wrapper div in `src/components/ui/table.tsx`). "Bulk actions / multi-select" - noted, not
  applied; Lessons doesn't need bulk delete/publish this step, out of scope.
- **Forms**: "preserve input after a failed submit, never `form.reset()`" - already true (the
  Lessons editor's server-error path calls `setError` per field, never resets on failure).
  "Loading then success/error feedback" - already true (`useTransition` + `toast`). "Labels, not
  placeholder-only" - already true (every field uses `<Label>`).
- **Navigation**: "highlight the active item" - already true (`bg-primary text-primary-foreground`
  on the active sidebar link - see "Final colors" for its contrast number).
- **Accessibility**: "focus ring on every interactive control, including inside a dialog" -
  already true. *"Focus Not Obscured"* (WCAG 2.2) flagged a real risk worth naming: a sticky
  bottom bar (`StickyActionBar`) can cover a focused field lower on the page. Noted as a known,
  deferred gap (see "Deferred" below) rather than fixed this step - fixing it properly needs
  `scroll-padding-bottom` wired to the bar's actual height, which touches more than Lessons alone.

### 3. Stack searches

```
python scripts/search.py "app shell dashboard layout" --stack nextjs -n 3
python scripts/search.py "data table form dialog" --stack shadcn -n 3
```

Both came back confirming existing convention, not changing anything: App Router + file-based
routing (already the whole app), and shadcn's `Table` + TanStack `useReactTable` `DataTable`
pattern (already `src/components/admin/data-table.tsx`).

## Final colors (existing Finlamma tokens, unchanged values, now with contrast numbers)

No new colors were introduced. Every pair below is WCAG-contrast-checked (sRGB relative
luminance, the same formula WCAG 2.x contrast uses) - all pass the 4.5:1 minimum for normal text;
the ones used only for large text/icons (already ≥3:1) are noted.

| Token | Hex | Used for | Contrast | Passes 4.5:1? |
|---|---|---|---|---|
| `--foreground` on `--background` | `#1e1b2e` on `#f7f6fb` | Body text | 15.61:1 | Yes |
| `--muted-foreground` on `--background` | `#6b6478` on `#f7f6fb` | Secondary text, page page | 5.25:1 | Yes |
| `--muted-foreground` on `--card` | `#6b6478` on `#ffffff` | Secondary text on white cards | 5.65:1 | Yes |
| `--primary-foreground` on `--primary` | `#ffffff` on `#7c3aed` | Purple button/active-nav text | 5.70:1 | Yes |
| `--secondary-foreground` on `--secondary` | `#4822bb` on `#ede9fe` | Secondary badges/chips | 7.96:1 | Yes |
| `--destructive` on `--card` | `#dc2626` on `#ffffff` | Destructive button text, error text | 4.83:1 | Yes |
| `--status-published-fg` on `--status-published-bg` | `#166534` on `#dcfce7` | "Published" badge | 6.49:1 | Yes |
| `--status-draft-fg` on `--status-draft-bg` | `#92400e` on `#fef3c7` | "Draft" badge | 6.37:1 | Yes |

The one used-for-brand-identity-only pair (`--brand-violet-900 #4822bb` wordmark text on
`--card #ffffff`) is large/bold display text, not body copy - it's 7.10:1 regardless, comfortably
past even the stricter AAA 7:1 body-text threshold.

## Direction

Professional admin tool for internal staff, not a consumer/game UI (that stays on the public
site and the mobile app). Purple accent (the tokens above), solid light surfaces, strong
contrast, comfortable for long work sessions. Laptop widths 1280-1536px; no mobile-specific
layout work (the existing `lg:` sidebar-collapse/drawer behavior is untouched).

## Visible redesign - shared parts, before vs after

Color alone was step 1's mistake (glassmorphism removed, but layout/spacing/hierarchy left
unchanged - which is why the UI "looked almost unchanged" even after that step; see the
Turbopack-errors report for the other, bigger reason). Step 1B changes layout, spacing, type
scale and density on every shared piece, so every admin page visibly changes:

| Part | Before | After |
|---|---|---|
| Sidebar (`layout.tsx`, `admin-nav.tsx`) | `w-60`, `py-6/px-4`, groups `gap-1`, links `py-2` `rounded-md` | `w-64`, groups `gap-4` (clearer separation), links `py-2.5` `rounded-lg`, active item gets a `shadow-sm` on top of the purple fill |
| Top header | `py-3`, brand wordmark only, staff email `text-xs` | Fixed `h-16`, **current section name shown as the page title** (`HeaderTitle`, new - see below), staff email bumped to `text-sm` |
| Page header (`page-header.tsx`) | Title `text-xl`, icon chip `h-10 w-10`, no space between title/description | Title `text-2xl font-semibold tracking-tight`, icon chip `h-11 w-11`, one main action button is full-size purple (not `size="sm"`) |
| Section cards (`section-card.tsx`) | `p-5`, `space-y-3` | `p-6`, `space-y-4` |
| Sticky Save bar (`sticky-action-bar.tsx`) | `p-4`, `gap-2` | `px-5 py-4`, `gap-2.5` |
| Table rows/header (`table.tsx`) | Header `h-10`, cells `p-3`, no header background | Header `h-11` with a `bg-muted/50` tint so it visually separates from rows, cells `px-4 py-3.5` (more comfortable row height) |
| Buttons (`button.tsx`) | `h-9`, `rounded-md`, flat | `h-10`, `rounded-lg`, `shadow-sm` on filled variants |
| Inputs/Select/Textarea | `h-9`, `rounded-md` | `h-10`, `rounded-lg` (matches buttons) |
| Popover/Dropdown/Command panels | `rounded-md` | `rounded-lg` (matches Card) |
| Badges | `px-2 py-0.5` | `px-2.5 py-1` (readable against the taller rows above) |
| Page/section vertical rhythm (Lessons pages) | `space-y-3` throughout | `space-y-6` between major blocks |

**New**: `src/components/admin/header-title.tsx` (`HeaderTitle`) - a small Client Component (a
Server Component layout can't read the current pathname on its own) that shows the active nav
section's name in the top header, derived from the exact same config the sidebar's own
active-item highlight uses (`getActiveNavLabel`, newly exported from `admin-nav.tsx`) - so the
header and sidebar can never name the current section differently.

## Glassmorphism removed (unchanged from step 1, still true)

Every admin surface is a solid card: `var(--card)` background, a plain `var(--border)` border, a
subtle shadow, no `backdrop-filter`. Done by redefining `src/app/globals.css`'s
`.admin-glass-panel`/`-subtle`/`-chrome` classes and `src/components/admin/glass.tsx`'s
`AdminGlassBackground`, keeping every exported name identical so no per-page edit was needed. The
public website was never touched (it never imports from `src/components/admin/`). The only blur
anywhere in admin is `ConfirmDialog`'s dimmed backdrop (Radix AlertDialog's overlay) - the mobile
nav drawer's overlay blur was removed to make that true.

## Components

**New primitives** (`src/components/ui/`): `tabs.tsx`, `checkbox.tsx`, `switch.tsx`,
`radio-group.tsx`, `popover.tsx`, `tooltip.tsx`, `dropdown-menu.tsx`, `command.tsx` (cmdk),
`combobox.tsx` (`Combobox` - searchable single-select, the "pick by name, not a pasted id"
control).

**Promoted from the Lessons editor, shared now**: `section-card.tsx` (`SectionCard`),
`sticky-action-bar.tsx` (`StickyActionBar`).

**New, domain-agnostic renderer**: `question-render.tsx` (`QuestionAnswerView`/`QuestionCard`) -
plain-language rendering for all 7 question formats, correct answer clearly marked. No
Lessons-specific import, so Questions' own View page can reuse it later instead of its current
raw-JSON panel.

**Fixed**: `DataTable`'s clickable rows are keyboard-operable (`tabIndex`, `role="button"`,
`onKeyDown`, focus ring) - applies to every table built on it, not just Lessons. The admin header
shows a staff member's email, never their raw Clerk id.

## ConfirmDialog - one dialog, delete and discard-changes alike

Lessons uses `ConfirmDialog` for both Delete (`lesson-delete-button.tsx`, reachable from the list
and the View page) and discard-unsaved-changes (`useUnsavedChangesGuard` in `lesson-editor.tsx`,
replacing `window.confirm(...)` for a same-page link click - the browser's own tab-close/reload
prompt is untouched, there's no custom-dialog equivalent for that one).

**Remaining `window.confirm(...)` sites, deferred**: `worlds/world-editor.tsx`,
`mentors/mentor-editor.tsx`, `questions/question-editor.tsx`, `badges/badge-editor.tsx`,
`coach-notes/coach-note-editor.tsx`, `competitions/competitions-editor.tsx`,
`contests/contests-editor.tsx`, `rewards/reward-editor.tsx`, `instruments/instrument-editor.tsx`,
`home-popups/home-popup-editor.tsx`.

## Packages added

All eight pre-approved, none substituted, nothing else added: `@radix-ui/react-tabs`,
`@radix-ui/react-checkbox`, `@radix-ui/react-switch`, `@radix-ui/react-radio-group`,
`@radix-ui/react-popover`, `@radix-ui/react-tooltip`, `@radix-ui/react-dropdown-menu`, `cmdk`.

## Deferred (known, not done this step)

- The "Focus Not Obscured" risk from the accessibility search (a sticky bar covering a focused
  field) - not fixed; needs `scroll-padding-bottom` sized to the bar's real height, which is
  bigger than a Lessons-only change.
- The raw-JSON "Advanced" panel pattern on 8 other domains' editors/views (Worlds, Badges,
  Questions, Mentors, Coach Notes) - removed only from Lessons (both its Edit form's old panel and
  its Preview modal, which also dumped raw JSON and is now rendered per-kind instead).
- The 10 `window.confirm(...)` sites above.
- Staff table's Clerk-ID-first column, Consent's free-text user-id lookup - see
  `docs/admin-redesign-audit.md`.
- No mobile-layout work, per the founder's instruction.
