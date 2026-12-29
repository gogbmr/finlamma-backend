import { requireUser } from "@/lib/auth";
import { ok, withErrors } from "@/lib/http";
import { ErrorResponseSchema, registry } from "@/lib/openapi";
import { getHomePopupForUser } from "@/server/home-popups/service";
import { HomePopupResponseSchema } from "@/server/home-popups/schemas";
import { requireFullAccess } from "@/server/onboarding/service";

registry.registerPath({
  method: "get",
  path: "/api/v1/me/home-popup",
  summary: "Get the next home popup to show, if any",
  description:
    "One popup (a milestone celebration, several combined into one, or the day's top news story) " +
    "or null - fast, and never marks anything as shown itself (only POST /me/home-popup/event does " +
    "that). Respects the learner's own popups-on/off setting and the admin-configured delivery " +
    "limits (max per day, minutes between two, pending expiry, and a close-streak throttle).",
  tags: ["Home"],
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: "The next popup to show, or null if none right now",
      content: { "application/json": { schema: HomePopupResponseSchema } },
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
  return ok(await getHomePopupForUser(user));
});
