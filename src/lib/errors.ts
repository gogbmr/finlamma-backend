// Every error code the API can return, and the HTTP status it maps to.
// Codes are UPPER_SNAKE per docs/API_ENDPOINTS.md conventions. Add
// domain-specific codes (INSUFFICIENT_MARGIN, MARKET_CLOSED, WORLD_LOCKED, ...)
// here when the feature that raises them is actually built.
export const ErrorCode = {
  VALIDATION_FAILED: "VALIDATION_FAILED",
  UNAUTHENTICATED: "UNAUTHENTICATED",
  FORBIDDEN: "FORBIDDEN",
  NOT_FOUND: "NOT_FOUND",
  CONFLICT: "CONFLICT",
  IDEMPOTENCY_REPLAY: "IDEMPOTENCY_REPLAY",
  RATE_LIMITED: "RATE_LIMITED",
  INVALID_SIGNATURE: "INVALID_SIGNATURE",
  INTERNAL: "INTERNAL",
  SERVICE_UNAVAILABLE: "SERVICE_UNAVAILABLE",

  // Parental consent (src/server/onboarding) - the app needs to branch on
  // these specifically (e.g. show a resend countdown vs. a "try tomorrow"
  // message), unlike the consent page's own errors which just render a
  // plain-English message and reuse NOT_FOUND/CONFLICT (see
  // src/app/consent/actions.ts).
  CONSENT_NOT_NEEDED: "CONSENT_NOT_NEEDED",
  PARENT_EMAIL_INVALID: "PARENT_EMAIL_INVALID",
  PARENT_EMAIL_LIMIT_REACHED: "PARENT_EMAIL_LIMIT_REACHED",
  RESEND_TOO_SOON: "RESEND_TOO_SOON",
  RESEND_LIMIT_REACHED: "RESEND_LIMIT_REACHED",
  // Distinct from the initial-consent FORBIDDEN case in requireFullAccess -
  // the app needs to tell "your parent hasn't consented yet at all" apart
  // from "your parent already consented once, but a legal document changed
  // and needs a fresh approval" so it can show the right screen.
  PARENT_REAPPROVAL_REQUIRED: "PARENT_REAPPROVAL_REQUIRED",

  // Story/Doubt Zone completion (src/server/lesson-progress) - the request
  // itself is fine and will succeed if simply retried once enough time has
  // passed, same "temporary, not a client mistake" shape as RESEND_TOO_SOON.
  LESSON_TOO_SOON: "LESSON_TOO_SOON",

  // D76 (docs/ARCHITECTURE.md): the lesson's world isn't unlocked for this
  // learner yet (sequential unlock, D23/D24) - thrown by
  // src/server/lessons/service.ts's assertLessonUnlocked, called from every
  // lesson serve/answer/complete entry point. Not retryable by waiting; the
  // learner needs to actually clear the gating world's Boss Quiz first.
  LESSON_LOCKED: "LESSON_LOCKED",

  // Rewards (src/server/rewards) - the learner's V Money balance is below a
  // reward's price_vm at claim time.
  INSUFFICIENT_VMONEY: "INSUFFICIENT_VMONEY",

  // Trading (src/server/orders, Phase 4 Checkpoint 5, trading-rules skill) -
  // each names a distinct reason an order can't be placed/filled right now,
  // so the app can show the right message instead of a generic failure.
  // None of these persist a "rejected" order row (see docs/ARCHITECTURE.md
  // D41) - same as every other pre-condition failure in this codebase
  // (e.g. INSUFFICIENT_VMONEY), a clean thrown error with no DB write.
  MARKET_CLOSED: "MARKET_CLOSED",
  MARKET_HALTED: "MARKET_HALTED",
  SYMBOL_HALTED: "SYMBOL_HALTED",
  MARKET_PAUSED: "MARKET_PAUSED",
  PRICE_STALE: "PRICE_STALE",
  PRICE_UNAVAILABLE: "PRICE_UNAVAILABLE",
  INSUFFICIENT_MARGIN: "INSUFFICIENT_MARGIN",
  INSUFFICIENT_HOLDINGS: "INSUFFICIENT_HOLDINGS",

  // Phase 4 Trade asks (2026-10-20): POST /trade/orders/{id}/cancel - the
  // order exists (and is the caller's own - a mismatched owner returns
  // plain NOT_FOUND instead, so an order id can never be probed) but is
  // already filled or already expired at end-of-day, so there's nothing
  // left to cancel. Cancelling an already-cancelled order is NOT this -
  // that's treated as an idempotent success (the current row is returned,
  // no error).
  ORDER_NOT_CANCELLABLE: "ORDER_NOT_CANCELLABLE",

  // Mutual funds (src/server/fund-orders, Phase 4 Checkpoint 8,
  // docs/ARCHITECTURE.md D46) - a fund has no LIMIT/MARKET distinction or
  // market-hours gate the way a stock does, only a NAV that may or may not
  // be freshly available. Same "no persisted rejection" convention as the
  // stock codes above, for a manual order; a SIP-triggered attempt is the
  // one deliberate exception (D46) and does persist a "failed" row.
  NAV_UNAVAILABLE: "NAV_UNAVAILABLE",
  NAV_STALE: "NAV_STALE",

  // Cheers (src/server/arena, Phase 6, docs/ARCHITECTURE.md D53) - the
  // receiver has turned off cheersEnabled (users.preferences), so no cheer
  // button should ever have been shown for them - this is the server-side
  // enforcement of that, never trusting the client alone to hide it.
  CHEER_RECEIVER_OPTED_OUT: "CHEER_RECEIVER_OPTED_OUT",

  // News (src/server/news, Phase 5) - a client-reported dwellSeconds below
  // the story's own computed minimum read time (NW-09: "server should also
  // validate min dwell, not trust client alone"). Same "temporary, not a
  // client mistake" shape as LESSON_TOO_SOON/RESEND_TOO_SOON - the request
  // succeeds if simply retried once enough real time has passed.
  NEWS_READ_TOO_SOON: "NEWS_READ_TOO_SOON",

  // Monthly Competition (src/server/competitions, Phase 6 Checkpoint 7,
  // docs/ARCHITECTURE.md D59) - trade rejections reuse the existing
  // MARKET_CLOSED/MARKET_HALTED/SYMBOL_HALTED/MARKET_PAUSED/PRICE_STALE/
  // PRICE_UNAVAILABLE/INSUFFICIENT_MARGIN/INSUFFICIENT_HOLDINGS codes above
  // (identical meaning, same isolated sandbox pricing path) - these two are
  // genuinely new concepts with no existing equivalent.
  COMPETITION_ENTRY_CLOSED: "COMPETITION_ENTRY_CLOSED",
  COMPETITION_MAX_TRADES_REACHED: "COMPETITION_MAX_TRADES_REACHED",

  // Account deletion (src/lib/auth.ts requireUser, src/server/users/service.ts
  // deleteMe) - thrown for every request once users.deletionRequestedAt is
  // set, so a half-deleted account can't keep being used (e.g. on a shared
  // family phone) while the Inngest reconciliation job finishes the job in
  // the background. See docs/MOBILE_INTEGRATION.md for the app-facing
  // "your account is being deleted" screen this should trigger.
  ACCOUNT_DELETION_PENDING: "ACCOUNT_DELETION_PENDING",

  // App asks batch, section C2 (docs/ROADMAP.md): thrown by
  // src/server/onboarding/service.ts's setDateOfBirth when the computed age
  // (IST calendar basis, same as isMinor) is under 13 - the submitted date
  // is never persisted, and the account is immediately queued for deletion
  // (the same async Clerk+DB pipeline as a learner-initiated DELETE /me) -
  // never retryable with a different date, since the very next request on
  // this account hits ACCOUNT_DELETION_PENDING instead.
  AGE_BELOW_MINIMUM: "AGE_BELOW_MINIMUM",

  // Doubt Zone (src/server/doubt-zone) - the settings_kv "doubt_zone_enabled"
  // server-side kill switch (app ask C4) is off. Thrown by
  // requireDoubtZoneEnabled, called first thing in every learner-facing
  // Doubt Zone service function (open/list/send/report) - BEFORE any DB
  // read/write or AI call, so a flagged-off feature truly does nothing, not
  // just hides its UI. Same "fails closed" shape as LESSON_LOCKED.
  DOUBT_ZONE_DISABLED: "DOUBT_ZONE_DISABLED",

  // Pulse Check practice mode (D51 amendment, chat history, 2026-12-01):
  // thrown by startAttempt when a learner's first completed attempt
  // scored zero correct answers, so there's nothing for a practice
  // attempt to replay - never a bare empty quiz.
  NOTHING_TO_PRACTICE: "NOTHING_TO_PRACTICE",

  // fix-pulse-check-edition: thrown by startAttempt when there is
  // genuinely no Pulse Check edition at all yet (the daily job hasn't
  // built one today or ever) - distinct from NOT_FOUND specifically so
  // the app can show "check back later" copy instead of a generic
  // not-found error. GET /pulse-check/current never throws this - it
  // reports the same state as editionId: null instead, since that
  // endpoint is a plain status read, not an action that can fail.
  PULSE_CHECK_NOT_READY: "PULSE_CHECK_NOT_READY",

  // watchlist-update: thrown by POST /trade/watchlist when the caller
  // already has MAX_WATCHLIST_ITEMS (20) items and the requested symbol
  // isn't already one of them - adding an already-present symbol is
  // checked BEFORE this (idempotent success, never this error), so this
  // only ever fires for a genuinely new addition past the cap.
  WATCHLIST_LIMIT_REACHED: "WATCHLIST_LIMIT_REACHED",

  // trading-control-charts (chart candles): a market-data provider has no
  // mapping at all for a requested chart interval (src/server/market/types.ts's
  // MarketDataProvider.getChartCandles). Not currently reachable by any of
  // the 3 built-in providers - Twelve Data documents native support for
  // all 11 intervals and Mock is fully synthetic - kept as a defined,
  // clean failure mode for a future vendor adapter that doesn't cover one.
  UNSUPPORTED_INTERVAL: "UNSUPPORTED_INTERVAL",
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

const STATUS_BY_CODE: Record<ErrorCode, number> = {
  VALIDATION_FAILED: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  IDEMPOTENCY_REPLAY: 409,
  RATE_LIMITED: 429,
  INVALID_SIGNATURE: 400,
  INTERNAL: 500,
  SERVICE_UNAVAILABLE: 503,

  CONSENT_NOT_NEEDED: 409,
  PARENT_EMAIL_INVALID: 400,
  PARENT_EMAIL_LIMIT_REACHED: 409,
  RESEND_TOO_SOON: 429,
  RESEND_LIMIT_REACHED: 429,
  PARENT_REAPPROVAL_REQUIRED: 403,
  LESSON_TOO_SOON: 429,
  LESSON_LOCKED: 403,
  INSUFFICIENT_VMONEY: 409,

  MARKET_CLOSED: 409,
  MARKET_HALTED: 409,
  SYMBOL_HALTED: 409,
  MARKET_PAUSED: 409,
  PRICE_STALE: 409,
  PRICE_UNAVAILABLE: 409,
  INSUFFICIENT_MARGIN: 409,
  INSUFFICIENT_HOLDINGS: 409,
  ORDER_NOT_CANCELLABLE: 409,

  NAV_UNAVAILABLE: 409,
  NAV_STALE: 409,

  CHEER_RECEIVER_OPTED_OUT: 409,

  NEWS_READ_TOO_SOON: 429,

  COMPETITION_ENTRY_CLOSED: 409,
  COMPETITION_MAX_TRADES_REACHED: 409,

  ACCOUNT_DELETION_PENDING: 403,

  AGE_BELOW_MINIMUM: 403,

  DOUBT_ZONE_DISABLED: 403,

  NOTHING_TO_PRACTICE: 409,

  PULSE_CHECK_NOT_READY: 404,

  WATCHLIST_LIMIT_REACHED: 409,

  UNSUPPORTED_INTERVAL: 400,
};

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details?: Record<string, unknown>;

  constructor(
    code: ErrorCode,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = STATUS_BY_CODE[code];
    this.details = details;
  }
}
