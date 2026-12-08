# Market service contract

**Status: not built yet.** This document specifies the contract for our own future
market service at `https://market.finlamma.com`, to be built later alongside
`finlamma-market-relay`. It exists today only as a specification this backend's
`src/server/market/market-service-client.ts` already codes against (with both env
vars optional and unset, so nothing in this backend depends on the service actually
existing yet — see that file's own comment and `src/lib/env.ts`'s `MARKET_SERVICE_URL`/
`MARKET_SERVICE_SECRET`).

**Why a separate service, not just more of this backend or the relay directly**:
the relay (D5/D6/D40, `docs/ARCHITECTURE.md`) only ever holds a live tick for ~120
seconds (`px:<SYMBOL>:NSE`'s Redis TTL) — it was never designed to answer "what did
RELIANCE close at on 28 Nov 2026," and making it do so would mean teaching a
real-time relay to also be a historical data store, which is a different
responsibility. A separate market service that **stores daily closes** (its own
database, not Redis, not this backend's) is the right place for that — and gives us
a vendor-neutral place to put closing-price logic (holiday/weekend resolution,
caching, eventually multiple source reconciliation) that today lives, by necessity
and only as an owner-approved interim, directly in a Twelve Data call from
`src/server/competitions/service.ts`.

**This document does not commit to a delivery model** (a live relay-style feed vs.
a delayed-fill batch system for the Trade round) — see the `docs/WORK_LOG.md` open
blocker.

## Auth

Every request from this backend carries an `X-Market-Service-Secret` header, set to
`MARKET_SERVICE_SECRET` (`src/lib/env.ts`, optional — requests go out with no header
at all if it's unset, which only matters once the service is actually live and
checking for it). The service should compare it the same constant-time way
`src/lib/relay-auth.ts` compares `X-Relay-Secret` against `RELAY_SHARED_SECRET`
(hash both sides before `timingSafeEqual`, never a direct compare) — this backend
has no way to enforce that on the service's own implementation, but it's the
precedent to follow.

## `GET /v1/close`

Returns the closing price for one symbol on one requested calendar date, resolving
weekends/holidays to the last real trading day on or before it — **the service
resolves this, not the caller**. This backend's own `lastTradingDayIstDate`
(`src/server/competitions/service.ts`) already does this resolution today against
its own `market_holidays` table before calling out, so in practice `date` is always
already a trading day by the time this backend asks — but the service must still
resolve it independently (defense in depth, and so any other future caller doesn't
have to duplicate that logic).

**Query parameters**:

| Param | Required | Example | Notes |
|---|---|---|---|
| `symbol` | yes | `RELIANCE` | Our own instrument symbol, same string as `instruments.symbol` |
| `exchange` | yes | `NSE` | Only `NSE` exists in v1, not optional/defaulted |
| `date` | yes | `2026-11-30` | IST calendar date, `YYYY-MM-DD` |

**Response `200`**:

```json
{
  "symbol": "RELIANCE",
  "exchange": "NSE",
  "requestedDate": "2026-11-30",
  "tradingDate": "2026-11-28",
  "closePaise": 284510,
  "source": "nse_official_close"
}
```

| Field | Type | Notes |
|---|---|---|
| `symbol` | string | Echoes the request |
| `exchange` | string | Echoes the request |
| `requestedDate` | string (`YYYY-MM-DD`) | Echoes the request |
| `tradingDate` | string (`YYYY-MM-DD`) | The actual trading day this close is for — may differ from `requestedDate` if that date was a weekend/holiday |
| `closePaise` | integer | Paise, never a decimal-rupee string (CLAUDE.md rule 2) — matches every other money field in this backend |
| `source` | string | Where the service itself got this price (e.g. `"nse_official_close"`, `"twelvedata"`) — free text, this backend doesn't branch on it, only logs it |

This exact shape is what `src/server/market/market-service-client.ts`'s Zod schema
validates against; a response that fails validation is treated identically to a
network failure (returns `null`, this backend falls through to the Twelve Data
daily-candle path, never throws).

**Error responses**: any non-`200` (including `404` for an unknown symbol, `401`
for a missing/wrong secret, `5xx`) is treated as "no price available" by this
backend — there's no retry, no special-casing per status code. The service is free
to return a conventional `{ "error": { "message": "..." } }` body on failure; this
backend never reads it.

**Timeout**: this backend aborts the request after **3 seconds** and treats that as
failure (falls through), so the service should never be slower than that for a
`/v1/close` call it intends this backend to actually use.

## `GET /v1/quote`

For the future Trade round's live-pricing need (not called by anything in this
backend yet — no code depends on this endpoint today, unlike `/v1/close`).

**Query parameters**:

| Param | Required | Example |
|---|---|---|
| `symbol` | yes | `RELIANCE` |
| `exchange` | yes | `NSE` |

**Response `200`**:

```json
{
  "symbol": "RELIANCE",
  "exchange": "NSE",
  "pricePaise": 284620,
  "asOf": "2026-11-30T09:42:17.000Z"
}
```

| Field | Type | Notes |
|---|---|---|
| `pricePaise` | integer | Paise |
| `asOf` | string (ISO 8601 UTC) | When the service captured this price — same role as the relay's own `ts` field (D40) and `Quote.asOf` (`src/server/market/types.ts`); never "now" |

## What the service must do that this backend can't verify from the outside

- **Store daily closes** in its own persistent store (not Redis — Redis is the
  relay's live-tick cache with a ~120s TTL, D40, and was never meant to answer a
  "what was the close three weeks ago" query). This is the whole reason the service
  exists instead of this backend calling a vendor directly for settlement (which is
  what it does today, as the owner's narrow, explicit interim exception — see
  `src/server/competitions/service.ts`'s comment above `SETTLEMENT_DAILY_CANDLE_LOOKBACK`).
- Resolve weekends/holidays to the last trading day itself (see `GET /v1/close`
  above) — this backend's own holiday table (`market_holidays`) is NOT shared with
  the service; they must each hold a correct holiday calendar independently.
- Respond within 3 seconds for `/v1/close`, or this backend's caller treats it as
  unavailable and falls through.

## Open question this document does not resolve

See `docs/WORK_LOG.md`'s open-blockers list: **relay/market service delivery
model** — whether live prices for the Trade round come from a relay-style
always-on feed (like the existing `finlamma-market-relay` plan, D5/D6) or a
delayed-fill batch model, is an explicit decision deferred to the Trade round
itself, not assumed by anything in this document.
