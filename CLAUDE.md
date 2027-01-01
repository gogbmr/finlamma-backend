# finlamma-backend

Backend for **Finlamma**, a gamified financial-literacy app with virtual-money paper trading.
One Next.js project serving: the mobile app's REST API (`/api/v1`), the staff admin
dashboard (`/admin`), and the public homepage (`/`).

Read before starting any feature:
- What we build: `docs/PRODUCT_SPEC.md`
- How the system fits together + key decisions: `docs/ARCHITECTURE.md`
- Build order and current progress: `docs/ROADMAP.md`
- Tables: `docs/DATA_MODEL.md`
- Every endpoint with request/response formats: `docs/API_ENDPOINTS.md` (generated — see below)
- UI designs, including the admin Ops console and News Desk: the prototype at
  `D:\nextjs_projects\finlamma final project\ui_file\Finlamma_UI` (read-only, outside this repo)

**This is one of three separate projects** (server, market relay, app). Never import code or
read files from the other two projects; they communicate only over HTTP, Socket.IO and Redis
as described in `docs/ARCHITECTURE.md`. Never modify the prototype folder.

The user is a startup founder building this by vibe coding. Explain decisions in plain,
simple English. When a request is ambiguous or conflicts with these docs, ask first.

## Stack (do not swap libraries without asking)
Next.js (App Router) + TypeScript strict · pnpm · Drizzle ORM (`drizzle-orm`, `drizzle-kit`, `postgres`)
on Supabase Postgres · Clerk (`@clerk/nextjs`, `@clerk/backend`, `svix` for webhooks) · Zod +
`@asteasolutions/zod-to-openapi` · Scalar API reference · `@aws-sdk/client-s3` (Supabase Storage)
· Inngest · Upstash Redis + ratelimit · `decimal.js` · `expo-server-sdk` · `@anthropic-ai/sdk`
· Resend + react-email · Tailwind + shadcn/ui + TanStack Table + Recharts + react-hook-form (admin)
· PostHog (`posthog-node`) · Sentry (`@sentry/nextjs`) · Vitest + Playwright.
External data: Twelve Data (market), Finnhub + India news source, AMFI NAVs. **Dev-only, internal
testing exception**: `MARKET_DATA_PROVIDER=dev-live` selects `YahooProvider`
(`src/server/market/providers/yahoo.ts`, plain `fetch`, no package) - real NSE prices with no
vendor key, for the founder + a few testers only. Never set this in a beta/launch environment;
remove it before then (`docs/ROADMAP.md`'s pre-launch checklist has the full removal list),
replaced by `MARKET_SERVICE_URL` (`docs/MARKET_SERVICE_CONTRACT.md`) once that service exists.

For current library APIs, use the **context7** MCP server; for Clerk code, the **clerk** MCP.
Do not rely on memory for fast-moving APIs (Next.js, Clerk, Drizzle, Inngest).

## Commands
```
pnpm dev            # Next.js dev server
pnpm inngest:dev    # Inngest dev server (npx inngest-cli@latest dev)
pnpm typecheck      # tsc --noEmit
pnpm lint           # eslint
pnpm test           # vitest run
pnpm test:e2e       # playwright (admin UI)
pnpm db:generate    # drizzle-kit generate  (creates a new SQL migration from schema)
pnpm db:migrate     # drizzle-kit migrate   (applies migrations — ask the user first)
pnpm db:studio      # drizzle-kit studio
pnpm contract       # regenerate openapi/openapi.json AND docs/API_ENDPOINTS.md
                    #   = tsx scripts/generate-openapi.ts && node scripts/openapi-to-markdown.mjs openapi/openapi.json docs/API_ENDPOINTS.md
```
Create these scripts in package.json during project setup if they don't exist.

**Fixed 2026-11-19**: local `pnpm dev` used to return a misleading Clerk "middleware might be
misplaced" error on every `/admin/*` route (root `middleware.ts`, Next 16.3.5+ / `@clerk/nextjs`
7.9.4+). Root cause confirmed: `next dev` in this Next 16 line only runs middleware reliably from
`src/middleware.ts`, not a root-level `middleware.ts`, even though root placement is otherwise
valid per Next's own docs and `next build`/`next start`/Vercel were unaffected either way. Fix:
`middleware.ts` now lives at `src/middleware.ts` (content unchanged, moved as a plain git rename).
Verified locally: signed-in staff session, saving, and hot reload all work under `pnpm dev`. See
`docs/STATUS.md`'s 2026-11-19 entry for the full history, including the patch-bump attempt that
did NOT fix it before this did.

A second, now-resolved issue was found while chasing the one above: a real, authenticated staff
session hung ~300s on every `/admin/(dashboard)/*` route **in production**, not just locally
(confirmed 2026-10-06 - the signed-out redirect every prior check had used never actually exercised
an authenticated session). Root cause: `src/db/client.ts`'s postgres.js pool (`max: 2`) wedging under
3+ concurrent queries against Supavisor's transaction-mode pooler - see rule 15 below and
`docs/ARCHITECTURE.md` D13/D72. Fixed in two layers (`max: 4` + `runWithConcurrencyLimit`, then the
real fix of replacing a 22-round-trip permission check with one query,
`getPermissionKeysForRole`) and confirmed working in production (`/admin/staff`, `/admin/worlds`,
`/admin/analytics` all load). Full account, including the two false leads ruled out along the way
and why the first fix attempt wasn't enough: `docs/STATUS.md`'s 2026-10-07 entry.

Separately: killing a `next dev` process can corrupt `.next/dev/types/*`, which then makes `pnpm
build` fail its own typecheck on generated (not real) code - fix is `rm -rf .next` before
rebuilding.

## Folder structure
```
src/
  app/
    (public)/            homepage, legal pages
    admin/               staff dashboard (Clerk-protected + permission-gated)
    api/v1/<resource>/   route handlers — thin: parse → authorize → call service → respond
    api/webhooks/        clerk, revenuecat
    api/inngest/         Inngest serve endpoint
    api/docs/            Scalar API reference (interactive)
    api/openapi.json/    serves openapi/openapi.json (the app downloads its contract here)
  server/
    <domain>/            business logic by domain - one folder per bounded area under
                         src/server/ (not an exhaustive or fixed list; check that directory for
                         the current one): users, onboarding, legal, worlds, lessons,
                         lesson-progress, quiz-attempts, questions, economy, leveling, streaks,
                         daily-goals, badges, rewards, certificates, report-card, trading, orders,
                         market, funds, fund-orders, arena, competitions, news, pulse-check,
                         notifications, doubt-zone, monetisation, analytics, staff, ops, mentors,
                         rank-titles, settings, session-time, portfolio, profile, relay, topics
      service.ts         domain logic (pure where possible)
      schemas.ts         Zod request/response schemas (registered in OpenAPI)
      repo.ts            Drizzle queries for this domain
      *.test.ts
  db/
    schema/              Drizzle table definitions, one file per domain
    client.ts
  test/
    db.ts                createTestDb() — in-process PGlite db, migrated fresh from drizzle/
    fixtures.ts          uniqueEmail(), uniqueClerkUserId() — generated, collision-proof test values
  lib/
    auth.ts              requireUser(), requireStaff(permission)
    activity-log.ts      logActivity()
    http.ts              ok(), fail(), withErrors(), pagination helpers
    errors.ts            AppError + error codes
    openapi.ts           registry
    redis.ts, s3.ts, inngest.ts, env.ts (Zod-validated env)
  inngest/functions/     background jobs
drizzle/                 generated migrations (never hand-edit existing files)
openapi/openapi.json     generated contract (committed) consumed by finlamma-app over HTTP
openapi/CHANGELOG.md     plain-English contract changes per version
docs/API_ENDPOINTS.md    generated endpoint reference: every route, auth, params, request + response examples
scripts/generate-openapi.ts      builds openapi.json from the registry (create in Phase 0)
scripts/openapi-to-markdown.mjs  renders API_ENDPOINTS.md (provided — don't rewrite)
```

## Non-negotiable rules
1. **Every endpoint**: Zod-validate input, authenticate (`requireUser` / `requireStaff(perm)`),
   register request/response schemas in OpenAPI, and call `logActivity()` for every mutation.
   Use the `new-endpoint` skill.
2. **Money**: V Money and prices are integers (`bigint` columns, `mode: "number"`); prices in paise.
   Never use floats for money. Balances are derived from `vmoney_ledger`, never stored as the
   source of truth. See the `money-ledger` skill.
3. **Trading**: never trust a price, balance or timestamp from the client. The execution price
   comes from Redis (written by the market relay). Honour market hours, holidays and halts.
   Every order endpoint requires an `Idempotency-Key` header. See the `trading-rules` skill.
   **Per-user override**: `user_trading_access` (trading-control-charts, owner-approved) lets
   staff set one learner's trading-access `mode` - `default` (normal world-progress gate),
   `force_enabled` or `force_disabled` (each requires a `reason`, audit-logged) - editable at
   `/admin/users/<id>` (`ops.edit`). `force_disabled` cancels that learner's OPEN orders and
   pauses their ACTIVE SIPs immediately (holdings untouched; re-enabling never auto-resumes a
   SIP). Every write path and the limit-matching/SIP-execution jobs, plus every read-path status
   field, derive from the one canonical `getTradingAccessStatus` (`src/server/worlds/service.ts`)
   - never XP, quiz attempts, lesson progress or any reward data. Internal/support use only;
   **review every `force_enabled` row before beta/launch** (see `docs/ROADMAP.md`'s pre-launch
   checklist) - the founder's own account is expected to stay `force_enabled` permanently.
4. **Auth**: Clerk verifies identity; authorization is ours. Staff permissions come from
   `roles/permissions/role_permissions`. Check permissions on the server, never only in the UI.
5. **Activity logs are append-only.** No update or delete paths, for anyone.
6. **Portability**: no Supabase-only features in core logic (no RLS-as-authorization, no Edge
   Functions, no supabase-js for data). Storage only through `src/lib/s3.ts`. Every table has
   Row Level Security **enabled with no policies** (`.enableRLS()` in the Drizzle schema) as
   defense in depth — our server connects as the table-owning `postgres` role, which bypasses
   RLS, so this has no effect on the app; it only blocks Supabase's Data API/anon key path,
   which is disabled in the dashboard and must never be re-enabled or used from this codebase.
7. **Time**: store UTC `timestamptz`; compute streak days and market hours in `Asia/Kolkata`.
8. **Schema changes**: edit `src/db/schema`, run `pnpm db:generate`, review the SQL, then ask
   the user before `pnpm db:migrate`. Use the `db-migration` skill. **Never push code that
   depends on a migration that hasn't actually been applied to the real database yet** — a
   migration sitting generated-but-unrun in `drizzle/` while dependent code ships is a real
   incident waiting to happen, not a theoretical one. `GET /api/v1/health`'s `migrations` field
   (compares the latest local migration in `drizzle/meta/_journal.json` against
   `drizzle.__drizzle_migrations`) exists to catch this after the fact — treat it as a safety
   net, not a substitute for running `pnpm db:migrate` before pushing.
   **Preview and production share one database.** Because of that, the rule above cuts both
   ways: a destructive migration (drop/rename a column or table, add `NOT NULL` without a
   default) must be applied only after the code that stops depending on the old shape has
   actually been deployed to **production** (`main`) — not merely committed on a feature
   branch. Applying it earlier breaks whatever `main` currently has deployed, since `main`'s
   code still queries/writes the old columns against the same database. Additive migrations
   (new nullable column, new table, new default) carry no such ordering constraint and may
   still go first, before merge. (Incident: dropping `mentors.world_range_start/end` while
   `main` was still `a1bced1` broke `GET /api/v1/mentors`, `GET /api/v1/mentors/{key}` and
   `/admin/mentors` in production, since `main`'s Drizzle schema still selected/inserted those
   columns.)
9. **Secrets**: never read `.env*` files or print secrets. New variables go into `.env.example`
   and `src/lib/env.ts`, and you tell the user what to add.
10. **Privacy (kid-safe)**: peer-visible identity is a staff-curated, auto-assigned handle
    (D73, `docs/ARCHITECTURE.md`), never a real name - `firstName`/`lastInitial` are private to
    their owner (`GET /me`, the parent-consent email, the learner's own certificate) and never
    appear in any schema another learner's request can return. No photos, no chat between
    users. Support full account deletion (our DB + Clerk).
11. **AI features** (news simplification, quiz drafts, Doubt Zone): use `@anthropic-ai/sdk`
    with model names from env (`ANTHROPIC_MODEL_FAST`, `ANTHROPIC_MODEL_SMART`). AI output is
    a draft until a staff member publishes it - **except the daily news pipeline (Phase 1,
    news-real-source)**, which auto-publishes every item that passes the AI drafting call's
    own suitability gate (`reject_news_item` - see `src/server/news/ai.ts`) and schema
    validation, including one with `adviceLikeWarnings` flagged (kept for admin visibility,
    never a publish gate). Staff can still pull a bad story via the existing hidden toggle
    after the fact. This carve-out exists ONLY for the daily news pipeline; every other AI
    feature (quiz drafts, Doubt Zone replies) keeps the original draft-until-published rule.
    Doubt Zone chat replies are streamed but must refuse personal investment advice.
12. **Tests must never touch the real Supabase database.** A test that needs real Postgres
    behavior (constraints, `ON CONFLICT`, RLS, ...) mocks `@/db/client` to return
    `createTestDb()` from `src/test/db.ts` — an in-process PGlite instance migrated fresh from
    `drizzle/` — never the real `DATABASE_URL`. `src/db/client.ts` throws immediately if
    evaluated with `NODE_ENV=test`, so an unmocked import fails loudly instead of silently
    reaching production. Use `uniqueEmail()`/`uniqueClerkUserId()` from `src/test/fixtures.ts`
    (or another generated value) for anything with a unique constraint — never a hardcoded
    email or id, which can collide across parallel test runs.
13. **Every email sent to a parent/guardian after their consent is recorded must include the
    current withdraw-consent link** — not just the one-time consent receipt. This covers any
    future parent-facing email (a weekly report-card email to a verified parent contact, a
    re-acceptance notice on a new legal-document version, etc.), not only what exists today.
    See `docs/ARCHITECTURE.md` decision D15 (DPDP requires withdrawal to stay as easy as giving
    consent) for the reasoning.
14. **Never write a test file without reading it first.** Use Edit (or append) on an existing
    `*.test.ts` file, never a whole-file Write — a Write silently overwrites whatever was already
    there instead of extending it. `pnpm test`'s `posttest` step (`scripts/check-test-count.mjs`,
    floor in `tests/min-count.json`) fails the run if the total test count drops below the
    committed floor, as a backstop — but it's a backstop, not a substitute for reading the file
    first; it only catches a *count* drop, not a rewrite that happens to keep the count the same
    or higher. (Incident: a Write call on `src/server/lesson-progress/repo.test.ts` during Phase
    3a Checkpoint 3 silently deleted three functions' test coverage; the suite still reported
    "passing" since nothing checked for a minimum count at the time — see `docs/STATUS.md`.)
15. **Never run 3 or more DB-querying calls concurrently via a bare `Promise.all`/
    `Promise.allSettled`** (nesting counts — a 1-query call alongside a `Promise.all` of 2 more is
    still 3). `src/db/client.ts`'s pool (`max: 4`, Supabase's transaction pooler) wedges a
    connection forever past that many concurrent queries, and it is never reclaimed — confirmed
    from the `postgres` library's own source, neither `idle_timeout` nor `max_lifetime` ever
    revisit a connection that's busy/stuck, only a genuinely idle one. This caused a real
    production incident, not a theoretical one (`docs/ARCHITECTURE.md` D13/D72 — a `/admin/worlds`
    page hanging ~300s, root-caused to this exact pattern on 2026-10-06). Use
    `runWithConcurrencyLimit` (`src/lib/concurrency-limit.ts`, pass `DB_CONCURRENCY_LIMIT`) instead
    — same call shape as `Promise.all`, just wrap each element in `() => ...`.
    `scripts/check-promise-all-db-concurrency.test.ts` fails `pnpm test` if a new call site
    reintroduces this (a heuristic, convention-based scan — not a type-checker — so it can both
    over- and under-flag; a real finding still needs the fix, a false one gets a
    `// promise-all-db-concurrency-ok: <reason>` comment, never a silent ignore).

## Admin UI redesign (branch `admin-ui-redesign`)
This branch redesigns the staff admin dashboard (`/admin`) UI/UX and, later, adds some admin
features. It must never change anything the mobile app depends on:
- No change to any `/api/v1` endpoint's route, request/response shape, validation or behaviour.
- The OpenAPI contract stays at v2.27.0 for this work — do not run `/publish-contract` or bump
  `info.version` for admin-only changes.
- `src/server/**` is shared with the app. You may add new admin-only functions/files, but never
  change what an existing shared function returns or does, since the app relies on today's
  behavior.
- No DB migration, permission change, or money/XP/ledger change without the founder's explicit
  approval first (this is already covered by the rules above, repeated here because it's easy to
  forget mid-redesign).
- Admin-only code (`src/app/admin/**`, admin-only components/styles, admin-only service
  functions) is fair game to restructure freely.

## API endpoint documentation (required)
`docs/API_ENDPOINTS.md` must always list **every** endpoint with method, path, summary, auth,
parameters, request body (field table + JSON example) and every response (JSON example).
It is generated, so keep it complete by keeping the OpenAPI registration complete:
- Every route is registered with a `summary`, `description`, `tags`, security, all parameters
  (including headers like `Idempotency-Key`), request schema and **all** response codes.
- Every schema field has `.describe()` text and a realistic `.openapi({ example })`.
- Run `pnpm contract` after any API change and commit `openapi/`, `docs/API_ENDPOINTS.md` together.
- Never edit `docs/API_ENDPOINTS.md` by hand (a hook blocks it).
Webhook endpoints (Clerk, RevenueCat) and the relay-only endpoints are registered too, with their
own security schemes, so the document covers the whole backend.

## API conventions (details in the `api-conventions` skill)
- Success: `{ "data": ... }`; list: `{ "data": [...], "nextCursor": "..." | null }`
- Error: `{ "error": { "code": "INSUFFICIENT_MARGIN", "message": "...", "details": {} } }`
  with proper HTTP status. Error codes are UPPER_SNAKE and listed in `src/lib/errors.ts`.
- Cursor pagination, ISO 8601 UTC dates, camelCase JSON, kebab-case URLs.
- Breaking API changes need a new route or version, never a silent change.

## How to work
- Start each roadmap phase with `/phase-kickoff`. Plan before coding on anything non-trivial.
- Small steps: one endpoint or feature at a time, with tests, then commit with a clear message.
- After finishing a feature: run `pnpm typecheck && pnpm lint && pnpm test`, then `pnpm contract`
  if the API changed, and tick the item in `docs/ROADMAP.md`.
- **Run `/publish-contract` before every phase merge to `main`, even if `pnpm contract` was
  already run ad hoc during the phase.** An ad-hoc `pnpm contract` run keeps `openapi.json`/
  `docs/API_ENDPOINTS.md` accurate for that one commit, but only `/publish-contract` bumps
  `info.version` and writes the `openapi/CHANGELOG.md` entry — skip it and the contract silently
  drifts out of sync with its own version history. (Incident: Phases 5 and 6 both shipped their
  endpoints via ad-hoc `pnpm contract` runs bundled into feature commits and never went through
  `/publish-contract` before merging — `info.version` sat stale at `1.0.0` and
  `openapi/CHANGELOG.md` had no record of either phase's endpoints ever existing, until a single
  catch-up publish had to cover two phases' worth of history at once.)
- Use the `code-reviewer` subagent before committing larger changes and `security-auditor`
  for anything touching auth, permissions, money or trading.
- If you make an architectural decision, append it to the decisions table in `docs/ARCHITECTURE.md`.

## Working rhythm
- Default to running 2-3 checkpoints in a row before stopping. Stop at natural boundaries (a
  domain finished end to end), not after every small unit.
- Always STOP and ask before:
  - anything touching real or virtual money rules (ledger, rewards, pricing, multipliers)
  - anything affecting minors (consent, DOB, parent contact, safety)
  - destructive DB changes or backfills
  - any security finding of Medium or above
  - adding a new external service or env var
  - any change to `main`
  - anything contradicting a recorded `docs/ARCHITECTURE.md` decision
- Otherwise don't stop for approval on routine work: build it, test it, push it, report it in
  the batch summary.
- Batch summaries: lead with anything that needs a decision, then what shipped, then what to
  manually test. Keep it short; skip detail that doesn't need action.
- Don't split a phase into sub-phases unless it involves money handling, minors, or security.
  Phases 5, 6, 8, 9 run as single phases.
- Never wait for approval on something verifiable directly (tests, read-only DB checks,
  contract regeneration) — just verify it and report the result.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
