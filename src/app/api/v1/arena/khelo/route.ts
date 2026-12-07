import { requireUser } from "@/lib/auth";
import { ok, withErrors } from "@/lib/http";
import { ErrorResponseSchema, registry } from "@/lib/openapi";
import { requireFullAccess } from "@/server/onboarding/service";
import { getKheloSuggestions } from "@/server/arena/service";
import { ArenaKheloResponseSchema } from "@/server/arena/schemas";

registry.registerPath({
  method: "get",
  path: "/api/v1/arena/khelo",
  summary: "Get \"what should I do next\" suggestions (arena-update Phase 1 item 7)",
  description:
    "Server-composed next-best-action suggestions for the Khelo sheet: the next not-yet-" +
    "completed lesson in the caller's current world (with its real XP preview, via the same " +
    "reward_rules path GET /worlds/{id}/lessons already uses - null once every published lesson " +
    "in that world is complete), and today's Pulse Check state (startable/completed/not_ready) " +
    "plus how much VM is still available today under the daily cap. Pulse Check pays VM only, " +
    "never XP (docs/ARCHITECTURE.md D51) - unchanged by this redesign.",
  tags: ["Arena"],
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: "The caller's Khelo suggestions",
      content: { "application/json": { schema: ArenaKheloResponseSchema } },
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
  return ok(await getKheloSuggestions(user));
});
