import { okList, parseLimit, withErrors } from "@/lib/http";
import { requireUser } from "@/lib/auth";
import { ErrorResponseSchema, registry } from "@/lib/openapi";
import { requireFullAccess } from "@/server/onboarding/service";
import { getMyJoinedContests } from "@/server/competitions/service";
import { MY_CONTESTS_MAX_LIMIT, MyContestsQuerySchema, MyContestsResponseSchema } from "@/server/competitions/schemas";

registry.registerPath({
  method: "get",
  path: "/api/v1/me/arena/contests",
  summary: "List my joined Trade-tab contests (profile-contests)",
  description:
    "Every 'trade_tab' contest the caller has joined, newest-joined first, cursor-paginated " +
    `(max ${MY_CONTESTS_MAX_LIMIT}). Legacy 'sandbox' competitions are never included. ` +
    "`myRank`/`qualified`/`myMetricValue` come from the exact same live-cached (active) or " +
    "permanent-snapshot (ended) ranking GET /arena/competitions/{id}/me already uses - no " +
    "separate ranking is computed here. `myPrize` is null until the contest is settled, and " +
    "null even then if no prize band was reached.",
  tags: ["Arena"],
  security: [{ bearerAuth: [] }],
  request: { query: MyContestsQuerySchema },
  responses: {
    200: {
      description: "A page of the caller's joined contests",
      content: { "application/json": { schema: MyContestsResponseSchema } },
    },
    400: {
      description: "Invalid limit or cursor",
      content: {
        "application/json": {
          schema: ErrorResponseSchema,
          example: { error: { code: "VALIDATION_FAILED", message: "Invalid cursor" } },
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
  const limit = Math.min(parseLimit(searchParams.get("limit")), MY_CONTESTS_MAX_LIMIT);

  const { data, nextCursor } = await getMyJoinedContests(user, { limit, cursor: searchParams.get("cursor") });
  return okList(data, nextCursor);
});
