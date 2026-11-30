import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { logInternalError } from "@/lib/http";
import { MockNewsProvider } from "./mock";
import { NewsDataProvider } from "./newsdata";
import type { NewsProvider } from "./types";

export type NewsProviderKind = "newsdata" | "mock";

// D50 (docs/ARCHITECTURE.md) is resolved as of Phase 1 (news-real-source):
// NewsData.io is the licensed vendor. Same resolution order as
// src/server/market/provider.ts's getMarketDataProviderKind() - auto-picks
// "newsdata" when NEWSDATA_API_KEY is set, "mock" when it isn't, so a fresh
// clone with no key configured still works locally/in tests with zero
// setup. A pure resolver - doesn't itself refuse anything, see
// getNewsProvider()'s production guard below for that.
export function getNewsProviderKind(): NewsProviderKind {
  return env.NEWSDATA_API_KEY ? "newsdata" : "mock";
}

// Every caller goes through this, never `new NewsDataProvider()`/
// `new MockNewsProvider()` directly - swapping or adding another vendor
// later is a one-file change here.
//
// Safety item (chat history, 2026-11-30): auto-publish makes a silent mock
// fallback in production a real content risk, not just a dev convenience -
// a production deploy missing NEWSDATA_API_KEY must never quietly start
// auto-publishing MockNewsProvider's 6 fixture headlines as if they were
// today's real news. Gated on VERCEL_ENV specifically (not NODE_ENV, which
// `next build` always sets to "production" even for preview deployments -
// see src/lib/env.ts's own comment on this distinction) - a preview
// deployment without the key still falls back to mock, same as local
// dev/tests; only the real production deployment fails closed.
export function getNewsProvider(): NewsProvider {
  const kind = getNewsProviderKind();
  if (kind === "mock" && env.VERCEL_ENV === "production") {
    logInternalError(
      "news.provider_misconfigured_in_production",
      new Error("NEWSDATA_API_KEY is not configured in production - refusing to fall back to MockNewsProvider"),
    );
    throw new AppError("SERVICE_UNAVAILABLE", "News provider is not configured for production");
  }
  if (kind === "newsdata") return new NewsDataProvider();
  if (kind === "mock") return new MockNewsProvider();
  throw new AppError("SERVICE_UNAVAILABLE", `No news provider implemented for "${kind}"`);
}
