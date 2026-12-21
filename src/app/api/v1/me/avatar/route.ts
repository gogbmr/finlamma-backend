import { requireUser } from "@/lib/auth";
import { ok, requestMeta, withErrors } from "@/lib/http";
import { ErrorResponseSchema, registry } from "@/lib/openapi";
import { MyAvatarResponseSchema, SetMyAvatarRequestSchema } from "@/server/avatars/schemas";
import { setMyAvatar } from "@/server/avatars/service";
import { requireFullAccess } from "@/server/onboarding/service";

registry.registerPath({
  method: "patch",
  path: "/api/v1/me/avatar",
  summary: "Set my avatar",
  description:
    "Picks one of the active predefined avatars from GET /api/v1/avatars - there is no photo " +
    "upload (CLAUDE.md rule 10). Idempotent: setting the avatar you already have returns 200 " +
    "unchanged.",
  tags: ["Users"],
  security: [{ bearerAuth: [] }],
  request: {
    body: { content: { "application/json": { schema: SetMyAvatarRequestSchema } } },
  },
  responses: {
    200: {
      description: "The caller's newly-set avatar",
      content: { "application/json": { schema: MyAvatarResponseSchema } },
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
      description: "No active avatar with this id",
      content: {
        "application/json": {
          schema: ErrorResponseSchema,
          example: { error: { code: "NOT_FOUND", message: "No active avatar with this id" } },
        },
      },
    },
    429: {
      description: "Too many avatar changes, or the rate limiter couldn't be reached",
      content: {
        "application/json": {
          schema: ErrorResponseSchema,
          example: {
            error: { code: "RATE_LIMITED", message: "Too many avatar changes - slow down and try again shortly" },
          },
        },
      },
    },
  },
});

export const PATCH = withErrors(async (req: Request) => {
  const user = await requireUser(req);
  await requireFullAccess(user);
  const input = SetMyAvatarRequestSchema.parse(await req.json());
  const result = await setMyAvatar(user, input, requestMeta(req.headers));
  return ok(result);
});
