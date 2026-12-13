import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { ok, withErrors } from "@/lib/http";
import { ErrorResponseSchema, registry } from "@/lib/openapi";
import { requireFullAccess } from "@/server/onboarding/service";
import { getContestLeaderboard } from "@/server/competitions/service";
import { ContestLeaderboardResponseSchema } from "@/server/competitions/schemas";

const ContestParamsSchema = z.object({ id: z.uuid().describe("The contest's id") });

registry.registerPath({
  method: "get",
  path: "/api/v1/arena/competitions/{id}/leaderboard",
  summary: "Get one Trade-tab contest's ranked board (arena-contests)",
  description:
    "Every qualifying entrant ranked by this contest's own criterion - owner decision: at most " +
    "the top 10 rows, plus the caller's own row if they'd otherwise fall outside that window " +
    "(same shape as GET /arena/leaderboard). Ranking, settlement, prizes and poolSize all still " +
    "consider every qualifying entrant - only this response's rows are trimmed; use GET " +
    "/arena/competitions/{id}/me for the caller's own rank/criterion value when they're not in " +
    "this array. The handle only (D73). While the contest is active (or ended but not yet " +
    "settled), the ranking is computed live from each entrant's own qualifying orders and " +
    "cached for ~60s (the cache itself still holds every entrant); once settled, it reads a " +
    "permanent snapshot instead (also never trimmed), so a settled contest's board never " +
    "changes again. 404s for any id that isn't a published trade_tab contest.",
  tags: ["Arena"],
  security: [{ bearerAuth: [] }],
  request: { params: ContestParamsSchema },
  responses: {
    200: {
      description: "The contest's leaderboard",
      content: { "application/json": { schema: ContestLeaderboardResponseSchema } },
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
    404: {
      description: "No published trade_tab contest with this id",
      content: {
        "application/json": {
          schema: ErrorResponseSchema,
          example: { error: { code: "NOT_FOUND", message: "No such contest" } },
        },
      },
    },
  },
});

export const GET = withErrors(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const user = await requireUser(req);
  await requireFullAccess(user);

  const parsed = ContestParamsSchema.safeParse(await params);
  if (!parsed.success) throw new AppError("VALIDATION_FAILED", "Invalid contest id");

  const board = await getContestLeaderboard(parsed.data.id, user);
  if (!board) throw new AppError("NOT_FOUND", "No such contest");
  return ok(board);
});
