import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { ok, requestMeta, withErrors } from "@/lib/http";
import { ErrorResponseSchema, registry } from "@/lib/openapi";
import { requireFullAccess } from "@/server/onboarding/service";
import { joinContest } from "@/server/competitions/service";
import { JoinContestResponseSchema } from "@/server/competitions/schemas";

const ContestParamsSchema = z.object({ id: z.uuid().describe("The contest's id") });

registry.registerPath({
  method: "post",
  path: "/api/v1/arena/competitions/{id}/join",
  summary: "Join a Trade-tab contest (arena-contests)",
  description:
    "Free to join - no cash or V Money moves, just a joinedAt stamp. Only orders placed at or " +
    "after joinedAt, and filled within the contest's own window, ever count toward this entry's " +
    "ranking (an existing position opened before joining never qualifies). Calling this again " +
    "after already joining just returns the existing entry, not an error - " +
    "competition_entries' own unique index is the real idempotency guarantee. Only accepts joins " +
    "within the contest's configured entry window (entryWindowPct, see the detail endpoint).",
  tags: ["Arena"],
  security: [{ bearerAuth: [] }],
  request: { params: ContestParamsSchema },
  responses: {
    200: {
      description: "The caller's contest entry (new or existing)",
      content: { "application/json": { schema: JoinContestResponseSchema } },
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
          example: { error: { code: "NOT_FOUND", message: "No such contest right now" } },
        },
      },
    },
    409: {
      description: "The entry window for this contest has closed",
      content: {
        "application/json": {
          schema: ErrorResponseSchema,
          example: { error: { code: "COMPETITION_ENTRY_CLOSED", message: "Entry for this contest has closed" } },
        },
      },
    },
  },
});

export const POST = withErrors(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const user = await requireUser(req);
  await requireFullAccess(user);

  const parsed = ContestParamsSchema.safeParse(await params);
  if (!parsed.success) throw new AppError("VALIDATION_FAILED", "Invalid contest id");

  const entry = await joinContest(user, parsed.data.id, requestMeta(req.headers));
  return ok({
    id: entry.id,
    competitionId: entry.competitionId,
    joinedAt: (entry.joinedAt ?? entry.enteredAt).toISOString(),
  });
});
