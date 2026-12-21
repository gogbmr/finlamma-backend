import { requireUser } from "@/lib/auth";
import { ok, withErrors } from "@/lib/http";
import { ErrorResponseSchema, registry } from "@/lib/openapi";
import { AvatarListResponseSchema } from "@/server/avatars/schemas";
import { getActiveAvatarsForApp } from "@/server/avatars/service";
import { requireFullAccess } from "@/server/onboarding/service";

registry.registerPath({
  method: "get",
  path: "/api/v1/avatars",
  summary: "List active predefined avatars",
  description:
    "The staff-managed catalog of predefined avatars a learner can pick from (PATCH /me/avatar) " +
    "- active ones only, ordered by staff-set display order. There are no user-uploaded photos " +
    "(CLAUDE.md rule 10) - isDefault marks whichever avatar is shown to anyone who hasn't picked " +
    "one yet.",
  tags: ["Users"],
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: "Active avatars, ordered",
      content: { "application/json": { schema: AvatarListResponseSchema } },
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
  return ok(await getActiveAvatarsForApp());
});
