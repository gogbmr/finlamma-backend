import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { ok, withErrors } from "@/lib/http";
import { ErrorResponseSchema, registry } from "@/lib/openapi";
import { requireFullAccess } from "@/server/onboarding/service";
import { getMyContestStatus } from "@/server/competitions/service";
import { MyContestStatusResponseSchema } from "@/server/competitions/schemas";

const ContestParamsSchema = z.object({ id: z.uuid().describe("The contest's id") });

registry.registerPath({
  method: "get",
  path: "/api/v1/arena/competitions/{id}/me",
  summary: "Get my status in one Trade-tab contest (arena-contests)",
  description:
    "`joined: false` if the caller hasn't joined this contest. Otherwise, `qualifies` is false " +
    "until the caller's own qualifying trades AND invested VM both clear this contest's minimums " +
    "- `tradesCount` is still reported even before qualifying, so the app can show e.g. " +
    "\"3 of 5 trades needed\" instead of a bare zero. 404s for any id that isn't a published " +
    "trade_tab contest.",
  tags: ["Arena"],
  security: [{ bearerAuth: [] }],
  request: { params: ContestParamsSchema },
  responses: {
    200: {
      description: "The caller's status in this contest",
      content: { "application/json": { schema: MyContestStatusResponseSchema } },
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

  const status = await getMyContestStatus(parsed.data.id, user);
  if (!status) throw new AppError("NOT_FOUND", "No such contest");
  return ok(status);
});
