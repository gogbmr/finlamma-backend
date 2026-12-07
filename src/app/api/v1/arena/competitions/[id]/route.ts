import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { ok, withErrors } from "@/lib/http";
import { ErrorResponseSchema, registry } from "@/lib/openapi";
import { requireFullAccess } from "@/server/onboarding/service";
import { getContestDetail } from "@/server/competitions/service";
import { ContestDetailResponseSchema } from "@/server/competitions/schemas";

const ContestParamsSchema = z.object({ id: z.uuid().describe("The contest's id") });

registry.registerPath({
  method: "get",
  path: "/api/v1/arena/competitions/{id}",
  summary: "Get one Trade-tab contest's detail (arena-contests)",
  description:
    "Everything the list endpoint has, plus prizes, rules, the entry-window deadline and " +
    "qualification settings (minQualifyingTrades/minInvestedVm - an entry needs both before it's " +
    "ranked). settlementClosingPricePaise is set only once this contest has been settled. 404s " +
    "for any id that isn't a published trade_tab contest.",
  tags: ["Arena"],
  security: [{ bearerAuth: [] }],
  request: { params: ContestParamsSchema },
  responses: {
    200: {
      description: "The contest's detail",
      content: { "application/json": { schema: ContestDetailResponseSchema } },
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

  const detail = await getContestDetail(parsed.data.id, user);
  if (!detail) throw new AppError("NOT_FOUND", "No such contest");
  return ok(detail);
});
