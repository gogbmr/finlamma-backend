import { requireUser } from "@/lib/auth";
import { okListWithDisclaimer, parseLimit, withErrors } from "@/lib/http";
import { ErrorResponseSchema, registry } from "@/lib/openapi";
import {
  InstrumentSearchQuerySchema,
  InstrumentSearchResponseSchema,
  MAX_INSTRUMENT_SEARCH_LIMIT,
} from "@/server/market/schemas";
import { searchPublicInstruments } from "@/server/market/service";
import { requireFullAccess } from "@/server/onboarding/service";

registry.registerPath({
  method: "get",
  path: "/api/v1/trade/instruments/search",
  summary: "Search the full NSE equity catalog by symbol or name (stock-catalog)",
  description:
    "Unlike GET /trade/instruments (which only ever returns the curated/featured list), this " +
    "searches every active instrument - including the ~2000+ auto-imported NSE stocks - by " +
    "symbol or company name, case-insensitive. Results are ranked with a symbol-prefix match " +
    "(e.g. 'RELI' -> RELIANCE) ahead of a mid-string or name-only match, then alphabetically. " +
    "Quote-enriched (and sparkline-enriched) only for this page's own rows, never the whole " +
    "matching set, so this endpoint's cost never scales with catalog size the way returning " +
    "every match with a live quote would. `about`/`tip`/`sector`/`logoUrl` are null for most " +
    "auto-imported stocks (no staff-written copy or sector classification exists yet) - the app " +
    "should fall back to initials for a null `logoUrl` and simply omit an empty About/Tip section.",
  tags: ["Trade"],
  security: [{ bearerAuth: [] }],
  request: { query: InstrumentSearchQuerySchema },
  responses: {
    200: {
      description: "A page of matching instruments with their live quotes",
      content: { "application/json": { schema: InstrumentSearchResponseSchema } },
    },
    400: {
      description: "q shorter than 2 characters, or an invalid cursor/limit",
      content: {
        "application/json": {
          schema: ErrorResponseSchema,
          example: { error: { code: "VALIDATION_FAILED", message: "Request validation failed" } },
        },
      },
    },
    401: {
      description: "Not signed in",
      content: {
        "application/json": {
          schema: ErrorResponseSchema,
          example: { error: { code: "UNAUTHENTICATED", message: "Sign-in required" } },
        },
      },
    },
    403: {
      description: "Onboarding, parental consent or legal acceptance is incomplete",
      content: {
        "application/json": {
          schema: ErrorResponseSchema,
          example: {
            error: { code: "FORBIDDEN", message: "Complete onboarding before using this feature" },
          },
        },
      },
    },
  },
});

export const GET = withErrors(async (req: Request) => {
  const user = await requireUser(req);
  await requireFullAccess(user);

  const { searchParams } = new URL(req.url);
  const { q } = InstrumentSearchQuerySchema.pick({ q: true }).parse({ q: searchParams.get("q") });
  const limit = Math.min(parseLimit(searchParams.get("limit")), MAX_INSTRUMENT_SEARCH_LIMIT);

  const result = await searchPublicInstruments(q, { limit, cursor: searchParams.get("cursor") });
  return okListWithDisclaimer(result.data, result.nextCursor, result.disclaimer, result.disclaimerLocalized);
});
