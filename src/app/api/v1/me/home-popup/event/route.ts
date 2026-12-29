import { requireUser } from "@/lib/auth";
import { ok, withErrors } from "@/lib/http";
import { ErrorResponseSchema, registry } from "@/lib/openapi";
import { recordHomePopupEvent } from "@/server/home-popups/service";
import { RecordHomePopupEventResponseSchema, RecordHomePopupEventSchema } from "@/server/home-popups/schemas";
import { requireFullAccess } from "@/server/onboarding/service";

registry.registerPath({
  method: "post",
  path: "/api/v1/me/home-popup/event",
  summary: "Record a home popup shown/tapped/closed event",
  description:
    "Safe to call twice for the same popup and event type (the first call wins, a repeat is a " +
    "silent no-op) - and only ever for the caller's OWN popup; any other id is rejected as " +
    "NOT_FOUND, never distinguished from a genuinely unknown id.",
  tags: ["Home"],
  security: [{ bearerAuth: [] }],
  request: {
    body: { content: { "application/json": { schema: RecordHomePopupEventSchema } } },
  },
  responses: {
    200: {
      description: "Recorded (or already was - idempotent)",
      content: { "application/json": { schema: RecordHomePopupEventResponseSchema } },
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
    404: {
      description: "No such popup for this user",
      content: {
        "application/json": {
          schema: ErrorResponseSchema,
          example: { error: { code: "NOT_FOUND", message: "No such popup for this user" } },
        },
      },
    },
  },
});

export const POST = withErrors(async (req: Request) => {
  const user = await requireUser(req);
  await requireFullAccess(user);
  const { id, type } = RecordHomePopupEventSchema.parse(await req.json());
  await recordHomePopupEvent(user.id, id, type);
  return ok({ ok: true as const });
});
