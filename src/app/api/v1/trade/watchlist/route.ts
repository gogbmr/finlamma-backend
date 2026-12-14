import { requireUser } from "@/lib/auth";
import { okWithDisclaimer, requestMeta, withErrors } from "@/lib/http";
import { ErrorResponseSchema, registry } from "@/lib/openapi";
import { requireFullAccess } from "@/server/onboarding/service";
import {
  AddWatchlistItemResponseSchema,
  AddWatchlistItemSchema,
  MAX_WATCHLIST_ITEMS,
  WatchlistListResponseSchema,
} from "@/server/watchlist/schemas";
import { addToWatchlist, getMyWatchlist } from "@/server/watchlist/service";

registry.registerPath({
  method: "get",
  path: "/api/v1/trade/watchlist",
  summary: "My own watchlist, with live quotes (watchlist-update)",
  description:
    "The caller's own saved instrument list, oldest-added first, in the same per-item shape as " +
    "GET /trade/instruments (symbol/exchange/name/sector/tags/lotSize/halted/quote/sparkline). " +
    "On a user's very first call ONLY, if they have never been seeded before, 10 default blue " +
    "chips are inserted automatically - removing every item afterwards leaves the list " +
    "genuinely empty on every later call, it is never re-seeded. Same auth tier as other /trade " +
    "reads - visible regardless of trading-unlock progress, same as Explore mode.",
  tags: ["Trade"],
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: "The caller's watchlist",
      content: { "application/json": { schema: WatchlistListResponseSchema } },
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
          example: { error: { code: "FORBIDDEN", message: "Complete onboarding before using this feature" } },
        },
      },
    },
  },
});

registry.registerPath({
  method: "post",
  path: "/api/v1/trade/watchlist",
  summary: "Add an instrument to my watchlist (watchlist-update)",
  description:
    `Idempotent - adding a symbol already in the watchlist returns the current list with ` +
    `\`alreadyPresent: true\`, never a duplicate and never an error. Capped at ${MAX_WATCHLIST_ITEMS} ` +
    `items/user (WATCHLIST_LIMIT_REACHED) - checked only for a genuinely new addition, never for ` +
    `an already-present symbol. Only active instruments can be added.`,
  tags: ["Trade"],
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      content: { "application/json": { schema: AddWatchlistItemSchema, example: { symbol: "TCS" } } },
    },
  },
  responses: {
    200: {
      description: "The updated watchlist",
      content: { "application/json": { schema: AddWatchlistItemResponseSchema } },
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
          example: { error: { code: "FORBIDDEN", message: "Complete onboarding before using this feature" } },
        },
      },
    },
    404: {
      description: "No active instrument with this symbol",
      content: {
        "application/json": {
          schema: ErrorResponseSchema,
          example: { error: { code: "NOT_FOUND", message: "No instrument with this symbol" } },
        },
      },
    },
    409: {
      description: "The watchlist is already at its cap",
      content: {
        "application/json": {
          schema: ErrorResponseSchema,
          example: {
            error: { code: "WATCHLIST_LIMIT_REACHED", message: `You can only watch up to ${MAX_WATCHLIST_ITEMS} instruments - remove one first` },
          },
        },
      },
    },
    429: {
      description: "Too many watchlist changes, or the rate limiter couldn't be reached",
      content: {
        "application/json": {
          schema: ErrorResponseSchema,
          example: { error: { code: "RATE_LIMITED", message: "Too many watchlist changes - slow down and try again shortly" } },
        },
      },
    },
  },
});

export const GET = withErrors(async (req: Request) => {
  const user = await requireUser(req);
  await requireFullAccess(user);
  const result = await getMyWatchlist(user.id);
  return okWithDisclaimer(result.data, result.disclaimer, result.disclaimerLocalized);
});

export const POST = withErrors(async (req: Request) => {
  const user = await requireUser(req);
  await requireFullAccess(user);
  const body = await req.json();
  const input = AddWatchlistItemSchema.parse(body);
  const result = await addToWatchlist(user.id, input.symbol.toUpperCase(), requestMeta(req.headers));
  return okWithDisclaimer({ items: result.items, alreadyPresent: result.alreadyPresent }, result.disclaimer, result.disclaimerLocalized);
});
