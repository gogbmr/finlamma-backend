# Finlamma API — Endpoint Reference

> Generated from `openapi/openapi.json` (version 2.25.0) on 2026-12-29.
> Do not edit by hand. Regenerate with the contract script.

REST API for the Finlamma mobile app (/api/v1) and the internal admin/relay endpoints.

## Contents

**System**

- `GET /api/v1/health` — Health check
- `GET /api/v1/health/details` — Full diagnostic health payload (staff only, app ask C1)

**Users**

- `GET /api/v1/me` — Get my profile
- `PATCH /api/v1/me` — Update my preferences
- `DELETE /api/v1/me` — Delete my account
- `POST /api/v1/me/handle/reroll` — Reroll my peer-visible handle (D73)
- `GET /api/v1/avatars` — List active predefined avatars
- `PATCH /api/v1/me/avatar` — Set my avatar

**Legal**

- `GET /api/v1/legal/{type}` — Get a published legal document
- `GET /api/v1/me/legal-status` — Get my legal-document acceptance status
- `POST /api/v1/me/legal/accept` — Accept the currently published legal documents
- `POST /api/v1/me/legal/reapproval/resend` — Resend pending parent re-approval email(s)

**Onboarding**

- `PATCH /api/v1/me/date-of-birth` — Set my date of birth (once)
- `PATCH /api/v1/me/onboarding-complete` — Mark onboarding's mentor-intro modal as seen
- `POST /api/v1/me/parent-consent/request` — Request parental consent

**Learning**

- `GET /api/v1/mentors` — List published mentors
- `GET /api/v1/mentors/{key}` — Get a published mentor
- `GET /api/v1/worlds` — List published worlds
- `GET /api/v1/worlds/{id}/lessons` — List a world's published lessons
- `GET /api/v1/lessons/{id}` — Get a published lesson
- `POST /api/v1/lessons/{id}/serve` — Serve a Story or Doubt Zone lesson (starts its completion timer)
- `POST /api/v1/lessons/{id}/complete` — Complete a Story or Doubt Zone lesson (credits XP/V Money)
- `POST /api/v1/lessons/{id}/steps/{n}/serve` — Serve the next graded step of a lesson (starts or resumes an attempt)
- `POST /api/v1/lessons/{id}/steps/{n}/answer` — Submit an answer for the current step and grade it
- `GET /api/v1/me/current-lesson` — Get my current/resume lesson
- `GET /api/v1/me/stats/streak` — Get my streak stats (World Home header STREAK tile, WH-02)
- `GET /api/v1/me/stats/xp` — Get my XP stats (World Home header XP tile, WH-04)
- `GET /api/v1/me/stats/vmoney` — Get my V Money stats (World Home header V MONEY tile, WH-03)
- `GET /api/v1/me/stats/time` — Get my time-studied-today stat (World Home header TIME tile, WH-01)
- `GET /api/v1/me/profile/overview` — Get my profile overview (Profile screen ID card + quick stats, PR-01/02/05/06/07/08)
- `GET /api/v1/me/certificates` — List my certificates (PR-10/PR-36)
- `GET /api/v1/me/certificates/{worldId}` — Get my certificate for a world (PR-36)
- `GET /api/v1/me/certificates/{worldId}/pdf` — Get a signed download URL for my certificate PDF (PR-37/PR-38)
- `POST /api/v1/me/session-time` — Report a finished session's duration (World Home gap #5)
- `GET /api/v1/me/daily-goals` — Get today's daily goal progress (PR-09)
- `GET /api/v1/me/badges` — List my badges, unlocked and locked (PR-16/17/18/19/20)
- `GET /api/v1/me/rewards` — List my rewards catalog (PR-21/22/23)
- `POST /api/v1/me/rewards/{id}/claim` — Claim a reward (PR-22)
- `GET /api/v1/me/wallet` — Get my wallet summary (PR-21)
- `GET /api/v1/me/wallet/history` — Get my V Money ledger history (PR-24)
- `GET /api/v1/me/report-card` — My weekly report card (PR-30/31/32/33)

**Trade**

- `GET /api/v1/trade/instruments` — List tradeable instruments with live quotes (Explore mode, TR-02/08)
- `GET /api/v1/trade/instruments/search` — Search the full NSE equity catalog by symbol or name (stock-catalog)
- `GET /api/v1/trade/instruments/{symbol}` — Get one instrument's detail with a live quote (TR-15/17/19/20)
- `GET /api/v1/trade/instruments/{symbol}/candles` — Get candlestick history for an instrument (TR-05/16)
- `GET /api/v1/trade/instruments/{symbol}/chart-candles` — Get candlestick history for the full TradingView-style chart (trading-control-charts Part B)
- `GET /api/v1/trade/watchlist` — My own watchlist, with live quotes (watchlist-update)
- `POST /api/v1/trade/watchlist` — Add an instrument to my watchlist (watchlist-update)
- `DELETE /api/v1/trade/watchlist/{symbol}` — Remove an instrument from my watchlist (watchlist-update)
- `GET /api/v1/trade/market-status` — Get market status and this learner's trading-unlock progress (TR-01/34/57)
- `GET /api/v1/trade/indices` — List the NIFTY 50 / BANK NIFTY / SENSEX index strip (TR-04)
- `GET /api/v1/trade/orders` — My own order history (TR-13)
- `POST /api/v1/trade/orders` — Place an order (TR-30)
- `POST /api/v1/trade/orders/{id}/cancel` — Cancel a pending order
- `GET /api/v1/me/portfolio/summary` — Get my portfolio hero + equity sparkline (Profile Trades tab, PR-25)
- `GET /api/v1/me/portfolio/stats` — Get my trading stats grid + win/loss split (Profile Trades tab, PR-26/PR-27)
- `GET /api/v1/me/portfolio/trades` — Get my trade history, filterable All/Open/Closed (Profile Trades tab, PR-28)
- `GET /api/v1/trade/funds` — List active mutual funds with their latest NAV (Explore mode, TR-35/38)
- `GET /api/v1/trade/funds/summary` — My fund-portfolio folio summary (app ask A2)
- `GET /api/v1/trade/funds/{id}` — Get one fund's detail with its latest NAV (TR-39)
- `GET /api/v1/trade/funds/orders` — My own fund-order history (app ask A16, same semantics as GET /trade/orders)
- `POST /api/v1/trade/funds/orders` — Buy (lump sum) or sell (redeem) fund units
- `GET /api/v1/trade/funds/sip` — List my SIP plans, including recent execution history (TR-37)
- `POST /api/v1/trade/funds/sip` — Create a new SIP plan
- `PATCH /api/v1/trade/funds/sip/{id}` — Pause, resume or cancel a SIP plan

**Relay**

- `GET /api/v1/relay/config` — Get the market relay's config (market relay only, X-Relay-Secret)

**News**

- `GET /api/v1/news/feed` — Get the published news feed (NW-01..07)
- `GET /api/v1/news/{id}` — Get a published news story's full detail (NW-08)
- `POST /api/v1/news/{id}/read` — Mark a news story as read (NW-09)
- `POST /api/v1/news/{id}/bookmark` — Bookmark a news story (app ask A8)
- `DELETE /api/v1/news/{id}/bookmark` — Remove a news story bookmark (app ask A8)
- `GET /api/v1/news/desk-picks` — Get the currently active News Desk picks (NW-05, NW-46)

**Pulse Check**

- `GET /api/v1/pulse-check/current` — Get today's Pulse Check meta (NW-03)
- `POST /api/v1/pulse-check/start` — Start (or resume) today's Pulse Check attempt (NW-12)
- `POST /api/v1/pulse-check/{attemptId}/steps/{n}/serve` — Serve the next question in a Pulse Check attempt
- `POST /api/v1/pulse-check/{attemptId}/steps/{n}/answer` — Submit an answer for the current Pulse Check question and grade it
- `POST /api/v1/pulse-check/{attemptId}/finish` — Finish a Pulse Check attempt (NW-25, NW-26)
- `GET /api/v1/pulse-check/{attemptId}/result` — Get a finished Pulse Check attempt's result (NW-27..31)

**Webhooks**

- `POST /api/webhooks/clerk` — Clerk user webhook (consumer app)
- `POST /api/webhooks/clerk-staff` — Clerk user webhook (staff app)
- `POST /api/webhooks/revenuecat` — RevenueCat subscription webhook

**Arena**

- `GET /api/v1/arena/leaderboard` — Get the weekly Arena leaderboard for a scope (AR-05/06/07/09/10)
- `GET /api/v1/arena/worlds` — Get the Worlds leaderboard (AR-04/05)
- `GET /api/v1/arena/worlds/{worldId}/leaderboard` — Get one world's own weekly leaderboard (AR-06)
- `GET /api/v1/arena/activity` — Get the recent-activity ticker (AR-03)
- `POST /api/v1/arena/cheers` — Cheer another learner (AR-12)
- `GET /api/v1/me/arena/cheers` — Get my cheers-received summary (AR-12)
- `GET /api/v1/arena/chips` — List the active about-me chip catalog (AR-20)
- `GET /api/v1/me/arena/chips` — Get my selected about-me chips (AR-20)
- `PUT /api/v1/me/arena/chips` — Set my selected about-me chips (AR-20)
- `GET /api/v1/me/arena/contests` — List my joined Trade-tab contests (profile-contests)
- `GET /api/v1/users/{userId}/public-profile` — Get a learner's public Arena profile (AR-20)
- `GET /api/v1/arena/competitions/current` — Get the current Monthly Competition (AR-14)
- `POST /api/v1/arena/competitions/current/enter` — Enter the current Monthly Competition (AR-14)
- `GET /api/v1/arena/competitions/current/trades` — My own trades in the current Monthly Competition (app ask A11)
- `POST /api/v1/arena/competitions/current/trades` — Place a trade inside the current Monthly Competition (AR-14)
- `GET /api/v1/arena/competitions/current/me` — Get my status in the current Monthly Competition (AR-15)
- `GET /api/v1/arena/competitions/current/leaderboard` — Get the current Monthly Competition's ranked board (AR-16)
- `GET /api/v1/arena/competitions` — List Trade-tab contests (arena-contests)
- `GET /api/v1/arena/competitions/{id}` — Get one Trade-tab contest's detail (arena-contests)
- `GET /api/v1/arena/competitions/{id}/leaderboard` — Get one Trade-tab contest's ranked board (arena-contests)
- `GET /api/v1/arena/competitions/{id}/me` — Get my status in one Trade-tab contest (arena-contests)
- `POST /api/v1/arena/competitions/{id}/join` — Join a Trade-tab contest (arena-contests)
- `GET /api/v1/arena/khelo` — Get "what should I do next" suggestions (arena-update Phase 1 item 7)

**Doubt Zone**

- `POST /api/v1/doubt-zone/threads` — Open or resume a Doubt Zone AI thread (Phase 7 live 'Ask Lamma AI' mentor)
- `GET /api/v1/doubt-zone/threads/{id}/messages` — Get a Doubt Zone thread's message history
- `POST /api/v1/doubt-zone/threads/{id}/messages` — Send a message to the Doubt Zone AI mentor and stream its reply
- `POST /api/v1/doubt-zone/threads/{id}/messages/{messageId}/report` — Report a Doubt Zone AI reply

**Notifications**

- `POST /api/v1/me/push-token` — Register this device's Expo push token
- `DELETE /api/v1/me/push-token` — Unregister this device's Expo push token
- `GET /api/v1/me/notification-prefs` — Get my notification preferences (SET-07)
- `PATCH /api/v1/me/notification-prefs` — Update my notification preferences
- `GET /api/v1/me/notifications` — Get my notification feed (PR-29)
- `POST /api/v1/me/notifications/mark-read` — Mark my notifications as read (PR-29)
- `GET /api/v1/me/notifications/unread-count` — Get my unread notification count (WH-18)

**Monetisation**

- `GET /api/v1/me/entitlements` — Get my entitlements and ad/subscription eligibility

**Home**

- `GET /api/v1/me/home-popup` — Get the next home popup to show, if any
- `POST /api/v1/me/home-popup/event` — Record a home popup shown/tapped/closed event

**Analytics**

- `POST /api/track` — Homepage analytics beacon (public, anonymous)

## System

### `GET /api/v1/health`

**Health check**

Confirms the API is running, can reach the database, and has every migration applied. Used by uptime monitors - deliberately returns nothing beyond `status` (app ask C1); the full diagnostic payload (service config, mock/vendor status, commit SHA, content warnings) is behind staff auth at GET /api/v1/health/details.

**Auth:** none

**Responses**

- **200** — Service is healthy

```json
{
  "data": {
    "status": "ok"
  }
}
```

- **503** — Database is unreachable, migrations are pending, or the Clerk keys are misconfigured

```json
{
  "error": {
    "code": "SERVICE_UNAVAILABLE",
    "message": "Database is unreachable"
  }
}
```


---

### `GET /api/v1/health/details`

**Full diagnostic health payload (staff only, app ask C1)**

Everything GET /api/v1/health used to return publicly - service config, mock/vendor status, commit SHA, content warnings - now gated behind an active staff session. Open to any active staff member, not a specific permission, since this is operational visibility (same spirit as the Ops console's always-visible halt banner), not a money/PII-sensitive view. Unlike the public endpoint, migrations/clerkKeys are reported as data here, never a 503 - a staff member diagnosing an issue wants the full picture, not to be blocked by it.

**Auth:** clerkSession

**Responses**

- **200** — The full diagnostic payload

```json
{
  "data": {
    "status": "ok",
    "database": "ok",
    "migrations": "ok",
    "clerkKeys": "ok",
    "legalDocuments": "ok",
    "version": "2d303f6",
    "consentPiiHmacKey": "ok",
    "relaySecret": "ok",
    "storage": "ok",
    "redis": "ok",
    "worldsMissingBossQuiz": [],
    "tradingUnlockWorldMissing": false,
    "tradingHalt": "ok",
    "market": "mock",
    "devLiveProvider": {
      "active": false,
      "lastFetchAt": null,
      "source": null
    },
    "push": "mock",
    "relayPriceFreshness": [
      {
        "symbol": "RELIANCE",
        "exchange": "NSE",
        "ageSeconds": 4
      }
    ],
    "appUrl": "ok",
    "inngest": "ok",
    "timestamp": "2026-01-01T00:00:00.000Z"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Staff sign-in required"
  }
}
```

- **403** — No active staff account for this session

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "No active staff account for this session"
  }
}
```


---

## Users

### `GET /api/v1/me`

**Get my profile**

Returns the signed-in user's own profile, including read-only onboarding/consent state (dobSet, isMinor, parentConsentStatus) so the app can tell which onboarding step an account is on after a restart, reinstall or new device without caching anything sensitive locally. These fields are private to the owner only - never returned on any endpoint another learner can see.

**Auth:** bearerAuth

**Responses**

- **200** — The caller's profile

```json
{
  "data": {
    "id": "b3b6c6f0-8f2a-4b8b-9f0a-2b8b8b8b8b8b",
    "firstName": "Chirag",
    "lastInitial": "B",
    "handle": {
      "en": "Smart Saver",
      "hi": "समझदार बचतकर्ता",
      "hx": "Smart Saver"
    },
    "avatarUrl": "https://example.com",
    "email": "chirag@example.com",
    "phone": "+919876543210",
    "language": "en",
    "theme": "dark",
    "bio": "Saving up for my first SIP!",
    "state": "Maharashtra",
    "preferences": {
      "sound": true,
      "haptics": true,
      "dataSaver": false,
      "cheersEnabled": true,
      "homePopupsEnabled": true
    },
    "dobSet": true,
    "isMinor": false,
    "parentConsentStatus": "not_required"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Account deletion is pending - show "your account is being deleted"

```json
{
  "error": {
    "code": "ACCOUNT_DELETION_PENDING",
    "message": "This account is being deleted"
  }
}
```


---

### `PATCH /api/v1/me`

**Update my preferences**

Updates language, theme, bio, state and/or sound/haptics/data-saver preferences - the only profile fields this API owns. Name, email and phone are Clerk-owned identity fields, changed through the app's account settings and synced in automatically by the Clerk webhook. `preferences` is replaced whole, not deep-merged. `state` is optional and used only to place the learner in Arena's state-scope leaderboard - it is never shown on any profile.

**Auth:** bearerAuth

**Request body**

| Field | Type | Required | Description |
|---|---|---|---|
| `language` | string (en, hi, hx) | no | en (English), hi (Hindi) or hx (Hinglish). |
| `theme` | string (dark, light) | no |  |
| `bio` | string or null | no | Free-text, self-editable, private to the owner - never shown to any other learner. |
| `state` | string or null (Andhra Pradesh, Arunachal Pradesh, Assam, Bihar, Chhattisgarh, Goa, Gujarat, Haryana, Himachal Pradesh, Jharkhand, Karnataka, Kerala, Madhya Pradesh, Maharashtra, Manipur, Meghalaya, Mizoram, Nagaland, Odisha, Punjab, Rajasthan, Sikkim, Tamil Nadu, Telangana, Tripura, Uttar Pradesh, Uttarakhand, West Bengal, Andaman and Nicobar Islands, Chandigarh, Dadra and Nagar Haveli and Daman and Diu, Delhi, Jammu and Kashmir, Ladakh, Lakshadweep, Puducherry, ) | no | Optional. Used only to place you in Arena's state-scope leaderboard - never shown on your or anyone else's public profile. |
| `preferences` | object | no |  |
| `preferences.sound` | boolean | yes | In-app sound effects on/off. |
| `preferences.haptics` | boolean | yes | Haptic feedback on/off. |
| `preferences.dataSaver` | boolean | yes | Serves lower-resolution lesson videos when on. |
| `preferences.cheersEnabled` | boolean | yes | Off hides this learner's cheer button from every other learner's Arena view - no cheers can be sent to them while off. Never affects cheers they've already received. |
| `preferences.homePopupsEnabled` | boolean | yes | Off stops every home popup - both milestone celebrations and the daily news popup - from ever being shown to this learner. Default true. |

```json
{
  "language": "en",
  "theme": "dark",
  "bio": "Saving up for my first SIP!",
  "state": "Maharashtra",
  "preferences": {
    "sound": true,
    "haptics": true,
    "dataSaver": false,
    "cheersEnabled": true,
    "homePopupsEnabled": true
  }
}
```

**Responses**

- **200** — Updated profile

```json
{
  "data": {
    "id": "b3b6c6f0-8f2a-4b8b-9f0a-2b8b8b8b8b8b",
    "firstName": "Chirag",
    "lastInitial": "B",
    "handle": {
      "en": "Smart Saver",
      "hi": "समझदार बचतकर्ता",
      "hx": "Smart Saver"
    },
    "avatarUrl": "https://example.com",
    "email": "chirag@example.com",
    "phone": "+919876543210",
    "language": "en",
    "theme": "dark",
    "bio": "Saving up for my first SIP!",
    "state": "Maharashtra",
    "preferences": {
      "sound": true,
      "haptics": true,
      "dataSaver": false,
      "cheersEnabled": true,
      "homePopupsEnabled": true
    },
    "dobSet": true,
    "isMinor": false,
    "parentConsentStatus": "not_required"
  }
}
```

- **400** — Validation failed (e.g. neither field provided)

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Request validation failed",
    "details": {
      "_errors": [
        "Provide at least one of language, theme, bio, state or preferences"
      ]
    }
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Account deletion is pending - show "your account is being deleted"

```json
{
  "error": {
    "code": "ACCOUNT_DELETION_PENDING",
    "message": "This account is being deleted"
  }
}
```


---

### `DELETE /api/v1/me`

**Delete my account**

Durably records the deletion request and returns success immediately - the deletion is now guaranteed to complete (Clerk identity deleted, DB row anonymized, consent/push-token/Doubt Zone data scrubbed; ledger/trading/leaderboard history kept for integrity), even if a later step needs a background retry. The account stops being usable (ACCOUNT_DELETION_PENDING) immediately, before the background work finishes. Cannot be undone.

**Auth:** bearerAuth

**Responses**

- **200** — Deletion accepted - guaranteed to complete, possibly finishing in the background

```json
{
  "data": {
    "deleted": true
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Account deletion is already pending - show "your account is being deleted"

```json
{
  "error": {
    "code": "ACCOUNT_DELETION_PENDING",
    "message": "This account is being deleted"
  }
}
```


---

### `POST /api/v1/me/handle/reroll`

**Reroll my peer-visible handle (D73)**

Randomly assigns a new staff-curated handle, excluding the caller's current one where possible. Allowed once every 30 days - a second attempt inside the cooldown is rejected with RESEND_TOO_SOON and a retryAfterSeconds/nextRerollAvailableAt in the error details.

**Auth:** bearerAuth

**Responses**

- **200** — The caller's new handle and when the next reroll will be available

```json
{
  "data": {
    "handle": {
      "en": "Bright Bull",
      "hi": "तेज़ बैल",
      "hx": "Bright Bull"
    },
    "nextRerollAvailableAt": "2026-11-11T00:00:00.000Z"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```

- **429** — Still within the 30-day reroll cooldown

```json
{
  "error": {
    "code": "RESEND_TOO_SOON",
    "message": "You can reroll your handle again in a bit",
    "details": {
      "retryAfterSeconds": 1209600,
      "nextRerollAvailableAt": "2026-11-11T00:00:00.000Z"
    }
  }
}
```


---

### `GET /api/v1/avatars`

**List active predefined avatars**

The staff-managed catalog of predefined avatars a learner can pick from (PATCH /me/avatar) - active ones only, ordered by staff-set display order. There are no user-uploaded photos (CLAUDE.md rule 10) - isDefault marks whichever avatar is shown to anyone who hasn't picked one yet.

**Auth:** bearerAuth

**Responses**

- **200** — Active avatars, ordered

```json
{
  "data": [
    {
      "id": "00000000-0000-0000-0000-000000000000",
      "name": {
        "en": "Panda",
        "hi": "पांडा",
        "hx": "Panda"
      },
      "imageUrl": "https://example.com",
      "isDefault": false
    }
  ]
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `PATCH /api/v1/me/avatar`

**Set my avatar**

Picks one of the active predefined avatars from GET /api/v1/avatars - there is no photo upload (CLAUDE.md rule 10). Idempotent: setting the avatar you already have returns 200 unchanged.

**Auth:** bearerAuth

**Request body**

| Field | Type | Required | Description |
|---|---|---|---|
| `avatarId` | string | yes |  |

```json
{
  "avatarId": "b3b6c6f0-8f2a-4b8b-9f0a-2b8b8b8b8b8b"
}
```

**Responses**

- **200** — The caller's newly-set avatar

```json
{
  "data": {
    "avatarId": "00000000-0000-0000-0000-000000000000",
    "avatarUrl": "https://example.com"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```

- **404** — No active avatar with this id

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No active avatar with this id"
  }
}
```

- **429** — Too many avatar changes, or the rate limiter couldn't be reached

```json
{
  "error": {
    "code": "RATE_LIMITED",
    "message": "Too many avatar changes - slow down and try again shortly"
  }
}
```


---

## Legal

### `GET /api/v1/legal/{type}`

**Get a published legal document**

Public - no authentication required, since a user needs to be able to read the Terms before signing up. Returns the currently published version of the Terms, Privacy or Risk-disclosure document.

**Auth:** none

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `type` | path | string (terms, privacy, risk_disclosure) | yes | terms, privacy or risk_disclosure. |

**Responses**

- **200** — The currently published document

```json
{
  "data": {
    "type": "terms",
    "version": 1,
    "content": {
      "en": "[DRAFT PLACEHOLDER - pending legal review] Terms of use...",
      "hi": "[DRAFT PLACEHOLDER - pending legal review] उपयोग की शर्तें...",
      "hx": "[DRAFT PLACEHOLDER - pending legal review] Terms of use..."
    },
    "publishedAt": "2026-01-01T00:00:00.000Z",
    "isPlaceholder": true
  }
}
```

- **404** — No published version of this document type yet

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No published terms document yet"
  }
}
```


---

### `GET /api/v1/me/legal-status`

**Get my legal-document acceptance status**

Whether the signed-in user has accepted the currently published Terms/Privacy/Risk-disclosure themselves. For a minor, full access also requires the parent's own consent (see the parent-consent endpoints), not just this - this endpoint only covers legal-document acceptance.

**Auth:** bearerAuth

**Responses**

- **200** — Acceptance status per currently published document

```json
{
  "data": {
    "documents": [
      {
        "type": "terms",
        "currentVersion": 1,
        "accepted": true,
        "acceptedAt": "2026-01-01T00:00:00.000Z",
        "requiresParentReapproval": false,
        "parentApproved": true
      }
    ],
    "allAccepted": true,
    "allParentApproved": true
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Account deletion is pending - show "your account is being deleted"

```json
{
  "error": {
    "code": "ACCOUNT_DELETION_PENDING",
    "message": "This account is being deleted"
  }
}
```


---

### `POST /api/v1/me/legal/accept`

**Accept the currently published legal documents**

Records the signed-in user's own acceptance of every currently published Terms/Privacy/Risk-disclosure version not already accepted. Used both by an adult accepting for themselves and by a minor's own required in-app acceptance, done once after their parent has separately consented.

**Auth:** bearerAuth

**Responses**

- **200** — Newly accepted document types (empty if everything was already accepted)

```json
{
  "data": {
    "accepted": [
      "terms"
    ]
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```


---

### `POST /api/v1/me/legal/reapproval/resend`

**Resend pending parent re-approval email(s)**

For a minor whose parent already consented once, but a later material legal-document change now needs a fresh parent re-approval (see requiresParentReapproval on GET /api/v1/me/legal-status): resends the re-approval email(s), each with a fresh 7-day single-use link and a rotated withdraw link. Subject to the same 60s cooldown and daily cap as the original consent-request resend flow.

**Auth:** bearerAuth

**Responses**

- **200** — Re-approval email(s) resent

```json
{
  "data": {
    "resent": 1
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **409** — There's no pending re-approval for this account

```json
{
  "error": {
    "code": "CONSENT_NOT_NEEDED",
    "message": "There's no pending re-approval for this account"
  }
}
```

- **429** — Resend cooldown or daily cap reached

```json
{
  "error": {
    "code": "RESEND_TOO_SOON",
    "message": "Please wait a bit before requesting another email",
    "details": {
      "retryAfterSeconds": 42
    }
  }
}
```


---

## Onboarding

### `PATCH /api/v1/me/date-of-birth`

**Set my date of birth (once)**

Collected once at onboarding - determines whether the account needs parental consent. Can only be set once through this endpoint; a second call fails with CONFLICT. Only staff can correct a mistake after that, with a logged reason. Rejects with AGE_BELOW_MINIMUM (app ask C2) if the submitted date puts the learner under 13 - the date is never persisted, and the account is immediately queued for deletion the same way DELETE /me works, so a retry with a different date hits ACCOUNT_DELETION_PENDING instead of this endpoint again.

**Auth:** bearerAuth

**Request body**

| Field | Type | Required | Description |
|---|---|---|---|
| `dateOfBirth` | string | yes | YYYY-MM-DD. Can be set exactly once through this endpoint - contact support to correct a mistake after that. |

```json
{
  "dateOfBirth": "2012-05-14"
}
```

**Responses**

- **200** — Date of birth recorded

```json
{
  "data": {
    "dateOfBirth": "2012-05-14",
    "isMinor": true,
    "requiresParentConsent": true
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — The submitted date puts the learner below the minimum age (13) - never retryable with a different date

```json
{
  "error": {
    "code": "AGE_BELOW_MINIMUM",
    "message": "You must be at least 13 years old to use Finlamma"
  }
}
```

- **409** — Date of birth is already set

```json
{
  "error": {
    "code": "CONFLICT",
    "message": "Date of birth is already set - contact support to correct it"
  }
}
```


---

### `PATCH /api/v1/me/onboarding-complete`

**Mark onboarding's mentor-intro modal as seen**

Idempotent, unlike /me/date-of-birth - a repeat call is a harmless no-op that returns the original timestamp. Not a requireFullAccess gate; purely a 'have they seen it' flag for World Home's first-open mentor-intro modal (WH-11).

**Auth:** bearerAuth

**Responses**

- **200** — Onboarding marked complete (or already was)

```json
{
  "data": {
    "onboardingCompletedAt": "2026-01-01T00:00:00.000Z"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```


---

### `POST /api/v1/me/parent-consent/request`

**Request parental consent**

For an under-18 account: emails the given parent/guardian a magic link to a public consent page. Opening that link does nothing by itself - only the parent's own 'I consent' action there records anything. Safe to call again to resend (subject to a 60s cooldown and a daily cap, both per account and per parent email) or to change the parent's details before they've acted.

**Auth:** bearerAuth

**Request body**

| Field | Type | Required | Description |
|---|---|---|---|
| `parentName` | string | yes |  |
| `parentEmail` | string | yes |  |

```json
{
  "parentName": "Priya Sharma",
  "parentEmail": "priya.sharma@example.com"
}
```

**Responses**

- **200** — Consent email sent (or queued)

```json
{
  "data": {
    "status": "pending",
    "parentEmail": "priya.sharma@example.com"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **409** — Consent isn't needed (no date of birth yet, account is 18+, already consented), the parent email equals the account's own email, or that parent email is already linked to the maximum number of accounts

```json
{
  "error": {
    "code": "CONSENT_NOT_NEEDED",
    "message": "Set your date of birth first"
  }
}
```

- **429** — Resend cooldown or daily cap reached

```json
{
  "error": {
    "code": "RESEND_TOO_SOON",
    "message": "Please wait a bit before requesting another email",
    "details": {
      "retryAfterSeconds": 42
    }
  }
}
```


---

## Learning

### `GET /api/v1/mentors`

**List published mentors**

The published Lamma mentors, ordered by their display order - staff decide how many exist. Which world(s) a mentor covers is set per world (worlds.mentorId), not returned here.

**Auth:** bearerAuth

**Responses**

- **200** — Published mentors, ordered

```json
{
  "data": [
    {
      "id": "00000000-0000-0000-0000-000000000000",
      "key": "baby",
      "order": 1,
      "name": {
        "en": "Baby Lamma",
        "hi": "बेबी लामा",
        "hx": "Baby Lamma"
      },
      "bio": {
        "en": "The very first mentor - asks lots of questions, never judges.",
        "hi": "पहला मेंटर - बहुत सवाल पूछता है, कभी जज नहीं करता।",
        "hx": "Sabse pehla mentor - dher saara sawaal poochta hai, kabhi judge nahi karta."
      },
      "artUrl": "https://example.com"
    }
  ]
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/mentors/{key}`

**Get a published mentor**

A single mentor stage by its stable key (e.g. "baby"). 404 if not published.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `key` | path | string | yes | Stable slug identifying this mentor. |

**Responses**

- **200** — The published mentor

```json
{
  "data": {
    "id": "00000000-0000-0000-0000-000000000000",
    "key": "baby",
    "order": 1,
    "name": {
      "en": "Baby Lamma",
      "hi": "बेबी लामा",
      "hx": "Baby Lamma"
    },
    "bio": {
      "en": "The very first mentor - asks lots of questions, never judges.",
      "hi": "पहला मेंटर - बहुत सवाल पूछता है, कभी जज नहीं करता।",
      "hx": "Sabse pehla mentor - dher saara sawaal poochta hai, kabhi judge nahi karta."
    },
    "artUrl": "https://example.com"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```

- **404** — No published mentor with this key

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No published mentor with key \"baby\""
  }
}
```


---

### `GET /api/v1/worlds`

**List published worlds**

The published worlds, ordered - staff decide how many exist, no fixed count. Each world's `locked` field reflects this signed-in user's own progress - sequential unlock only (clearing the previous world's Boss Quiz), never an XP/level gate. The first world is always unlocked. `id` is needed to navigate into a world (see GET /api/v1/worlds/{id}/lessons); `completedLessons`/`totalLessons` are this user's own progress through the world's published lessons. Each world's mentor (full name/bio/art) is looked up separately by `mentorKey` via GET /api/v1/mentors.

**Auth:** bearerAuth

**Responses**

- **200** — Published worlds, ordered

```json
{
  "data": [
    {
      "id": "00000000-0000-0000-0000-000000000000",
      "order": 1,
      "title": {
        "en": "Money World",
        "hi": "मनी वर्ल्ड",
        "hx": "Money World"
      },
      "tagline": {
        "en": "From barter to UPI — the whole story of money",
        "hi": "बार्टर से UPI तक — पैसे की पूरी कहानी",
        "hx": "Barter se UPI tak — paise ki poori kahani"
      },
      "theme": "#7C3AED",
      "displayXpTarget": 5,
      "artUrl": "https://example.com",
      "cardMediaUrl": "https://example.com",
      "backgroundImageUrl": "https://example.com",
      "mentorKey": "baby",
      "locked": false,
      "completedLessons": 3,
      "totalLessons": 8
    }
  ]
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/worlds/{id}/lessons`

**List a world's published lessons**

The journey-map node list for one world (WH-12): id, chapter, step, kind, title, blurb, and this signed-in learner's own per-node `state` (done/current/available/locked) - no `content`, which is only needed once a specific lesson is actually opened (see GET /api/v1/lessons/{id}). Ordered by chapter then step. See docs/ARCHITECTURE.md D76 for exactly what each state value means and how it's computed.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

**Responses**

- **200** — The world's published lessons, ordered

```json
{
  "data": [
    {
      "id": "00000000-0000-0000-0000-000000000000",
      "chapter": 1,
      "step": 1,
      "kind": "video",
      "title": {
        "en": "string",
        "hi": "string",
        "hx": "string"
      },
      "blurb": {
        "en": "string",
        "hi": "string",
        "hx": "string"
      },
      "state": "current",
      "chapterNumber": 1,
      "durationSeconds": 48,
      "xpReward": 20,
      "vmRewardPaise": 3000,
      "rewardEarned": false
    }
  ]
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/lessons/{id}`

**Get a published lesson**

Full content for a single published lesson - what the Lesson Flow engine renders. Never includes a question's correct answer, only a reference id (see docs/DATA_MODEL.md's single-source-of-truth rule for questions, Checkpoint 5).

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

**Responses**

- **200** — The published lesson

```json
{
  "data": {
    "id": "00000000-0000-0000-0000-000000000000",
    "worldId": "00000000-0000-0000-0000-000000000000",
    "chapter": 1,
    "step": 1,
    "kind": "video",
    "title": {
      "en": "string",
      "hi": "string",
      "hx": "string"
    },
    "blurb": {
      "en": "string",
      "hi": "string",
      "hx": "string"
    },
    "content": {
      "lengthSeconds": 0,
      "scenes": [],
      "cues": [],
      "video": {
        "url": {
          "en": null,
          "hi": null,
          "hx": null
        }
      }
    },
    "chapterNumber": 1,
    "durationSeconds": 48,
    "xpReward": 20,
    "vmRewardPaise": 3000,
    "rewardEarned": false
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```

- **404** — No published lesson with this id

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No published lesson with this id"
  }
}
```


---

### `POST /api/v1/lessons/{id}/serve`

**Serve a Story or Doubt Zone lesson (starts its completion timer)**

For Story and Doubt Zone lessons only - these have no graded questions (docs/ARCHITECTURE.md D23), so unlike a Video/Quiz/Role Play/Boss Quiz lesson there is no POST .../steps/{n}/serve to call instead. The returned `startedAt` is server-stamped and never trusted from the client - POST /lessons/{id}/complete measures elapsed time from it, not from anything the app reports. Idempotent: re-serving an already-served (or already-completed) lesson returns the exact original startedAt, never a new one.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

**Responses**

- **200** — The lesson's current progress, with its server-stamped startedAt

```json
{
  "data": {
    "lessonId": "00000000-0000-0000-0000-000000000000",
    "status": "in_progress",
    "startedAt": "2026-01-01T00:00:00.000Z"
  }
}
```

- **400** — This lesson isn't a Story or Doubt Zone kind - use the graded-step endpoints instead

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "\"quiz\" lessons use POST /lessons/{id}/steps/{n}/serve, not this endpoint"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Either onboarding/parental consent/legal acceptance is incomplete (FORBIDDEN), or this lesson's world isn't unlocked for this learner yet (LESSON_LOCKED, D76, docs/ARCHITECTURE.md) - sequential unlock only, clear the previous world's Boss Quiz first

```json
{
  "error": {
    "code": "LESSON_LOCKED",
    "message": "This lesson isn't unlocked for you yet"
  }
}
```

- **404** — No published lesson with this id

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No published lesson with this id"
  }
}
```

- **429** — Too many requests - slow down and try again shortly

```json
{
  "error": {
    "code": "RATE_LIMITED",
    "message": "Too many requests - slow down and try again shortly"
  }
}
```


---

### `POST /api/v1/lessons/{id}/complete`

**Complete a Story or Doubt Zone lesson (credits XP/V Money)**

For Story and Doubt Zone lessons only (see POST .../serve). Requires the lesson to have been served first, and at least the kind's own admin-editable minimum time (settings_kv.lesson_flow_scoring.storyMinCompletionSeconds / doubtZoneMinCompletionSeconds) to have elapsed since that server-stamped serve time - never a client-reported duration (docs/ARCHITECTURE.md D21's server-timed reasoning applies here too). Credits at most once per user per lesson (docs/ECONOMY.md decision 4, D26): completing an already-completed lesson is an idempotent no-op, `credited: false`, never a second credit.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

**Responses**

- **200** — The lesson is now completed

```json
{
  "data": {
    "lessonId": "00000000-0000-0000-0000-000000000000",
    "status": "completed",
    "completedAt": "2026-01-01T00:00:00.000Z",
    "credited": true,
    "vmAwardedPaise": 5000
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Either onboarding/parental consent/legal acceptance is incomplete (FORBIDDEN), or this lesson's world isn't unlocked for this learner yet (LESSON_LOCKED, D76, docs/ARCHITECTURE.md) - sequential unlock only, clear the previous world's Boss Quiz first

```json
{
  "error": {
    "code": "LESSON_LOCKED",
    "message": "This lesson isn't unlocked for you yet"
  }
}
```

- **404** — No published lesson with this id

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No published lesson with this id"
  }
}
```

- **409** — Not served yet - call POST /lessons/{id}/serve first

```json
{
  "error": {
    "code": "CONFLICT",
    "message": "Not served yet - call POST /lessons/{id}/serve first"
  }
}
```

- **429** — Either too many requests, or not enough time has elapsed since serve yet (LESSON_TOO_SOON) - both mean: wait, then retry the exact same request

```json
{
  "error": {
    "code": "LESSON_TOO_SOON",
    "message": "Spend a bit more time here before completing (150s minimum, 40s so far)",
    "details": {
      "minSeconds": 150,
      "secondsElapsed": 40
    }
  }
}
```


---

### `POST /api/v1/lessons/{id}/steps/{n}/serve`

**Serve the next graded step of a lesson (starts or resumes an attempt)**

Server-timed (docs/ARCHITECTURE.md D21): the returned `servedAt` is what this step's timer runs from, and is never trusted from the client on submit. Only the current, next-in-sequence step can be served - no skipping ahead. Starts a new attempt on step 1 if none is in progress, or resumes an already-served-but-unanswered step idempotently. Never includes this question's correct answer or explanation - see POST .../answer.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |
| `n` | path | integer | yes |  |

**Responses**

- **200** — The step to render

```json
{
  "data": {
    "attemptId": "00000000-0000-0000-0000-000000000000",
    "stepIndex": 1,
    "totalSteps": 5,
    "questionId": "00000000-0000-0000-0000-000000000000",
    "prompt": {
      "en": "string",
      "hi": "string",
      "hx": "string"
    },
    "timerSeconds": 12,
    "servedAt": "2026-01-01T00:00:00.000Z",
    "format": "single_select",
    "payload": {
      "options": [
        {
          "en": "Spend everything as soon as it arrives",
          "hi": "जैसे ही पैसा आए, पूरा खर्च कर दें",
          "hx": "Jaise hi paisa aaye, pura kharch kar do"
        },
        {
          "en": "Set aside a fixed % of income every month",
          "hi": "हर महीने आय का एक तय % अलग रखें",
          "hx": "Har mahine income ka ek fix % alag rakho"
        },
        {
          "en": "Borrow money to buy stocks",
          "hi": "स्टॉक खरीदने के लिए पैसे उधार लें",
          "hx": "Stock kharidne ke liye paise udhaar lo"
        },
        {
          "en": "Never check your bank balance",
          "hi": "कभी भी बैंक बैलेंस न देखें",
          "hx": "Kabhi bhi bank balance na dekho"
        }
      ],
      "layout": "list"
    }
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Either onboarding/parental consent/legal acceptance is incomplete (FORBIDDEN), or this lesson's world isn't unlocked for this learner yet (LESSON_LOCKED, D76, docs/ARCHITECTURE.md) - sequential unlock only, clear the previous world's Boss Quiz first

```json
{
  "error": {
    "code": "LESSON_LOCKED",
    "message": "This lesson isn't unlocked for you yet"
  }
}
```

- **404** — No published lesson with this id, or its question is no longer available

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No published lesson with this id"
  }
}
```

- **409** — Not the current step (no skip-ahead - includes currentStepIndex/attemptId in `details` so the app can resume at the right step), or the step is already answered

```json
{
  "error": {
    "code": "CONFLICT",
    "message": "Not the current step - answer earlier steps first",
    "details": {
      "lessonId": "00000000-0000-0000-0000-000000000000",
      "attemptId": "00000000-0000-0000-0000-000000000000",
      "currentStepIndex": 2
    }
  }
}
```

- **429** — Too many requests - slow down and try again shortly

```json
{
  "error": {
    "code": "RATE_LIMITED",
    "message": "Too many requests - slow down and try again shortly"
  }
}
```


---

### `POST /api/v1/lessons/{id}/steps/{n}/answer`

**Submit an answer for the current step and grade it**

Server-graded and server-timed - the submitted answer is checked against the question's real answer server-side, and the elapsed time used for the speed bonus/timeout is measured from this step's serve time, never a client-reported value (docs/ARCHITECTURE.md D21). Idempotent: submitting again for an already-answered step returns the exact original graded result unchanged, no re-scoring. This is the ONLY response that reveals this question's correct answer and explanation - never for any other step. No `Idempotency-Key` header is needed (unlike trading orders): the (attempt, step) pair already is the natural idempotency key, since only one attempt is ever in progress per (user, lesson) and only one unanswered row can exist per step.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |
| `n` | path | integer | yes |  |

**Request body**

| Field | Type | Required | Description |
|---|---|---|---|
| `answer` | one of several | yes | One of the 7 shapes below, matching the format of the step being answered (returned by the matching serve call's `format` field). Never send a `format` field alongside `answer` - the server already knows it and would ignore one anyway. |

```json
{
  "answer": {
    "correctIndex": 1
  }
}
```

**Responses**

- **200** — The graded result for this step

```json
{
  "data": {
    "attemptId": "00000000-0000-0000-0000-000000000000",
    "stepIndex": 0,
    "totalSteps": 0,
    "isCorrect": true,
    "timedOut": true,
    "explanation": {
      "en": "string",
      "hi": "string",
      "hx": "string"
    },
    "xpAwardedPreview": 0,
    "speedBonusAwarded": true,
    "feverActive": true,
    "comboAfter": 0,
    "isAttemptComplete": true,
    "totalXpPreview": 0,
    "vmAwardedPaise": 5000,
    "totalVmAwardedPreviewPaise": 5000,
    "passed": true,
    "passMarkPct": 50,
    "format": "single_select",
    "correctAnswer": {
      "correctIndex": 1
    }
  }
}
```

- **400** — The submitted answer doesn't match this question's format shape

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Invalid answer for a \"single_select\" question: answer.correctIndex: Required"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Either onboarding/parental consent/legal acceptance is incomplete (FORBIDDEN), or this lesson's world isn't unlocked for this learner yet (LESSON_LOCKED, D76, docs/ARCHITECTURE.md) - sequential unlock only, clear the previous world's Boss Quiz first

```json
{
  "error": {
    "code": "LESSON_LOCKED",
    "message": "This lesson isn't unlocked for you yet"
  }
}
```

- **404** — No published lesson with this id, or the question no longer exists

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No published lesson with this id"
  }
}
```

- **409** — No active attempt, or this step hasn't been served yet

```json
{
  "error": {
    "code": "CONFLICT",
    "message": "This step hasn't been served yet"
  }
}
```

- **429** — Too many requests - slow down and try again shortly

```json
{
  "error": {
    "code": "RATE_LIMITED",
    "message": "Too many requests - slow down and try again shortly"
  }
}
```


---

### `GET /api/v1/me/current-lesson`

**Get my current/resume lesson**

Powers World Home's Resume banner (WH-06). Progress-aware: walks published worlds in sequential-unlock order and returns the first lesson in the first reachable world that isn't yet completed (covers every lesson kind - video/quiz/boss_quiz/role_play via quiz_attempts, story/doubt_zone via lesson_progress directly). If a Boss Quiz was attempted but failed, this resumes at that same Boss Quiz, since its world never actually unlocked the next one. If everything reachable is already completed, resumes at the last lesson of the last reachable world. The response shape is identical to GET /api/v1/lessons/{id}.

**Auth:** bearerAuth

**Responses**

- **200** — The caller's current (resume) lesson

```json
{
  "data": {
    "id": "00000000-0000-0000-0000-000000000000",
    "worldId": "00000000-0000-0000-0000-000000000000",
    "chapter": 1,
    "step": 1,
    "kind": "video",
    "title": {
      "en": "string",
      "hi": "string",
      "hx": "string"
    },
    "blurb": {
      "en": "string",
      "hi": "string",
      "hx": "string"
    },
    "content": {
      "lengthSeconds": 0,
      "scenes": [],
      "cues": [],
      "video": {
        "url": {
          "en": null,
          "hi": null,
          "hx": null
        }
      }
    },
    "chapterNumber": 1,
    "durationSeconds": 48,
    "xpReward": 20,
    "vmRewardPaise": 3000,
    "rewardEarned": false
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```

- **404** — No published worlds or lessons yet

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No published worlds yet"
  }
}
```


---

### `GET /api/v1/me/stats/streak`

**Get my streak stats (World Home header STREAK tile, WH-02)**

Current/longest streak and freezes left, for both independent habit loops - `learning` (lesson completions, docs/ECONOMY.md decision 5) and `pulseCheck` (News' Pulse Check, Phase 5 - always 0/0/full freezes until that phase ships the events that trigger it). Day boundaries are computed server-side in IST (Asia/Kolkata) from the server's own clock - never a client-reported date or timezone.

**Auth:** bearerAuth

**Responses**

- **200** — The caller's streak stats

```json
{
  "data": {
    "learning": {
      "current": 4,
      "longest": 11,
      "freezesLeft": 2
    },
    "pulseCheck": {
      "current": 4,
      "longest": 11,
      "freezesLeft": 2
    }
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/me/stats/xp`

**Get my XP stats (World Home header XP tile, WH-04)**

Total XP, current level and XP progress to the next level, plus XP earned in the trailing 7 days. Level is always derived from total XP using the admin-editable level curve (settings_kv) - it is never stored. Percentile rank is omitted until Phase 6 ships Arena's weekly leaderboard snapshot to read it from (docs/FEATURE_MAP.md PR-03).

**Auth:** bearerAuth

**Responses**

- **200** — The caller's XP stats

```json
{
  "data": {
    "level": 3,
    "totalXp": 1000,
    "xpIntoLevel": 300,
    "xpToNextLevel": 200,
    "weeklyXp": 180
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/me/stats/vmoney`

**Get my V Money stats (World Home header V MONEY tile, WH-03)**

Balance and V Money earned/spent in the trailing 7 days. Balance is always summed live from vmoney_ledger (CLAUDE.md rule 2) - it is never a stored column. There is no spend path yet in this phase (trading is Phase 4+), so weeklySpent is currently always 0 - it starts reflecting real spends automatically once one exists, no API change needed. "Earned from trade" (also part of WH-03) is omitted entirely until trading exists.

**Auth:** bearerAuth

**Responses**

- **200** — The caller's V Money stats

```json
{
  "data": {
    "balancePaise": 21000,
    "weeklyEarnedPaise": 9000,
    "weeklySpentPaise": 0
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/me/stats/time`

**Get my time-studied-today stat (World Home header TIME tile, WH-01)**

Today's (IST) running total from session_time_daily, the same total POST /me/session-time returns as a byproduct of recording a ping - this is a plain read, with no side effect. Day boundaries are computed server-side in IST (Asia/Kolkata) from the server's own clock - never a client-reported date or timezone.

**Auth:** bearerAuth

**Responses**

- **200** — The caller's time-studied-today stat

```json
{
  "data": {
    "todaySeconds": 1140
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/me/profile/overview`

**Get my profile overview (Profile screen ID card + quick stats, PR-01/02/05/06/07/08)**

The caller's own identity (first name + last initial - never a full name or photo), private to them the same way GET /me is (D73, docs/ARCHITECTURE.md - other learners see this learner's handle instead, never this), joined date, level, XP progress to the next level, the rank title the caller's current level currently qualifies for (admin-editable rank_titles table, or null if none applies yet), the learning streak, lesson-completion progress, quiz accuracy and a 7-day activity dot calendar. `percentile` and `rankDeltaCells` (World/State-or-India/Global) read from Arena's last weekly settlement - each is null, cleanly, whenever there's nothing to report (no settlement yet, a scope below the privacy floor, or no XP that week).

**Auth:** bearerAuth

**Responses**

- **200** — The caller's profile overview

```json
{
  "data": {
    "firstName": "Aarav",
    "lastInitial": "S",
    "avatarUrl": "https://example.com",
    "joinedAt": "2026-01-05T09:12:00.000Z",
    "level": 3,
    "totalXp": 1000,
    "xpIntoLevel": 300,
    "xpToNextLevel": 200,
    "rankTitle": {
      "en": "string",
      "hi": "string",
      "hx": "string"
    },
    "percentile": 8,
    "rankDeltaCells": {
      "world": {
        "scope": "global",
        "rank": 186,
        "poolSize": 2400,
        "topPercentPct": 8,
        "rankDelta": 14
      },
      "stateOrIndia": {
        "scope": "global",
        "rank": 186,
        "poolSize": 2400,
        "topPercentPct": 8,
        "rankDelta": 14
      },
      "global": {
        "scope": "global",
        "rank": 186,
        "poolSize": 2400,
        "topPercentPct": 8,
        "rankDelta": 14
      }
    },
    "streak": {
      "current": 4,
      "longest": 12,
      "freezesLeft": 2
    },
    "lessons": {
      "completed": 18,
      "total": 40,
      "pct": 45
    },
    "quizAccuracyPct": 82,
    "activityDotCalendar": [
      {
        "date": "2026-09-17",
        "active": true
      }
    ]
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/me/certificates`

**List my certificates (PR-10/PR-36)**

Every world the caller has completed (passed that world's Boss Quiz), newest first. Each certificate's xpEarned/accuracyPct is a snapshot from the moment it was issued, never recomputed later.

**Auth:** bearerAuth

**Responses**

- **200** — The caller's certificates

```json
{
  "data": [
    {
      "worldId": "b3b6c6f0-8f2a-4b8b-9f0a-2b8b8b8b8b8b",
      "worldTitle": {
        "en": "string",
        "hi": "string",
        "hx": "string"
      },
      "code": "FL-MW-2026-000001",
      "xpEarned": 1250,
      "accuracyPct": 88,
      "issuedAt": "2026-04-17T12:00:00.000Z"
    }
  ]
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/me/certificates/{worldId}`

**Get my certificate for a world (PR-36)**

The caller's certificate for a specific world, if they've earned one.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `worldId` | path | string | yes |  |

**Responses**

- **200** — The caller's certificate for this world

```json
{
  "data": {
    "worldId": "b3b6c6f0-8f2a-4b8b-9f0a-2b8b8b8b8b8b",
    "worldTitle": {
      "en": "string",
      "hi": "string",
      "hx": "string"
    },
    "code": "FL-MW-2026-000001",
    "xpEarned": 1250,
    "accuracyPct": 88,
    "issuedAt": "2026-04-17T12:00:00.000Z"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```

- **404** — No certificate for this world yet

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No certificate for this world yet"
  }
}
```


---

### `GET /api/v1/me/certificates/{worldId}/pdf`

**Get a signed download URL for my certificate PDF (PR-37/PR-38)**

Renders the PDF on first request (server-side, no headless browser) and uploads it to storage; every later call returns a fresh signed URL to the same file. The app downloads or shares this URL directly - Finlamma never sends it anywhere on the learner's behalf.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `worldId` | path | string | yes |  |

**Responses**

- **200** — A short-lived signed URL to the certificate PDF

```json
{
  "data": {
    "url": "https://xxx.supabase.co/storage/v1/s3/finlamma/certificates/..."
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```

- **404** — No certificate for this world yet

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No certificate for this world yet"
  }
}
```

- **503** — Storage is not configured

```json
{
  "error": {
    "code": "SERVICE_UNAVAILABLE",
    "message": "Storage is not configured"
  }
}
```


---

### `POST /api/v1/me/session-time`

**Report a finished session's duration (World Home gap #5)**

Sent once when a session (a lesson/screen, not a heartbeat) ends - adds to today's (IST) running total, feeding the daily goal meter's study-minutes target and the weekly report card's watch-speed sub-metric. Not reward-bearing (no XP/VM derives from this), so this is a client-reported, best-effort signal, capped at 1 hour per call.

**Auth:** bearerAuth

**Request body**

| Field | Type | Required | Description |
|---|---|---|---|
| `seconds` | integer | yes | Duration of one finished session (a lesson/screen, not a heartbeat) - sent once when the session ends, capped at 1 hour per call. |

```json
{
  "seconds": 240
}
```

**Responses**

- **200** — Updated running total for today

```json
{
  "data": {
    "todaySeconds": 1140
  }
}
```

- **400** — seconds out of range

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "seconds must be between 1 and 3600"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/me/daily-goals`

**Get today's daily goal progress (PR-09)**

Today's (IST) progress on every currently-active daily goal, admin-configured via settings_kv (target and on/off per type - see docs/PRODUCT_SPEC.md §2). Never awards XP or V Money - a pure progress display over rewards the underlying activity already paid.

**Auth:** bearerAuth

**Responses**

- **200** — Today's active goals with progress

```json
{
  "data": [
    {
      "type": "study_minutes",
      "target": 20,
      "current": 12,
      "completed": false
    }
  ]
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/me/badges`

**List my badges, unlocked and locked (PR-16/17/18/19/20)**

Every published badge with the caller's own progress and unlock state. A locked badge shows real progress toward its threshold (e.g. "7/10"), not just 0, so the app can render progress rings for badges not yet earned.

**Auth:** bearerAuth

**Responses**

- **200** — The caller's badges

```json
{
  "data": [
    {
      "id": "00000000-0000-0000-0000-000000000000",
      "name": {
        "en": "string",
        "hi": "string",
        "hx": "string"
      },
      "description": {
        "en": "string",
        "hi": "string",
        "hx": "string"
      },
      "category": "learning",
      "vmReward": 100,
      "iconKey": "string",
      "iconUrl": "https://example.com",
      "target": 10,
      "progress": 7,
      "unlocked": true,
      "unlockedAt": "2026-01-01T00:00:00.000Z",
      "conditions": [
        {
          "metric": "lessons_completed",
          "window": "all_time",
          "windowDays": null,
          "value": 10,
          "current": 7
        }
      ],
      "seriesKey": "trading_streak",
      "tierOrder": 1
    }
  ]
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/me/rewards`

**List my rewards catalog (PR-21/22/23)**

Every published reward with a fixed, admin-set price and whether the caller has already claimed it - a reward can be claimed at most once per learner.

**Auth:** bearerAuth

**Responses**

- **200** — The reward catalog

```json
{
  "data": [
    {
      "id": "00000000-0000-0000-0000-000000000000",
      "name": {
        "en": "string",
        "hi": "string",
        "hx": "string"
      },
      "description": {
        "en": "string",
        "hi": "string",
        "hx": "string"
      },
      "category": "finlamma",
      "priceVm": 500,
      "iconKey": "string",
      "claimed": true
    }
  ]
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `POST /api/v1/me/rewards/{id}/claim`

**Claim a reward (PR-22)**

Debits the reward's price_vm from the caller's balance and records the claim. A reward can be claimed at most once per learner - calling this again on an already-claimed reward is an idempotent replay (alreadyClaimed: true, no second debit), never a second charge. Balance can never go negative: the debit runs inside a locked transaction, so two concurrent claims for the same learner can never both succeed if only one can be afforded.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

**Responses**

- **200** — Claimed (or already claimed)

```json
{
  "data": {
    "rewardId": "00000000-0000-0000-0000-000000000000",
    "pricePaid": 0,
    "alreadyClaimed": true,
    "claimedAt": "2026-01-01T00:00:00.000Z"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```

- **404** — No published reward with this id

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No published reward with this id"
  }
}
```

- **409** — Insufficient V Money balance

```json
{
  "error": {
    "code": "INSUFFICIENT_VMONEY",
    "message": "Not enough V Money - this costs 500, you have 200"
  }
}
```

- **429** — Too many claim attempts, or the rate limiter couldn't be reached (fails closed)

```json
{
  "error": {
    "code": "RATE_LIMITED",
    "message": "Too many claim attempts - slow down and try again shortly"
  }
}
```


---

### `GET /api/v1/me/wallet`

**Get my wallet summary (PR-21)**

V Money balance (always summed live from the ledger, never a stored balance), V Money earned this IST calendar month, and an earn-source breakdown - only sourceTypes with a real earning this month appear in the breakdown.

**Auth:** bearerAuth

**Responses**

- **200** — The caller's wallet summary

```json
{
  "data": {
    "balancePaise": 125000,
    "earnedThisMonthPaise": 30000,
    "earnedBySource": [
      {
        "sourceType": "lesson_completion",
        "amountPaise": 30000
      }
    ]
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/me/wallet/history`

**Get my V Money ledger history (PR-24)**

The caller's full earn/spend ledger, newest first, cursor-paginated.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `limit` | query | string | no |  |
| `cursor` | query | string | no |  |

**Responses**

- **200** — A page of the caller's ledger history

```json
{
  "data": [
    {
      "id": "00000000-0000-0000-0000-000000000000",
      "amountPaise": -50000,
      "sourceType": "reward_claim",
      "reason": "Reward claimed",
      "reasonLocalized": null,
      "createdAt": "2026-01-01T00:00:00.000Z"
    }
  ],
  "nextCursor": "string"
}
```

- **400** — Invalid limit or cursor

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Invalid cursor"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/me/report-card`

**My weekly report card (PR-30/31/32/33)**

The current IST week's efficiency snapshot (null until the first Monday after signup has run), an 8-week efficiency-score trend, whether it's currently shared with a verified parent (docs/ARCHITECTURE.md D33), and PR-30's global Arena rank (null until the first weekly settlement has run). Coach notes are progress-only and never comparative.

**Auth:** bearerAuth

**Responses**

- **200** — The caller's report card

```json
{
  "data": {
    "current": {
      "weekStartDate": "2026-09-21",
      "efficiencyScore": 0,
      "subMetrics": {
        "retention": 0,
        "watchSpeed": 0,
        "quizAccuracy": 0,
        "consistency": 0
      },
      "moduleBreakdown": [
        {
          "worldId": "00000000-0000-0000-0000-000000000000",
          "worldTitle": "string",
          "worldTitleLocalized": null,
          "lessonsCompleted": 0,
          "minutesSpent": 0,
          "accuracyPct": 0,
          "grade": "S"
        }
      ],
      "topicMastery": [
        {
          "topic": "string",
          "accuracyPct": 0
        }
      ],
      "coachNotes": [
        {
          "category": "strength",
          "text": {
            "en": "string",
            "hi": "string",
            "hx": "string"
          }
        }
      ]
    },
    "trend": [
      {
        "weekStartDate": "string",
        "efficiencyScore": 0
      }
    ],
    "sharedWithParent": {
      "maskedEmail": "j***@gmail.com",
      "weeklyEmailOn": true
    },
    "globalRank": 186
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

## Trade

### `GET /api/v1/trade/instruments`

**List tradeable instruments with live quotes (Explore mode, TR-02/08)**

Every active instrument with its live quote merged in. Visible regardless of the learner's trading-unlock progress (explore mode, PRODUCT_SPEC.md §4) - only placing an order is gated. `quote` is null when the market-data vendor has no data for a symbol right now; the app should show the instrument's own last-known display fields, never a synthetic price (no volatility control, ever).

**Auth:** bearerAuth

**Responses**

- **200** — Active instruments with live quotes

```json
{
  "data": [
    {
      "symbol": "RELIANCE",
      "exchange": "NSE",
      "name": "Reliance Industries Ltd",
      "sector": "Oil, Gas & Conglomerate",
      "tags": [
        "NIFTY 50",
        "Large cap"
      ],
      "lotSize": 1,
      "halted": true,
      "logoUrl": "https://assets.parqet.com/logos/symbol/RELIANCE.NS",
      "quote": {
        "pricePaise": 284510,
        "changePaise": 1250,
        "changePercent": 0.44,
        "openPaise": 283000,
        "highPaise": 285200,
        "lowPaise": 282500,
        "previousClosePaise": 283260,
        "volume": 5231400,
        "asOf": "2026-01-01T00:00:00.000Z"
      },
      "sparkline": [
        283000,
        283400,
        284100,
        283800,
        284510
      ]
    }
  ],
  "disclaimer": "Prices and charts are real NSE market data, used for virtual practice only. Trades here use V Money, never real rupees. Nothing on this screen is investment advice.",
  "disclaimerLocalized": {
    "en": "Prices and charts are real NSE market data, used for virtual practice only. Trades here use V Money, never real rupees. Nothing on this screen is investment advice.",
    "hi": "कीमतें और चार्ट असली NSE बाज़ार डेटा हैं, सिर्फ़ वर्चुअल अभ्यास के लिए इस्तेमाल होते हैं। यहाँ ट्रेड V Money से होते हैं, असली रुपयों से नहीं। इस स्क्रीन पर कुछ भी निवेश सलाह नहीं है।",
    "hx": "Prices aur charts real NSE market data hain, sirf virtual practice ke liye. Yahaan trades V Money se hote hain, real rupees se nahi. Is screen par kuch bhi investment advice nahi hai."
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/trade/instruments/search`

**Search the full NSE equity catalog by symbol or name (stock-catalog)**

Unlike GET /trade/instruments (which only ever returns the curated/featured list), this searches every active instrument - including the ~2000+ auto-imported NSE stocks - by symbol or company name, case-insensitive. Results are ranked with a symbol-prefix match (e.g. 'RELI' -> RELIANCE) ahead of a mid-string or name-only match, then alphabetically. Quote-enriched (and sparkline-enriched) only for this page's own rows, never the whole matching set, so this endpoint's cost never scales with catalog size the way returning every match with a live quote would. `about`/`tip`/`sector`/`logoUrl` are null for most auto-imported stocks (no staff-written copy or sector classification exists yet) - the app should fall back to initials for a null `logoUrl` and simply omit an empty About/Tip section.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `q` | query | string | yes | Symbol or company name, case-insensitive. |
| `cursor` | query | string | no | Opaque pagination cursor from a previous page's nextCursor. |
| `limit` | query | integer | no | Page size, max 20. |

**Responses**

- **200** — A page of matching instruments with their live quotes

```json
{
  "data": [
    {
      "symbol": "RELIANCE",
      "exchange": "NSE",
      "name": "Reliance Industries Ltd",
      "sector": "Oil, Gas & Conglomerate",
      "tags": [
        "NIFTY 50",
        "Large cap"
      ],
      "lotSize": 1,
      "halted": true,
      "logoUrl": "https://assets.parqet.com/logos/symbol/RELIANCE.NS",
      "quote": {
        "pricePaise": 284510,
        "changePaise": 1250,
        "changePercent": 0.44,
        "openPaise": 283000,
        "highPaise": 285200,
        "lowPaise": 282500,
        "previousClosePaise": 283260,
        "volume": 5231400,
        "asOf": "2026-01-01T00:00:00.000Z"
      },
      "sparkline": [
        283000,
        283400,
        284100,
        283800,
        284510
      ]
    }
  ],
  "nextCursor": "string",
  "disclaimer": "Prices and charts are real NSE market data, used for virtual practice only. Trades here use V Money, never real rupees. Nothing on this screen is investment advice.",
  "disclaimerLocalized": {
    "en": "Prices and charts are real NSE market data, used for virtual practice only. Trades here use V Money, never real rupees. Nothing on this screen is investment advice.",
    "hi": "कीमतें और चार्ट असली NSE बाज़ार डेटा हैं, सिर्फ़ वर्चुअल अभ्यास के लिए इस्तेमाल होते हैं। यहाँ ट्रेड V Money से होते हैं, असली रुपयों से नहीं। इस स्क्रीन पर कुछ भी निवेश सलाह नहीं है।",
    "hx": "Prices aur charts real NSE market data hain, sirf virtual practice ke liye. Yahaan trades V Money se hote hain, real rupees se nahi. Is screen par kuch bhi investment advice nahi hai."
  }
}
```

- **400** — q shorter than 2 characters, or an invalid cursor/limit

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Request validation failed"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/trade/instruments/{symbol}`

**Get one instrument's detail with a live quote (TR-15/17/19/20)**

Instrument fundamentals (sector, about, tip, market cap, P/E), a live quote, and the trading disclaimer. `about`/`tip` are admin-curated, educational-only copy - never a buy/sell signal (CLAUDE.md, docs/ROADMAP.md's pre-launch legal-review checklist item).

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `symbol` | path | string | yes |  |

**Responses**

- **200** — The instrument's detail

```json
{
  "data": {
    "symbol": "RELIANCE",
    "exchange": "NSE",
    "name": "Reliance Industries Ltd",
    "sector": "Oil, Gas & Conglomerate",
    "tags": [
      "NIFTY 50",
      "Large cap"
    ],
    "lotSize": 1,
    "halted": true,
    "logoUrl": "https://assets.parqet.com/logos/symbol/RELIANCE.NS",
    "quote": {
      "pricePaise": 284510,
      "changePaise": 1250,
      "changePercent": 0.44,
      "openPaise": 283000,
      "highPaise": 285200,
      "lowPaise": 282500,
      "previousClosePaise": 283260,
      "volume": 5231400,
      "asOf": "2026-01-01T00:00:00.000Z"
    },
    "about": {
      "en": "string",
      "hi": "string",
      "hx": "string"
    },
    "tip": {
      "en": "string",
      "hi": "string",
      "hx": "string"
    },
    "mcap": 1925000000000,
    "pe": 24.3
  },
  "disclaimer": "Prices and charts are real NSE market data, used for virtual practice only. Trades here use V Money, never real rupees. Nothing on this screen is investment advice.",
  "disclaimerLocalized": {
    "en": "Prices and charts are real NSE market data, used for virtual practice only. Trades here use V Money, never real rupees. Nothing on this screen is investment advice.",
    "hi": "कीमतें और चार्ट असली NSE बाज़ार डेटा हैं, सिर्फ़ वर्चुअल अभ्यास के लिए इस्तेमाल होते हैं। यहाँ ट्रेड V Money से होते हैं, असली रुपयों से नहीं। इस स्क्रीन पर कुछ भी निवेश सलाह नहीं है।",
    "hx": "Prices aur charts real NSE market data hain, sirf virtual practice ke liye. Yahaan trades V Money se hote hain, real rupees se nahi. Is screen par kuch bhi investment advice nahi hai."
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```

- **404** — No active instrument with this symbol

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No instrument with this symbol"
  }
}
```


---

### `GET /api/v1/trade/instruments/{symbol}/candles`

**Get candlestick history for an instrument (TR-05/16)**

OHLCV candles for one of the app's fixed chart timeframes (1D/1W/1M/3M/1Y).

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `symbol` | path | string | yes |  |
| `tf` | query | string (1D, 1W, 1M, 3M, 1Y) | no | Chart timeframe. |

**Responses**

- **200** — OHLCV candles, oldest first

```json
{
  "data": [
    {
      "timestamp": "2026-01-01T00:00:00.000Z",
      "openPaise": 0,
      "highPaise": 0,
      "lowPaise": 0,
      "closePaise": 0,
      "volume": 0
    }
  ],
  "disclaimer": "Prices and charts are real NSE market data, used for virtual practice only. Trades here use V Money, never real rupees. Nothing on this screen is investment advice.",
  "disclaimerLocalized": {
    "en": "Prices and charts are real NSE market data, used for virtual practice only. Trades here use V Money, never real rupees. Nothing on this screen is investment advice.",
    "hi": "कीमतें और चार्ट असली NSE बाज़ार डेटा हैं, सिर्फ़ वर्चुअल अभ्यास के लिए इस्तेमाल होते हैं। यहाँ ट्रेड V Money से होते हैं, असली रुपयों से नहीं। इस स्क्रीन पर कुछ भी निवेश सलाह नहीं है।",
    "hx": "Prices aur charts real NSE market data hain, sirf virtual practice ke liye. Yahaan trades V Money se hote hain, real rupees se nahi. Is screen par kuch bhi investment advice nahi hai."
  }
}
```

- **400** — Invalid timeframe

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Invalid tf - must be one of 1D, 1W, 1M, 3M, 1Y"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```

- **404** — No active instrument with this symbol

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No instrument with this symbol"
  }
}
```


---

### `GET /api/v1/trade/instruments/{symbol}/chart-candles`

**Get candlestick history for the full TradingView-style chart (trading-control-charts Part B)**

Granular OHLCV candles for the full-screen chart's interval chips (1m/5m/15m/30m/45m/1h/2h/4h/1d/1w/1mo), with scroll-back support. `range` sets how much history one page covers - both the FIRST page and every scroll-back page. To load older bars, pass the oldest bar's `timestamp` already shown back as `before`; stop once `hasMore` is false. Not every interval/range combination is valid (e.g. 5Y/MAX are 1w/1mo-only) - an invalid one is a 400 VALIDATION_FAILED naming the allowed ranges. This is a separate endpoint from GET .../candles (TR-05/16's fixed 1D/1W/1M/3M/1Y timeframes) - that one is unchanged.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `symbol` | path | string | yes |  |
| `interval` | query | string (1m, 5m, 15m, 30m, 45m, 1h, 2h, 4h, 1d, 1w, 1mo) | yes | Chart interval/candle size. |
| `range` | query | string (1D, 5D, 1M, 3M, 1Y, 5Y, MAX) | yes | How much history one page covers - both the first page and every scroll-back page (see `before`). Not every range is valid for every interval - 5Y/MAX are 1w/1mo-only, 1w/1mo themselves require 1M or longer. An invalid combination is a 400 VALIDATION_FAILED. |
| `before` | query | string | no | Scroll-back cursor - load the page of bars ending strictly before this instant. |

**Responses**

- **200** — OHLCV candles, oldest first, plus hasMore

```json
{
  "data": {
    "candles": [
      {
        "timestamp": "2026-01-01T00:00:00.000Z",
        "openPaise": 0,
        "highPaise": 0,
        "lowPaise": 0,
        "closePaise": 0,
        "volume": 0
      }
    ],
    "hasMore": true
  },
  "disclaimer": "Prices and charts are real NSE market data, used for virtual practice only. Trades here use V Money, never real rupees. Nothing on this screen is investment advice.",
  "disclaimerLocalized": {
    "en": "Prices and charts are real NSE market data, used for virtual practice only. Trades here use V Money, never real rupees. Nothing on this screen is investment advice.",
    "hi": "कीमतें और चार्ट असली NSE बाज़ार डेटा हैं, सिर्फ़ वर्चुअल अभ्यास के लिए इस्तेमाल होते हैं। यहाँ ट्रेड V Money से होते हैं, असली रुपयों से नहीं। इस स्क्रीन पर कुछ भी निवेश सलाह नहीं है।",
    "hx": "Prices aur charts real NSE market data hain, sirf virtual practice ke liye. Yahaan trades V Money se hote hain, real rupees se nahi. Is screen par kuch bhi investment advice nahi hai."
  }
}
```

- **400** — Invalid interval, range, before, or a range not supported for this interval

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "range 5Y isn't supported for interval 15m - allowed: 1D, 5D, 1M"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```

- **404** — No active instrument with this symbol

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No instrument with this symbol"
  }
}
```


---

### `GET /api/v1/trade/watchlist`

**My own watchlist, with live quotes (watchlist-update)**

The caller's own saved instrument list, oldest-added first, in the same per-item shape as GET /trade/instruments (symbol/exchange/name/sector/tags/lotSize/halted/quote/sparkline). On a user's very first call ONLY, if they have never been seeded before, 10 default blue chips are inserted automatically - removing every item afterwards leaves the list genuinely empty on every later call, it is never re-seeded. Same auth tier as other /trade reads - visible regardless of trading-unlock progress, same as Explore mode.

**Auth:** bearerAuth

**Responses**

- **200** — The caller's watchlist

```json
{
  "data": [
    {
      "symbol": "RELIANCE",
      "exchange": "NSE",
      "name": "Reliance Industries Ltd",
      "sector": "Oil, Gas & Conglomerate",
      "tags": [
        "NIFTY 50",
        "Large cap"
      ],
      "lotSize": 1,
      "halted": true,
      "logoUrl": "https://assets.parqet.com/logos/symbol/RELIANCE.NS",
      "quote": {
        "pricePaise": 284510,
        "changePaise": 1250,
        "changePercent": 0.44,
        "openPaise": 283000,
        "highPaise": 285200,
        "lowPaise": 282500,
        "previousClosePaise": 283260,
        "volume": 5231400,
        "asOf": "2026-01-01T00:00:00.000Z"
      },
      "sparkline": [
        283000,
        283400,
        284100,
        283800,
        284510
      ]
    }
  ],
  "disclaimer": "Prices and charts are real NSE market data, used for virtual practice only. Trades here use V Money, never real rupees. Nothing on this screen is investment advice.",
  "disclaimerLocalized": {
    "en": "Prices and charts are real NSE market data, used for virtual practice only. Trades here use V Money, never real rupees. Nothing on this screen is investment advice.",
    "hi": "कीमतें और चार्ट असली NSE बाज़ार डेटा हैं, सिर्फ़ वर्चुअल अभ्यास के लिए इस्तेमाल होते हैं। यहाँ ट्रेड V Money से होते हैं, असली रुपयों से नहीं। इस स्क्रीन पर कुछ भी निवेश सलाह नहीं है।",
    "hx": "Prices aur charts real NSE market data hain, sirf virtual practice ke liye. Yahaan trades V Money se hote hain, real rupees se nahi. Is screen par kuch bhi investment advice nahi hai."
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `POST /api/v1/trade/watchlist`

**Add an instrument to my watchlist (watchlist-update)**

Idempotent - adding a symbol already in the watchlist returns the current list with `alreadyPresent: true`, never a duplicate and never an error. Capped at 20 items/user (WATCHLIST_LIMIT_REACHED) - checked only for a genuinely new addition, never for an already-present symbol. Only active instruments can be added.

**Auth:** bearerAuth

**Request body**

| Field | Type | Required | Description |
|---|---|---|---|
| `symbol` | string | yes | An active instrument's symbol. |

```json
{
  "symbol": "TCS"
}
```

**Responses**

- **200** — The updated watchlist

```json
{
  "data": {
    "items": [
      {
        "symbol": "RELIANCE",
        "exchange": "NSE",
        "name": "Reliance Industries Ltd",
        "sector": "Oil, Gas & Conglomerate",
        "tags": [
          "NIFTY 50",
          "Large cap"
        ],
        "lotSize": 1,
        "halted": true,
        "logoUrl": "https://assets.parqet.com/logos/symbol/RELIANCE.NS",
        "quote": {
          "pricePaise": 284510,
          "changePaise": 1250,
          "changePercent": 0.44,
          "openPaise": 283000,
          "highPaise": 285200,
          "lowPaise": 282500,
          "previousClosePaise": 283260,
          "volume": 5231400,
          "asOf": "2026-01-01T00:00:00.000Z"
        },
        "sparkline": [
          283000,
          283400,
          284100,
          283800,
          284510
        ]
      }
    ],
    "alreadyPresent": false
  },
  "disclaimer": "Prices and charts are real NSE market data, used for virtual practice only. Trades here use V Money, never real rupees. Nothing on this screen is investment advice.",
  "disclaimerLocalized": {
    "en": "Prices and charts are real NSE market data, used for virtual practice only. Trades here use V Money, never real rupees. Nothing on this screen is investment advice.",
    "hi": "कीमतें और चार्ट असली NSE बाज़ार डेटा हैं, सिर्फ़ वर्चुअल अभ्यास के लिए इस्तेमाल होते हैं। यहाँ ट्रेड V Money से होते हैं, असली रुपयों से नहीं। इस स्क्रीन पर कुछ भी निवेश सलाह नहीं है।",
    "hx": "Prices aur charts real NSE market data hain, sirf virtual practice ke liye. Yahaan trades V Money se hote hain, real rupees se nahi. Is screen par kuch bhi investment advice nahi hai."
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```

- **404** — No active instrument with this symbol

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No instrument with this symbol"
  }
}
```

- **409** — The watchlist is already at its cap

```json
{
  "error": {
    "code": "WATCHLIST_LIMIT_REACHED",
    "message": "You can only watch up to 20 instruments - remove one first"
  }
}
```

- **429** — Too many watchlist changes, or the rate limiter couldn't be reached

```json
{
  "error": {
    "code": "RATE_LIMITED",
    "message": "Too many watchlist changes - slow down and try again shortly"
  }
}
```


---

### `DELETE /api/v1/trade/watchlist/{symbol}`

**Remove an instrument from my watchlist (watchlist-update)**

Idempotent - removing a symbol that isn't currently in the watchlist (or was never a real instrument at all) still returns 200 with the unchanged current list, never a 404. Removing every item leaves the list genuinely empty - it is never re-seeded.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `symbol` | path | string | yes |  |

**Responses**

- **200** — The updated watchlist

```json
{
  "data": {
    "items": [
      {
        "symbol": "RELIANCE",
        "exchange": "NSE",
        "name": "Reliance Industries Ltd",
        "sector": "Oil, Gas & Conglomerate",
        "tags": [
          "NIFTY 50",
          "Large cap"
        ],
        "lotSize": 1,
        "halted": true,
        "logoUrl": "https://assets.parqet.com/logos/symbol/RELIANCE.NS",
        "quote": {
          "pricePaise": 284510,
          "changePaise": 1250,
          "changePercent": 0.44,
          "openPaise": 283000,
          "highPaise": 285200,
          "lowPaise": 282500,
          "previousClosePaise": 283260,
          "volume": 5231400,
          "asOf": "2026-01-01T00:00:00.000Z"
        },
        "sparkline": [
          283000,
          283400,
          284100,
          283800,
          284510
        ]
      }
    ]
  },
  "disclaimer": "Prices and charts are real NSE market data, used for virtual practice only. Trades here use V Money, never real rupees. Nothing on this screen is investment advice.",
  "disclaimerLocalized": {
    "en": "Prices and charts are real NSE market data, used for virtual practice only. Trades here use V Money, never real rupees. Nothing on this screen is investment advice.",
    "hi": "कीमतें और चार्ट असली NSE बाज़ार डेटा हैं, सिर्फ़ वर्चुअल अभ्यास के लिए इस्तेमाल होते हैं। यहाँ ट्रेड V Money से होते हैं, असली रुपयों से नहीं। इस स्क्रीन पर कुछ भी निवेश सलाह नहीं है।",
    "hx": "Prices aur charts real NSE market data hain, sirf virtual practice ke liye. Yahaan trades V Money se hote hain, real rupees se nahi. Is screen par kuch bhi investment advice nahi hai."
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```

- **429** — Too many watchlist changes, or the rate limiter couldn't be reached

```json
{
  "error": {
    "code": "RATE_LIMITED",
    "message": "Too many watchlist changes - slow down and try again shortly"
  }
}
```


---

### `GET /api/v1/trade/market-status`

**Get market status and this learner's trading-unlock progress (TR-01/34/57)**

Whether NSE is open right now, the Ops console's feed mode and global halt state, and whether this learner has unlocked the order pad - with a worldsToGo progress count when not yet unlocked (D25: position-based, never a specific world's id/name; settings_kv.trading_unlock_override_user_ids can also unlock a specific user id, internal/ support use only - watchlist-update). Explore mode (quotes/charts/instrument list) and the learner's own watchlist (GET/POST/DELETE /api/v1/trade/watchlist) both stay visible/usable regardless of this - only placing an order is gated. `recommendedPollIntervalMs` (item 5, Phase 4 Trade asks) is server-controlled, so the app's refresh cadence can change without an app release.

**Auth:** bearerAuth

**Responses**

- **200** — Current market status

```json
{
  "data": {
    "marketOpen": true,
    "feedMode": "live",
    "globalHalt": true,
    "tradingUnlocked": true,
    "tradingLockReason": "locked_by_progress",
    "worldsToGo": 2,
    "recommendedPollIntervalMs": 5000
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/trade/indices`

**List the NIFTY 50 / BANK NIFTY / SENSEX index strip (TR-04)**

Index-level value + change for a fixed set of indices - not tradeable instruments, so there's no DB row per index (docs/DATA_MODEL.md); values come from the same market-data provider and cache path as every other quote in this API. An index the vendor has no data for right now is simply omitted from the list, never returned with a synthetic value.

**Auth:** bearerAuth

**Responses**

- **200** — Current index strip

```json
{
  "data": {
    "indices": [
      {
        "symbol": "NIFTY50",
        "name": "NIFTY 50",
        "valuePaise": 2450035,
        "changePaise": 12500,
        "changePercent": 0.51,
        "asOf": "2026-01-01T00:00:00.000Z"
      }
    ]
  },
  "disclaimer": "Prices and charts are real NSE market data, used for virtual practice only. Trades here use V Money, never real rupees. Nothing on this screen is investment advice.",
  "disclaimerLocalized": {
    "en": "Prices and charts are real NSE market data, used for virtual practice only. Trades here use V Money, never real rupees. Nothing on this screen is investment advice.",
    "hi": "कीमतें और चार्ट असली NSE बाज़ार डेटा हैं, सिर्फ़ वर्चुअल अभ्यास के लिए इस्तेमाल होते हैं। यहाँ ट्रेड V Money से होते हैं, असली रुपयों से नहीं। इस स्क्रीन पर कुछ भी निवेश सलाह नहीं है।",
    "hx": "Prices aur charts real NSE market data hain, sirf virtual practice ke liye. Yahaan trades V Money se hote hain, real rupees se nahi. Is screen par kuch bhi investment advice nahi hai."
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/trade/orders`

**My own order history (TR-13)**

Every status included - open, filled, cancelled (with `cancelReason` distinguishing the learner's own cancel from the end-of-day auto-cancel). No 'rejected' status exists (docs/ARCHITECTURE.md D41) - a rejected order attempt is a thrown error at request time, never a row here. `idempotencyKey` lets the app resolve an "outcome unknown" attempt (e.g. a request that timed out client-side) by looking up the exact key it sent - this is always scoped to the caller's own orders, so it can never surface another learner's order even with a guessed key. Cursor-paginated newest first, same (createdAt, id) stable-cursor shape as GET /me/portfolio/trades.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `status` | query | string (open, filled, cancelled) | no | Omit to return every status. |
| `idempotencyKey` | query | string | no |  |
| `limit` | query | string | no |  |
| `cursor` | query | string | no |  |

**Responses**

- **200** — A page of the caller's own orders

```json
{
  "data": [
    {
      "id": "00000000-0000-0000-0000-000000000000",
      "symbol": "RELIANCE",
      "side": "buy",
      "type": "market",
      "qty": 0,
      "limitPricePaise": 0,
      "status": "open",
      "fillPricePaise": 0,
      "createdAt": "2026-01-01T00:00:00.000Z",
      "filledAt": "2026-01-01T00:00:00.000Z",
      "cancelledAt": "2026-01-01T00:00:00.000Z",
      "cancelReason": null
    }
  ],
  "nextCursor": "string"
}
```

- **400** — Invalid status, limit or cursor

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Invalid cursor"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `POST /api/v1/trade/orders`

**Place an order (TR-30)**

MARKET or LIMIT, BUY or SELL, whole shares only. Requires an Idempotency-Key header - retrying the exact same request with the same key returns the original result (`replayed: true`), never a second order; reusing the key with a different request is rejected. The execution price always comes from the market relay's live tick in Redis, never a client-sent price (CLAUDE.md, trading-rules skill) - see docs/ARCHITECTURE.md D40/D41 for the full pricing and rejection-reason design. A LIMIT order that isn't immediately marketable is queued (`status: "open"`) rather than filled - Checkpoint 6's matching job fills it later, or cancels it at day end if the market closes first.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `Idempotency-Key` | header | string | yes | Client-generated, unique per order attempt. |

**Request body**

| Field | Type | Required | Description |
|---|---|---|---|
| `symbol` | string | yes |  |
| `side` | string (buy, sell) | yes |  |
| `type` | string (market, limit) | yes |  |
| `qty` | integer | yes |  |
| `limitPricePaise` | integer | no |  |

```json
{
  "symbol": "RELIANCE",
  "side": "buy",
  "type": "market",
  "qty": 1
}
```

**Responses**

- **200** — The order (filled, queued as open, or replayed from an identical earlier request)

```json
{
  "data": {
    "id": "00000000-0000-0000-0000-000000000000",
    "symbol": "RELIANCE",
    "side": "buy",
    "type": "market",
    "qty": 0,
    "limitPricePaise": 0,
    "status": "open",
    "fillPricePaise": 0,
    "createdAt": "2026-01-01T00:00:00.000Z",
    "filledAt": "2026-01-01T00:00:00.000Z",
    "cancelledAt": "2026-01-01T00:00:00.000Z",
    "cancelReason": null,
    "replayed": true
  }
}
```

- **400** — Invalid input, or a missing Idempotency-Key header

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Idempotency-Key header is required"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding incomplete, or trading isn't unlocked yet for this learner

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Trading is locked until you clear more worlds"
  }
}
```

- **404** — No active instrument with this symbol

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No instrument with this symbol"
  }
}
```

- **409** — The order can't be placed right now - MARKET_CLOSED, MARKET_HALTED, SYMBOL_HALTED, MARKET_PAUSED, PRICE_STALE, PRICE_UNAVAILABLE, INSUFFICIENT_MARGIN, INSUFFICIENT_HOLDINGS, or IDEMPOTENCY_REPLAY (the same key was reused for a different request)

```json
{
  "error": {
    "code": "INSUFFICIENT_MARGIN",
    "message": "Not enough V Money for this order",
    "details": {
      "balancePaise": 10000,
      "requiredPaise": 28451000
    }
  }
}
```

- **429** — Too many order attempts, or the rate limiter couldn't be reached (fails closed)

```json
{
  "error": {
    "code": "RATE_LIMITED",
    "message": "Too many order attempts - slow down and try again shortly"
  }
}
```


---

### `POST /api/v1/trade/orders/{id}/cancel`

**Cancel a pending order**

Only ever cancels the caller's own order - an id that doesn't exist, or belongs to another learner, returns a plain 404 (never 403), so an order id can't be probed to learn whether it exists. No V Money is released: a queued (`status: "open"`) order was never debited in the first place (CLAUDE.md, trading-rules skill) - margin is only ever checked and charged at the moment of an actual fill, never reserved ahead of it. Calling this again on an order you already cancelled is an idempotent success (the current row, unchanged). An order that has already filled, or already expired at end-of-day, can't be cancelled - `ORDER_NOT_CANCELLABLE` names its current status.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

**Responses**

- **200** — Cancelled (or already cancelled)

```json
{
  "data": {
    "id": "00000000-0000-0000-0000-000000000000",
    "symbol": "RELIANCE",
    "side": "buy",
    "type": "market",
    "qty": 0,
    "limitPricePaise": 0,
    "status": "open",
    "fillPricePaise": 0,
    "createdAt": "2026-01-01T00:00:00.000Z",
    "filledAt": "2026-01-01T00:00:00.000Z",
    "cancelledAt": "2026-01-01T00:00:00.000Z",
    "cancelReason": null
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```

- **404** — No order with this id (including one that belongs to another learner)

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No order with this id"
  }
}
```

- **409** — The order has already filled, or already expired at end-of-day

```json
{
  "error": {
    "code": "ORDER_NOT_CANCELLABLE",
    "message": "Cannot cancel an order that is already filled",
    "details": {
      "status": "filled"
    }
  }
}
```


---

### `GET /api/v1/me/portfolio/summary`

**Get my portfolio hero + equity sparkline (Profile Trades tab, PR-25)**

Cash balance, current holdings market value, all-time trading P&L (realized + unrealized, never compared against a fixed starting deposit - V Money is earned from many non-trading sources) and up to 12 equity-curve points built by replaying every fill chronologically.

**Auth:** bearerAuth

**Responses**

- **200** — The caller's portfolio summary

```json
{
  "data": {
    "cashBalancePaise": 84000,
    "holdingsMarketValuePaise": 24420,
    "totalValuePaise": 108420,
    "allTimePnlPaise": 8420,
    "allTimePnlPct": 8.4,
    "dayPnlPaise": 1250,
    "dayPnlPercent": 1.1,
    "equityBarsPaise": [
      34000,
      41000,
      46000,
      58000,
      71000,
      66000,
      80000,
      92000,
      88000,
      95000,
      101000,
      108420
    ]
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/me/portfolio/stats`

**Get my trading stats grid + win/loss split (Profile Trades tab, PR-26/PR-27)**

Realized P&L, win rate, average hold time and best/worst trade, all derived from closed (SELL) fills. Does not include a "coins earned from trading" figure - placing a trade never pays XP/V Money in this app's economy, only lessons/badges/streaks/rewards do.

**Auth:** bearerAuth

**Responses**

- **200** — The caller's trading stats

```json
{
  "data": {
    "totalClosedTrades": 42,
    "realizedPnlPaise": 624000,
    "winCount": 26,
    "lossCount": 16,
    "winRatePct": 61.9,
    "avgHoldDays": 3.4,
    "bestTrade": {
      "symbol": "ZOMATO",
      "realizedPnlPaise": 72000,
      "filledAt": "2026-08-14T10:12:00.000Z"
    },
    "worstTrade": {
      "symbol": "ZOMATO",
      "realizedPnlPaise": 72000,
      "filledAt": "2026-08-14T10:12:00.000Z"
    },
    "openPositionsCount": 4
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/me/portfolio/trades`

**Get my trade history, filterable All/Open/Closed (Profile Trades tab, PR-28)**

`open` rows are current holdings (a snapshot, not a log); `closed` rows are past SELL fills with their realized P&L. `cursor` only ever pages through CLOSED trades - open positions are always returned in full on the first page (no cursor given) and omitted from every later page, so they're never duplicated across pages.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `status` | query | string (all, open, closed) | no |  |
| `limit` | query | string | no |  |
| `cursor` | query | string | no |  |

**Responses**

- **200** — A page of the caller's trade history

```json
{
  "data": [
    {
      "kind": "open",
      "symbol": "HDFCBANK",
      "exchange": "NSE",
      "qty": 6,
      "avgPricePaise": 161200,
      "livePricePaise": 166100,
      "unrealizedPnlPaise": 29400,
      "unrealizedPnlPct": 3,
      "positionOpenedAt": "2026-09-02T04:00:00.000Z"
    }
  ],
  "nextCursor": "string"
}
```

- **400** — Invalid status, limit or cursor

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Invalid cursor"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/trade/funds`

**List active mutual funds with their latest NAV (Explore mode, TR-35/38)**

Every fund shown here is a fictional Finlamma-branded wrapper over a real AMFI scheme, tracked internally for realistic NAV movement (docs/ARCHITECTURE.md D45) - the real scheme code is never included in this or any other response. `latestNav` is null if this fund has never been ingested yet. `heldUnitsMilli`/`holdingValuePaise` (TR-38) are this learner's own position in each fund - null/null if they don't hold it.

**Auth:** bearerAuth

**Responses**

- **200** — Active funds with their latest NAV

```json
{
  "data": [
    {
      "id": "00000000-0000-0000-0000-000000000000",
      "name": "Finlamma Nifty 50 Index Fund",
      "category": "index",
      "risk": "very_low",
      "description": {
        "en": "string",
        "hi": "string",
        "hx": "string"
      },
      "expenseRatioBps": 20,
      "minLumpSumPaise": 10000,
      "minSipPaise": 10000,
      "latestNav": {
        "navPaise": 1629607,
        "date": "2026-09-25"
      },
      "heldUnitsMilli": 12500,
      "holdingValuePaise": 203700
    }
  ],
  "disclaimer": "NAV data reflects real mutual fund market movement, used for virtual practice only. Investments here use V Money, never real rupees. Nothing on this screen is investment advice.",
  "disclaimerLocalized": {
    "en": "NAV data reflects real mutual fund market movement, used for virtual practice only. Investments here use V Money, never real rupees. Nothing on this screen is investment advice.",
    "hi": "NAV डेटा असली म्यूचुअल फंड बाज़ार की हलचल दिखाता है, सिर्फ़ वर्चुअल अभ्यास के लिए। यहाँ निवेश V Money से होते हैं, असली रुपयों से नहीं। इस स्क्रीन पर कुछ भी निवेश सलाह नहीं है।",
    "hx": "NAV data real mutual fund market movement dikhaata hai, sirf virtual practice ke liye. Yahaan investments V Money se hote hain, real rupees se nahi. Is screen par kuch bhi investment advice nahi hai."
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/trade/funds/summary`

**My fund-portfolio folio summary (app ask A2)**

Aggregated across every fund this learner currently holds: total invested (cost basis), total current value at the latest ingested NAV, and overall returns. A held fund that's never been ingested a NAV yet contributes its cost basis to the current-value total (zero gain/loss for that one holding) rather than being dropped or guessed at. Zero values when the learner holds no funds.

**Auth:** bearerAuth

**Responses**

- **200** — The caller's fund folio summary

```json
{
  "data": {
    "totalInvestedPaise": 150000,
    "totalCurrentValuePaise": 162000,
    "overallReturnsPaise": 12000,
    "overallReturnsPercent": 8
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/trade/funds/{id}`

**Get one fund's detail with its latest NAV (TR-39)**

Fund fundamentals and the latest ingested NAV, plus the trading disclaimer. `heldUnitsMilli`/`holdingValuePaise` (TR-39) are this learner's own position - null/null if they don't hold it.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

**Responses**

- **200** — The fund's detail

```json
{
  "data": {
    "id": "00000000-0000-0000-0000-000000000000",
    "name": "Finlamma Nifty 50 Index Fund",
    "category": "index",
    "risk": "very_low",
    "description": {
      "en": "string",
      "hi": "string",
      "hx": "string"
    },
    "expenseRatioBps": 20,
    "minLumpSumPaise": 10000,
    "minSipPaise": 10000,
    "latestNav": {
      "navPaise": 1629607,
      "date": "2026-09-25"
    },
    "heldUnitsMilli": 12500,
    "holdingValuePaise": 203700
  },
  "disclaimer": "NAV data reflects real mutual fund market movement, used for virtual practice only. Investments here use V Money, never real rupees. Nothing on this screen is investment advice.",
  "disclaimerLocalized": {
    "en": "NAV data reflects real mutual fund market movement, used for virtual practice only. Investments here use V Money, never real rupees. Nothing on this screen is investment advice.",
    "hi": "NAV डेटा असली म्यूचुअल फंड बाज़ार की हलचल दिखाता है, सिर्फ़ वर्चुअल अभ्यास के लिए। यहाँ निवेश V Money से होते हैं, असली रुपयों से नहीं। इस स्क्रीन पर कुछ भी निवेश सलाह नहीं है।",
    "hx": "NAV data real mutual fund market movement dikhaata hai, sirf virtual practice ke liye. Yahaan investments V Money se hote hain, real rupees se nahi. Is screen par kuch bhi investment advice nahi hai."
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```

- **404** — No active fund with this id

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No fund with this id"
  }
}
```


---

### `GET /api/v1/trade/funds/orders`

**My own fund-order history (app ask A16, same semantics as GET /trade/orders)**

Every status included (filled/failed - failed only ever exists for an unattended SIP execution, D45/D46; a manual order rejection is a thrown error at request time, never a row here). `idempotencyKey` lets the app resolve an "outcome unknown" fund-order attempt by looking up the exact key it sent - always scoped to the caller's own orders, so a guessed key can never surface another learner's order. Cursor-paginated newest first.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `status` | query | string (filled, failed) | no | Omit to return every status. |
| `idempotencyKey` | query | string | no |  |
| `limit` | query | string | no |  |
| `cursor` | query | string | no |  |

**Responses**

- **200** — A page of the caller's own fund orders

```json
{
  "data": [
    {
      "id": "00000000-0000-0000-0000-000000000000",
      "fundId": "00000000-0000-0000-0000-000000000000",
      "side": "buy",
      "status": "filled",
      "amountPaise": 0,
      "unitsMilli": 0,
      "navPaise": 0,
      "navDate": "string",
      "realizedPnlPaise": 0,
      "createdAt": "2026-01-01T00:00:00.000Z"
    }
  ],
  "nextCursor": "string"
}
```

- **400** — Invalid status, limit or cursor

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Invalid cursor"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `POST /api/v1/trade/funds/orders`

**Buy (lump sum) or sell (redeem) fund units**

BUY takes an amountPaise (₹ to invest) and units are derived from the latest ingested NAV; SELL takes a unitsMilli count to redeem. Requires an Idempotency-Key header - retrying the exact same request with the same key returns the original result (`replayed: true`). Always executes against the most recently ingested NAV, never a client-sent price - the response always shows which NAV date/value was used, no hidden pricing (docs/ARCHITECTURE.md D45/D46).

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `Idempotency-Key` | header | string | yes | Client-generated, unique per order attempt. |

**Request body**

```json
{
  "fundId": "00000000-0000-0000-0000-000000000000",
  "side": "buy",
  "amountPaise": 10000
}
```

**Responses**

- **200** — The fund order (filled, or replayed from an identical earlier request)

```json
{
  "data": {
    "id": "00000000-0000-0000-0000-000000000000",
    "fundId": "00000000-0000-0000-0000-000000000000",
    "side": "buy",
    "status": "filled",
    "amountPaise": 0,
    "unitsMilli": 0,
    "navPaise": 0,
    "navDate": "string",
    "realizedPnlPaise": 0,
    "createdAt": "2026-01-01T00:00:00.000Z",
    "replayed": true
  }
}
```

- **400** — Invalid input, a missing Idempotency-Key header, or below the fund's minimum lump sum

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Idempotency-Key header is required"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding incomplete, or trading isn't unlocked yet for this learner

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Trading is locked until you clear more worlds"
  }
}
```

- **404** — No active fund with this id

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No fund with this id"
  }
}
```

- **409** — The order can't be placed right now - NAV_UNAVAILABLE, NAV_STALE, INSUFFICIENT_MARGIN, INSUFFICIENT_HOLDINGS, or IDEMPOTENCY_REPLAY (the same key was reused for a different request)

```json
{
  "error": {
    "code": "INSUFFICIENT_MARGIN",
    "message": "Not enough V Money for this investment",
    "details": {
      "balancePaise": 5000,
      "requiredPaise": 10000
    }
  }
}
```

- **429** — Too many order attempts, or the rate limiter couldn't be reached (fails closed)

```json
{
  "error": {
    "code": "RATE_LIMITED",
    "message": "Too many order attempts - slow down and try again shortly"
  }
}
```


---

### `GET /api/v1/trade/funds/sip`

**List my SIP plans, including recent execution history (TR-37)**

Every plan's next due date, status, and its most recent executions - a failed execution (e.g. insufficient balance on the due date) is always visible here, never silently skipped (docs/ARCHITECTURE.md D46). `idempotencyKey` (app ask A16, same semantics as GET /trade/orders?idempotencyKey=) narrows this to the single plan created with that exact key, letting the app resolve an "outcome unknown" SIP-creation attempt - scoped to the caller's own plans, so a guessed key simply returns an empty list.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `idempotencyKey` | query | string | no | Omit to list every plan. |

**Responses**

- **200** — The caller's SIP plans

```json
{
  "data": [
    {
      "id": "00000000-0000-0000-0000-000000000000",
      "fundId": "00000000-0000-0000-0000-000000000000",
      "amountPaise": 0,
      "dayOfMonth": 0,
      "status": "active",
      "nextDueDate": "2026-10-05",
      "recentExecutions": [
        {
          "id": "00000000-0000-0000-0000-000000000000",
          "status": "filled",
          "dueDate": "2026-09-05",
          "amountPaise": 0,
          "unitsMilli": 0,
          "navPaise": 0,
          "navDate": "string",
          "failureReason": "INSUFFICIENT_MARGIN",
          "createdAt": "2026-01-01T00:00:00.000Z"
        }
      ]
    }
  ]
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `POST /api/v1/trade/funds/sip`

**Create a new SIP plan**

amountPaise must meet the fund's tiered minimum (₹100 for index funds, ₹500 for others, admin-editable per fund). dayOfMonth is restricted to 1-28 so every SIP has a real due date every calendar month. Requires an Idempotency-Key header, same semantics as POST /trade/orders and POST /trade/funds/orders - retrying the exact same request with the same key returns the original plan (`replayed: true`), never a second plan; reusing the key with a different request is rejected.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `Idempotency-Key` | header | string | yes | Client-generated, unique per SIP creation attempt. |

**Request body**

| Field | Type | Required | Description |
|---|---|---|---|
| `fundId` | string | yes |  |
| `amountPaise` | integer | yes |  |
| `dayOfMonth` | integer | yes |  |

```json
{
  "fundId": "00000000-0000-0000-0000-000000000000",
  "amountPaise": 10000,
  "dayOfMonth": 5
}
```

**Responses**

- **200** — The newly created SIP plan (or replayed from an identical earlier request)

```json
{
  "data": {
    "id": "00000000-0000-0000-0000-000000000000",
    "fundId": "00000000-0000-0000-0000-000000000000",
    "amountPaise": 0,
    "dayOfMonth": 0,
    "status": "active",
    "nextDueDate": "2026-10-05",
    "recentExecutions": [
      {
        "id": "00000000-0000-0000-0000-000000000000",
        "status": "filled",
        "dueDate": "2026-09-05",
        "amountPaise": 0,
        "unitsMilli": 0,
        "navPaise": 0,
        "navDate": "string",
        "failureReason": "INSUFFICIENT_MARGIN",
        "createdAt": "2026-01-01T00:00:00.000Z"
      }
    ],
    "replayed": true
  }
}
```

- **400** — Invalid input, below the fund's minimum SIP amount, or a missing Idempotency-Key header

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Minimum SIP amount for this fund is 10000 paise"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding incomplete, or trading isn't unlocked yet for this learner

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Trading is locked until you clear more worlds"
  }
}
```

- **404** — No active fund with this id

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No fund with this id"
  }
}
```

- **409** — The same Idempotency-Key was reused for a different request

```json
{
  "error": {
    "code": "IDEMPOTENCY_REPLAY",
    "message": "This Idempotency-Key was already used for a different SIP plan"
  }
}
```

- **429** — Too many SIP setup attempts, or the rate limiter couldn't be reached (fails closed)

```json
{
  "error": {
    "code": "RATE_LIMITED",
    "message": "Too many SIP setup attempts - slow down and try again shortly"
  }
}
```


---

### `PATCH /api/v1/trade/funds/sip/{id}`

**Pause, resume or cancel a SIP plan**

Pause is reversible (a paused month is silently skipped, not recorded as a failure - the learner chose it). Cancel is terminal - a cancelled plan can never be resumed, only replaced with a new one.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

**Request body**

| Field | Type | Required | Description |
|---|---|---|---|
| `action` | string (pause, resume, cancel) | yes |  |

```json
{
  "action": "pause"
}
```

**Responses**

- **200** — The updated SIP plan

```json
{
  "data": {
    "id": "00000000-0000-0000-0000-000000000000",
    "fundId": "00000000-0000-0000-0000-000000000000",
    "amountPaise": 0,
    "dayOfMonth": 0,
    "status": "active",
    "nextDueDate": "2026-10-05",
    "recentExecutions": [
      {
        "id": "00000000-0000-0000-0000-000000000000",
        "status": "filled",
        "dueDate": "2026-09-05",
        "amountPaise": 0,
        "unitsMilli": 0,
        "navPaise": 0,
        "navDate": "string",
        "failureReason": "INSUFFICIENT_MARGIN",
        "createdAt": "2026-01-01T00:00:00.000Z"
      }
    ]
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **404** — No SIP plan with this id owned by the caller

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No SIP plan with this id"
  }
}
```

- **409** — The requested action doesn't apply to the plan's current status (e.g. pausing an already-cancelled plan)

```json
{
  "error": {
    "code": "CONFLICT",
    "message": "Cannot pause a SIP plan that is currently \"cancelled\""
  }
}
```


---

## Relay

### `GET /api/v1/relay/config`

**Get the market relay's config (market relay only, X-Relay-Secret)**

Called only by finlamma-market-relay (a separate repo, docs/ARCHITECTURE.md) - never the mobile app or the admin dashboard. Authenticated by an X-Relay-Secret header, compared against RELAY_SHARED_SECRET in constant time (src/lib/relay-auth.ts), never a Clerk session. Returns which instruments to track, the Ops console's feed mode and halt state, and the NSE holiday calendar, so the relay knows what to poll/stream and when to skip it. See docs/ARCHITECTURE.md D40 for the full Redis price-key contract this endpoint feeds into.

**Auth:** none

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `X-Relay-Secret` | header | string | yes | Shared secret, compared in constant time. |

**Responses**

- **200** — The relay's current config

```json
{
  "data": {
    "instruments": [
      {
        "symbol": "RELIANCE",
        "exchange": "NSE",
        "halted": true
      }
    ],
    "feedMode": "live",
    "globalHalt": true,
    "holidays": [
      "2026-10-02"
    ]
  }
}
```

- **401** — Missing or incorrect X-Relay-Secret - no further detail is ever given

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Unauthorized"
  }
}
```

- **429** — Too many requests

```json
{
  "error": {
    "code": "RATE_LIMITED",
    "message": "Too many requests"
  }
}
```

- **503** — RELAY_SHARED_SECRET is not configured on this deployment

```json
{
  "error": {
    "code": "SERVICE_UNAVAILABLE",
    "message": "Relay authentication is not configured"
  }
}
```


---

## News

### `GET /api/v1/news/feed`

**Get the published news feed (NW-01..07)**

Published stories only, newest first, cursor-paginated. Each row includes whether the caller has already read it (news_reads). Optionally filtered to one category.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `limit` | query | string | no | Page size, default 20 |
| `cursor` | query | string | no | Opaque pagination cursor from a previous page's nextCursor |
| `category` | query | string | no | Filter to one news_category value |

**Responses**

- **200** — A page of the published news feed

```json
{
  "data": [
    {
      "id": "00000000-0000-0000-0000-000000000000",
      "headline": {
        "en": "string",
        "hi": "string",
        "hx": "string"
      },
      "summary": {
        "en": "string",
        "hi": "string",
        "hx": "string"
      },
      "category": "banking_rbi",
      "impact": "good",
      "outlet": "mock",
      "featured": true,
      "publishedAt": "2026-01-01T00:00:00.000Z",
      "read": true,
      "bookmarked": true,
      "imageUrl": "https://static.toiimg.com/thumb/.../136340718.jpg",
      "imageSource": "publisher",
      "imageCredit": "newsdata"
    }
  ],
  "nextCursor": "string"
}
```

- **400** — Invalid limit, cursor or category

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Invalid category"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/news/{id}`

**Get a published news story's full detail (NW-08)**

Full body, jargon term and the minimum read time (minReadSeconds) the app must report to POST .../read for the read to actually count. 404s for a draft/hidden story - it isn't learner-visible regardless of whether the caller has the id.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes | The news story's id |

**Responses**

- **200** — The story's full detail

```json
{
  "id": "00000000-0000-0000-0000-000000000000",
  "headline": {
    "en": "string",
    "hi": "string",
    "hx": "string"
  },
  "summary": {
    "en": "string",
    "hi": "string",
    "hx": "string"
  },
  "body": [
    {
      "en": "string",
      "hi": "string",
      "hx": "string"
    }
  ],
  "jargon": {
    "term": {
      "en": "string",
      "hi": "string",
      "hx": "string"
    },
    "explanation": {
      "en": "string",
      "hi": "string",
      "hx": "string"
    }
  },
  "category": "banking_rbi",
  "impact": "good",
  "outlet": "mock",
  "sourceUrl": "https://example.com",
  "publishedAt": "2026-01-01T00:00:00.000Z",
  "read": true,
  "bookmarked": true,
  "imageUrl": "https://static.toiimg.com/thumb/.../136340718.jpg",
  "imageSource": "publisher",
  "imageCredit": "newsdata",
  "minReadSeconds": 25
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```

- **404** — No published news story with this id

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No published news story with this id"
  }
}
```


---

### `POST /api/v1/news/{id}/read`

**Mark a news story as read (NW-09)**

Server-validated, not client-trusted: the reported dwellSeconds is checked against a real minimum computed from the story's own content length (see GET .../{id}'s minReadSeconds), and rejected with NEWS_READ_TOO_SOON if it's too low. Idempotent - a repeat call for an already-read story returns { read: true, alreadyRead: true }, never a second logged event.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes | The news story's id |

**Request body**

| Field | Type | Required | Description |
|---|---|---|---|
| `dwellSeconds` | integer | yes | How many seconds the client measured the story being on screen |

```json
{
  "dwellSeconds": 30
}
```

**Responses**

- **200** — The read was recorded (or already had been)

```json
{
  "read": true,
  "alreadyRead": true
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```

- **404** — No published news story with this id

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No published news story with this id"
  }
}
```

- **429** — The reported dwell time is below this story's minimum read time

```json
{
  "error": {
    "code": "NEWS_READ_TOO_SOON",
    "message": "Keep reading for at least 25 seconds"
  }
}
```


---

### `POST /api/v1/news/{id}/bookmark`

**Bookmark a news story (app ask A8)**

Idempotent - bookmarking an already-bookmarked story is a no-op, never a second row.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes | The news story's id |

**Responses**

- **200** — The story is now bookmarked

```json
{
  "bookmarked": true
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```

- **404** — No published news story with this id

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No published news story with this id"
  }
}
```


---

### `DELETE /api/v1/news/{id}/bookmark`

**Remove a news story bookmark (app ask A8)**

Idempotent - removing a bookmark that doesn't exist is a no-op, never an error.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes | The news story's id |

**Responses**

- **200** — The story is no longer bookmarked

```json
{
  "bookmarked": true
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/news/desk-picks`

**Get the currently active News Desk picks (NW-05, NW-46)**

Staff-curated highlight cards (Desk Pick / Exam Alert / Scam Watch), shown separately from the algorithmic feed. Entirely staff-authored - never touched by the AI ingestion pipeline.

**Auth:** bearerAuth

**Responses**

- **200** — Active desk picks

```json
{
  "data": [
    {
      "id": "00000000-0000-0000-0000-000000000000",
      "kind": "desk_pick",
      "storyId": "00000000-0000-0000-0000-000000000000",
      "content": {
        "title": {
          "en": "string",
          "hi": "string",
          "hx": "string"
        },
        "body": {
          "en": "string",
          "hi": "string",
          "hx": "string"
        }
      },
      "attribution": "string"
    }
  ]
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

## Pulse Check

### `GET /api/v1/pulse-check/current`

**Get today's Pulse Check meta (NW-03)**

The CTA card's data: question count, per-question timer, max VM payout (best-case, before D51's daily cap), and whether the caller already has an in-progress or completed attempt today. editionId is null if no edition has ever been built yet (the daily 05:00 IST job builds it - this endpoint never builds one itself, and neither does POST .../start, which throws PULSE_CHECK_NOT_READY in that case instead).

**Auth:** bearerAuth

**Responses**

- **200** — Today's Pulse Check meta

```json
{
  "editionId": "00000000-0000-0000-0000-000000000000",
  "date": "2026-09-28",
  "questionCount": 0,
  "perQuestionTimerSeconds": 0,
  "baseVmPerQuestion": 0,
  "baseVmPerQuestionPaise": 0,
  "maxVmPayout": 0,
  "maxVmPayoutPaise": 0,
  "vmEarnedToday": 60,
  "vmEarnedTodayPaise": 0,
  "alreadyCompletedToday": true,
  "inProgressAttemptId": "00000000-0000-0000-0000-000000000000",
  "resumeStepIndex": 0,
  "firstAttemptCompleted": true,
  "practiceAvailable": true,
  "practiceQuestionCount": 0
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `POST /api/v1/pulse-check/start`

**Start (or resume) today's Pulse Check attempt (NW-12)**

Resolves the latest already-built edition (the daily 05:00 IST job builds it - this never builds one itself; see 404 below) and starts or resumes an attempt against it. Idempotent in spirit, not by header: a caller with an already-in-progress attempt gets that same attempt back (resumed: true) rather than a new one. A learner whose FIRST completed attempt for this edition already exists gets a PRACTICE attempt instead (isPractice: true) - playing only the questions they answered correctly the first time (wrong and timed-out both excluded), graded for real feedback but never earning VM (D51 amendment). If that first attempt scored zero correct, there is nothing to practice yet - see 409 below.

**Auth:** bearerAuth

**Responses**

- **200** — The attempt to play

```json
{
  "attemptId": "00000000-0000-0000-0000-000000000000",
  "editionId": "00000000-0000-0000-0000-000000000000",
  "totalSteps": 0,
  "resumed": true,
  "isPractice": true,
  "resumeStepIndex": 0
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```

- **404** — No Pulse Check edition has ever been built yet (the daily job hasn't run or has never succeeded) - PULSE_CHECK_NOT_READY, not a generic NOT_FOUND, so the app can show "check back later" copy rather than a not-found error.

```json
{
  "error": {
    "code": "PULSE_CHECK_NOT_READY",
    "message": "No Pulse Check questions are available yet today"
  }
}
```

- **409** — The caller's first attempt scored zero correct answers, so there's nothing to practice

```json
{
  "error": {
    "code": "NOTHING_TO_PRACTICE",
    "message": "No correctly-answered questions to practice yet"
  }
}
```


---

### `POST /api/v1/pulse-check/{attemptId}/steps/{n}/serve`

**Serve the next question in a Pulse Check attempt**

Server-timed, same design as lesson-flow's steps/{n}/serve (docs/ARCHITECTURE.md D21): the returned timer starts from this call, never trusted from the client on submit. Only the current, next-in-sequence step can be served - no skipping ahead. Idempotent re-serve of an unanswered step returns the original servedAt. Includes the question's source headline (NW-13) - never its correct answer or explanation.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `attemptId` | path | string | yes |  |
| `n` | path | integer | yes |  |

**Responses**

- **200** — The question to render

```json
{
  "stepIndex": 0,
  "totalSteps": 0,
  "question": {
    "questionId": "00000000-0000-0000-0000-000000000000",
    "format": "string",
    "topic": {
      "en": "string",
      "hi": "string",
      "hx": "string"
    },
    "sourceHeadline": {
      "en": "string",
      "hi": "string",
      "hx": "string"
    },
    "prompt": {
      "en": "string",
      "hi": "string",
      "hx": "string"
    },
    "payload": {},
    "timerSeconds": 0
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```

- **404** — No attempt with this id

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No Pulse Check attempt with this id"
  }
}
```

- **409** — Not the current step, or the attempt is already finished

```json
{
  "error": {
    "code": "CONFLICT",
    "message": "Answer the previous question first"
  }
}
```

- **429** — Too many requests - slow down and try again shortly

```json
{
  "error": {
    "code": "RATE_LIMITED",
    "message": "Too many requests - slow down and try again shortly"
  }
}
```


---

### `POST /api/v1/pulse-check/{attemptId}/steps/{n}/answer`

**Submit an answer for the current Pulse Check question and grade it**

Server-graded and server-timed, same anti-cheat design as lesson-flow's steps/{n}/answer (docs/ARCHITECTURE.md D21) - the elapsed time used for the speed bonus/timeout is measured from this step's serve time, never a client-reported value (plus a 2s latency grace, same as lessons, so a slow network/cold start doesn't falsely time out a fast tap). Idempotent: submitting again for an already-answered step returns the exact original graded result, no re-scoring. This is the only response that reveals this question's correct answer and explanation. pulse-check-per-answer-rewards: a correct, non-practice answer credits 20 VM immediately here, under today's daily cap - finishing the quiz is no longer required to earn it; vmAwarded/vmAwardedPaise in the response are the real, already-credited amount.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `attemptId` | path | string | yes |  |
| `n` | path | integer | yes |  |

**Request body**

| Field | Type | Required | Description |
|---|---|---|---|
| `answer` | object | no | Shape depends on the question's format - same per-format answer shapes as lesson questions |

```json
{
  "answer": null
}
```

**Responses**

- **200** — The graded result

```json
{
  "isCorrect": true,
  "timedOut": true,
  "speedBonusAwarded": true,
  "comboAfter": 0,
  "vmAwarded": 0,
  "vmAwardedPaise": 0,
  "correctAnswer": null,
  "explanation": {
    "en": "string",
    "hi": "string",
    "hx": "string"
  }
}
```

- **400** — The submitted answer doesn't match this question's format shape

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Invalid answer for a \"single_select\" question"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```

- **404** — No attempt or question with this id

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No Pulse Check attempt with this id"
  }
}
```

- **409** — This step hasn't been served yet, or the attempt is already finished

```json
{
  "error": {
    "code": "CONFLICT",
    "message": "This step hasn't been served yet"
  }
}
```

- **429** — Too many requests - slow down and try again shortly

```json
{
  "error": {
    "code": "RATE_LIMITED",
    "message": "Too many requests - slow down and try again shortly"
  }
}
```


---

### `POST /api/v1/pulse-check/{attemptId}/finish`

**Finish a Pulse Check attempt (NW-25, NW-26)**

Requires every question to already be answered. VM is credited per correct answer at submit time now (pulse-check-per-answer-rewards), not here - this endpoint no longer credits anything new; it only marks the attempt completed and runs a safety net that credits any correct answer that's somehow missing its ledger row (covers an attempt that straddled this change's deploy, or any rare failed per-answer credit), under the same daily VM cap (docs/ARCHITECTURE.md D51 - default 200 VM/day, admin-editable). Idempotent: calling this again for an already-finished attempt returns the exact original result, credits nothing twice. Crediting (including the safety net) is keyed on (userId, questionId) via vmoney_ledger's standard insert-and-onConflictDoNothing idempotency pattern (D26) - a question belongs to at most one edition ever, so questionId alone is unique per edition. Also records the pulse_check streak scope, unconditionally - a capped or even zero-VM attempt still counts as today's activity.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `attemptId` | path | string | yes |  |

**Responses**

- **200** — The finished attempt's payout summary

```json
{
  "accuracyPct": 0,
  "bestCombo": 0,
  "allCorrectBonusAwarded": true,
  "rawVmEarnedPaise": 0,
  "totalVmAwardedPaise": 0,
  "dailyCapReached": true,
  "isPractice": true
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```

- **404** — No attempt with this id

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No Pulse Check attempt with this id"
  }
}
```

- **409** — Not every question has been answered yet

```json
{
  "error": {
    "code": "CONFLICT",
    "message": "Answer every question before finishing"
  }
}
```

- **429** — Too many requests - slow down and try again shortly

```json
{
  "error": {
    "code": "RATE_LIMITED",
    "message": "Too many requests - slow down and try again shortly"
  }
}
```


---

### `GET /api/v1/pulse-check/{attemptId}/result`

**Get a finished Pulse Check attempt's result (NW-27..31)**

Self-contained - never depends on the source stories still being published (docs/ARCHITECTURE.md D51): every field comes from pulse_check_attempts/pulse_check_answers, which are snapshotted at answer time, not a live join. dailyCapReached (from D51's daily VM cap) is surfaced explicitly so a smaller-than-expected payout is never shown as a silent, unexplained number.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `attemptId` | path | string | yes |  |

**Responses**

- **200** — The attempt's result

```json
{
  "attemptId": "00000000-0000-0000-0000-000000000000",
  "accuracyPct": 0,
  "bestCombo": 0,
  "allCorrectBonusAwarded": true,
  "rawVmEarnedPaise": 0,
  "totalVmAwardedPaise": 0,
  "dailyCapReached": true,
  "isPractice": true,
  "answers": [
    {
      "stepIndex": 0,
      "isCorrect": true,
      "timedOut": true,
      "speedBonusAwarded": true,
      "vmAwarded": 0,
      "vmAwardedPaise": 0
    }
  ]
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```

- **404** — No attempt with this id

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No Pulse Check attempt with this id"
  }
}
```

- **409** — This attempt isn't finished yet

```json
{
  "error": {
    "code": "CONFLICT",
    "message": "This attempt isn't finished yet"
  }
}
```


---

## Webhooks

### `POST /api/webhooks/clerk`

**Clerk user webhook (consumer app)**

Called by Clerk (not the app or the mobile client) on user.created, user.updated and user.deleted to keep our users table in sync. This is the CONSUMER Clerk application's webhook (see docs/ARCHITECTURE.md decision D2a) - the STAFF app has its own separate webhook at /api/webhooks/clerk-staff. Authenticated by an HMAC signature in the svix-id / svix-timestamp / svix-signature headers, verified against CLERK_WEBHOOK_SIGNING_SECRET - configured as a webhook endpoint in the Clerk dashboard, not by a user or staff session.

**Auth:** none

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `svix-id` | header | string | yes | Unique id of this webhook delivery |
| `svix-timestamp` | header | string | yes | Unix timestamp the webhook was sent |
| `svix-signature` | header | string | yes | HMAC signature(s) of the request body |

**Request body**

| Field | Type | Required | Description |
|---|---|---|---|
| `type` | string | yes |  |
| `data` | object | yes |  |

```json
{
  "type": "user.created",
  "data": {}
}
```

**Responses**

- **200** — Event processed (or a type we don't act on)

```json
{
  "data": {
    "received": true
  }
}
```

- **400** — Missing/invalid svix signature

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "Resource not found",
    "details": {}
  }
}
```

- **503** — Webhook signing secret not configured

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "Resource not found",
    "details": {}
  }
}
```


---

### `POST /api/webhooks/clerk-staff`

**Clerk user webhook (staff app)**

Called by Clerk on user.created and user.deleted for the STAFF Clerk application (see docs/ARCHITECTURE.md decision D2a) - the consumer app's webhook at /api/webhooks/clerk is separate. On user.created, completes a pending staff invite (see src/server/staff/service.ts inviteStaffMember()): if the new user's public metadata carries the role id the invitation was created with, a staff_members row is created for them. On user.deleted, deactivates their staff_members row if they had one, so deleting a staff Clerk identity directly in the Clerk dashboard also revokes admin access here. Authenticated by an HMAC signature in the svix-id / svix-timestamp / svix-signature headers, verified against STAFF_CLERK_WEBHOOK_SIGNING_SECRET - configured as a webhook endpoint in the Clerk dashboard, not by a user or staff session.

**Auth:** none

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `svix-id` | header | string | yes | Unique id of this webhook delivery |
| `svix-timestamp` | header | string | yes | Unix timestamp the webhook was sent |
| `svix-signature` | header | string | yes | HMAC signature(s) of the request body |

**Request body**

| Field | Type | Required | Description |
|---|---|---|---|
| `type` | string | yes |  |
| `data` | object | yes |  |

```json
{
  "type": "user.created",
  "data": {}
}
```

**Responses**

- **200** — Event processed (or a type we don't act on)

```json
{
  "data": {
    "received": true
  }
}
```

- **400** — Missing/invalid svix signature

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "Resource not found",
    "details": {}
  }
}
```

- **503** — Webhook signing secret not configured

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "Resource not found",
    "details": {}
  }
}
```


---

### `POST /api/webhooks/revenuecat`

**RevenueCat subscription webhook**

Called by RevenueCat (not the app or the mobile client) when a subscriber's entitlement state changes (purchase, renewal, cancellation, expiration, billing issue, ...) - keeps our `entitlements` table in sync (docs/ARCHITECTURE.md decision D10). RevenueCat supports two independently-configured auth mechanisms for the same webhook endpoint, and this route accepts either: an HMAC signature in X-RevenueCat-Webhook-Signature (verified against REVENUECAT_WEBHOOK_SECRET - an explicit 'enable HMAC signing' opt-in in the dashboard), or a plain shared value in the Authorization header (verified against REVENUECAT_WEBHOOK_AUTH_HEADER - what RevenueCat's basic webhook setup configures by default). Configured in the RevenueCat dashboard, not by a user or staff session.

**Auth:** none

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `x-revenuecat-webhook-signature` | header | string | no | HMAC path: t=<unix_timestamp>,v1=<hmac_sha256_hex> |
| `authorization` | header | string | no | Shared-header path: the plain configured auth header value |

**Request body**

| Field | Type | Required | Description |
|---|---|---|---|
| `api_version` | string | no |  |
| `event` | object | yes |  |
| `event.id` | string | yes |  |
| `event.type` | string | yes |  |
| `event.app_user_id` | string | yes | Our internal users.id |
| `event.event_timestamp_ms` | number | no | Backs the out-of-order-delivery guard |
| `event.expiration_at_ms` | number or null | no |  |
| `event.entitlement_ids` | array<string> | no |  |
| `event.store` | string | no |  |

```json
{
  "api_version": "string",
  "event": {
    "id": "12345678-1234-1234-1234-123456789012",
    "type": "RENEWAL",
    "app_user_id": "string",
    "event_timestamp_ms": 0,
    "expiration_at_ms": 0,
    "entitlement_ids": [
      "ad_free"
    ],
    "store": "APP_STORE"
  }
}
```

**Responses**

- **200** — Event processed (or a type/entitlement we don't act on)

```json
{
  "data": {
    "received": true
  }
}
```

- **400** — Missing/invalid signature

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "Resource not found",
    "details": {}
  }
}
```

- **503** — Neither webhook secret is configured

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "Resource not found",
    "details": {}
  }
}
```


---

## Arena

### `GET /api/v1/arena/leaderboard`

**Get the weekly Arena leaderboard for a scope (AR-05/06/07/09/10)**

Ranks every learner by XP earned since Monday IST, for the requested scope. 'state' and 'world' are resolved from the caller's own profile (users.state / their current world) - there is no way to view another scope's raw pool directly. A thin scope (below settings_kv's arena_min_leaderboard_pool_size, default 20) either falls back to a broader scope (state -> india) or is returned with notEnoughPlayers: true (world/india/global, which have no broader fallback) - see docs/ARCHITECTURE.md's Phase 6 kickoff decision. Every XP credit behind this ranking is idempotent per (user, source) at the ledger level (D26), so replaying a lesson or quiz can never inflate a learner's weekly total.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `scope` | query | string (world, state, india, global) | yes | Which leaderboard to view (FEATURE_MAP AR-07). 'world' is the caller's own current world team; 'state' uses the caller's own users.state if set. A thin state pool transparently falls back to 'india' (see fallbackApplied on the response). |

**Responses**

- **200** — The requested (or fallback) scope's weekly leaderboard

```json
{
  "data": {
    "requestedScope": "state:Maharashtra",
    "scope": "india",
    "fallbackApplied": true,
    "notEnoughPlayers": false,
    "weekStartDate": "2026-09-28",
    "weekEndsAt": "2026-10-05T18:30:00.000Z",
    "serverNow": "2026-09-28T10:12:00.000Z",
    "world": {
      "id": "c1c6c6f0-8f2a-4b8b-9f0a-2b8b8b8b8b8b",
      "name": {
        "en": "string",
        "hi": "string",
        "hx": "string"
      },
      "journeyOrder": 1,
      "theme": "#7C3AED",
      "code": "MW"
    },
    "poolSize": 214,
    "promoteCount": 54,
    "demoteCount": 54,
    "rows": [
      {
        "rank": 1,
        "userId": "b3b6c6f0-8f2a-4b8b-9f0a-2b8b8b8b8b8b",
        "handle": {
          "en": "Smart Saver",
          "hi": "समझदार बचतकर्ता",
          "hx": "Smart Saver"
        },
        "avatarUrl": "https://example.com",
        "xp": 2710,
        "isSelf": false,
        "zone": "promote",
        "rankDelta": 3,
        "streak": 4,
        "badgeCount": 5,
        "todayXp": 180
      }
    ],
    "self": {
      "rank": 0,
      "xp": 0,
      "rankDelta": 3,
      "zone": "promote"
    },
    "myStats": {
      "lessonsCompleted": 6,
      "quizAccuracyPct": 82,
      "simPnlPaise": 125000
    },
    "seasonRewards": {
      "promote": {
        "vmAmountPaise": 50000,
        "badgeId": "00000000-0000-0000-0000-000000000000"
      },
      "safe": {
        "vmAmountPaise": 50000,
        "badgeId": "00000000-0000-0000-0000-000000000000"
      },
      "demote": {
        "vmAmountPaise": 50000,
        "badgeId": "00000000-0000-0000-0000-000000000000"
      }
    }
  }
}
```

- **400** — Invalid or missing scope query parameter

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "scope must be one of world, state, india, global"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/arena/worlds`

**Get the Worlds leaderboard (AR-04/05)**

Every currently-populated world, ranked by total weekly XP earned by learners currently attributed to it (their furthest world with a completed lesson) - includes xpPerMember so a small world can compete on average, week-over-week deltaPct, and a 7-day daily sparkline. `self` is the caller's own world/rank/contribution/gap-to-next-world/daily target, null only if no published world could be resolved for them at all.

**Auth:** bearerAuth

**Responses**

- **200** — The current Worlds leaderboard

```json
{
  "data": {
    "weekStartDate": "2026-09-28",
    "worlds": [
      {
        "worldId": "c1c6c6f0-8f2a-4b8b-9f0a-2b8b8b8b8b8b",
        "title": {
          "en": "Money World",
          "hi": "मनी वर्ल्ड",
          "hx": "Money World"
        },
        "xp": 48210,
        "memberCount": 214,
        "xpPerMember": 225,
        "deltaPct": 21,
        "sparkline": [
          {
            "date": "2026-09-22",
            "xp": 0
          }
        ],
        "journeyOrder": 1,
        "theme": "#7C3AED",
        "code": "MW"
      }
    ],
    "self": {
      "worldId": "00000000-0000-0000-0000-000000000000",
      "rank": 3,
      "myContributionXp": 180,
      "gapToNextWorldXp": 1200,
      "dailyTargetXp": 500
    }
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/arena/worlds/{worldId}/leaderboard`

**Get one world's own weekly leaderboard (AR-06)**

Drilling into a specific world tapped from GET /arena/worlds - not necessarily the caller's own current world. Same shape, privacy floor and self-row handling as GET /arena/leaderboard (a thin world has no broader scope to fall back to, so it reports notEnoughPlayers instead).

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `worldId` | path | string | yes |  |

**Responses**

- **200** — That world's weekly leaderboard

```json
{
  "data": {
    "requestedScope": "state:Maharashtra",
    "scope": "india",
    "fallbackApplied": true,
    "notEnoughPlayers": false,
    "weekStartDate": "2026-09-28",
    "weekEndsAt": "2026-10-05T18:30:00.000Z",
    "serverNow": "2026-09-28T10:12:00.000Z",
    "world": {
      "id": "c1c6c6f0-8f2a-4b8b-9f0a-2b8b8b8b8b8b",
      "name": {
        "en": "string",
        "hi": "string",
        "hx": "string"
      },
      "journeyOrder": 1,
      "theme": "#7C3AED",
      "code": "MW"
    },
    "poolSize": 214,
    "promoteCount": 54,
    "demoteCount": 54,
    "rows": [
      {
        "rank": 1,
        "userId": "b3b6c6f0-8f2a-4b8b-9f0a-2b8b8b8b8b8b",
        "handle": {
          "en": "Smart Saver",
          "hi": "समझदार बचतकर्ता",
          "hx": "Smart Saver"
        },
        "avatarUrl": "https://example.com",
        "xp": 2710,
        "isSelf": false,
        "zone": "promote",
        "rankDelta": 3,
        "streak": 4,
        "badgeCount": 5,
        "todayXp": 180
      }
    ],
    "self": {
      "rank": 0,
      "xp": 0,
      "rankDelta": 3,
      "zone": "promote"
    },
    "myStats": {
      "lessonsCompleted": 6,
      "quizAccuracyPct": 82,
      "simPnlPaise": 125000
    },
    "seasonRewards": {
      "promote": {
        "vmAmountPaise": 50000,
        "badgeId": "00000000-0000-0000-0000-000000000000"
      },
      "safe": {
        "vmAmountPaise": 50000,
        "badgeId": "00000000-0000-0000-0000-000000000000"
      },
      "demote": {
        "vmAmountPaise": 50000,
        "badgeId": "00000000-0000-0000-0000-000000000000"
      }
    }
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/arena/activity`

**Get the recent-activity ticker (AR-03)**

The most recent real XP credits app-wide, newest first, the handle only (D73).

**Auth:** bearerAuth

**Responses**

- **200** — Recent activity

```json
{
  "data": {
    "items": [
      {
        "kind": "lesson",
        "handle": {
          "en": "Smart Saver",
          "hi": "समझदार बचतकर्ता",
          "hx": "Smart Saver"
        },
        "avatarUrl": "https://example.com",
        "amount": 80,
        "worldName": {
          "en": "string",
          "hi": "string",
          "hx": "string"
        },
        "deltaPct": 21,
        "createdAt": "2026-09-28T10:12:00.000Z"
      }
    ]
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `POST /api/v1/arena/cheers`

**Cheer another learner (AR-12)**

Sends a cheer, worth a fixed amount of XP (settings_kv, default 5) to the receiver. One cheer per sender-receiver pair per IST day - repeating the same day is a successful no-op, never a second credit. A daily total cap on how much XP a receiver can bank from cheers (settings_kv) may reduce or zero xpAwarded even on a fresh cheer. Fails if the receiver has turned off cheersEnabled (PATCH /me's preferences) - never shows another learner's identity, only whether the cheer itself succeeded.

**Auth:** bearerAuth

**Request body**

| Field | Type | Required | Description |
|---|---|---|---|
| `receiverId` | string | yes |  |

```json
{
  "receiverId": "b3b6c6f0-8f2a-4b8b-9f0a-2b8b8b8b8b8b"
}
```

**Responses**

- **200** — The cheer was processed (possibly a no-op replay, possibly capped)

```json
{
  "data": {
    "alreadyCheeredToday": false,
    "xpAwarded": 5,
    "dailyCapReached": false
  }
}
```

- **400** — Invalid request, or cheering yourself

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "You can't cheer yourself"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```

- **404** — Receiver not found

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "Learner not found"
  }
}
```

- **409** — The receiver has turned off cheersEnabled

```json
{
  "error": {
    "code": "CHEER_RECEIVER_OPTED_OUT",
    "message": "This learner isn't receiving cheers right now"
  }
}
```


---

### `GET /api/v1/me/arena/cheers`

**Get my cheers-received summary (AR-12)**

An aggregate-only weekly count of cheers received - docs/ARCHITECTURE.md D53: sender identity is never shown, in any form, not even a partial breakdown.

**Auth:** bearerAuth

**Responses**

- **200** — The caller's cheers-received summary

```json
{
  "data": {
    "receivedThisWeek": 12
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/arena/chips`

**List the active about-me chip catalog (AR-20)**

The admin-managed preset chips a learner can pick for their public profile - never free text (docs/ARCHITECTURE.md D36).

**Auth:** bearerAuth

**Responses**

- **200** — Active chips

```json
{
  "data": [
    {
      "id": "00000000-0000-0000-0000-000000000000",
      "name": {
        "en": "string",
        "hi": "string",
        "hx": "string"
      },
      "iconKey": "piggy-bank"
    }
  ]
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/me/arena/chips`

**Get my selected about-me chips (AR-20)**

**Auth:** bearerAuth

**Responses**

- **200** — The caller's currently-selected chips

```json
{
  "data": [
    {
      "id": "00000000-0000-0000-0000-000000000000",
      "name": {
        "en": "string",
        "hi": "string",
        "hx": "string"
      },
      "iconKey": "piggy-bank"
    }
  ]
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `PUT /api/v1/me/arena/chips`

**Set my selected about-me chips (AR-20)**

Replaces the caller's whole chip selection - at most 3, and every id must be an active chip.

**Auth:** bearerAuth

**Request body**

| Field | Type | Required | Description |
|---|---|---|---|
| `chipIds` | array<string> | yes | Replaces your whole chip selection - at most 3 (settings, not schema-fixed). |

```json
{
  "chipIds": [
    "00000000-0000-0000-0000-000000000000"
  ]
}
```

**Responses**

- **200** — The caller's new chip selection

```json
{
  "data": [
    {
      "id": "00000000-0000-0000-0000-000000000000",
      "name": {
        "en": "string",
        "hi": "string",
        "hx": "string"
      },
      "iconKey": "piggy-bank"
    }
  ]
}
```

- **400** — Too many chips, or one isn't currently active

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Pick at most 3 chips"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/me/arena/contests`

**List my joined Trade-tab contests (profile-contests)**

Every 'trade_tab' contest the caller has joined, newest-joined first, cursor-paginated (max 20). Legacy 'sandbox' competitions are never included. `myRank`/`qualified`/`myMetricValue` come from the exact same live-cached (active) or permanent-snapshot (ended) ranking GET /arena/competitions/{id}/me already uses - no separate ranking is computed here. `myPrize` is null until the contest is settled, and null even then if no prize band was reached.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `cursor` | query | string | no | Opaque pagination cursor from a previous page's nextCursor. |
| `limit` | query | integer | no | Defaults to and caps at 20. |

**Responses**

- **200** — A page of the caller's joined contests

```json
{
  "data": [
    {
      "id": "00000000-0000-0000-0000-000000000000",
      "name": {
        "en": "string",
        "hi": "string",
        "hx": "string"
      },
      "instrument": {
        "symbol": "RELIANCE",
        "exchange": "NSE",
        "name": "Reliance Industries Ltd",
        "logoUrl": "https://assets.parqet.com/logos/symbol/RELIANCE.NS"
      },
      "criterion": "roi_pct",
      "windowStart": "2026-01-01T00:00:00.000Z",
      "windowEnd": "2026-01-01T00:00:00.000Z",
      "status": "active",
      "participantsCount": 128,
      "myRank": 0,
      "qualified": true,
      "myMetricValue": 0,
      "myPrize": {
        "vmAwarded": 5000,
        "xpAwarded": 500,
        "badge": {
          "id": "00000000-0000-0000-0000-000000000000",
          "name": {
            "en": "string",
            "hi": "string",
            "hx": "string"
          },
          "iconUrl": "https://example.com"
        }
      },
      "imageUrl": "https://example.com"
    }
  ],
  "nextCursor": "string"
}
```

- **400** — Invalid limit or cursor

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Invalid cursor"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/users/{userId}/public-profile`

**Get a learner's public Arena profile (AR-20)**

Opened by tapping any other learner's name/avatar in Arena. A strict allowlist: the learner's staff-curated handle (D73, docs/ARCHITECTURE.md - never a real name or photo), level, rank title, unlocked badges, selected about-me chips (preset only, never free text - docs/ARCHITECTURE.md D36), this week's XP, learning streak, quiz accuracy and current world progress. Never returns email, phone, date of birth, state, parent contact, school/class, firstName/lastInitial or `bio` - `users.bio` stays private to its owner forever.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `userId` | path | string | yes |  |

**Responses**

- **200** — The learner's public profile

```json
{
  "data": {
    "handle": {
      "en": "Smart Saver",
      "hi": "समझदार बचतकर्ता",
      "hx": "Smart Saver"
    },
    "avatarUrl": "https://example.com",
    "level": 4,
    "rankTitle": {
      "en": "string",
      "hi": "string",
      "hx": "string"
    },
    "badges": [
      {
        "id": "00000000-0000-0000-0000-000000000000",
        "name": {
          "en": "string",
          "hi": "string",
          "hx": "string"
        },
        "description": {
          "en": "string",
          "hi": "string",
          "hx": "string"
        },
        "iconKey": "string",
        "iconUrl": "https://example.com"
      }
    ],
    "chips": [
      {
        "id": "00000000-0000-0000-0000-000000000000",
        "name": {
          "en": "string",
          "hi": "string",
          "hx": "string"
        },
        "iconKey": "piggy-bank"
      }
    ],
    "weekXp": 1240,
    "streak": {
      "current": 4,
      "longest": 12
    },
    "quizAccuracyPct": 82,
    "currentWorld": {
      "id": "00000000-0000-0000-0000-000000000000",
      "title": {
        "en": "string",
        "hi": "string",
        "hx": "string"
      },
      "completedLessons": 6,
      "totalLessons": 40
    },
    "competitionRoiBps": 823
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```

- **404** — Learner not found

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "Learner not found"
  }
}
```


---

### `GET /api/v1/arena/competitions/current`

**Get the current Monthly Competition (AR-14)**

The competition hero card: name, instrument (symbol/exchange/display name - pass `symbol` to GET /trade/instruments/{symbol} for a live quote), virtual capital (a non-convertible sandbox balance - docs/ARCHITECTURE.md D57, never V Money), window, days left, prize bands, prizePoolVm (the bands' total, virtual V Money only), rules text, and the enforced limits (`maxTrades`, `minQualifyingTrades`, `entryClosesAt`) - the same settings_kv values trade placement, settlement and the entry-window check actually use, not a second hardcoded copy. `serverNow` lets the app render a drift-free countdown against `windowEnd`/`entryClosesAt`. Null when no competition is currently published and within its window - the app should show an empty state, not an error. Live LTP/% change isn't included here - use GET /trade/instruments/{symbol} for that.

Deprecated (arena-contests): this is the legacy, single-sandbox-balance competition model. New work should use GET /arena/competitions instead, which ranks on the learner's own real Trade-tab orders and supports multiple simultaneous admin-run contests.

**Auth:** bearerAuth

⚠️ **Deprecated**

**Responses**

- **200** — The current competition, or null

```json
{
  "data": {
    "id": "00000000-0000-0000-0000-000000000000",
    "name": {
      "en": "string",
      "hi": "string",
      "hx": "string"
    },
    "instrumentId": "00000000-0000-0000-0000-000000000000",
    "instrument": {
      "symbol": "RELIANCE",
      "exchange": "NSE",
      "name": "Reliance Industries Ltd"
    },
    "virtualCapitalPaise": 10000000,
    "windowStart": "2026-01-01T00:00:00.000Z",
    "windowEnd": "2026-01-01T00:00:00.000Z",
    "daysLeft": 12,
    "prizes": [
      {
        "rankFrom": 0,
        "rankTo": 0,
        "vmAmount": 0,
        "xpAmount": 0,
        "badgeId": "00000000-0000-0000-0000-000000000000"
      }
    ],
    "prizePoolVm": 12500,
    "rules": {
      "en": "string",
      "hi": "string",
      "hx": "string"
    },
    "playersCount": 340,
    "maxTrades": 10,
    "minQualifyingTrades": 5,
    "entryClosesAt": "2026-10-16T00:00:00.000Z",
    "serverNow": "2026-10-04T08:12:00.000Z"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `POST /api/v1/arena/competitions/current/enter`

**Enter the current Monthly Competition (AR-14)**

Creates the caller's entry, seeded with the competition's virtual capital (never V Money - docs/ARCHITECTURE.md D57). Calling this again after already entering just returns the existing entry, not an error. Requires trading to already be unlocked, and only accepts entries within the first part of the competition's window (docs/ARCHITECTURE.md D59, settings_kv-tunable) - closes a late-entry-lucky-trade gap.

Deprecated (arena-contests): use POST /arena/competitions/{id}/join instead.

**Auth:** bearerAuth

⚠️ **Deprecated**

**Responses**

- **200** — The caller's competition entry (new or existing)

```json
{
  "data": {
    "id": "00000000-0000-0000-0000-000000000000",
    "competitionId": "00000000-0000-0000-0000-000000000000",
    "cashPaise": 0,
    "qtyHeld": 0,
    "enteredAt": "2026-01-01T00:00:00.000Z"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding incomplete, or trading isn't unlocked yet

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Trading is locked until you clear more worlds"
  }
}
```

- **404** — No active competition right now

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No active competition right now"
  }
}
```

- **409** — The entry window for this competition has closed

```json
{
  "error": {
    "code": "COMPETITION_ENTRY_CLOSED",
    "message": "Entry for this competition has closed"
  }
}
```


---

### `GET /api/v1/arena/competitions/current/trades`

**My own trades in the current Monthly Competition (app ask A11)**

Same semantics as GET /trade/orders?idempotencyKey= - cursor-paginated newest first, scoped to the caller's own entry in the currently active competition. `idempotencyKey` lets the app resolve an "outcome unknown" trade attempt by looking up the exact key it sent; a guessed key can never surface another learner's trade.

Deprecated (arena-contests): a trade_tab contest has no equivalent trade-listing endpoint - use GET /trade/orders for the learner's real order history, and GET /arena/competitions/{id}/me for this contest's own derived stats.

**Auth:** bearerAuth

⚠️ **Deprecated**

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `idempotencyKey` | query | string | no | Lets the app resolve an "outcome unknown" trade attempt. Omit to list every trade. |
| `limit` | query | string | no |  |
| `cursor` | query | string | no |  |

**Responses**

- **200** — A page of the caller's own trades in the current competition

```json
{
  "data": [
    {
      "id": "00000000-0000-0000-0000-000000000000",
      "side": "buy",
      "qty": 0,
      "fillPricePaise": 0,
      "realizedPnlPaise": 0,
      "filledAt": "2026-01-01T00:00:00.000Z"
    }
  ],
  "nextCursor": "string"
}
```

- **400** — Invalid limit or cursor

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Invalid cursor"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding incomplete, or the caller hasn't entered this competition

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Enter the competition before trading in it"
  }
}
```

- **404** — No active competition right now

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No active competition right now"
  }
}
```


---

### `POST /api/v1/arena/competitions/current/trades`

**Place a trade inside the current Monthly Competition (AR-14)**

MARKET-only, whole shares, against the competition's single fixed instrument and the caller's own isolated entry - never the real order book, `holdings` or `vmoney_ledger` (docs/ARCHITECTURE.md D57). Requires an Idempotency-Key header, same convention as real orders. Rejected the same way a real order is for market/symbol halts, a paused feed, a closed market, or a stale/unavailable price (never a different, looser price path for the sandbox) - plus a competition-specific max-trades limit (settings_kv, default 10).

Deprecated (arena-contests): this 'sandbox' model has no direct replacement endpoint - a trade_tab contest (GET /arena/competitions) is ranked on the learner's own REAL orders, placed normally via POST /trade/orders, never a separate sandboxed trade call.

**Auth:** bearerAuth

⚠️ **Deprecated**

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `Idempotency-Key` | header | string | yes | Client-generated, unique per trade attempt. |

**Request body**

| Field | Type | Required | Description |
|---|---|---|---|
| `side` | string (buy, sell) | yes |  |
| `qty` | integer | yes | Whole shares only. |

```json
{
  "side": "buy",
  "qty": 5
}
```

**Responses**

- **200** — The trade (filled, or replayed from an identical earlier request)

```json
{
  "data": {
    "id": "00000000-0000-0000-0000-000000000000",
    "side": "buy",
    "qty": 0,
    "fillPricePaise": 0,
    "realizedPnlPaise": 0,
    "filledAt": "2026-01-01T00:00:00.000Z",
    "replayed": true
  }
}
```

- **400** — Invalid input, or a missing Idempotency-Key header

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Idempotency-Key header is required"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding incomplete, or the caller hasn't entered this competition

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Enter the competition before trading in it"
  }
}
```

- **404** — No active competition right now

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No active competition right now"
  }
}
```

- **409** — Market/symbol halted, feed paused, market closed, price stale/unavailable, the max-trades limit reached, or insufficient cash/holdings

```json
{
  "error": {
    "code": "COMPETITION_MAX_TRADES_REACHED",
    "message": "You've reached the 10-trade limit for this competition"
  }
}
```

- **429** — Too many trade attempts, or the rate limiter couldn't be reached (fails closed)

```json
{
  "error": {
    "code": "RATE_LIMITED",
    "message": "Too many order attempts - slow down and try again shortly"
  }
}
```


---

### `GET /api/v1/arena/competitions/current/me`

**Get my status in the current Monthly Competition (AR-15)**

The "You" rank card - live rank/ROI% among every entrant, computed the instant it's requested (never a cached snapshot - a competition is a single ongoing event, not a recurring weekly cycle like Arena leagues). `entered: false` if the caller hasn't entered yet; `data: null` if there's no active competition at all right now. ROI% is computed against the FULL starting capital, never just the deployed cost basis.

Deprecated (arena-contests): use GET /arena/competitions/{id}/me instead.

**Auth:** bearerAuth

⚠️ **Deprecated**

**Responses**

- **200** — The caller's competition status

```json
{
  "data": {
    "entered": false
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/arena/competitions/current/leaderboard`

**Get the current Monthly Competition's ranked board (AR-16)**

Every entrant ranked live by ROI% (top 50, plus the caller's own row if they'd otherwise fall outside that window - same shape as GET /arena/leaderboard). The handle only (D73). Each row also carries tradesCount/avgBuyPricePaise/bestTradePct/winRatePct/avgHoldHours, derived from a FIFO replay of that entry's own trades (a separate, display-only cost basis from the weighted-average one ROI/settlement actually use) - null wherever there's nothing to compute yet. Null when there's no active competition right now.

Deprecated (arena-contests): use GET /arena/competitions/{id}/leaderboard instead.

**Auth:** bearerAuth

⚠️ **Deprecated**

**Responses**

- **200** — The current competition's leaderboard, or null

```json
{
  "data": {
    "rows": [
      {
        "rank": 0,
        "userId": "00000000-0000-0000-0000-000000000000",
        "handle": {
          "en": "Smart Saver",
          "hi": "समझदार बचतकर्ता",
          "hx": "Smart Saver"
        },
        "avatarUrl": "https://example.com",
        "roiPctBasisPoints": 0,
        "isSelf": true,
        "tradesCount": 6,
        "avgBuyPricePaise": 142050,
        "bestTradePct": 4.35,
        "winRatePct": 66.67,
        "avgHoldHours": 18.5
      }
    ],
    "poolSize": 0
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/arena/competitions`

**List Trade-tab contests (arena-contests)**

Admin-run contests ranked on the learner's own real Trade-tab orders (CLAUDE.md rule 3's canonical orders/holdings), not an isolated sandbox balance - the separate, legacy 'sandbox' model behind GET /arena/competitions/current* never appears here. Viewable by anyone, joined or not. Pass `status` to filter to just active/upcoming/ended contests, or omit it to get every published one. Each item includes the caller's own rank/criterionValue only once they've actually joined - see POST .../join.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `status` | query | string (active, upcoming, ended) | no | Filter to contests currently in this state. Omit for all. |

**Responses**

- **200** — Every published trade_tab contest matching the filter

```json
{
  "data": [
    {
      "id": "00000000-0000-0000-0000-000000000000",
      "name": {
        "en": "string",
        "hi": "string",
        "hx": "string"
      },
      "instrument": {
        "symbol": "RELIANCE",
        "exchange": "NSE",
        "name": "Reliance Industries Ltd"
      },
      "status": "active",
      "windowStart": "2026-01-01T00:00:00.000Z",
      "windowEnd": "2026-01-01T00:00:00.000Z",
      "endsAt": "2026-01-01T00:00:00.000Z",
      "serverNow": "2026-01-01T00:00:00.000Z",
      "criterion": "roi_pct",
      "entriesCount": 128,
      "rewards": {
        "bandCount": 3,
        "topBandVmAmount": 5000,
        "topBandXpAmount": 500
      },
      "joined": true,
      "myRank": 0,
      "myCriterionValue": 0,
      "imageUrl": "https://example.com"
    }
  ]
}
```

- **400** — Invalid status query parameter

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "status must be one of active, upcoming, ended"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/arena/competitions/{id}`

**Get one Trade-tab contest's detail (arena-contests)**

Everything the list endpoint has, plus prizes, rules, the entry-window deadline and qualification settings (minQualifyingTrades/minInvestedVm - an entry needs both before it's ranked). settlementClosingPricePaise is set only once this contest has been settled. 404s for any id that isn't a published trade_tab contest.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes | The contest's id |

**Responses**

- **200** — The contest's detail

```json
{
  "data": {
    "id": "00000000-0000-0000-0000-000000000000",
    "name": {
      "en": "string",
      "hi": "string",
      "hx": "string"
    },
    "instrument": {
      "symbol": "RELIANCE",
      "exchange": "NSE",
      "name": "Reliance Industries Ltd"
    },
    "status": "active",
    "windowStart": "2026-01-01T00:00:00.000Z",
    "windowEnd": "2026-01-01T00:00:00.000Z",
    "endsAt": "2026-01-01T00:00:00.000Z",
    "serverNow": "2026-01-01T00:00:00.000Z",
    "criterion": "roi_pct",
    "entriesCount": 128,
    "rewards": {
      "bandCount": 3,
      "topBandVmAmount": 5000,
      "topBandXpAmount": 500
    },
    "joined": true,
    "myRank": 0,
    "myCriterionValue": 0,
    "imageUrl": "https://example.com",
    "prizes": [
      {
        "rankFrom": 0,
        "rankTo": 0,
        "vmAmount": 0,
        "xpAmount": 0,
        "badgeId": "00000000-0000-0000-0000-000000000000"
      }
    ],
    "rules": {
      "en": "string",
      "hi": "string",
      "hx": "string"
    },
    "minQualifyingTrades": 5,
    "minInvestedVm": 1000,
    "entryWindowPct": 0,
    "entryClosesAt": "2026-01-01T00:00:00.000Z",
    "settlementClosingPricePaise": 0
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```

- **404** — No published trade_tab contest with this id

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No such contest"
  }
}
```


---

### `GET /api/v1/arena/competitions/{id}/leaderboard`

**Get one Trade-tab contest's ranked board (arena-contests)**

Every qualifying entrant ranked by this contest's own criterion - owner decision: at most the top 10 rows, plus the caller's own row if they'd otherwise fall outside that window (same shape as GET /arena/leaderboard). Ranking, settlement, prizes and poolSize all still consider every qualifying entrant - only this response's rows are trimmed; use GET /arena/competitions/{id}/me for the caller's own rank/criterion value when they're not in this array. The handle only (D73). While the contest is active (or ended but not yet settled), the ranking is computed live from each entrant's own qualifying orders and cached for ~60s (the cache itself still holds every entrant); once settled, it reads a permanent snapshot instead (also never trimmed), so a settled contest's board never changes again. 404s for any id that isn't a published trade_tab contest.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes | The contest's id |

**Responses**

- **200** — The contest's leaderboard

```json
{
  "data": {
    "rows": [
      {
        "userId": "00000000-0000-0000-0000-000000000000",
        "rank": 0,
        "criterionValue": 0,
        "tradesCount": 6,
        "avgBuyPricePaise": 142050,
        "bestTradePct": 4.35,
        "winRatePct": 66.67,
        "avgHoldHours": 18.5,
        "handle": {
          "en": "Smart Saver",
          "hi": "समझदार बचतकर्ता",
          "hx": "Smart Saver"
        },
        "avatarUrl": "https://example.com",
        "isSelf": true
      }
    ],
    "poolSize": 128
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```

- **404** — No published trade_tab contest with this id

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No such contest"
  }
}
```


---

### `GET /api/v1/arena/competitions/{id}/me`

**Get my status in one Trade-tab contest (arena-contests)**

`joined: false` if the caller hasn't joined this contest. Otherwise, `qualifies` is false until the caller's own qualifying trades AND invested VM both clear this contest's minimums - `tradesCount` is still reported even before qualifying, so the app can show e.g. "3 of 5 trades needed" instead of a bare zero. 404s for any id that isn't a published trade_tab contest.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes | The contest's id |

**Responses**

- **200** — The caller's status in this contest

```json
{
  "data": {
    "joined": false
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```

- **404** — No published trade_tab contest with this id

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No such contest"
  }
}
```


---

### `POST /api/v1/arena/competitions/{id}/join`

**Join a Trade-tab contest (arena-contests)**

Free to join - no cash or V Money moves, just a joinedAt stamp. Only orders placed at or after joinedAt, and filled within the contest's own window, ever count toward this entry's ranking (an existing position opened before joining never qualifies). Calling this again after already joining just returns the existing entry, not an error - competition_entries' own unique index is the real idempotency guarantee. Only accepts joins within the contest's configured entry window (entryWindowPct, see the detail endpoint).

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes | The contest's id |

**Responses**

- **200** — The caller's contest entry (new or existing)

```json
{
  "data": {
    "id": "00000000-0000-0000-0000-000000000000",
    "competitionId": "00000000-0000-0000-0000-000000000000",
    "joinedAt": "2026-01-01T00:00:00.000Z"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```

- **404** — No published trade_tab contest with this id

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No such contest right now"
  }
}
```

- **409** — The entry window for this contest has closed

```json
{
  "error": {
    "code": "COMPETITION_ENTRY_CLOSED",
    "message": "Entry for this contest has closed"
  }
}
```


---

### `GET /api/v1/arena/khelo`

**Get "what should I do next" suggestions (arena-update Phase 1 item 7)**

Server-composed next-best-action suggestions for the Khelo sheet: the next not-yet-completed lesson in the caller's current world (with its real XP preview, via the same reward_rules path GET /worlds/{id}/lessons already uses - null once every published lesson in that world is complete), and today's Pulse Check state (startable/completed/not_ready) plus how much VM is still available today under the daily cap. Pulse Check pays VM only, never XP (docs/ARCHITECTURE.md D51) - unchanged by this redesign.

**Auth:** bearerAuth

**Responses**

- **200** — The caller's Khelo suggestions

```json
{
  "data": {
    "nextLesson": {
      "lessonId": "00000000-0000-0000-0000-000000000000",
      "title": {
        "en": "string",
        "hi": "string",
        "hx": "string"
      },
      "worldId": "00000000-0000-0000-0000-000000000000",
      "xpReward": 0,
      "lessonsRemainingInWorld": 2
    },
    "pulseCheck": {
      "state": "startable",
      "rewardKind": "vm",
      "vmRemainingToday": 180
    }
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

## Doubt Zone

### `POST /api/v1/doubt-zone/threads`

**Open or resume a Doubt Zone AI thread (Phase 7 live 'Ask Lamma AI' mentor)**

Idempotent by (learner, context): passing the same lessonId (or, for the standalone entry point, the same mentorId with no lessonId) returns the existing thread rather than creating a new one. lessonId set derives the mentor from that lesson's world server-side (never trusted from the client); lessonId omitted requires mentorId, since the client already knows which mentor it's showing. disclosureMessage is the upfront, non-scary notice - this is an AI, not a person, can't give investment advice, and a flagged message may be reviewed by a Finlamma team member - already resolved to the caller's own language.

**Auth:** bearerAuth

**Request body**

| Field | Type | Required | Description |
|---|---|---|---|
| `lessonId` | string | no | Open from an in-lesson Doubt Zone node. |
| `mentorId` | string | no | Required when lessonId is omitted (the standalone Doubt Zone entry point). |

```json
{
  "lessonId": "00000000-0000-0000-0000-000000000000",
  "mentorId": "00000000-0000-0000-0000-000000000000"
}
```

**Responses**

- **201** — The (possibly pre-existing) thread

```json
{
  "id": "00000000-0000-0000-0000-000000000000",
  "mentorId": "00000000-0000-0000-0000-000000000000",
  "lessonId": "00000000-0000-0000-0000-000000000000",
  "disclosureMessage": "string"
}
```

- **400** — mentorId missing when lessonId is omitted

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "mentorId is required when lessonId is omitted"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Either onboarding/parental consent/legal acceptance is incomplete (FORBIDDEN), or the Doubt Zone feature is currently disabled server-side (DOUBT_ZONE_DISABLED - see doubtZoneEnabled on GET /me/entitlements)

```json
{
  "error": {
    "code": "DOUBT_ZONE_DISABLED",
    "message": "Doubt Zone is not available right now"
  }
}
```

- **404** — No published lesson/mentor with the given id

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No published mentor with this id"
  }
}
```


---

### `GET /api/v1/doubt-zone/threads/{id}/messages`

**Get a Doubt Zone thread's message history**

The caller's own thread only, newest first, cursor-paginated.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |
| `limit` | query | string | no |  |
| `cursor` | query | string | no |  |

**Responses**

- **200** — A page of this thread's messages

```json
{
  "data": [
    {
      "id": "00000000-0000-0000-0000-000000000000",
      "role": "learner",
      "content": "string",
      "createdAt": "2026-01-01T00:00:00.000Z"
    }
  ],
  "nextCursor": "string"
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Either onboarding/parental consent/legal acceptance is incomplete (FORBIDDEN), or the Doubt Zone feature is currently disabled server-side (DOUBT_ZONE_DISABLED - see doubtZoneEnabled on GET /me/entitlements)

```json
{
  "error": {
    "code": "DOUBT_ZONE_DISABLED",
    "message": "Doubt Zone is not available right now"
  }
}
```

- **404** — No thread with this id belonging to the caller

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No Doubt Zone thread with this id"
  }
}
```


---

### `POST /api/v1/doubt-zone/threads/{id}/messages`

**Send a message to the Doubt Zone AI mentor and stream its reply**

The response body is always newline-delimited JSON (`application/x-ndjson`, one compact JSON object per line matching DoubtZoneStreamLine), never a single JSON object - even when the safety classifier or the advice-language output filter replaces the reply, since that still arrives as a single 'done' line on the same stream, not a different response shape. Every message runs through a safety classifier BEFORE the AI ever sees it, biased heavily toward flagging when uncertain (docs/ARCHITECTURE.md's Phase 7 kickoff decisions) - a flagged message gets a fixed, settings_kv-driven safety redirect instead of a normal reply, and is queued for staff review (doubt_zone.view). The AI never receives the learner's name, age, email, phone, state, school or any other identifying detail - only language, the mentor's persona, and (when opened from a lesson) that lesson's own public topic.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

**Request body**

| Field | Type | Required | Description |
|---|---|---|---|
| `content` | string | yes |  |

```json
{
  "content": "What is a mutual fund?"
}
```

**Responses**

- **200** — A newline-delimited stream of DoubtZoneStreamLine objects: zero or more 'delta' lines followed by exactly one 'done' line. When 'done'.replaced is true, discard any accumulated 'delta' text and show replacementText instead.

```json
{
  "type": "delta",
  "text": " Systematic"
}
```

- **400** — Message is empty or too long

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Request validation failed"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Either onboarding/parental consent/legal acceptance is incomplete (FORBIDDEN), or the Doubt Zone feature is currently disabled server-side (DOUBT_ZONE_DISABLED - see doubtZoneEnabled on GET /me/entitlements)

```json
{
  "error": {
    "code": "DOUBT_ZONE_DISABLED",
    "message": "Doubt Zone is not available right now"
  }
}
```

- **404** — No thread with this id belonging to the caller

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No Doubt Zone thread with this id"
  }
}
```

- **429** — Burst, daily-per-learner, or global daily message cap exceeded

```json
{
  "error": {
    "code": "RATE_LIMITED",
    "message": "Too many messages - slow down and try again shortly"
  }
}
```

- **503** — The safety classifier or the AI model is not configured / unavailable

```json
{
  "error": {
    "code": "SERVICE_UNAVAILABLE",
    "message": "Safety classifier call failed"
  }
}
```


---

### `POST /api/v1/doubt-zone/threads/{id}/messages/{messageId}/report`

**Report a Doubt Zone AI reply**

Flags an assistant message for staff review (doubt_zone.view) - same flagged-only visibility as a safety-classifier flag (docs/ARCHITECTURE.md's Phase 7 kickoff decisions). Idempotent: reporting an already-flagged message logs the report again but doesn't change anything else. Only the caller's own thread, and only an assistant-role message, can be reported.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes | Thread id |
| `messageId` | path | string | yes |  |

**Responses**

- **200** — Reported

```json
{
  "reported": true
}
```

- **400** — The message isn't an assistant reply

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Only an assistant reply can be reported"
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Either onboarding/parental consent/legal acceptance is incomplete (FORBIDDEN), or the Doubt Zone feature is currently disabled server-side (DOUBT_ZONE_DISABLED - see doubtZoneEnabled on GET /me/entitlements)

```json
{
  "error": {
    "code": "DOUBT_ZONE_DISABLED",
    "message": "Doubt Zone is not available right now"
  }
}
```

- **404** — No thread/message with this id belonging to the caller

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No message with this id in this thread"
  }
}
```


---

## Notifications

### `POST /api/v1/me/push-token`

**Register this device's Expo push token**

Idempotent - re-registering the same token (e.g. on every app open) just bumps its last-seen timestamp. A token already registered to a different account is reassigned to the caller, never duplicated.

**Auth:** bearerAuth

**Request body**

| Field | Type | Required | Description |
|---|---|---|---|
| `expoPushToken` | string | yes |  |
| `platform` | string (ios, android) | yes |  |

```json
{
  "expoPushToken": "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]",
  "platform": "ios"
}
```

**Responses**

- **200** — Registered

```json
{
  "registered": true
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `DELETE /api/v1/me/push-token`

**Unregister this device's Expo push token**

Idempotent - unregistering a token that isn't registered (or belongs to someone else) is a no-op.

**Auth:** bearerAuth

**Request body**

| Field | Type | Required | Description |
|---|---|---|---|
| `expoPushToken` | string | yes |  |

```json
{
  "expoPushToken": "string"
}
```

**Responses**

- **200** — Unregistered

```json
{
  "unregistered": true
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `GET /api/v1/me/notification-prefs`

**Get my notification preferences (SET-07)**

quietHours is always resolved - the caller's own override if set, else the admin-configured global default (settings_kv) - so the client never needs its own copy of the default.

**Auth:** bearerAuth

**Responses**

- **200** — The caller's prefs

```json
{
  "enabled": true,
  "quietHours": {
    "startHourIst": 0,
    "endHourIst": 0
  },
  "disabledCategories": [
    "streak_risk"
  ]
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```


---

### `PATCH /api/v1/me/notification-prefs`

**Update my notification preferences**

Every field is optional - only what's provided changes. quietHours: null clears a personal override back to the global default.

**Auth:** bearerAuth

**Request body**

| Field | Type | Required | Description |
|---|---|---|---|
| `enabled` | boolean | no |  |
| `quietHours` | object or null | no |  |
| `disabledCategories` | array<string> | no |  |

```json
{
  "enabled": true,
  "quietHours": {
    "startHourIst": 0,
    "endHourIst": 0
  },
  "disabledCategories": [
    "streak_risk"
  ]
}
```

**Responses**

- **200** — The updated prefs

```json
{
  "enabled": true,
  "quietHours": {
    "startHourIst": 0,
    "endHourIst": 0
  },
  "disabledCategories": [
    "streak_risk"
  ]
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```


---

### `GET /api/v1/me/notifications`

**Get my notification feed (PR-29)**

The caller's own notifications only, newest first, cursor-paginated, already resolved to their own language. `data` is a discriminated union keyed on `kind` (app ask A9) - exactly 6 kinds ever fire, confirmed against every real notifyUser() call site in the codebase: `boss_battle` carries `{ worldId }` (the next world this learner just unlocked), `market_news` carries `{ newsStoryId }` (pass to GET /api/v1/news/{id} for the full story), and `streak_risk`/`session_goal`/`cheer_received`/`league_rank_change` all carry `data: null` - none of those four kinds has ever passed a data argument.

**Auth:** bearerAuth

**Parameters**

| Name | In | Type | Required | Description |
|---|---|---|---|---|
| `limit` | query | string | no |  |
| `cursor` | query | string | no |  |

**Responses**

- **200** — A page of the caller's notifications

```json
{
  "data": [
    {
      "id": "00000000-0000-0000-0000-000000000000",
      "title": "string",
      "body": "string",
      "readAt": "2026-01-01T00:00:00.000Z",
      "createdAt": "2026-01-01T00:00:00.000Z",
      "kind": "streak_risk",
      "data": null
    }
  ],
  "nextCursor": "string"
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```


---

### `POST /api/v1/me/notifications/mark-read`

**Mark my notifications as read (PR-29)**

ids omitted: marks every currently-unread notification as read ('mark all read'). ids given: marks only those, still scoped to the caller's own notifications - an id belonging to someone else is silently ignored, never an error.

**Auth:** bearerAuth

**Request body**

| Field | Type | Required | Description |
|---|---|---|---|
| `ids` | array<string> | no |  |

```json
{
  "ids": [
    "00000000-0000-0000-0000-000000000000"
  ]
}
```

**Responses**

- **200** — Marked

```json
{
  "marked": true
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```


---

### `GET /api/v1/me/notifications/unread-count`

**Get my unread notification count (WH-18)**

Backs the bell icon's badge count - a dedicated endpoint rather than a query flag on the feed list, so the client can poll it cheaply without paging through notifications.

**Auth:** bearerAuth

**Responses**

- **200** — The caller's unread count

```json
{
  "count": 0
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```


---

## Monetisation

### `GET /api/v1/me/entitlements`

**Get my entitlements and ad/subscription eligibility**

Returns the caller's current entitlements (e.g. ad_free), whether ads should show right now (World 3 cleared and not ad-free), whether ad requests must be tagged non-personalized/child-directed (docs/ARCHITECTURE.md D66 - under-18 or unknown age, fails closed to the strict treatment), and whether the subscribe purchase path may be offered at all (D67 - false for a known-or-unknown-age minor; a parent must subscribe from their own device/account, never the child's).

**Auth:** bearerAuth

**Responses**

- **200** — The caller's entitlements and ad/subscription eligibility

```json
{
  "entitlements": [
    {
      "entitlement": "ad_free",
      "source": "revenuecat",
      "active": true,
      "expiresAt": "2026-11-04T00:00:00.000Z"
    }
  ],
  "showAds": true,
  "nonPersonalizedAdsRequired": true,
  "canSubscribe": true,
  "doubtZoneEnabled": true
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```


---

## Home

### `GET /api/v1/me/home-popup`

**Get the next home popup to show, if any**

One popup (a milestone celebration, several combined into one, or the day's top news story) or null - fast, and never marks anything as shown itself (only POST /me/home-popup/event does that). Respects the learner's own popups-on/off setting and the admin-configured delivery limits (max per day, minutes between two, pending expiry, and a close-streak throttle).

**Auth:** bearerAuth

**Responses**

- **200** — The next popup to show, or null if none right now

```json
{
  "data": {
    "id": "eyJraW5kIjoiaW5zdGFuY2UiLCJpZCI6Ii4uLiJ9",
    "kind": "milestone",
    "position": "top",
    "title": {
      "en": "string",
      "hi": "string",
      "hx": "string"
    },
    "text": {
      "en": "string",
      "hi": "string",
      "hx": "string"
    },
    "buttonLabel": {
      "en": "string",
      "hi": "string",
      "hx": "string"
    },
    "pictureUrl": "https://example.com",
    "buttonDestination": "home",
    "newsStoryId": "00000000-0000-0000-0000-000000000000",
    "params": {
      "count": 10,
      "amount": {
        "value": 100000,
        "unit": "paise"
      },
      "badgeName": {
        "en": "string",
        "hi": "string",
        "hx": "string"
      },
      "badgePictureUrl": "https://example.com"
    },
    "items": [
      {
        "title": {
          "en": "string",
          "hi": "string",
          "hx": "string"
        },
        "text": {
          "en": "string",
          "hi": "string",
          "hx": "string"
        },
        "params": {
          "count": 10,
          "amount": {
            "value": null,
            "unit": null
          },
          "badgeName": {
            "en": null,
            "hi": null,
            "hx": null
          },
          "badgePictureUrl": "https://example.com"
        },
        "pictureUrl": "https://example.com"
      }
    ]
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **403** — Onboarding, parental consent or legal acceptance is incomplete

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Complete onboarding before using this feature"
  }
}
```


---

### `POST /api/v1/me/home-popup/event`

**Record a home popup shown/tapped/closed event**

Safe to call twice for the same popup and event type (the first call wins, a repeat is a silent no-op) - and only ever for the caller's OWN popup; any other id is rejected as NOT_FOUND, never distinguished from a genuinely unknown id.

**Auth:** bearerAuth

**Request body**

| Field | Type | Required | Description |
|---|---|---|---|
| `id` | string | yes | The `id` field from GET /me/home-popup. |
| `type` | string (shown, tapped, closed) | yes |  |

```json
{
  "id": "string",
  "type": "shown"
}
```

**Responses**

- **200** — Recorded (or already was - idempotent)

```json
{
  "data": {
    "ok": true
  }
}
```

- **401** — Not signed in

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Sign-in required"
  }
}
```

- **404** — No such popup for this user

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "No such popup for this user"
  }
}
```


---

## Analytics

### `POST /api/track`

**Homepage analytics beacon (public, anonymous)**

Forwards a fixed, closed set of marketing-homepage events to PostHog server-side - no client ever holds a PostHog key (docs/ARCHITECTURE.md D69). Unauthenticated by design: the public marketing homepage has no account/session concept. distinct_id is a fresh random id per call, never derived from the visitor. Rate-limited per IP.

**Auth:** none

**Request body**

| Field | Type | Required | Description |
|---|---|---|---|
| `event` | string (homepage_viewed, app_store_link_clicked) | yes | Fixed set of homepage marketing events - see docs/ARCHITECTURE.md D69. |
| `platform` | string (ios, android) | no | Only present for app_store_link_clicked. |

```json
{
  "event": "homepage_viewed",
  "platform": "android"
}
```

**Responses**

- **200** — Event accepted (forwarding is fire-and-forget; this never reflects delivery)

```json
{
  "data": {
    "tracked": true
  }
}
```

- **400** — Invalid event name, or an unrecognized field in the request body

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "Resource not found",
    "details": {}
  }
}
```

- **429** — Too many requests from this IP

```json
{
  "error": {
    "code": "RATE_LIMITED",
    "message": "Too many requests - slow down and try again shortly"
  }
}
```


---
