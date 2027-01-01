# Admin redesign audit (read-only, step 1)

Date: 2027-01-01. Branch: `admin-ui-redesign`. Nothing in this document changes behaviour —
it's the fact-finding pass before Part B/C's code changes.

## 1. CRUD shape per admin menu

"Inline" = editor lives on the list page itself (dialog/expanding row). "Separate page" = its
own route. Delete column says whether a Delete control exists at all today.

| Menu | List | View page | Edit | Delete |
|---|---|---|---|---|
| Activity log | Yes (read-only feed) | — | — | — (append-only, rule 5) |
| Analytics | Yes (KPI dashboard, no rows) | — | — | — |
| Avatars | Yes | — (inline only) | Inline editor | Yes, inline |
| Badges | Yes | — (inline only) | Inline editor | Yes, inline |
| Coach notes | Yes | — (inline only) | Inline editor | Yes, inline |
| Competitions (legacy) | Yes | — (inline only) | Inline editor | Yes, inline |
| Consent | Yes (review queue) | — | Inline DOB-correction form | — (no delete; it's a review queue) |
| Contests (Trade Tab) | Yes | — (inline only) | Inline editor | Yes, inline |
| Doubt Zone | Yes (moderation queue) + inline settings editor | — | Inline | — (moderation actions, not delete) |
| Home popups | Yes | — (inline only) | Inline editor | Yes, inline |
| Instruments | Yes (+ holiday calendar) | — (inline only) | Inline editor | Yes, inline |
| Legal | Yes | — (inline only) | Inline editor | — (versioned, no delete) |
| **Lessons** | Yes | **Yes**, separate page `[id]` | Separate page `[id]/edit` (shared with New) | Yes, separate action — **draft-only today** |
| Mentors | Yes | Yes, separate page `[id]` | Separate page `[id]/edit` | Yes |
| News | Yes (pipeline table) | Yes, separate page `[id]` | Inline (publish/hide/edit in pipeline) | Yes (`news.delete`) |
| Ops console | N/A (console, not a catalog) | — | Inline (halts/risk thresholds) | — |
| Questions | Yes | Yes, separate page `[id]` | Separate page `[id]/edit` | Yes, draft-only |
| Rewards | Yes (+ recent claims list) | — (inline only) | Inline editor | Yes, inline |
| Roles | Yes (permission matrix) | — | Inline matrix editor | Yes |
| Settings | N/A (9 editors on one page) | — | Inline, per editor | — |
| Staff | Yes | — (inline only) | Inline (role assignment) | Yes, inline |
| Users | No list page (only reachable via Ops' ledger table) | Yes, `[id]` detail | Inline (trading-access override, avatar) | — (not a catalog row) |
| Worlds | Yes | Yes, separate page `[id]` | Separate page `[id]/edit` | Yes, blocks if it still has lessons |

Pulse Check and Arena/Leagues: see §4 below — they're not missing, they're nested inside other
menus.

## 2. Raw UUID / Clerk ID / slug / JSON / internal-code exposure (the friendly control that should replace each)

| Where | What's shown/typed | Friendly replacement |
|---|---|---|
| `src/app/admin/(dashboard)/lessons/lesson-editor.tsx:567-568` | "Question id" text input, `placeholder="uuid"`, inside a video pop-quiz cue | Searchable select showing the question's prompt text (by `topicId`/format), not its id |
| `src/app/admin/(dashboard)/lessons/lesson-editor.tsx:719,729` | "Question ids, in order" — add/remove list of raw uuid text inputs, for quiz/boss_quiz/role_play content | Same searchable-select picker, reorderable list of question prompts |
| `src/app/admin/(dashboard)/lessons/lesson-editor.tsx:1171-1182` (`StoredJsonPanel`) | Collapsed "Advanced: view stored JSON" panel — the lesson's raw `content` JSON | Remove entirely from the admin-facing page (the redesign's View page replaces it with a rendered per-kind summary; there is no other consumer of this panel) |
| `src/app/admin/(dashboard)/lessons/lesson-view.tsx:87-95` | `<pre>{JSON.stringify(lesson.content, null, 2)}</pre>` — the whole View page's "content" section today | Replace with per-kind rendering: video player, story pages, rendered quiz Q&A, doubt-zone script — this is Part C #2's main job |
| `src/app/admin/(dashboard)/staff/staff-table.tsx:124,239,251` | Staff table's **first/primary sortable column is the raw Clerk user ID**; search box literally says "Search Clerk ID or role…" | Lead with the staff member's email (already column 2) and name if available; keep Clerk ID as a secondary/detail-only field, never the primary scan column (also flagged in the earlier UI/UX pass, finding #10) |
| `src/app/admin/(dashboard)/consent/dob-correction-form.tsx:54` | A free-text "uuid" input for the learner's user id, to look up and correct a DOB | Should be a name/email search-select (same searchable-select component), not a pasted id — lower priority than Lessons but in scope for a later phase, since Consent touches minors' data (rule: stop before any consent/DOB change without approval — flagging only, not fixing today) |
| `src/app/admin/(dashboard)/lessons/lesson-editor.tsx:526` | Video scene "Kind" field: "free text, e.g. trade" | Lower priority — it's an open, admin-extensible tag (not a DB enum), so a free-text field is arguably correct; a suggestion-backed combobox would still be friendlier but isn't a UUID/slug/JSON problem |
| 9 other files with `JSON.stringify` (`worlds/world-view.tsx`, `worlds/world-editor.tsx`, `badges/badge-editor.tsx`, `questions/question-editor.tsx`, `questions/question-view.tsx`, `mentors/mentor-editor.tsx`, `coach-notes/coach-note-editor.tsx`, `lessons/lesson-preview.tsx`) | Same "Advanced: view stored JSON" escape hatch, or a raw JSON preview, reused across domains | Out of scope for this step (Lessons only) — listed here so the same fix is known to be needed later for Worlds, Badges, Questions, Mentors, Coach Notes |

No raw technical error strings (stack traces, Postgres codes) were found rendered directly to
the admin UI — `AppError` messages are already written in plain English by the service layer
everywhere checked. The one gap that reaches a *raw* error is the lesson-delete path in §3 below
— that's a real bug, not just unfriendly phrasing.

## 3. Delete semantics, every domain with a Delete control

No soft-delete or "archived" status exists **anywhere in the schema except News** (a daily cron
job auto-flips yesterday's published stories to `archived` — `src/db/schema/news.ts:56`, not a
manual admin action, and not present on lessons/questions/worlds/mentors/avatars/badges/etc. at
all). Every other domain's delete is a real SQL `DELETE`. Concretely:

- **Lessons** (`src/server/lessons/repo.ts:174-180`, `service.ts:701-724`): hard delete, but only
  when `status = 'draft'`. A published lesson must be unpublished first (back to `draft`) before
  it can be deleted. **Bug found**: `lessons.worldId` uses `onDelete: "restrict"` against worlds,
  and `lesson_progress.lessonId` also uses `onDelete: "restrict"` against lessons
  (`src/db/schema/lesson_progress.ts:28`) — but `deleteLessonRow`'s guard only checks
  `status = 'draft'`, not "no progress exists." A lesson that was published (so it may have real
  `lesson_progress`/`quiz_attempts` rows), then **unpublished** (status reset to `draft`,
  `repo.ts:157-164`), is now eligible to hit the draft-only delete query even though learners have
  real history on it. The delete would then fail as a raw Postgres foreign-key-violation error
  bubbling out of `deleteLessonRow`, not a friendly `AppError` — `service.ts:701-724`'s comment
  ("a lesson that was never published can never have real lesson_progress... rows") is true for a
  lesson that's *never* been published, but not for one that was published and later unpublished.
  This is exactly the gap Part C #4 asks to close, admin-path only (`deleteLesson` in
  `src/server/lessons/service.ts`) — no schema or mobile-API change needed, since
  `deleteLesson`/`deleteLessonRow` are staff-only and never called from `/api/v1`.
- **Questions** (`src/server/questions/repo.ts:175-180`): same shape — draft-only hard delete. A
  published question can't be deleted until unpublished; `listPublishedLessonsReferencingQuestion`
  (`src/server/lessons/service.ts:507-510`) already blocks *unpublishing* a question a published
  lesson still references, so by the time a question reaches delete it has no live lesson pointing
  at it. No `question_answers`/attempt-history FK risk was found analogous to lessons' — worth a
  second look before touching Questions in a later phase, but out of scope today.
- **Worlds** (`src/server/worlds/service.ts:740-770`, `repo.ts:242-`): hard delete, blocked with a
  plain-English `CONFLICT` if the world still has any lessons ("Cannot delete: this world still has
  N lesson(s) - delete or move them first"). This is the exact pattern Part C #4 asks Lessons to
  adopt one level deeper (progress rows instead of child lessons). Cascades: re-numbers every
  later world's `order` in the same transaction.
- **Mentors** (`src/server/mentors/repo.ts:95-101`): hard delete, draft-only (same guard shape as
  lessons/questions).
- **Avatars** (`src/server/avatars/repo.ts:146-`): hard delete, unconditional — re-numbers
  `sortOrder` for later rows in the same transaction. No learner-facing history to worry about
  (an avatar a learner equipped keeps its id; nothing here was checked for an equip-time FK, out
  of scope today).
- **Home popup rules** (`src/server/home-popups/repo.ts:72-78`): hard delete, draft-only.
- **Market holidays, rank titles, peer handles, about-me chips, roles**: unconditional hard
  delete, no status guard — these are small admin-authored catalogs with no learner-progress
  table pointing at them the same way lesson_progress points at lessons.
- **Staff, Badges, Rewards, Competitions/Contests, Instruments, Coach notes**: not inspected at
  the same depth this pass (out of scope — Lessons only) — flagged for the same "does delete check
  for dependent learner data" question in whichever phase redesigns them.

**Net for Part C**: learner progress (`lesson_progress`) is affected by lesson delete today only
in the sense that the DB already refuses to orphan it (FK restrict) — the fix is to turn that
from a raw database error into a clear, named block ("3 learners have started this lesson — you
can't delete it. Unpublish it to hide it from new learners instead.") before it ever reaches the
DB. XP/V Money are never affected by a lesson delete — `xp_events`/`vmoney_ledger` rows are
immutable history keyed by `sourceId`, not cleaned up or re-targeted by any delete path, and this
audit makes no change to that.

## 4. Pulse Check and Leagues — where they're actually managed

Not separate top-level menus; both are nested inside existing sections:

- **Pulse Check**: its daily content (the 10-question "edition") is **auto-built**, not
  hand-authored — `src/server/pulse-check/edition-fill.ts`'s `selectEditionQuestionIds` picks from
  already-published news-derived questions each day. The only admin surface is **scoring
  settings** (pass marks, streak rules), edited via `PulseCheckScoringEditor`
  (`src/app/admin/(dashboard)/news/pulse-check-scoring-editor.tsx`), embedded inside the **News
  Desk** page (`src/app/admin/(dashboard)/news/page.tsx:27,32` imports it).
- **Leagues/Arena**: league parameters (promotion/relegation thresholds, etc.) are edited via
  `ArenaLeagueSettingsEditor` (`src/app/admin/(dashboard)/settings/arena-league-settings-editor.tsx`),
  embedded inside the **Settings** page (`settings/page.tsx:5,22,81,88-90` imports
  `getArenaLeagueSettingsForAdmin`/`ArenaLeagueSettingsEditor`). Arena *competitions* themselves
  (the things learners actually enter) are the existing Competitions/Contests menus — both back
  the same `competitions` table, distinguished by `model` (`legacy` vs `trade_tab`), per the
  in-code comment already flagged in the earlier UI/UX pass.

Neither is missing functionality — they're just sub-sections of News Desk and Settings rather
than their own sidebar items. Worth a product decision later (does the redesign want them
promoted to their own menu?) but that's a scope/IA question for Part B/C's owner, not a bug.

## 5. Skill folder check

`.claude/skills/` contains exactly: `admin-page`, `api-conventions`, `db-migration`,
`money-ledger`, `new-endpoint`, `phase-audit`, `phase-kickoff`, `publish-contract`,
`trading-rules` (all pre-existing, checked into the repo before this branch), plus
**`ui-ux-pro-max`** — the one folder added on this branch. Confirmed: no plugin, no npm CLI, and
none of `ui-ux-pro-max-skill`'s other skills (design, design-system, brand, banner-design, slides,
ui-styling) were added. `package.json` has no new dependency from that step.
