import { z } from "zod";

// Validated once at boot. Only vars a Phase 0 module actually reads are
// required here — add more as later phases start using them (Clerk, S3,
// Redis, etc. already have placeholders in .env.example for that).
const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),
  // Vercel sets this automatically on every deployment - unlike NODE_ENV
  // (which `next build` always sets to "production", preview deployments
  // included), this is the actual signal for "is this the real production
  // deployment". Absent outside Vercel (local dev, tests). See
  // src/server/onboarding/service.ts's sendConsentEmailOrLog for why this
  // distinction matters: a preview deployment must still be able to fall
  // back to console-logging an email link when Resend isn't configured.
  VERCEL_ENV: z.enum(["production", "preview", "development"]).optional(),
  // Also set automatically by Vercel (the full 40-char commit SHA being
  // built/deployed) - never set manually. Absent outside Vercel. Surfaced
  // (shortened) as GET /api/v1/health's `version` field so confirming what's
  // actually live doesn't require the Vercel dashboard - see
  // docs/STATUS.md's Phase 2a audit for why this was added.
  VERCEL_GIT_COMMIT_SHA: z.string().optional(),
  // Also set automatically by Vercel, never manually - the actual host this
  // deployment is reachable at (production domain, or that one preview's
  // unique host), no protocol. Used only by GET /api/v1/health's appUrl
  // check (src/app/api/v1/health/route.ts) to catch APP_URL pointing
  // somewhere else entirely (e.g. still the localhost placeholder from
  // .env.example) - the exact gap that let every parent-consent email link
  // silently point at localhost with nothing catching it.
  VERCEL_URL: z.string().optional(),
  // Also set automatically by Vercel, production deployments only - the
  // stable production domain, unlike VERCEL_URL which is per-deployment.
  // Preferred over VERCEL_URL for the appUrl check specifically when
  // VERCEL_ENV is "production", since VERCEL_URL there would otherwise be
  // this specific deployment's own unique alias, not the canonical domain
  // APP_URL should actually match.
  VERCEL_PROJECT_PRODUCTION_URL: z.string().optional(),
  APP_URL: z.string().url(),

  // Supabase Postgres: pooled connection for the app at runtime, direct
  // session connection for drizzle-kit migrations.
  DATABASE_URL: z.string().url(),
  DATABASE_URL_DIRECT: z.string().url(),

  // Clerk - two separate Clerk applications, never one. Staff/admin is the
  // only side that ever carries a session cookie on this domain, so it
  // owns the conventional env var names that clerkMiddleware()/auth()/
  // <ClerkProvider> read implicitly. The mobile app's users are verified
  // manually (see requireUser() in src/lib/auth.ts) via @clerk/backend's
  // authenticateRequest() against the CONSUMER_* keys below - this never
  // touches clerkMiddleware/auth() at all, so there's no session-cookie
  // handshake between the two instances on this domain. See
  // docs/ARCHITECTURE.md decision D2.
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: z.string(),
  CLERK_SECRET_KEY: z.string(),
  // Optional until the second (consumer) Clerk application exists and its
  // keys are added - requireUser() fails closed (503) until then, the same
  // pattern as CLERK_WEBHOOK_SIGNING_SECRET below.
  CONSUMER_CLERK_PUBLISHABLE_KEY: z.string().optional(),
  CONSUMER_CLERK_SECRET_KEY: z.string().optional(),
  // Optional until the Clerk webhook endpoint exists and has a signing
  // secret to put here - it needs the deployed route URL first. This is
  // the CONSUMER app's webhook (it syncs `users`, not `staff_members`).
  CLERK_WEBHOOK_SIGNING_SECRET: z.string().optional(),
  // The STAFF app's webhook: completes a staff invite (see
  // src/server/staff/service.ts inviteStaffMember()) into a staff_members
  // row on user.created, and deactivates one on user.deleted. Same
  // fail-closed-until-configured pattern as the consumer webhook above.
  STAFF_CLERK_WEBHOOK_SIGNING_SECRET: z.string().optional(),

  // Email (parental-consent flow, Phase 2a) - optional until a Resend
  // domain is verified and an API key exists; src/lib/email.ts fails closed
  // with a clear error if a send is attempted before these are set, same
  // pattern as the Clerk webhook secrets above. EMAIL_FROM must use a
  // Resend-verified sending domain, e.g. "Finlamma <consent@mail.finlamma.in>".
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),

  // HMAC key for scrubbing a deleted account's parent contact PII (see
  // scrubConsentDataForDeletedUser in src/server/onboarding/service.ts) -
  // lets us keep "was it this parent email?" verifiable in consent_records
  // after the raw email is anonymized, without storing the raw email.
  // Optional: if unset, deletion still proceeds (never blocks a user's
  // right to delete their account over an ops config gap) but skips
  // storing the HMAC and logs that gap server-side. Generate with
  // `openssl rand -hex 32` or `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
  // Not a Clerk/Resend/Supabase key - a value we invent ourselves, so there's
  // nothing to "get" from a dashboard, just generate and set it.
  CONSENT_PII_HMAC_KEY: z.string().optional(),

  // Storage (Supabase Storage via its S3-compatible API, see docs/ARCHITECTURE.md D4) - optional
  // until the bucket exists; src/lib/s3.ts fails closed with a clear error if used before these
  // are set, same lazy pattern as the Resend/Clerk-webhook vars above. The bucket is **private**
  // (Phase 2b decision, see docs/ARCHITECTURE.md) - lesson media, mentor art etc. are served only
  // via short-lived signed URLs minted by getSignedDownloadUrl(), never a public bucket URL.
  S3_ENDPOINT: z.string().url().optional(),
  S3_REGION: z.string().optional(),
  S3_BUCKET: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),

  // Redis (Upstash) - optional until a database exists; src/lib/redis.ts fails
  // OPEN (not closed) when unset, unlike S3/email above - see its own comment
  // for why: this is used for rate limiting a learning endpoint, and refusing
  // every learner's request because ops forgot a Redis var would be a worse
  // outage than the abuse vector it guards against. GET /api/v1/health's
  // `redis` field surfaces "unconfigured" so the gap is still visible.
  UPSTASH_REDIS_REST_URL: z.string().url().optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().optional(),

  // Jobs (Inngest) - INNGEST_SIGNING_KEY is required in production/preview
  // only: src/lib/inngest.ts sets the client's mode explicitly (`isDev:
  // !env.VERCEL_ENV`), so Cloud mode (signature verification ON) always
  // applies on a real Vercel deployment and always needs this key there, while
  // local dev automatically runs in Dev mode with no key needed at all -
  // GET /api/v1/health's `inngest` field surfaces "unconfigured" if a Vercel
  // deployment is missing it. INNGEST_EVENT_KEY is only needed to *send*
  // events from a deployed (non-dev) environment - local dev sends against
  // the Inngest Dev Server (`pnpm inngest:dev`) without one.
  INNGEST_SIGNING_KEY: z.string().optional(),
  INNGEST_EVENT_KEY: z.string().optional(),
  // No longer required for local dev to work (src/lib/inngest.ts's `isDev`
  // already auto-detects "not on Vercel") - kept only as an explicit,
  // harmless manual override for Dev mode. Never set this in a deployed
  // environment (Vercel preview or production): src/lib/inngest.ts doesn't
  // read it at all, so setting it there does nothing either way, but it's
  // documented as local-only to avoid ever implying otherwise.
  INNGEST_DEV: z.string().optional(),

  // Observability - optional until we set up accounts (see docs/ROADMAP.md).
  SENTRY_DSN: z.string().url().optional(),
  // Phase 9 (docs/ARCHITECTURE.md D69) - server-side only (posthog-node),
  // never NEXT_PUBLIC_*: every capture() call happens inside our own route
  // handlers/service layer, never in a browser bundle, so this key must
  // never be embedded client-side. src/lib/analytics.ts no-ops when unset.
  POSTHOG_API_KEY: z.string().optional(),
  POSTHOG_HOST: z.string().url().optional(),

  // Market data (Phase 4 Checkpoint 2, docs/ARCHITECTURE.md D38) - optional
  // until the founder confirms Twelve Data's NSE tier/cost
  // (scripts/check-twelvedata-nse-access.ts); src/server/market/providers/
  // twelvedata.ts fails closed with a clear error if a call is attempted
  // before this is set, same lazy pattern as S3/Resend above. Never called
  // directly outside that one adapter file - see MarketDataProvider
  // (src/server/market/types.ts).
  TWELVEDATA_API_KEY: z.string().optional(),
  // Explicit override for which market-data provider src/server/market/
  // provider.ts's getMarketDataProvider() returns. Left unset in normal
  // operation - the factory already auto-picks "mock" when
  // TWELVEDATA_API_KEY is absent and "twelvedata" when it's present, so
  // local dev/tests work with zero configuration. Set this only to force a
  // specific choice regardless of the key's presence (e.g. "mock" to keep
  // testing deterministically even with a real key configured, or
  // "twelvedata" to fail loudly on a missing key instead of silently
  // falling back to mock data). "dev-live" (market-data-dev, owner-approved)
  // selects YahooProvider (src/server/market/providers/yahoo.ts) - real NSE
  // quotes with no vendor key, for internal testing (founder + a few
  // testers) ONLY. Never auto-selected - must be set explicitly, and never
  // in a real beta/launch environment. Remove this value (and
  // providers/yahoo.ts) before beta/launch, per the go-live checklist.
  MARKET_DATA_PROVIDER: z.enum(["mock", "twelvedata", "dev-live"]).optional(),
  // arena-contests Phase 3 (owner-approved) - our own future market service
  // (built later alongside the relay, see docs/MARKET_SERVICE_CONTRACT.md),
  // checked FIRST in contest settlement's closing-price chain, ahead of the
  // Twelve Data daily-candle fallback below. Both OPTIONAL and unset today -
  // src/server/market/market-service-client.ts returns null immediately
  // when MARKET_SERVICE_URL is absent, so settlement falls through to the
  // existing Twelve Data path with zero behavior change until the owner
  // deploys the service and sets this themselves. NEVER set in Vercel until
  // then (owner's explicit instruction) - backend-only, never read by the
  // mobile app.
  MARKET_SERVICE_URL: z.string().url().optional(),
  MARKET_SERVICE_SECRET: z.string().optional(),
  // Phase 4 Checkpoint 4 (docs/ARCHITECTURE.md D40) - authenticates the
  // market relay's calls to GET /api/v1/relay/config via an X-Relay-Secret
  // header, compared in constant time (src/lib/relay-auth.ts). A value the
  // founder generates themselves (openssl rand -hex 32), not from any
  // vendor dashboard - same pattern as CONSENT_PII_HMAC_KEY. Optional here
  // so the app still boots without it; the endpoint itself fails closed
  // (503) until it's set, same lazy pattern as every other secret above.
  RELAY_SHARED_SECRET: z.string().optional(),

  // Phase 5 (docs/ARCHITECTURE.md D50) - AI news simplification and Pulse
  // Check question drafting (CLAUDE.md rule 11: every AI output is a draft
  // until a staff member publishes it). Optional, same lazy-fail pattern as
  // TWELVEDATA_API_KEY/RESEND_API_KEY above - the drafting job fails
  // closed with a clear error if it runs before this is set, rather than
  // the app failing to boot. Model IDs (not a hardcoded model string) so a
  // model swap is a config change, never a code change - ANTHROPIC_MODEL_FAST
  // (Haiku-tier) does the bulk per-story drafting work; ANTHROPIC_MODEL_SMART
  // is reserved for any future higher-judgment AI call this domain adds.
  ANTHROPIC_API_KEY: z.string().optional(),
  ANTHROPIC_MODEL_FAST: z.string().optional(),
  ANTHROPIC_MODEL_SMART: z.string().optional(),

  // free-llm-groq: Groq's free tier (OpenAI-compatible REST, no SDK needed -
  // src/server/llm/groq-client.ts uses the built-in fetch) as a no-cost
  // alternative to Anthropic for both news drafting and Doubt Zone.
  // LLM_PROVIDER picks which one src/server/llm/provider.ts actually calls;
  // left unset, it defaults to "groq" if GROQ_API_KEY is present, else
  // "anthropic" - see getLlmProviderKind(). GROQ_MODEL_SAFETY is its own
  // optional var (defaults to GROQ_MODEL_CHAT if unset) specifically so the
  // Doubt Zone safety classifier never shares a model - and so a daily
  // token-budget - with news drafting (news runs once at 05:00 IST and
  // could otherwise exhaust that model's free-tier TPD before Doubt Zone's
  // fail-closed classifier gets a chance to run for the rest of the day).
  LLM_PROVIDER: z.enum(["groq", "anthropic"]).optional(),
  GROQ_API_KEY: z.string().optional(),
  GROQ_MODEL_NEWS: z.string().optional(),
  GROQ_MODEL_CHAT: z.string().optional(),
  GROQ_MODEL_SAFETY: z.string().optional(),

  // Phase 1 (news-real-source), D50 resolved: NewsData.io is the licensed
  // news vendor (free plan - 200 credits/day, see
  // src/server/news/providers/newsdata.ts's credit accounting). Optional,
  // same lazy-fail pattern as TWELVEDATA_API_KEY above -
  // getNewsProviderKind() (src/server/news/providers/index.ts) auto-picks
  // "mock" when this is unset, so local dev/tests work with zero setup;
  // NewsDataProvider.fetchLatest() fails closed with a clear error if
  // called before this is set.
  NEWSDATA_API_KEY: z.string().optional(),

  // Phase 7 - push notifications (Expo). Optional, same lazy pattern as
  // TWELVEDATA_API_KEY above: src/server/notifications/provider.ts's
  // getPushProviderKind() auto-picks "mock" (logs instead of sending) when
  // this is absent and "expo" when it's present, so local dev/tests and any
  // environment without an Expo account yet work with zero configuration -
  // the mobile app doesn't exist yet as of Phase 7, so there's nothing to
  // push to regardless. Not required for basic Expo push API calls (Expo
  // only requires it for higher rate limits / enhanced security), but this
  // codebase always sets it when a provider is "configured" rather than
  // relying on Expo's unauthenticated path.
  EXPO_ACCESS_TOKEN: z.string().optional(),
  // Explicit override for which push provider src/server/notifications/
  // provider.ts's getPushProvider() returns - same role as
  // MARKET_DATA_PROVIDER above. Left unset in normal operation.
  PUSH_PROVIDER: z.enum(["mock", "expo"]).optional(),

  // Phase 8 (docs/ARCHITECTURE.md D10) - RevenueCat supports two different,
  // independently-configured webhook auth mechanisms on the same endpoint
  // (see src/lib/revenuecat-webhook.ts's comment for the doc citations):
  // HMAC signing (an explicit opt-in "for stronger verification" toggle) or
  // a plain shared Authorization header value (what RevenueCat's own basic
  // webhook setup page walks through by default). Which one a real
  // deployment ends up using is a dashboard choice made when registering
  // the webhook, not something this codebase can assume - set whichever ONE
  // of these matches what you actually enabled; the verifier checks
  // whichever header the request carries against whichever secret is
  // configured, so either one working is sufficient. Same lazy-fail-until-
  // configured pattern as the other webhook secrets above: the route fails
  // closed (503) if a delivery arrives before either is set.
  REVENUECAT_WEBHOOK_SECRET: z.string().optional(),
  REVENUECAT_WEBHOOK_AUTH_HEADER: z.string().optional(),
  // Checkpoint 4's reconciliation job (src/server/monetisation/provider.ts)
  // - a v1 Secret API key (https://www.revenuecat.com/docs/api-v1), used to
  // re-fetch a subscriber's canonical entitlement state directly, so a
  // missed/delayed webhook self-heals. Optional, same lazy-mock-until-
  // configured pattern as TWELVEDATA_API_KEY/EXPO_ACCESS_TOKEN above - the
  // job runs against MockRevenueCatProvider (reports no entitlements,
  // harmless) until this is set.
  REVENUECAT_SECRET_API_KEY: z.string().optional(),
});

function loadEnv() {
  // .env.example ships empty placeholders for vars we haven't set up yet
  // (e.g. SENTRY_DSN=). Treat "present but empty" the same as "unset" so
  // optional fields don't fail validation just because the placeholder exists.
  const withoutEmptyStrings = Object.fromEntries(
    Object.entries(process.env).map(([key, value]) => [
      key,
      value === "" ? undefined : value,
    ]),
  );
  const parsed = envSchema.safeParse(withoutEmptyStrings);
  if (!parsed.success) {
    console.error(
      "Invalid environment variables:",
      z.flattenError(parsed.error).fieldErrors,
    );
    throw new Error(
      "Invalid environment variables. Check .env.local against .env.example.",
    );
  }
  return parsed.data;
}

export const env = loadEnv();
