import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { okWithDisclaimer, requestMeta, withErrors } from "@/lib/http";
import { ErrorResponseSchema, registry } from "@/lib/openapi";
import { requireFullAccess } from "@/server/onboarding/service";
import { RemoveWatchlistItemResponseSchema } from "@/server/watchlist/schemas";
import { removeFromWatchlist } from "@/server/watchlist/service";

registry.registerPath({
  method: "delete",
  path: "/api/v1/trade/watchlist/{symbol}",
  summary: "Remove an instrument from my watchlist (watchlist-update)",
  description:
    "Idempotent - removing a symbol that isn't currently in the watchlist (or was never a real " +
    "instrument at all) still returns 200 with the unchanged current list, never a 404. Removing " +
    "every item leaves the list genuinely empty - it is never re-seeded.",
  tags: ["Trade"],
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ symbol: z.string().openapi({ example: "RELIANCE" }) }) },
  responses: {
    200: {
      description: "The updated watchlist",
      content: { "application/json": { schema: RemoveWatchlistItemResponseSchema } },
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

export const DELETE = withErrors(
  async (req: Request, { params }: { params: Promise<{ symbol: string }> }) => {
    const user = await requireUser(req);
    await requireFullAccess(user);
    const { symbol } = await params;
    const result = await removeFromWatchlist(user.id, symbol.toUpperCase(), requestMeta(req.headers));
    return okWithDisclaimer({ items: result.items }, result.disclaimer, result.disclaimerLocalized);
  },
);
