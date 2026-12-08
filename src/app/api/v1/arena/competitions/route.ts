import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { ok, withErrors } from "@/lib/http";
import { ErrorResponseSchema, registry } from "@/lib/openapi";
import { requireFullAccess } from "@/server/onboarding/service";
import { getContestsList } from "@/server/competitions/service";
import { ContestListResponseSchema, ContestStatusSchema } from "@/server/competitions/schemas";

registry.registerPath({
  method: "get",
  path: "/api/v1/arena/competitions",
  summary: "List Trade-tab contests (arena-contests)",
  description:
    "Admin-run contests ranked on the learner's own real Trade-tab orders (CLAUDE.md rule 3's " +
    "canonical orders/holdings), not an isolated sandbox balance - the separate, legacy " +
    "'sandbox' model behind GET /arena/competitions/current* never appears here. Viewable by " +
    "anyone, joined or not. Pass `status` to filter to just active/upcoming/ended contests, or " +
    "omit it to get every published one. Each item includes the caller's own rank/criterionValue " +
    "only once they've actually joined - see POST .../join.",
  tags: ["Arena"],
  security: [{ bearerAuth: [] }],
  request: {
    query: z.object({
      status: ContestStatusSchema.optional().describe("Filter to contests currently in this state. Omit for all."),
    }),
  },
  responses: {
    200: {
      description: "Every published trade_tab contest matching the filter",
      content: { "application/json": { schema: ContestListResponseSchema } },
    },
    400: {
      description: "Invalid status query parameter",
      content: {
        "application/json": {
          schema: ErrorResponseSchema,
          example: { error: { code: "VALIDATION_FAILED", message: "status must be one of active, upcoming, ended" } },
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

  const statusParam = new URL(req.url).searchParams.get("status");
  const parsed = statusParam === null ? { success: true as const, data: null } : ContestStatusSchema.safeParse(statusParam);
  if (!parsed.success) {
    throw new AppError("VALIDATION_FAILED", "status must be one of active, upcoming, ended");
  }

  return ok(await getContestsList(user, parsed.data));
});
