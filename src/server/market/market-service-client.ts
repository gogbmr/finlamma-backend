// arena-contests Phase 3 (owner-approved) - the first leg of contest
// settlement's closing-price chain: our own future market service at
// https://market.finlamma.com, built later alongside the relay (contract:
// docs/MARKET_SERVICE_CONTRACT.md's GET /v1/close). Deliberately isolated in
// its own file, same reasoning as src/server/market/providers/* (D38) - the
// only place that knows this service's URL shape, header name and response
// schema, so the service going live later is a contained change here, not a
// rewrite of settlement itself.
//
// MARKET_SERVICE_URL is OPTIONAL and unset today - getMarketServiceClosingPrice
// returns null immediately when it's absent, which src/server/competitions/
// service.ts's settleOneContest treats identically to "the service tried and
// failed": fall through to the existing Twelve Data daily-candle path. This
// function NEVER throws - a timeout, network error, non-200, or a response
// that fails schema validation are all just null, so a half-built or flaky
// service can never block settlement; the Twelve Data fallback (and, beyond
// that, the existing no-settle-plus-log path) is always there.
import { z } from "zod";
import { env } from "@/lib/env";

const MARKET_SERVICE_TIMEOUT_MS = 3000;

// Matches docs/MARKET_SERVICE_CONTRACT.md's GET /v1/close response shape
// exactly - closePaise is OUR unit (paise), not the service's own internal
// representation, same "every shape in src/server/market is our own, never
// a vendor's raw response" convention src/server/market/types.ts documents
// for the Twelve Data adapter.
const marketServiceCloseResponseSchema = z.object({
  symbol: z.string(),
  exchange: z.string(),
  requestedDate: z.string(),
  tradingDate: z.string(),
  closePaise: z.number().int().positive(),
  source: z.string(),
});

export type MarketServiceClose = { closePaise: number; tradingDate: string };

export async function getMarketServiceClosingPrice(
  symbol: string,
  exchange: string,
  tradingDayIstDate: string,
): Promise<MarketServiceClose | null> {
  if (!env.MARKET_SERVICE_URL) return null;

  const url = new URL("/v1/close", env.MARKET_SERVICE_URL);
  url.searchParams.set("symbol", symbol);
  url.searchParams.set("exchange", exchange);
  url.searchParams.set("date", tradingDayIstDate);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), MARKET_SERVICE_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: env.MARKET_SERVICE_SECRET ? { "X-Market-Service-Secret": env.MARKET_SERVICE_SECRET } : undefined,
    });
    if (!res.ok) return null;
    const parsed = marketServiceCloseResponseSchema.safeParse(await res.json());
    if (!parsed.success) return null;
    return { closePaise: parsed.data.closePaise, tradingDate: parsed.data.tradingDate };
  } catch {
    // AbortError (our own 3s timeout), network error, or a non-JSON body -
    // never thrown onward. The caller always falls through to Twelve Data.
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
