import { getStaffMember } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { ok, withErrors } from "@/lib/http";
import { YahooProvider } from "@/server/market/providers/yahoo";

// TEMPORARY - market-data-dev Step D. Answers one question: does Yahoo
// Finance's chart endpoint actually respond from Vercel's own cloud IPs
// (unlike NSE, which is known to block/rate-limit datacenter ranges - the
// whole reason this needs a real deployed check, not just a laptop run).
// Deliberately OUTSIDE src/app/api/v1 and NOT registered in the OpenAPI
// registry (CLAUDE.md rule 1 is for real, shipped endpoints; this is never
// part of the app's contract) - this route is deleted before the PR
// merges, confirmed in the PR's own summary. Staff-only, same getStaffMember
// gate as GET /api/v1/health/details, so it's never reachable by anyone else
// even on a public Preview URL.
export const GET = withErrors(async () => {
  const staff = await getStaffMember();
  if (!staff) {
    throw new AppError("FORBIDDEN", "No active staff account for this session");
  }

  const symbols = [
    { symbol: "ASIANPAINT", exchange: "NSE" },
    { symbol: "BHARTIARTL", exchange: "NSE" },
    { symbol: "HDFCBANK", exchange: "NSE" },
  ];
  const provider = new YahooProvider();

  // Concurrent HTTP calls to Yahoo, zero DB queries - see
  // src/inngest/functions/dev-live-price-sweep.ts's identical comment.
  // promise-all-db-concurrency-ok: see comment above - no DB calls in this map
  const results = await Promise.all(
    symbols.map(async ({ symbol, exchange }) => {
      const start = Date.now();
      try {
        const quote = await provider.getQuote(symbol, exchange);
        return { symbol, ok: true, pricePaise: quote?.pricePaise ?? null, asOf: quote?.asOf ?? null, ms: Date.now() - start };
      } catch (err) {
        return { symbol, ok: false, error: err instanceof Error ? err.message : String(err), ms: Date.now() - start };
      }
    }),
  );

  return ok({ results, deployment: process.env.VERCEL_ENV ?? "unknown", region: process.env.VERCEL_REGION ?? "unknown" });
});
