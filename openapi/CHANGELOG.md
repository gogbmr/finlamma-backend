# API Changelog

Plain-English record of what changed in `openapi/openapi.json`, published via `/publish-contract`.

## 2026-12-31 — v2.27.0

Combined home popup: raised the cap on how many waiting wins can be detailed in one combined
popup from 4 to 30, and fixed a bug along the way. Minor bump: no endpoint added, changed or
removed, no field type changed - only `HomePopup.items`'s description text and real behavior.
Branch `fix/home-popup-all-items`.

**`GET /api/v1/me/home-popup`'s `HomePopup.items`** is now capped at 30 items instead of 4 (same
shape, same fields - just more of them when that many are waiting). The real fix: previously, if
MORE than the cap was waiting, the combined popup's own `title`'s `{{count}}` and the `id` passed
to `POST /me/home-popup/event` still covered EVERY waiting item, not just the ones shown in
`items` - so an item never detailed to the app could still be marked `shown`. Now `count` and the
`id` both cover exactly the items actually sent (capped at 30), never the true total past that -
whatever didn't fit stays waiting and appears in a later popup once the sent ones are shown/
closed. Below the cap, nothing changes: `count` still equals the true total, same as before.

## 2026-12-29 — v2.26.0

Combined home popup fix: when several milestones are waiting at once, the combined popup now
carries each one's own correctly-filled content instead of joining raw, unfilled text. Minor
bump: no endpoint added, changed or removed - one new field on an existing response, one new
schema. Branch `home-popup-combined`.

**`GET /api/v1/me/home-popup`'s `HomePopup` schema gains one new field**: `items` (nullable
array of `{title, text, params, pictureUrl}`, each in the same shape as the top-level fields).
Set only for a combined popup, in priority order - each item's own `{{count}}`/`{{amount}}`/
`{{badgeName}}` placeholders resolve against *that item's* `params`, never the combined popup's
own `params` (which only ever holds the total count, e.g. `{"count": 3}`). `null` for a single
milestone or a news popup - unchanged from before. At most 4 items are included even when more
are waiting; the combined popup's own `title`'s `{{count}}` and the id passed to `POST /me/
home-popup/event` still cover every waiting item, not just the 4 shown. The combined popup's own
`title`/`text`/`buttonLabel` are now fixed, generic, placeholder-free copy (previously `text` was
a join of each item's own text, which could contain an unfilled placeholder).

## 2026-12-29 — v2.25.0

Home popups: milestone celebrations (streaks, lessons, worlds, quizzes, Pulse Checks, V Money/XP
totals, badges, contests, trades, SIPs, booked profit) plus a once-per-day top-news popup. Minor
bump: 2 new endpoints, no existing endpoint changed or removed. Branch `home-popups`.

**`GET /api/v1/me/home-popup`** (new) - the next popup to show, or `null`. Returns an opaque
`id` (pass it back unchanged), `kind` (`milestone`/`news`), `position` (`top`/`bottom`),
`title`/`text`/`buttonLabel` in `{en, hi, hx}`, a `pictureUrl`, `buttonDestination` (a fixed app
screen) and typed `params` (`count`, or `amount` as `{value, unit}` so the app draws its own
currency symbol, or a badge's name/picture) for the `{{count}}`/`{{amount}}` placeholders a
popup's own text may use. Several milestones waiting at once come back as one combined popup.
Never marks anything as shown itself.

**`POST /api/v1/me/home-popup/event`** (new) - records a `shown`/`tapped`/`closed` event for the
`id` from the GET above. Safe to call twice (the first call wins); any id that isn't the caller's
own popup is rejected as `NOT_FOUND`.

**`PATCH /api/v1/me`'s `preferences` schema gains one new required field**: `homePopupsEnabled`
(boolean, default `true`) - off stops every home popup, milestone and news alike, for that
learner. An existing stored preferences row with no such key is read as `true` (missing = opted
in), never as an implicit opt-out.

## 2026-12-26 — v2.24.0

Admin-uploaded contest card image for Arena contests (contest-images). Minor bump: no new
endpoints, 1 new nullable field added to 2 existing schemas (one of which another extends), no
field removed or made more restrictive. Branch `contest-images`.

**`GET /arena/competitions`, `GET /arena/competitions/{id}` and `GET /me/arena/contests` gain
one new field**: `imageUrl` (nullable string - signed URL to this contest's card image, or
`null` until staff upload one). Staff manage it from the contest admin editor (upload, replace,
remove) - PNG, JPG or WebP, still images only (never SVG, GIF, or an animated WebP/APNG), up to
2MB. The URL only changes when staff replace the image (a fresh S3 key), so the app can cache it
by URL string. A new contest can't be published without one; an existing published contest with
no image is unaffected.

## 2026-12-25 — v2.23.0

Admin-managed lesson path background per world (world-backgrounds). Minor bump: no new
endpoints, 1 new nullable field on `World`, no field removed or made more restrictive. Branch
`world-backgrounds`.

**`GET /api/v1/worlds`'s `World` schema gains one new field**: `backgroundImageUrl` (nullable
string - signed URL to the full-bleed background shown behind this world's lesson path screen,
or `null` until staff upload one). Staff manage it from the world editor (upload, replace,
remove) - PNG, JPEG, WebP (still or animated) or GIF, up to 4MB, never SVG. The URL only changes
when staff replace the image (a fresh S3 key), so the app can cache it by URL string; the app
should fall back to its own default background when this is `null` or fails to load.

## 2026-12-21 — v2.22.0

Admin-configurable badge conditions (badge-conditions, founder-approved). Minor bump: no new
endpoints, 3 new fields on `Badge` plus a new `BadgeConditionProgress` schema, no field removed
or made more restrictive. Branch `badge-conditions`.

**`GET /api/v1/me/badges`'s `Badge` schema gains three new fields**: `conditions` (array of
`{ metric, window, windowDays, value, current }` - this learner's own progress toward each of
the badge's conditions; empty for an externally-awarded badge), `seriesKey` (nullable string -
groups badges into a tier series, e.g. Bronze/Silver/Gold), and `tierOrder` (nullable integer -
sort order within `seriesKey`). `target`/`progress` are unchanged in meaning for every existing
single-condition badge; for a new multi-condition badge they report whichever condition is
currently furthest from done, so `progress >= target` still always matches `unlocked`. Badges
can now be configured entirely from the admin console (metric + time window + threshold, ALL
conditions must pass) instead of needing a code change per badge type.

## 2026-12-21 — v2.21.0

Predefined avatars - picker, catalog, and admin management (avatars, founder-approved). Minor
bump: 2 new endpoints, 1 new field added to 8 existing response schemas, no endpoint removed,
no field made more restrictive. Branch `avatars`.

**New: `GET /api/v1/avatars`** - the staff-managed catalog of predefined avatars a learner can
pick from, active ones only, ordered by staff-set display order. There are no user-uploaded
photos (kid-safe privacy rule) - `isDefault` marks whichever avatar is shown to anyone who
hasn't picked one yet.

**New: `PATCH /api/v1/me/avatar`** - picks one of the active predefined avatars from `GET
/avatars`. Idempotent (setting the avatar you already have returns 200 unchanged) and
rate-limited. `404 NOT_FOUND` if the avatar doesn't exist or isn't active.

**New field `avatarUrl`** (nullable string - signed URL, or `null` only when no avatar exists
in the catalog at all yet, in which case the app shows initials) added to: `GET /me`, `GET
/me/profile/overview`, `GET /arena/leaderboard`, `GET /arena/worlds/{worldId}/leaderboard`,
`GET /arena/activity`, `GET /users/{userId}/public-profile`, `GET
/arena/competitions/current/leaderboard`, and `GET /arena/competitions/{id}/leaderboard`.
Everywhere else it resolves to the learner's chosen avatar, falling back to the catalog's
current default.

## 2026-12-15 — v2.20.0

Learner profile's joined-contests list (profile-contests, owner-approved). Minor bump: 1 new
endpoint, no fields changed on any existing endpoint, no endpoint removed. Branch
`profile-contests`.

**New: `GET /api/v1/me/arena/contests`** - every Trade-tab contest (`GET /arena/competitions`)
the caller has joined, newest-joined first, cursor-paginated (max 20/page). Legacy sandbox
competitions are never included. Per row: contest id/name, instrument (symbol, name, logoUrl),
criterion, window start/end, status (`active`/`upcoming`/`ended`), participants count, the
caller's own rank (live for an active contest, the final settled rank for an ended one - null
until that entry qualifies), `qualified`, the caller's own metric value (same units as the
contest's leaderboard), and, once the contest is settled, the caller's own prize (VM, XP,
badge) if any - `null` before settlement, and `null` after settlement if no prize band was
reached. Reuses the exact same ranking path `GET /arena/competitions/{id}/me` already uses (60s
live cache for an active contest, the permanent settlement snapshot for an ended one) - no new
ranking or money logic.

## 2026-12-15 — v2.19.0

Full NSE equity catalog import + search, plus a hot-symbol fix to how prices get priced for
cold symbols (stock-catalog, founder-approved). Minor bump: 1 new endpoint, 1 new response
field, and 3 existing fields widened to nullable - no endpoint removed, no field made more
restrictive. Branch `stock-catalog`.

**New: `GET /api/v1/trade/instruments/search`** - searches the full ~2444-symbol imported NSE
catalog by symbol or company name (min 2 characters), case-insensitive, ranked so a
symbol-prefix match sorts ahead of a name-only match, then alphabetically. Cursor-paginated,
max 20 results/page, quote-enriched only for that page's own rows. Same auth as `GET
/trade/instruments` (signed in, onboarding/legal complete).

**`GET /api/v1/trade/instruments` is unchanged in scope** - it still returns only the
curated/featured ~50-stock list, same as before this release; it will never grow with the
catalog. The new search endpoint is what surfaces the other ~2400 auto-imported stocks.

**New field `logoUrl`** (nullable string) on every instrument-shaped response - `GET
/trade/instruments`, `GET /trade/instruments/{symbol}`, `GET /trade/instruments/search`, `GET
/trade/watchlist`. Null for a stock with no logo found (currently ~58% of the catalog, mostly
small caps, plus 3 of the 50 curated stocks) - the app should fall back to initials, never
assume this is always present.

**Existing fields widened to nullable - please null-check these**: `sector` (on `GET
/trade/instruments` and `GET /trade/instruments/{symbol}`) and `about`/`tip` (on `GET
/trade/instruments/{symbol}`) are now `string | null` / `object | null` instead of always a
value. This is null for most auto-imported stocks (NSE's own public catalog carries no sector
field at all, and no staff-written about/tip copy exists for them) - never null for any of the
original curated 50. The app should treat null as "this section doesn't apply to this stock,"
not a loading or error state.

## 2026-12-14 — v2.18.0

Per-user trading-access control (admin) plus a TradingView-style full chart (trading-control-
charts, owner-approved). Minor bump: 1 new endpoint, 1 new response field, 1 new enum value -
no endpoints removed, no existing field's type or required-ness changed. Branch
`trading-control-charts`.

**`GET /api/v1/trade/market-status`** - new field `tradingLockReason`
(`unlocked`/`locked_by_progress`/`disabled_by_admin`), alongside the existing `tradingUnlocked`
and `worldsToGo` (both now sourced from one canonical status function, `getTradingAccessStatus`,
so the app can never see `tradingUnlocked: true` from a write path and `false` here, which was a
real bug this fixes). `worldsToGo` is only meaningful when `tradingLockReason` is
`locked_by_progress`. The admin-side control that sets `disabled_by_admin`
(`/admin/users/{id}`, staff-only) is a Server Action, not a REST endpoint, per D16 - not part of
this contract.

**Orders** - `cancelReason` gains a new enum value, `admin_disabled`: a learner's open order was
cancelled because staff set their trading access to `force_disabled`, distinct from
`user_requested` and `eod_expired`. Appears everywhere `cancelReason` already did (order list,
order detail, cancel response) - no new endpoint.

**New: `GET /api/v1/trade/instruments/{symbol}/chart-candles`** - granular OHLCV candles for
11 interval chips (1m/5m/15m/30m/45m/1h/2h/4h/1d/1w/1mo) with scroll-back (`before` cursor,
`hasMore` flag) so the chart can page in older bars. `range` (1D/5D/1M/3M/1Y, plus 5Y/MAX for
1w/1mo/1d) sets how much history each page covers. Not every interval/range combination is
valid (e.g. 5Y is 1w/1mo/1d-only) - an invalid one is 400 VALIDATION_FAILED naming the allowed
ranges. Indicators are computed client-side - no indicator endpoints. Separate from the existing
`GET .../candles` (unchanged) - different shape, different use (full-screen zoom vs. the inline
stock-detail chart).

## 2026-12-14 — v2.17.0

Per-user watchlist (owner-approved, reverses this project's own earlier "no per-user watchlist
for v1" decision - see `docs/FEATURE_MAP.md`'s Trade + Ops console decisions log). Minor bump:
3 new endpoints, no endpoints removed, no existing field's type or required-ness changed.
Branch `watchlist-update`.

**New: `GET /api/v1/trade/watchlist`** - the caller's own saved instrument list, oldest-added
first, in the same per-item shape as `GET /trade/instruments` (symbol, exchange, name, sector,
tags, lotSize, halted, quote, sparkline) plus the usual trading disclaimer. On a user's very
first call only, if they've never been seeded before, 10 default blue chips are inserted
automatically; removing every item afterwards leaves the list genuinely empty from then on, never
re-seeded. Same auth tier as other `/trade` reads - visible regardless of trading-unlock progress.

**New: `POST /api/v1/trade/watchlist`** - adds one instrument by symbol. Idempotent: adding a
symbol already in the list returns the current list with `alreadyPresent: true`, never a
duplicate. Capped at 20 items/user (`WATCHLIST_LIMIT_REACHED`, checked only for a genuinely new
addition). Only active instruments can be added.

**New: `DELETE /api/v1/trade/watchlist/{symbol}`** - removes one instrument by symbol.
Idempotent: removing a symbol that isn't currently in the list (or was never a real instrument at
all) still returns 200 with the unchanged list, never a 404.

**Minor, non-breaking cosmetic changes bundled in the same release**:
- `GET /api/v1/trade/market-status`'s description text now also mentions the watchlist and the
  internal-only `trading_unlock_override_user_ids` override - prose only, response shape
  unchanged.
- One OpenAPI example value (`GET /me/portfolio/trades`'s closed-trade symbol example) changed
  from `TATAMOTORS` to `TMPV`, reflecting NSE's 2025 Tata Motors demerger rename - example data
  only, not a schema change.

## 2026-12-14 — v2.16.2

Staff visibility into the temporary internal-testing market-data provider (market-data-dev,
owner-approved - founder + a few testers, real NSE prices via Yahoo Finance, no vendor key, never
beta/launch). Patch bump: one new field (`devLiveProvider`) plus a widened enum on one
already-shipped field (`market`) - no endpoints added or removed, no existing field's type or
required-ness changed. Branch `market-data-dev`.

**`GET /api/v1/health/details`** (staff-only diagnostic payload):
- `market` can now also report `"dev-live"` (previously `configured`/`mock`/`unconfigured` only) -
  whether the temporary Yahoo provider is the active one.
- **New**: `devLiveProvider` (`active`, `lastFetchAt`, `source`) - whether the dev-live price sweep
  (`src/inngest/functions/dev-live-price-sweep.ts`) is actually running right now, not just
  configured. `active: false` with null `lastFetchAt`/`source` whenever the provider isn't
  `dev-live`.

## 2026-12-13 — v2.16.1

Player lists capped at top 10; own position always returned. Patch bump: one new field
(`self.zone`) plus an `openapi()` description/`max()` annotation on two already-shipped array
fields - no endpoints added or removed, no existing field's type or required-ness changed. Owner
decision, this change only - never touches the deprecated `/arena/competitions/current*`
endpoints. Branch `feature-updation`.

**Server-enforced cap of 10 ranked rows** (`ARENA_TOP_N`), applied to every Arena player list -
rankings, settlement, prizes and pool-size counts still consider every player; only the response
is trimmed:
- `GET /arena/competitions/{id}/leaderboard` - both the live (60s-cached) ranking and an ended
  contest's permanent settlement snapshot now send at most the top 10 rows. The cache and the
  snapshot themselves are unchanged and still hold every entrant (needed for settlement/prize
  payout and for the caller's own rank) - only this endpoint's own response array is sliced.
- `GET /arena/leaderboard?scope=` (world/state/india/global) and
  `GET /arena/worlds/{worldId}/leaderboard` - at most the top 10 rows (was 50).

**The caller's own position is always returned**, even outside the top 10 - unchanged for the two
places that already had it (`GET /arena/competitions/{id}/me`'s `qualifies`/`rank`/`criterionValue`;
both leaderboards' own `isSelf` row, appended to `rows[]` whenever the caller falls outside the
cap, exactly as before):
- **New**: `self.zone` on `GET /arena/leaderboard` and `GET /arena/worlds/{worldId}/leaderboard` -
  the caller's own current league zone (including `demote`, which a row never shows for anyone
  else) is now readable directly on `self`, not only by finding the `isSelf: true` row in `rows[]`.

## 2026-12-13 — v2.16.0

Minor bump: additive only - no new endpoints, no endpoints removed, no existing field's type or
required-ness changed. Only new fields on two already-shipped response shapes. An old app build
keeps working unchanged (it simply ignores fields it doesn't know about). Branch
`arena-world-order`.

**World journey/crest fields, wherever Arena already lists a world** - lets the Arena cards
render a world's journey position, accent color and crest without a second `GET /api/v1/worlds`
catalog call:
- `journeyOrder` (integer, 1 = Money World, the first world) - the same `order` column
  `GET /api/v1/worlds` already exposes.
- `theme` (hex color string) - the same cosmetic accent color `GET /api/v1/worlds` already exposes.
- `code` (nullable 2-letter string, e.g. `"MW"`) - the world's crest key. Arena crests never show
  photos (owner decision), so this carries no art/signed-URL field at all - a plain catalog value,
  not an S3/Redis call on every leaderboard request.

Added to:
- `GET /api/v1/arena/leaderboard` and `GET /api/v1/arena/worlds/{worldId}/leaderboard` - the
  response's `world` block.
- `GET /api/v1/arena/worlds` - each row in `worlds[]`.

Verified the DB's published-world `order` column already matches the intended learning-journey
order (Money World -> Savings Valley -> Budget Bazaar -> Market Maidan -> Risk Ridge -> Economy
Empire -> Elite Summit) - no data fix needed, `journeyOrder` is a direct passthrough.

## 2026-12-08 — v2.15.0

Minor bump: additive only - 5 new endpoints, nothing removed, nothing changed type/required-ness
on an existing field. An old app build keeps working unchanged (the 5 legacy endpoints it already
calls are now marked deprecated but still fully functional). Branch `arena-contests`.

**New: trade_tab contests** - a learner can now join an admin-run contest that's ranked on their
own REAL Trade-tab orders (never a separate sandboxed balance), with multiple contests able to run
at once.
- `GET /api/v1/arena/competitions` - list published contests (active/upcoming/ended), each with the
  caller's own join status and rank if already entered.
- `GET /api/v1/arena/competitions/{id}` - full detail: prizes, rules, qualifying-trade/invested-VM
  minimums, entry-window deadline, settlement closing price once settled.
- `POST /api/v1/arena/competitions/{id}/join` - join (idempotent - re-joining just returns the
  existing entry, never an error).
- `GET /api/v1/arena/competitions/{id}/leaderboard` - live ranking (top 50 + the caller's own row
  if outside that window), each row's tradesCount/avgBuyPricePaise/bestTradePct/winRatePct/
  avgHoldHours from a FIFO replay of that entry's own qualifying orders.
- `GET /api/v1/arena/competitions/{id}/me` - the caller's own rank/criterion value/qualifying
  status in this specific contest.

**Deprecated: the legacy single-sandbox-balance competition model** - still fully functional, each
endpoint's description now says exactly what replaces it:
- `GET /api/v1/arena/competitions/current` -> `GET /api/v1/arena/competitions`
- `POST /api/v1/arena/competitions/current/enter` -> `POST /api/v1/arena/competitions/{id}/join`
- `GET /api/v1/arena/competitions/current/me` -> `GET /api/v1/arena/competitions/{id}/me`
- `GET /api/v1/arena/competitions/current/leaderboard` ->
  `GET /api/v1/arena/competitions/{id}/leaderboard`
- `POST /api/v1/arena/competitions/current/trades` - no direct replacement; a trade_tab contest
  ranks on orders placed normally via `POST /trade/orders`, never a separate sandboxed trade call.

**Not an API change, documented for context**: contest settlement's closing price now tries our
own future market service first (`docs/MARKET_SERVICE_CONTRACT.md`), before falling back to the
existing Twelve Data daily-candle path - both env vars are optional and unset today, so this has
zero effect until that service is actually built and deployed. Nothing in this contract depends on
it; no request/response shape changed.

## 2026-12-07 — v2.14.0

Minor bump: additive only, nothing removed or changed type/required-ness on an existing field - an
old app build keeps working unchanged. One existing constraint widened (competition prize
`vmAmount`'s max went from 5000 to 10000 - a loosening, never breaking for an old client). Branch
`arena-update`.

**New endpoint**: `GET /api/v1/arena/khelo` - next-lesson suggestion (with its real XP preview, via
the same reward_rules path the world's own lesson list already uses) and today's Pulse Check
state/remaining VM, server-composed, no hardcoded numbers. Pulse Check itself still pays VM only,
never XP (docs/ARCHITECTURE.md D51) - unchanged.

**Competition leaderboard row expansion** (`GET /arena/competitions/current/leaderboard`):
`tradesCount`, `avgBuyPricePaise`, `bestTradePct`, `winRatePct`, `avgHoldHours` per row, derived via
a FIFO replay of that entry's own trades - a separate, display-only cost basis from the
weighted-average one ROI/settlement actually use.

**Competition hero card** (`GET /arena/competitions/current`): `prizePoolVm` (the prize bands'
total, virtual V Money only) and `serverNow` (for a drift-free countdown).

**Leaderboards** (`GET /arena/leaderboard`, `GET /arena/worlds/{worldId}/leaderboard`):
`badgeCount` per row; `weekEndsAt`/`serverNow`; a new `myStats` block (lessonsCompleted in the
caller's own current world, quizAccuracyPct, simPnlPaise from the real trading simulator). World-
leaderboard rows additionally get `todayXp` (XP since IST midnight) - null on every other
leaderboard surface.

**Worlds** (`GET /arena/worlds`): a new `self` block - the caller's own world rank, weekly
contribution, XP gap to the next-ranked world (null if already #1), and a cosmetic daily XP target.

**Activity feed** (`GET /arena/activity`): items now carry `kind` (lesson/quiz/pulse/cheer/
promotion/world_change/other), `worldName`, and `deltaPct` - composed from existing XP events,
league settlements and world XP snapshots, no new table.

**Public profile** (`GET /users/{userId}/public-profile`): `competitionRoiBps` - the learner's live
ROI% in the current Monthly Competition, null if not entered or none is active.

**Competition prizes**: a new, separate `MAX_COMPETITION_PRIZE_VM` (10000) now bounds competition
prize bands specifically - the shared `MAX_REWARD_AMOUNT` (5000) that still governs
reward_rules/badges, and Arena's own `MAX_ARENA_VM_AMOUNT` (5000), are both unchanged
(docs/ARCHITECTURE.md D82).

No database migration for any of the above.

## 2026-12-06 — v2.13.0

Minor bump: additive only, nothing removed or changed type/required-ness on an existing field -
an old app build keeps working unchanged. Branch `pulse-check-per-answer-rewards`.

**MONEY RULE CHANGE: Pulse Check now credits 20 VM per correct answer immediately when it's
submitted, not only when the quiz is finished.** `POST .../steps/{n}/answer`'s `vmAwarded`/
`vmAwardedPaise` are unchanged in shape, but their VALUE semantics change - they're now the real,
already-credited amount (the ledger credit happens in the same database transaction as the grade),
not a theoretical pending one. Wrong, timed-out, or practice-attempt answers still score 0, same
as before. `POST .../finish` no longer credits anything new for an answer already credited at
submit time - it only marks the attempt completed and runs a safety net for any correct answer
still missing its ledger row (covers an attempt graded under the old code, or any rare failed
per-answer credit); its response shape (`rawVmEarnedPaise`, `totalVmAwardedPaise`,
`dailyCapReached`, etc.) is unchanged, and the two now always agree (no bonuses exist). Today's
200 VM/day cap (admin-editable) is unchanged and still strictly enforced, just checked per answer
instead of once at finish.

**Two new fields, additive, on `GET /api/v1/pulse-check/current`:** `vmEarnedToday` (whole VM) and
`vmEarnedTodayPaise` - the real VM already credited today (IST) from Pulse Check, across every
attempt, so the app can show a live "earned so far today" total as the learner plays rather than
only after finishing.

No database migration - the new ledger `sourceType` value this uses (`pulse_check_question`) is a
plain string, not an enum, and reuses `vmoney_ledger`'s existing unique index with no schema
change. Old `pulse_check_attempt`-sourced ledger rows (from before this change) are untouched;
history and `GET .../result` still work.

## 2026-12-02 — v2.12.1

Patch bump: no field or operation shape changed (`code` is, and stays, a plain `string` with no
enum), but `POST /api/v1/pulse-check/start`'s documented 404 example changes value, which is a
real behavior change worth a version bump of its own. Branch `fix-pulse-check-edition`.

**`POST /api/v1/pulse-check/start`'s 404 for "no edition built yet" now returns
`code: "PULSE_CHECK_NOT_READY"`, not the generic `code: "NOT_FOUND"` it returned before.** Same
HTTP status (404), same response shape - only the `code` value changes. **If the app checks
`error.code === "NOT_FOUND"` to detect this specific case today, update that check to
`"PULSE_CHECK_NOT_READY"`** - any other NOT_FOUND handling on this endpoint (e.g. a truly
malformed request) is unaffected, since this was the only case that endpoint ever used NOT_FOUND
for. `GET /api/v1/pulse-check/current` is unchanged in shape - `editionId: null` already meant
"no edition built yet" and still does; its description text was just corrected (it previously,
incorrectly, said `POST .../start` builds an edition lazily on first use - it never has).

Root cause this traces to: the daily job published each story's STORY row but never its bundled
Pulse Check QUESTION row, which silently kept every news-sourced question at `status: "draft"`
forever - so `news_editions` has had zero rows since the feature existed, despite stories
publishing normally every day. Fixed server-side (the question now auto-publishes alongside its
story); not a contract-visible change on its own, but it's why `PULSE_CHECK_NOT_READY` needed to
become a real, reachable, documented case rather than a theoretical one.

## 2026-12-02 — v2.12.0

Minor bump: additive only, nothing removed or changed type/required-ness on an existing field -
an old app build keeps working unchanged. Branch `news-images`.

**`imageUrl` on `GET /api/v1/news/feed` and `GET /api/v1/news/{id}` is no longer always `null`.**
Its type is unchanged (`string | null`, still required) - only the real VALUE changes, from
"always null" to a resolved image. For the testing phase, resolution order is: the publisher's
own photo (if the admin "use publisher photos" switch is on, default ON, and this story has
one) -> this story's category default image -> the generic default image -> `null` (only
possible if no generic default has been uploaded in admin News settings either).

**Two new fields, both additive**, on the same two responses:
- `imageSource`: `"publisher" | "category_default" | "generic_default" | null` - which fallback
  produced `imageUrl`.
- `imageCredit`: `string | null` - the outlet name, set ONLY when `imageSource` is `"publisher"`,
  so the app can show "Photo: `<imageCredit>`" without needing to show an attribution line for a
  default image. This is the real publisher ("The Times Of India"), not the generic provider tag
  ("newsdata") `outlet` could show before this - a story's `outlet` field itself changed value
  for the same reason (still the same field/type, just a more specific value going forward;
  existing published stories keep whatever `outlet` they were drafted with).

**Publisher photos are a testing-phase decision, not a go-live one** - see
`docs/WORK_LOG.md`'s new open blocker: they must be turned off (or properly licensed) before
launch, and nothing about them is safety-checked beyond the existing text-only AI suitability
gate - an image itself is never scanned.

## 2026-12-01 — v2.11.1

Patch bump, catching up two merged branches that each ran `pnpm contract` ad hoc but never went
through `/publish-contract`: `fix-news-groq-drafting` and `doubt-zone-reply-tuning`. **No
operations added, removed or changed, and no field gained, lost or changed its required-ness** -
the only contract-visible change at all is one new `description`/`example` on
`DoubtZoneStreamLine.text` (the Doubt Zone message-streaming response), but it documents a real
server-side bug fix, not just a cosmetic annotation:

**`delta` events are now TRUE increments** - concatenating every `delta.text` in order, in full,
equals the final message exactly. **Previously, the server wrongly sent the ACCUMULATED text so
far in every `delta` event** (the full reply-so-far, not just the new piece); a client that
appends each `delta.text` to what it already has - the correct, and only sensible, way to consume
an incremental stream - displayed every chunk duplicated as a result (reported symptom: "ii'mi'm
not able to..."). The stored message content was never affected (the server persists the final
text directly, never the intermediate stream) - this was a wire-format bug only. An old app build
keeps working completely unchanged by this contract edit; an app build that already worked around
the duplication client-side should drop that workaround now that the server sends true increments.

Everything else in both branches is real, but invisible to this contract because it's either
internal server behavior or not part of the REST API surface at all:
- News drafting (Inngest job, no endpoint): Groq reasoning-effort tuning, retry/pacing/daily
  token-budget handling, and new internal failure-tracking columns on `news_raw` - none of this
  is exposed through any `GET`/`POST` response shape.
- Doubt Zone chat replies are now shorter and more directly on-topic (prompt tuning only - the
  `POST /api/v1/doubt-zone/threads/{id}/messages` response shape is unchanged), and the
  Doubt Zone allowlist's email matching is now case/whitespace-normalized (an admin-settings
  behavior change, not part of this contract).

## 2026-11-30 — v2.11.0

Minor bump: no operations added or removed, additive fields plus one new error response - every existing field stays as it was, so an old app build keeps working unchanged (except where noted below, which are real behavior changes, not contract breaks). Branch `news-real-source`.

**News categories changed completely.** `category` has never been a strict enum in the contract itself (it's typed as a plain `string` in every schema, both on story responses and the feed's `category` filter) - so no enum array in the schema changed. What changed is the real, server-enforced set of valid values: the 10 categories a story can now have are `banking_rbi, scams_fraud, economy_inflation, markets_investor_protection, ipos_new_listings, mutual_funds, global_markets, tax, jobs_skills_startups, upi_digital_payments`, replacing the old set entirely. **Passing an old category value to `GET /api/v1/news/feed`'s `category` filter now returns `400 VALIDATION_FAILED`** ("Invalid category") instead of an empty or partial result - any app code hardcoding the old category list for filter chips/icons needs updating, and should handle that 400 defensively in case an old build is still in the field.

**News feed is now one news-day at a time.** The daily 05:00 IST job archives every previous day's stories as soon as it runs; the feed only ever shows the current news day's stories (if today's job hasn't produced anything yet or failed, the feed keeps serving the latest successful day instead, never an empty feed). For an archived story:
- `GET /api/v1/news/{id}` returns `404 NOT_FOUND` - archived stories aren't fetchable by id, same as a draft/hidden one.
- `POST /api/v1/news/{id}/bookmark` also returns `404 NOT_FOUND` - you can't newly bookmark an archived story.
- `DELETE /api/v1/news/{id}/bookmark` (unbookmark) still succeeds normally (`200 {"bookmarked": false}`) - removing a bookmark never checks the story's status.
- There's no "list my bookmarks" endpoint today - a bookmark only ever surfaces as a `bookmarked` flag on a feed item or a story-detail response. So a story a learner bookmarked before it was archived becomes effectively unreachable (404 on detail, absent from the feed) until the 7-day purge hard-deletes the story, which cascade-deletes its bookmark row automatically. The app should be ready for a bookmarked story to simply disappear with no explicit "unbookmarked" event.

**News feed and story-detail responses** (`GET /api/v1/news/feed`, `GET /api/v1/news/{id}`) gain `imageUrl` - nullable, always `null` for now. We never store a publisher's own image (copyright), so the app should keep showing its existing built-in per-category default image whenever this is `null`, which is every story today.

**News source switched from a mock fixture to NewsData.io** (real Indian financial news) - no contract shape changed for this, but the actual *content* the app renders changes starting from the first live daily run.

**Pulse Check scoring simplified** - flat 20 VM per correct question, no speed/combo/all-correct bonuses, and the global `vm_issuance_multiplier` no longer applies to Pulse Check specifically (every other VM-earning feature is unaffected). On `GET /api/v1/pulse-check/current`, the actual *values* of these existing fields change: `questionCount` (8→10), `baseVmPerQuestion`/`baseVmPerQuestionPaise` (30→20, paise-equivalent), and `maxVmPayout`/`maxVmPayoutPaise` (610→200, paise-equivalent) - the shape of these fields is unchanged, only what they now return.

**Pulse Check practice mode.** `isPractice` is a new field on exactly three responses: `POST /api/v1/pulse-check/start`, `POST /api/v1/pulse-check/{attemptId}/finish`, and `GET /api/v1/pulse-check/{attemptId}/result` (it is **not** on the per-question answer response). `GET .../current` also gains `firstAttemptCompleted`, `practiceAvailable`, `practiceQuestionCount`, so the app can decide whether to offer a practice round before the learner taps in. `POST .../start` returns a practice attempt (`isPractice: true`) once the learner has a completed first attempt on this edition - only the questions they got right the first time, graded for real feedback but never earning VM. A practice attempt's per-question answer response still returns real `isCorrect`/`timedOut` feedback, but `vmAwarded`/`vmAwardedPaise` are always `0` for every answer, not just at finish (the per-question score is computed with `baseVm` forced to `0` for a practice attempt). New `409 NOTHING_TO_PRACTICE` is returned if that first attempt scored zero correct, so there's nothing to practice yet - the app needs a specific empty state for this, not a generic error toast. Practice-mode finish/result responses always report `vmAwarded`/`totalVmAwardedPaise: 0`.

**As of this release**, `speedBonusAwarded`, `comboAfter`, and `allCorrectBonusAwarded` are marked `deprecated: true` and are always `false`/`0` - a direct consequence of the scoring simplification above. The app can stop reading them.

## 2026-11-27 — v2.10.0

Minor bump: no operations added or removed, additive fields only - every existing field stays as
it was, so an old app build keeps working unchanged. Branch `lesson-world-updates`.

**World responses** (`GET /api/v1/worlds`, admin world editor data) gain `cardMediaUrl` - a
short-lived signed URL to an optional animated GIF/WebP world-card background, or `null` if none
has been uploaded. The app should keep using the existing `artUrl` (now described as the "static"
art) whenever `cardMediaUrl` is `null` or fails to load - never leave the card blank. Both
`artUrl` and `cardMediaUrl` are now cached for ~5h server-side, so repeated requests for the same
world get the same signed URL instead of a fresh one every time.

**`single_select` question payloads** (quiz/boss_quiz steps, admin question editor) gain 2
optional fields, both backward compatible with every existing question:
- `layout` - `"list"` (default, unchanged rendering) or `"tiles"` (a 2x2 icon-grid layout, e.g.
  for an "odd one out" question). Purely a rendering hint - grading is identical either way.
- per-option `icon` - a single emoji shown alongside that option, most useful in the `"tiles"`
  layout. Neither field is answer-bearing.

## 2026-11-17 — v2.9.0

Minor bump: no operations added or removed, additive fields only - every existing field stays as
it was, so an old app build keeps working unchanged. Branch `feat/lesson-meta-and-pass-flag`.

**`GET /api/v1/worlds/{id}/lessons`, `GET /api/v1/lessons/{id}`, `GET /api/v1/me/current-lesson`**
(all three share the same `LessonSummary`/`LessonDetail` response shapes) gain 5 new fields:
- `chapterNumber` - same value as the existing `chapter` field, under the name the app asked for.
- `durationSeconds` - video/story read their own authored length; quiz/boss_quiz/role_play/
  doubt_zone get a fixed per-kind estimate from a new admin-editable settings_kv key
  (`lesson_default_duration_seconds`).
- `xpReward` / `vmRewardPaise` - the reward this signed-in learner would earn on first successful
  completion, computed by the exact same function `creditLessonCompletion` itself uses (never a
  second copy of the reward math).
- `rewardEarned` - true once this learner has already been credited for this lesson (checked
  against the same `xp_events` row the real credit's idempotency key lives on) - `xpReward`/
  `vmRewardPaise` are both `null` whenever this is true, or when there's no active reward for the
  lesson's kind.

**`POST /api/v1/lessons/{id}/steps/{n}/answer`** gains 2 new fields, filled only once
`isAttemptComplete` is true (`null` on every earlier step):
- `passed` - whether this attempt's accuracy cleared its pass mark, using the exact same
  value fed into the real XP/VM credit decision.
- `passMarkPct` - the accuracy % `passed` was judged against (the lower `lessonPassMarkPct` for
  video/quiz/role_play, the higher `bossQuizPassMarkPct` for boss_quiz).

**`POST /api/v1/lessons/{id}/steps/{n}/serve`**'s existing 409 ("Not the current step") now
includes `error.details`: `lessonId`, `attemptId`, and `currentStepIndex` (the step this learner
should actually be served next, capped at the lesson's total step count) - so the app can recover
by resuming at the right step instead of just retrying blindly. The error code/message are
unchanged.

## 2026-11-10 — v2.8.0

Minor bump: no operations added or removed. News data-quality fix, triggered by the app seeing a
feed story with `headline: undefined` and another with a missing category, even though the
database behind it was clean. Branch `fix/news-contract-validation`.

**`GET /api/v1/news/feed`** - bug fix, not a documented-shape change: the response was being
double-wrapped (`{ data: { data: [...], nextCursor } }` instead of the already-documented
`{ data: [...], nextCursor }`), because the route handler wrapped the service's own
`{data, nextCursor}` result in another `ok()` envelope instead of using `okList()` like every
other cursor-paginated endpoint. This is the actual root cause of the "headline undefined"
report - an app reading `response.data` as the story array got `{data, nextCursor}` instead.
Also: any story whose `content` doesn't match the contract (malformed by a future write path, a
direct DB edit, etc.) is now skipped and logged rather than shipped - the feed degrades
gracefully instead of leaking a broken row.

**`GET /api/v1/news/{id}`**
- `jargon` is now `nullable` - it was already `null` in the database for every story that has no
  drafted jargon term (true of all 3 current dev-seed stories), but the schema previously
  declared it required. No backfill; this just makes the documented contract match reality.
- Same malformed-content guard as the feed: an invalid story now 404s (treated as not found)
  instead of crashing on `story.content.body`.

Write-time tightening (not a response-shape change, but closes where a blank field could come
from): `news_stories.content`/`jargon` and the AI-drafted Quick Check question now require each
`{en, hi, hx}` field to be a non-empty string, not just a string - the one real write path
(`draftNewsStoryFromRaw`) rejects a blank headline/summary/jargon the same way it already
rejected a missing one.

## 2026-11-09 — v2.7.0

Minor bump: no operations added or removed, no fields removed or renamed - additive only. New
Arena tab fields (world context + learning streak on leaderboard rows). Branch
`feat-arena-world-and-streak`.

**`GET /api/v1/arena/leaderboard`** and **`GET /api/v1/arena/worlds/{worldId}/leaderboard`**
- Response gained `world: { id, name } | null` - the world this leaderboard resolved to for this
  learner (null for state/india/global scopes; always set for the world-drilldown endpoint).
- Each leaderboard row gained `streak: number | null` - the learner's current learning streak,
  the same value `GET /users/{userId}/public-profile` already exposes. Nothing new is surfaced -
  this is an existing public value, now also shown alongside XP/rank.

## 2026-11-02 — v2.6.0

Minor bump: no operations added or removed, no fields removed or renamed - additive only.
`APP_RENDERABLE_QUESTION_FORMATS` widened from `single_select` alone to all 7 question formats
(the mobile app now ships a renderer for every one), which changes server *behavior* (which
formats a publish/enable gate accepts) but not the contract shape itself - no schema change from
that part. Branch `enable-all-formats`.

**`POST /api/v1/lessons/{id}/steps/{n}/serve`**
- `spot_mistake`'s payload gained a new optional field, `lineSources`: one entry per `lines` entry
  (same order), each a source/citation tag (`LocalizedText`) or `null`. Omit the field entirely for
  content that hasn't been tagged yet - existing `spot_mistake` responses are unaffected.

## 2026-11-02 — v2.5.0

Minor bump: no new or removed operations, no fields removed. Precise per-format schemas for the
7 question formats a graded lesson step can be (mobile needs these to build the other 6 formats -
today only `single_select` is live; `APP_RENDERABLE_QUESTION_FORMATS` is unchanged). Branch
`question-shapes`.

**`POST /api/v1/lessons/{id}/steps/{n}/serve`**
- `data.payload`'s type narrowed from an untyped object to a real discriminated union keyed by
  `data.format` (`single_select` / `ordering` / `sort_buckets` / `fill_blank` / `match_pairs` /
  `spot_mistake` / `number_guess`), each with its exact field shape. Every real response today is
  still exactly the `single_select` shape already being sent - this only makes the existing shape
  precise, it sends nothing different on the wire.

**`POST /api/v1/lessons/{id}/steps/{n}/answer`**
- Response gained two fields: `format` (new - lets `correctAnswer` below be typed precisely) and
  `totalVmAwardedPreviewPaise` (a display-only cumulative V Money total for the attempt, always
  exactly equal to `vmAwardedPaise` - there is only one VM source per attempt, so this can never
  drift from what was actually credited).
- `data.correctAnswer`'s type narrowed the same way as `serve`'s `payload` above, keyed by the new
  `data.format` field.
- Request body `answer`'s documented shape (new `SubmitAnswerRequest` schema) is now one of the 7
  precise per-format shapes instead of an untyped object - **documentation only**: the server still
  never trusts a client-supplied `format` (it's always looked up from the step actually served), so
  nothing about what the server accepts changed; don't send a `format` field alongside `answer`.

All 7 formats documented with one example each (served payload / answer body / `correctAnswer`) in
`docs/MOBILE_INTEGRATION.md` §10. Full reasoning: `docs/ARCHITECTURE.md` decision D79.

## 2026-10-28 — v2.4.0

Minor bump: 7 new operations, new fields on fourteen existing response schemas, and one new error
response since v2.3.0 - plus one **compatibility-relevant trim** on an existing public endpoint
(below). Clears the mobile app team's consolidated "next backend trip" ask list in one batch.
Branch `app-asks-batch`.

**Compatibility note: `GET /api/v1/health` now returns `status` only**
- Previously returned the full diagnostic payload (migration drift, Clerk key config, content
  warnings, mock/vendor status, commit SHA) publicly, with no auth. That full payload moved to the
  new staff-only `GET /api/v1/health/details` below; the public endpoint now returns `{ "data": {
  "status": "ok" } }` on 200 and the same `503 SERVICE_UNAVAILABLE` on a real outage - nothing else.
  This is a field removal on a **public, unauthenticated, already-shipped** endpoint (app ask C1),
  so anything that was reading those extra fields off the public endpoint breaks. The only known
  consumers are uptime monitors, which only ever checked the HTTP status code / `status` field -
  no code in this repo or the mobile app reads the removed fields. Shipping as a minor bump on that
  basis, not a major one; flag if any external monitor config parses the old payload.

**New: `GET /api/v1/health/details` (app ask C1)**
- Everything the public endpoint used to return, now behind an active staff session (any staff
  member, not a specific permission - this is operational visibility, not a money/PII-sensitive
  view). Reports `migrations`/`clerkKeys` as plain data here, never a 503 - a staff member
  diagnosing an issue wants the full picture, not to be blocked by it.

**Market data**
- **New endpoint**: `GET /api/v1/trade/indices` (app ask A1) - the NIFTY 50 / BANK NIFTY / SENSEX
  index strip. No DB row per index; an index the vendor has no data for right now is simply
  omitted, never returned with a synthetic value.
- `GET /api/v1/trade/instruments` - each row gained `sparkline` (a short array of recent prices,
  app ask A4) for the watchlist's mini-chart.

**Portfolio & funds**
- `GET /api/v1/me/portfolio/summary` - gained `dayPnlPaise`/`dayPnlPercent` (app ask A3).
- **New endpoint**: `GET /api/v1/trade/funds/summary` (app ask A2) - aggregated cost basis,
  current value and overall returns across every fund the caller holds. A held fund with no NAV
  ingested yet contributes its cost basis at zero gain/loss, rather than being dropped or guessed.
- **New endpoint**: `GET /api/v1/trade/funds/orders` (app ask A16) - the caller's own fund-order
  history, same `idempotencyKey` lookup semantics as `GET /trade/orders`, so an "outcome unknown"
  fund-order attempt can be resolved by looking up the exact key sent.
- `GET /api/v1/trade/funds/sip` - gained an `idempotencyKey` query param (app ask A16), narrowing
  the list to the single plan created with that key; a guessed key just returns an empty list.

**Lessons & quizzes**
- `GET /api/v1/lessons/{id}`, `GET /api/v1/me/current-lesson` - lesson `content` gained a `video`
  field (`{ url: { en, hi, hx } }`, app ask A12) for video lessons.
- `POST /api/v1/lessons/{id}/steps/{n}/serve` (Story/Doubt Zone completion) and
  `POST /api/v1/lessons/{id}/steps/{n}/answer` - both gained `vmAwardedPaise` (app ask A5), the
  integer-paise form of the VM just credited, alongside the existing display value.

**Mentors**
- `GET /api/v1/mentors`, `GET /api/v1/mentors/{key}` - each mentor gained `id` (app ask A13,
  previously **blocking** - the app had no stable identifier to key off of other than `key`).

**Badges**
- `GET /api/v1/me/badges`, and the badge list nested in `GET /api/v1/arena/profile/{userId}` -
  each badge gained `iconUrl` (app ask A10, null until staff upload one) alongside the existing
  `iconKey`.

**Arena**
- `GET /api/v1/arena/leaderboard`, `GET /api/v1/arena/worlds/{worldId}/leaderboard` - both gained
  `promoteCount`/`demoteCount` (app asks A6) and `seasonRewards` (app ask A7, the VM/badge payout
  per promote/safe/demote band), read from the same `settings_kv` values the server already
  enforces at season-close, not a second hardcoded copy.
- **New endpoint**: `GET /api/v1/arena/competitions/current/trades` (app ask A11) - the caller's
  own trades in the currently active Monthly Competition, same `idempotencyKey` lookup semantics
  as `GET /trade/orders`.

**News**
- `GET /api/v1/news`, `GET /api/v1/news/{id}` - gained `bookmarked` (app ask A8).
- **New endpoints**: `POST /api/v1/news/{id}/bookmark` / `DELETE /api/v1/news/{id}/bookmark`
  (app ask A8) - removing a bookmark that doesn't exist is a no-op, never an error.

**Pulse Check**
- `GET /api/v1/pulse-check/current` - gained `baseVmPerQuestionPaise`/`maxVmPayoutPaise` (app ask
  A14, paise-suffixed alongside the existing display values) and `resumeStepIndex` (app ask A15).
- `POST /api/v1/pulse-check/start` - gained `resumeStepIndex` (app ask A15).
- `POST /api/v1/pulse-check/{attemptId}/steps/{n}/answer`, and the per-step results nested in the
  edition-completion response - both gained `vmAwardedPaise` (app ask A14).

**Notifications**
- `GET /api/v1/me/notifications` - `data` is now documented as a discriminated union keyed on
  `kind` (app ask A9), confirmed against every real `notifyUser()` call site rather than guessed:
  `boss_battle` carries `{ worldId }`, `market_news` carries `{ newsStoryId }` (not `storyId`),
  and `streak_risk`/`session_goal`/`cheer_received`/`league_rank_change` all carry `data: null`.

**Account & minors (app asks C2/C4)**
- `PATCH /api/v1/me/date-of-birth` - gained the `403 AGE_BELOW_MINIMUM` response: rejects a
  submitted date that puts the learner under 13 (judged by the calendar date in India, not UTC).
  The date is never persisted on rejection, and the account is immediately queued for deletion via
  the same pipeline `DELETE /me` uses - a retry with a different date is blocked for free by
  `requireUser`'s existing `ACCOUNT_DELETION_PENDING` gate.
- `GET /api/v1/me/entitlements` - gained `doubtZoneEnabled` (app ask C4), a server-side kill switch
  for the Doubt Zone AI mentor feature.

**Not in this contract**: the staff DOB-correction tool (app ask C3, `consent.correct_dob`,
super_admin only) is an admin Server Action, not a REST endpoint, per `docs/ARCHITECTURE.md` D16 -
no schema change. Section B (rejecting question formats the app can't render yet) is an internal
publish-time validation rule with no app-visible shape change either.

## 2026-10-26 — v2.3.0

Minor bump: purely additive, new fields on one existing response schema - nothing removed and
nothing changed incompatibly since v2.2.0. Branch `competition-fields`.

**Monthly Competition hero card**
- `GET /api/v1/arena/competitions/current` — the response gained:
  - `instrument: { symbol, exchange, name }` — the competition's instrument, so the app can show
    what's being traded and fetch a live quote via `GET /trade/instruments/{symbol}` (pass
    `instrument.symbol`).
  - `maxTrades`, `minQualifyingTrades` (integers) and `entryClosesAt` (timestamp) — the enforced
    per-entry trade cap, minimum qualifying-trade count for ranking/prizes, and entry-window
    deadline. These are read from the exact same `settings_kv` values the server already enforces
    for trade placement, settlement and the entry window, not a second hardcoded copy, so the app
    no longer needs to guess or hardcode these numbers.

## 2026-10-20 — v2.2.0

Minor bump: 2 new operations, new fields on seven existing response schemas, one new error
response, and one **behaviour change** on an existing endpoint (below) since v2.1.0. Confirmed
with the app team before publishing that nothing live calls that endpoint yet, so it ships as a
minor bump rather than a major one. Covers order history, order cancellation, fund holdings and
trade-side localization. Branch `phase-4-trade-asks`.

**Order history & cancellation**
- **New endpoint**: `GET /api/v1/trade/orders` — the caller's own orders, cursor-paginated,
  filterable by `status` and by the `Idempotency-Key` used to place one.
- **New endpoint**: `POST /api/v1/trade/orders/{id}/cancel` — cancels the caller's own pending
  order. No ledger write (nothing is reserved against an open order, so there's nothing to
  release). Scoped by order id *and* caller together, so a wrong-owner or nonexistent id both
  return a plain `404 NOT_FOUND`, never `403` — an id can't be probed for existence. Idempotent: an
  already-cancelled order just returns its current state; an already-filled or already-expired one
  gets the new `409 ORDER_NOT_CANCELLABLE`, naming its actual status.
- `PlaceOrderResponse`/`OrderListResponse` gained `cancelReason` (`user_requested` | `eod_expired`
  | `null`) on each order.

**Fund holdings & localized disclaimers**
- `GET /api/v1/trade/funds`, `GET /api/v1/trade/funds/{id}` — each fund now also reports the
  caller's own `heldUnitsMilli` and `holdingValuePaise` (0 when not held), and the list/detail
  responses gained `disclaimerLocalized: { en, hi, hx }` (mutual-fund risk disclosure, three
  languages).
- `GET /api/v1/trade/instruments`, `GET /api/v1/trade/instruments/{symbol}`,
  `GET /api/v1/trade/instruments/{symbol}/candles` — same `disclaimerLocalized` addition for stock
  trading.
- `GET /api/v1/trade/market-status` — gained `recommendedPollIntervalMs`, so the app's polling
  cadence is server-driven rather than a hardcoded client constant.
- `GET /api/v1/me/wallet/history` — each row gained `reasonLocalized: { en, hi, hx } | null` —
  localized only for `trade`/`fund_trade` ledger entries; every other ledger source stays
  English-only for now, a known follow-up, not an oversight.
- `GET /api/v1/me/report-card` — `moduleBreakdown[]` rows gained `worldTitleLocalized`.

**Behaviour change: `POST /api/v1/trade/funds/sip` now requires an Idempotency-Key**
- This endpoint already shipped in v1.0.0 without this requirement. A request that omits the
  header now gets `400 VALIDATION_FAILED` where it previously succeeded — this is not additive,
  it will break any existing caller that doesn't send the header. Confirmed with the app team
  before publishing that nothing live calls this endpoint yet, which is the only reason this ships
  as a minor bump rather than a major one.
- Same `409 IDEMPOTENCY_REPLAY` semantics as `POST /trade/orders`/`POST /trade/funds/orders`:
  replaying the same key returns the original result rather than creating a second plan.

**Not a shape change, but worth recording here**: three unrelated `Promise.all`-based concurrent
DB-read call sites flagged by `scripts/check-promise-all-db-concurrency.ts` (an admin worlds page,
certificate issuance, and the rewards admin claims list) were switched to
`runWithConcurrencyLimit`. All three were display-only reads, not reachable from this contract at
all — no request/response shape changed.

## 2026-10-14 — v2.1.0

Minor bump: purely additive, 1 new operation, new fields on two existing response schemas, and
one new error response documented on 4 existing routes - nothing removed and nothing changed
incompatibly since v2.0.0. World Home data pass, branch `world-home-data`
(`docs/ARCHITECTURE.md` D76/D77).

**World Home: world navigation, per-world progress, per-lesson journey-map state**
- `GET /api/v1/worlds` — new fields on each world: `id` (needed to navigate into a world via
  `GET /api/v1/worlds/{id}/lessons` - the app couldn't do this before), `completedLessons` and
  `totalLessons` (this learner's own progress through the world's published lessons).
- `GET /api/v1/worlds/{id}/lessons` — each lesson node now includes `state`
  (`done` | `current` | `available` | `locked`) - this learner's own progress on that node,
  computed from `lesson_progress` and the same sequential world-unlock rule `GET /api/v1/worlds`
  uses.
- **New endpoint**: `GET /api/v1/me/stats/time` - today's (IST) time-studied-today stat
  (`todaySeconds`), mirroring the existing `stats/streak`/`stats/xp`/`stats/vmoney` pattern. A
  plain read of the same running total `POST /me/session-time` already returns as a write-path
  byproduct.
- No change needed for mentor data - `GET /api/v1/mentors`/`GET /api/v1/mentors/{key}` already
  cover everything the World Home mentor panel needs; look a world's mentor up by its existing
  `mentorKey`.

**`state: "locked"` is enforced, not just informational (D77, closed in the same branch)**
- `POST /api/v1/lessons/{id}/serve`, `.../complete`, `.../steps/{n}/serve`, `.../steps/{n}/answer`
  — all four now document a new `403 LESSON_LOCKED` response: the lesson's world isn't unlocked
  for this learner yet (sequential unlock, clear the previous world's Boss Quiz first). Merged
  into the existing `403` entry alongside the onboarding `FORBIDDEN` case - same response schema,
  just a second possible code/example. Covers every lesson kind (Video/Story/Quiz/Boss
  Quiz/Role Play/Doubt Zone) - shouldn't normally be reachable from a correctly-built UI (don't
  make a locked node tappable), but it's a real, server-enforced check now. `current`/`available`/
  `done` (a replay) are all still allowed - replays never re-credit XP/VM (`docs/ARCHITECTURE.md`
  D26). See `docs/MOBILE_INTEGRATION.md`'s error-code table.

## 2026-10-12 — v2.0.0

Major bump: **breaking** - `firstName`/`lastInitial` removed from every peer-visible response
schema. 1 new operation, 1 new field on an existing schema, 4 existing schemas lost two fields
each. From the handle rollout (`docs/ARCHITECTURE.md` D73), branch `handles`.

**Peer-visible identity is now a handle, never a real name (D73)**
- **Breaking**: `firstName`/`lastInitial` removed from `ArenaLeaderboardResponse`'s `rows[]`,
  `ArenaActivityResponse`'s `items[]`, `PublicProfileResponse`'s `data`, and
  `CompetitionLeaderboardResponse`'s `rows[]`. Each gains `handle: { en, hi, hx } | null` in their
  place - a staff-curated, auto-assigned identity, not learner-authored or learner-picked. Any app
  code reading `firstName`/`lastInitial` off another learner's row must switch to `handle`; those
  two fields no longer exist on these responses at all.
- `GET /api/v1/me` - **additive only**: still returns `firstName`/`lastInitial` (now documented as
  private to the owner, never shown to a peer) and gains a new `handle` field alongside them, so
  the app can read its own current handle without a dedicated endpoint.
- **New endpoint**: `POST /api/v1/me/handle/reroll` - rerolls the caller's own handle, excluding
  their current one where possible. Allowed once every 30 days; a second attempt inside the
  cooldown returns `429 RESEND_TOO_SOON` with `retryAfterSeconds`/`nextRerollAvailableAt` in the
  error `details`.
- Endpoint descriptions updated to describe the handle instead of "kid-safe display name (first
  name + last initial)": `GET /api/v1/users/{userId}/public-profile`, `GET /api/v1/arena/activity`,
  `GET /api/v1/arena/competitions/current/leaderboard`, `GET /api/v1/me/profile/overview`.

## 2026-10-11 — v1.6.0

Minor bump: purely additive, 0 new/removed operations, one new error response documented on 4
existing routes plus two updated endpoint descriptions, nothing changed incompatibly since
v1.5.0. From the 2026-10-11 full phase-audit's fix list, branch `audit-fixes`.

**Account deletion (`docs/ARCHITECTURE.md` D75)**
- `GET /api/v1/me`, `PATCH /api/v1/me`, `DELETE /api/v1/me`, `GET /api/v1/me/legal-status` — all
  four now document a new `403 ACCOUNT_DELETION_PENDING` response: "This account is being
  deleted." Returned by every authenticated endpoint once `DELETE /me` has been called, until
  account-deletion reconciliation finishes in the background (typically within seconds). The app
  should show a "your account is being deleted" screen and sign out - there's no path back from
  this state. See `docs/MOBILE_INTEGRATION.md`'s error-code table.
- `DELETE /api/v1/me` — description updated: this endpoint now returns success as soon as the
  deletion request is durably recorded, not once the deletion is fully complete - the deletion is
  guaranteed to finish (via a background Inngest job, idempotent and retried), it just may still
  be in progress when the response arrives. No change to the response shape (`{ deleted: true }`).

**Not a shape change, but worth recording here**: `GET /api/v1/me/current-lesson` (WH-06) is now
actually progress-aware - its description no longer says "placeholder." No change to the request/
response shape, only to what lesson is actually selected.

## 2026-10-11 — v1.5.0

Minor bump: purely additive, 0 new operations, 3 new fields on an existing response schema plus an
updated endpoint description, nothing removed and nothing changed incompatibly since v1.4.0.
Requested by the mobile app (finlamma-app) on branch `mobile-onboarding-state`.

**Onboarding/consent state (`docs/ARCHITECTURE.md` D73/D74 context)**
- `GET /api/v1/me` — now also returns `dobSet` (boolean), `isMinor` (boolean, null until `dobSet`
  is true), and `parentConsentStatus` (`not_required` | `not_requested` | `pending` | `consented` |
  `refused` | `withdrawn`). Lets the app recover which onboarding step an account is on after a
  restart, reinstall or new device without caching anything sensitive on the device. These three
  fields are derived from the exact same logic `requireFullAccess` uses to gate access (a single
  shared function, `getOnboardingConsentState` in `src/server/onboarding/service.ts`), so they can
  never disagree with what the app can actually do — including the moment an account turns 18,
  where both independently resolve to "not required" regardless of any earlier parent decision.
  Private to the signed-in caller only; confirmed (by a dedicated schema test) never to appear on
  any Arena/competition/leaderboard/public-profile/cheers response another learner can see.

## 2026-10-04 — v1.4.0

Minor bump: purely additive, 1 new operation, nothing removed and nothing changed incompatibly
since v1.3.0. Covers Phase 9 (Analytics & homepage). As with earlier phases, this endpoint was
already built and committed via ad-hoc `pnpm contract` runs across Phase 9's checkpoints and its
post-merge audit fix — this is the first changelog record of it and the first version bump since
v1.3.0 (the merge itself landed without `/publish-contract` being run; this entry closes that gap).

**Analytics (`docs/ARCHITECTURE.md` D69)**
- `POST /api/track` — public, unauthenticated homepage analytics beacon. Forwards a fixed, closed
  set of marketing-homepage events (`homepage_viewed`, `app_store_link_clicked`) to PostHog
  server-side; no client ever holds a PostHog key. Rate-limited per IP. A post-merge audit fix
  (2026-10-04) added a validation rule rejecting `platform` on any event other than
  `app_store_link_clicked` — a 400, not a shape change.

**Not a shape change, but worth recording here**: `POST /api/v1/me/legal/accept`'s behavior gained
a `signup_completed` analytics event fired on the caller's actual limited→full-access transition
(never on a routine re-accept) - no change to its request/response shape.

## 2026-10-04 — v1.3.0

Minor bump: purely additive, 2 new operations plus 2 new schemas, nothing removed and nothing
changed incompatibly since v1.2.0. Covers Phase 8 (Monetisation). As with earlier phases, these
endpoints were already built and committed via ad-hoc `pnpm contract` runs across Phase 8's
checkpoints — this is the first changelog record of them and the first version bump since v1.2.0.

**Entitlements & RevenueCat (`docs/ARCHITECTURE.md` D10, D66-D68)**
- `POST /api/webhooks/revenuecat` — RevenueCat's subscription webhook. Keeps the `entitlements`
  table (`ad_free` status) in sync with purchase/renewal/cancellation/expiration/billing-issue
  events. Accepts either of RevenueCat's two independently-configured auth mechanisms (HMAC
  signature or a plain shared Authorization header — whichever one is enabled in the dashboard),
  deduped by RevenueCat's own event id so a retried delivery is a no-op.
- `GET /api/v1/me/entitlements` — the caller's current entitlements, plus two policy flags: ads
  only show after the configured World position is cleared and there's no active `ad_free`
  entitlement; `nonPersonalizedAdsRequired` and `canSubscribe` are both `false`-for-permissive,
  `true`/`false`-fails-closed for anyone under 18 *or* with no date of birth on file at all — age
  unknown is always treated as the stricter case, never the looser one.

**Not a shape change, but worth recording here since it changed what this endpoint actually
does**: a `/phase-audit 8` review found the webhook originally had no age check at all before
granting an entitlement — contradicting the "server-side blocked for a known-minor account"
guarantee this phase was built to deliver. Fixed same day (see `docs/STATUS.md`'s 2026-10-04
entry and `docs/ARCHITECTURE.md` D68): the webhook and the daily reconciliation job both now
refuse to grant/extend an entitlement for a known-or-unknown-age minor, recording the attempt for
staff follow-up instead. The webhook's stored `entitlements.raw` is now an explicit allowlist
(event id/type/timestamp/store) rather than the full RevenueCat payload, and a genuinely
out-of-order event delivery is now detected and ignored rather than silently applied. None of this
changed the request/response shape beyond two new optional request fields
(`event_timestamp_ms`, `store`) that already existed in RevenueCat's real payload and are now
just explicitly documented.

## 2026-10-04 — v1.2.0

Minor bump: purely additive, 8 new operations plus one new documented response on an existing
endpoint, nothing removed and nothing changed incompatibly since v1.1.0. Covers Phase 7
(notifications & Doubt Zone). As with the v1.1.0 entry, these endpoints were already built and
committed to `openapi.json`/`docs/API_ENDPOINTS.md` via ad-hoc `pnpm contract` runs across Phase
7's checkpoints — this is the first changelog record of them, and the first version bump since.

**Doubt Zone (Checkpoints 1-5, `docs/ARCHITECTURE.md` D62-D64)**
- `POST /api/v1/doubt-zone/threads` — start or resume the caller's one open thread with a mentor.
  Every new thread opens with a fixed, three-language disclosure: this is an AI, not a person, it
  can't give investment advice, and a flagged message may be reviewed by the Finlamma team.
- `GET /api/v1/doubt-zone/threads/{id}/messages` — paginated message history for a thread the
  caller owns.
- `POST /api/v1/doubt-zone/threads/{id}/messages` — send a message; streams the reply back as
  NDJSON (`delta` lines, then one `done` line). A dedicated safety classifier runs before the
  learner's message ever reaches the reply model, biased toward false positives and failing
  closed (never defaults to "safe" if the classifier call itself fails). A flagged message's
  response is replaced with a fixed, `settings_kv`-sourced redirect (never model-generated, so
  a helpline number is never at the mercy of a live model call) and the message is queued for
  staff review; the full thread itself is never staff-browsable, only a flagged message is.
- `POST /api/v1/doubt-zone/threads/{id}/messages/{messageId}/report` — a learner can report a bad
  reply to their own message, which also routes it into the same staff moderation queue.

**Notifications (Checkpoints 6-7, D65)**
- `POST /api/v1/me/push-token`, `DELETE /api/v1/me/push-token` — register/unregister an Expo push
  token for the calling device. Re-registering a token already tied to a different account
  reassigns it rather than duplicating it.
- `GET`/`PATCH /api/v1/me/notification-prefs` — the caller's own notification settings: master
  enabled toggle, per-category opt-out, and an optional quiet-hours window (IST).
- `GET /api/v1/me/notifications` — the caller's in-app notification feed, cursor-paginated.
- `POST /api/v1/me/notifications/mark-read` — mark one or more (or, with no ids, all) of the
  caller's own notifications read.
- `GET /api/v1/me/notifications/unread-count` — badge count for the caller.

Six notification kinds (streak risk, boss battle available, market news, session goal reached,
cheer received, league rank change) all funnel through one dispatcher that enforces the prefs
above uniformly; quiet hours suppress only the push send, never the in-app feed row. No
notification title or body ever includes a balance, a rank-shaming comparison, or anything about
health/consent status.

**Existing endpoint, additive change only**
- `DELETE /api/v1/me/push-token` gained a documented `403 FORBIDDEN` response (onboarding/consent/
  legal acceptance incomplete) — the handler already enforced this via `requireFullAccess`, the
  contract just didn't document it until now.

Not yet in the contract: the staff moderation queue and flagged-message reveal endpoints are
admin-only Server Actions per D16, intentionally outside this contract.

## 2026-09-30 — v1.1.0

Minor bump: purely additive, 25 new operations plus new fields on 2 existing endpoints, nothing
removed and nothing changed incompatibly since v1.0.0. **This entry covers two full phases at
once** - Phase 5 (news & Pulse Check) and Phase 6 (Arena & the Monthly Competition) were both
built and their endpoints added to `openapi.json`/`docs/API_ENDPOINTS.md` via ad-hoc `pnpm
contract` runs bundled into their own feature commits, but neither ever went through
`/publish-contract` or got a changelog entry until now - so this is the first record of either
phase's endpoints existing, even though they've been live in the committed contract for a while.

**News (Phase 5 Checkpoints 1-3, `docs/ARCHITECTURE.md` D50)**
- `GET /api/v1/news/feed` — the published news feed, AI-drafted then staff-published, never raw
  AI output shown to a learner.
- `GET /api/v1/news/{id}` — one story's full detail.
- `POST /api/v1/news/{id}/read` — marks a story read; the server validates dwell time against a
  real minimum computed from the story's own word count, never trusting a client-reported value.
- `GET /api/v1/news/desk-picks` — staff-curated highlights, entirely separate from the AI pipeline.

**Pulse Check (Phase 5 Checkpoint 4, D51)**
- `GET /api/v1/pulse-check/current`, `POST /api/v1/pulse-check/start` — today's meta and
  start/resume an attempt.
- `POST /api/v1/pulse-check/{attemptId}/steps/{n}/serve`, `.../answer` — server-timed, idempotent
  question serving and grading, same no-answer-leak-before-grading design as lesson quizzes.
- `POST /api/v1/pulse-check/{attemptId}/finish` — finishes the attempt and credits V Money only
  (never XP), bounded by a daily cap after the global VM multiplier is applied once.
- `GET /api/v1/pulse-check/{attemptId}/result` — a finished attempt's result.

**Arena (Phase 6 Checkpoints 1-6, D52-D56/D60/D61)**
- `GET /api/v1/arena/leaderboard` — the weekly leaderboard for a scope (World/State/India/Global).
  Kid-safe fields only (first name + last initial, never a full name, email, DOB or state on
  anyone else's row). Each row reports `rank`, `xp`, `zone` (promote/safe visible on any row,
  demote visible only on the viewer's own row, D54) and `rankDelta` (this week's move vs. last
  week's settled rank, null when there's nothing to compare). A thin scope transparently falls
  back to a broader one, or reports `notEnoughPlayers`, per the privacy floor (D52) - a scope
  below the floor never settles or pays out, not just hides from display.
- `GET /api/v1/arena/worlds` — the Worlds leaderboard (weekly XP, member count, 7-day sparkline).
- `GET /api/v1/arena/worlds/{worldId}/leaderboard` — one world's own leaderboard, same shape.
- `GET /api/v1/arena/activity` — a live-feeling recent-activity ticker.
- `POST /api/v1/arena/cheers`, `GET /api/v1/me/arena/cheers` — send a cheer (+XP, one per
  recipient per sender per day, a daily cap and a weekly per-sender-receiver cap, both enforced
  server-side under a row lock so concurrent cheers from different senders can never push a
  receiver's daily total past the cap - D53/D56/D61) and see your own aggregate weekly count
  (sender identity never shown to the receiver).
- `GET /api/v1/arena/chips`, `GET`/`PUT /api/v1/me/arena/chips` — the admin-managed "about me"
  chip catalog and a learner's own selection (capped at 3) - preset chips only, never free text.
- `GET /api/v1/users/{userId}/public-profile` — a learner's public Arena profile: name, level,
  rank title, badges, chips, week XP, streak, quiz accuracy, current world progress. No trading
  performance figure is shown here by design, not omission - a minor's ROI on a page other
  learners can open would invite unhealthy skill comparison rather than learning.

**Monthly Competition (Phase 6 Checkpoint 7, D57-D59)**
- `GET /api/v1/arena/competitions/current` — the current competition's metadata, virtual capital
  (a non-convertible sandbox balance, never V Money), prize bands and rules.
- `POST /api/v1/arena/competitions/current/enter` — enter it, seeded with the competition's own
  virtual capital.
- `POST /api/v1/arena/competitions/current/trades` — place a MARKET trade inside it. Same
  Idempotency-Key/no-client-price/rate-limit rules as a real stock order, but against an isolated
  sandbox table pair that never touches `vmoney_ledger` - only the prize at settlement ever
  creates real VM, and that's regression-tested directly against the database.
- `GET /api/v1/arena/competitions/current/me` — the caller's live rank/ROI in the competition.
- `GET /api/v1/arena/competitions/current/leaderboard` — the competition's ranked board, ROI%
  computed against the full starting capital (not just deployed capital), same kid-safe fields.

**Existing endpoints, additive changes only**
- `GET /api/v1/me/profile/overview` — gained `percentile` and `rankDeltaCells` (World /
  State-or-India / Global), read from the last weekly settlement; each cell is cleanly omitted
  (never a fabricated 0) when the scope never settled or the learner had no rank that week.
- `GET /api/v1/me/report-card` — gained `globalRank`, same settlement-backed source and the same
  clean-omission rule.

Not yet in the contract: Arena's admin-only endpoints (league settings, competition management)
are Server Actions per D16, intentionally outside this contract. Row expansion on the Players
ladder and the Competition leaderboard (best trade, win rate, avg hold time, quiz accuracy per
row) is a documented fast-follow, not built yet.

## 2026-09-27 — v1.0.0

Major bump: 15 new operations, but also a **breaking change** on 3 existing endpoints - the first
one this contract has ever published, so the leftmost version digit moves instead of the middle
one. Covers Phase 4 (trading engine: instruments, orders, mutual funds, SIPs, the market relay,
the Profile Trades tab) plus a post-Checkpoint-9 security-audit hardening pass.

**Breaking: V Money fields renamed and rescaled to paise (D37, `docs/ARCHITECTURE.md`)**
`vmoney_ledger` moved from whole V Money to exact paise (100 = 1 V Money) so a trade's cost/
proceeds never need rounding. Every response field derived from it is renamed with a `Paise`
suffix instead of keeping the old name with a silently-changed meaning:
- `GET /api/v1/me/stats/vmoney` — `balance` → `balancePaise`, `weeklyEarned` → `weeklyEarnedPaise`,
  `weeklySpent` → `weeklySpentPaise`. Values are now ×100 (e.g. a balance of 210 is now 21000).
- `GET /api/v1/me/wallet` — `balance` → `balancePaise`, `earnedThisMonth` → `earnedThisMonthPaise`,
  `earnedBySource[].amount` → `earnedBySource[].amountPaise`. Same ×100 rescale.
- `GET /api/v1/me/wallet/history` — each row's `amount` → `amountPaise`. Same ×100 rescale.

Any client consuming these three endpoints needs to switch to the new field names and divide by
100 for a whole-V-Money display value - this was never rounded server-side, and never will be.
Safe to do as a rename rather than a versioned/parallel field because no app has shipped against
the old names yet (pre-launch).

**Trading (Checkpoints 1-6, D40-D42)**
- `GET /api/v1/trade/instruments`, `GET /api/v1/trade/instruments/{symbol}`,
  `GET /api/v1/trade/instruments/{symbol}/candles` — the instrument catalog, live quote, and
  candle history (Twelve Data, cached).
- `GET /api/v1/trade/market-status` — LIVE / 15M DELAY / HALTED, driven by the Ops console's feed
  mode and per-symbol halts.
- `GET /api/v1/relay/config` — the market relay's only endpoint on this backend; authenticated by
  a shared secret, never a user session.
- `POST /api/v1/trade/orders` — place a MARKET or LIMIT stock order. Requires an Idempotency-Key
  header; the execution price always comes from the relay's live tick in Redis, never the client.
  A LIMIT order that isn't immediately marketable queues as `open` and is matched later by a
  scheduled job, or cancelled at day end if the market closes first.

**Mutual funds & SIPs (Checkpoints 7-8, D45-D46)**
- `GET /api/v1/trade/funds`, `GET /api/v1/trade/funds/{id}` — the fund catalog and one fund's
  detail, priced off the most recently ingested AMFI NAV.
- `POST /api/v1/trade/funds/orders` — buy (lump sum) or sell (redeem) fund units, same
  Idempotency-Key/no-client-price rules as stock orders.
- `GET /api/v1/trade/funds/sip`, `POST /api/v1/trade/funds/sip`,
  `PATCH /api/v1/trade/funds/sip/{id}` — list, create, and pause/resume/cancel a recurring SIP
  plan. A failed scheduled execution (insufficient balance, stale NAV) is always visible here,
  never silently skipped.

**Profile - Trades tab (Checkpoint 7, D43-D44)**
- `GET /api/v1/me/portfolio/summary` — cash balance, holdings market value, all-time trading P&L,
  and a 12-point equity sparkline built from a real chronological replay of every fill.
- `GET /api/v1/me/portfolio/stats` — closed-trade count, realized P&L, win/loss split, best/worst
  trade, open-positions count.
- `GET /api/v1/me/portfolio/trades` — the trade-history list, filterable All/Open/Closed,
  cursor-paginated through closed trades only (open positions are a snapshot, always on page one).

**Post-Checkpoint-9 security audit - additive only**
- `GET /api/v1/health` gained `relaySecret` (whether `RELAY_SHARED_SECRET` is configured),
  `tradingHalt` (`"ok" | "active"`, so an accidentally-left-on global halt shows up in uptime
  monitoring, not just `/admin`), and `market` fields.
- `POST /api/v1/trade/orders`, `POST /api/v1/trade/funds/orders`, `POST /api/v1/trade/funds/sip`
  each gained a documented `429 RATE_LIMITED` response (rate limiting was added server-side but
  the endpoints' request/response shapes are unchanged).

Not yet in the contract: Arena and news (`docs/ROADMAP.md` Phase 5+). TR-13 (orders list),
TR-35 (fund portfolio summary), TR-02/TR-36 (instrument/fund search-filter params), and TR-50/
TR-54 (Ops console tick-age indicator, SANDBOX label) are deferred to a future Trade tab build -
see `docs/FEATURE_MAP.md`.

## 2026-09-25 — v0.3.0

Minor bump: purely additive, 11 new operations plus new fields on 3 existing endpoints, nothing
removed and nothing changed incompatibly since v0.2.0. Covers Phase 3b (badges & rewards,
certificates, the weekly report card, daily goals, session time, `users.bio`/`preferences`).

**Badges & rewards**
- `GET /api/v1/me/badges` — every published badge with the caller's own unlock state and real
  progress toward a locked badge's threshold (not just 0).
- `GET /api/v1/me/rewards` — the reward catalog with the caller's own claim state; a reward's price
  is fixed and admin-set, never computed from the caller's own balance.
- `POST /api/v1/me/rewards/{id}/claim` — claim a reward. Idempotent against a double-tap, debits
  inside a row-locked transaction so a balance can never go negative under concurrency, and freezes
  the price paid on the claim row so a later price change never affects it. A reward can be claimed
  at most once per learner.
- `GET /api/v1/me/wallet` — V Money balance, earned this month, and an earn-source breakdown.
- `GET /api/v1/me/wallet/history` — the caller's full V Money ledger, cursor-paginated.

**Certificates**
- `GET /api/v1/me/certificates` — every certificate the caller has earned.
- `GET /api/v1/me/certificates/{worldId}` — one certificate's detail (issued idempotently on
  passing that world's Boss Quiz).
- `GET /api/v1/me/certificates/{worldId}/pdf` — a signed URL to the certificate's PDF.

**Weekly report card & daily goals**
- `GET /api/v1/me/report-card` — the current IST week's efficiency snapshot (retention, watch
  speed, quiz accuracy, consistency), an 8-week trend, and whether the report is currently shared
  with a verified parent (masked email + whether the weekly email is on) - progress-only, never a
  ranking or a comparison to other learners.
- `GET /api/v1/me/daily-goals` — today's progress toward each active daily goal (study minutes,
  a lesson completed); which goals are active and their targets are admin-editable data, not
  hardcoded. Never awards XP or V Money by itself.
- `POST /api/v1/me/session-time` — records a client-reported session-end ping toward today's
  study-minutes goal, capped at 60 minutes/day.

**Existing endpoints, additive changes only**
- `GET`/`PATCH /api/v1/me` — the `Me` schema gained `bio` (free-text, self-editable, up to 280
  characters, **private to the owner - never shown to any other learner, `docs/ARCHITECTURE.md`
  D36**) and `preferences` (sound/haptics/data-saver toggles).
- `GET /api/v1/health` — gained an `inngest` field (whether the background-jobs signing key is
  configured on a real deployment; always `"ok"` in local dev).

Not yet in the contract: everything from `docs/ROADMAP.md` Phase 4 onward (trading, Arena, news).
The weekly report card's PDF/story-card export is deferred, not built this phase.

## 2026-09-23 — v0.2.0

Minor bump: purely additive, 6 new operations, nothing removed or changed on any endpoint that
was already in v0.1.0. Covers Phase 3a (progress economy: rate limiting, the XP/V Money ledger,
Story/Doubt Zone completion, streaks, stat endpoints).

**Story/Doubt Zone completion (Checkpoint 3)**
- `POST /api/v1/lessons/{id}/serve` — starts the server-stamped timer for a Story/Doubt Zone
  lesson (the two lesson kinds with no graded quiz steps).
- `POST /api/v1/lessons/{id}/complete` — completes it once the admin-configured minimum time has
  genuinely elapsed since `serve` (server-enforced, not a client-reported duration).

**Stats (Checkpoint 4/5, World Home header tiles + Profile Overview)**
- `GET /api/v1/me/stats/streak` — current/longest streak and freezes left, for both the
  `learning` and `pulseCheck` habit loops.
- `GET /api/v1/me/stats/xp` — total XP, level, XP progress to the next level, and XP earned in
  the trailing 7 days. Level is always computed from total XP on the fly, never stored.
- `GET /api/v1/me/stats/vmoney` — V Money balance (summed live from the ledger, never a stored
  balance), plus V Money earned/spent in the trailing 7 days.
- `GET /api/v1/me/profile/overview` — the Profile screen's ID card: kid-safe name (first name +
  last initial only — never a photo or full name), joined date, level, XP progress, and the
  learner's current rank title (from a new admin-editable rank-title ladder). Percentile/rank is
  intentionally left out of all three stat endpoints above — that's Phase 6 (Arena's leaderboard),
  not this phase.

All four `stats`/`profile` endpoints require a signed-in, fully onboarded user and only ever
return the caller's own data — there is no way to pass another user's id to any of them.

Not yet in the contract: everything from `docs/ROADMAP.md` Phase 3b onward (badges, rewards,
certificates, weekly report card) and Phase 4+ (trading, Arena, news).

## 2026-09-22 — v0.1.0 (initial publish)

First formal publish of the contract — no prior version was ever published through this process,
so this establishes the `0.1.0` baseline rather than describing a bump. Covers everything built
through Phase 1, Phase 2a (onboarding, parental consent, legal documents) and Phase 2b (learning
content: mentors, worlds, lessons, quizzes).

**Identity, account & onboarding**
- `GET /api/v1/me`, `PATCH /api/v1/me`, `DELETE /api/v1/me` — profile, update, account deletion.
- `PATCH /api/v1/me/date-of-birth` — set-once, determines under-18 status.
- `PATCH /api/v1/me/onboarding-complete` — marks the first-open mentor-intro modal as seen.

**Legal documents & parental consent**
- `GET /api/v1/legal/{type}` — published Terms/Privacy/Risk-disclosure text.
- `GET /api/v1/me/legal-status` — this user's acceptance status per document.
- `POST /api/v1/me/legal/accept` — record self-acceptance.
- `POST /api/v1/me/legal/reapproval/resend` — resend a parent re-approval link after a legal
  document changes.
- `POST /api/v1/me/parent-consent/request` — start the parental consent flow for a minor.

**Learning content**
- `GET /api/v1/mentors`, `GET /api/v1/mentors/{key}` — published Lamma mentors.
- `GET /api/v1/worlds` — published worlds, ordered, with this user's own sequential unlock state.
- `GET /api/v1/worlds/{id}/lessons` — a world's lesson list.
- `GET /api/v1/lessons/{id}` — lesson detail.
- `GET /api/v1/me/current-lesson` — resume-banner pointer to the learner's in-progress lesson.
- `POST /api/v1/lessons/{id}/steps/{n}/serve` — serve the next quiz step (server-stamped timer
  start).
- `POST /api/v1/lessons/{id}/steps/{n}/answer` — submit and server-grade an answer (server-timed,
  idempotent, no answer/explanation leak before grading).

**System**
- `GET /api/v1/health` — service health, migration drift, legal-document and content-completeness
  warnings.
- `POST /api/webhooks/clerk`, `POST /api/webhooks/clerk-staff` — Clerk identity sync (consumer and
  staff apps), signature-verified.

Not yet in the contract: worlds/mentors/lessons/questions admin CRUD (Server Actions, not REST
per `docs/ARCHITECTURE.md` D16, so intentionally outside this contract) and everything in
`docs/ROADMAP.md` Phase 3 onward (XP/V Money, trading, Arena, news).
