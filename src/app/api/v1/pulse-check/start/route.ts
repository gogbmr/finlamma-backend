import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { requestMeta, withErrors } from "@/lib/http";
import { ErrorResponseSchema, registry } from "@/lib/openapi";
import { requireFullAccess } from "@/server/onboarding/service";
import { PulseCheckStartResponseSchema } from "@/server/pulse-check/schemas";
import { startAttempt } from "@/server/pulse-check/service";

registry.registerPath({
  method: "post",
  path: "/api/v1/pulse-check/start",
  summary: "Start (or resume) today's Pulse Check attempt (NW-12)",
  description:
    "Resolves the latest already-built edition (the daily 05:00 IST job builds it - this never " +
    "builds one itself; see 404 below) and starts or resumes an attempt against it. Idempotent " +
    "in spirit, not by header: a caller with an already-in-progress attempt gets that same " +
    "attempt back (resumed: true) rather than a new one. A learner whose FIRST completed " +
    "attempt for this edition already exists gets a PRACTICE attempt instead (isPractice: " +
    "true) - playing only the questions they answered correctly the first time (wrong and " +
    "timed-out both excluded), graded for real feedback but never earning VM (D51 amendment). " +
    "If that first attempt scored zero correct, there is nothing to practice yet - see 409 below.",
  tags: ["Pulse Check"],
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: "The attempt to play",
      content: { "application/json": { schema: PulseCheckStartResponseSchema } },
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
      description:
        "No Pulse Check edition has ever been built yet (the daily job hasn't run or has never " +
        "succeeded) - PULSE_CHECK_NOT_READY, not a generic NOT_FOUND, so the app can show " +
        "\"check back later\" copy rather than a not-found error.",
      content: {
        "application/json": {
          schema: ErrorResponseSchema,
          example: { error: { code: "PULSE_CHECK_NOT_READY", message: "No Pulse Check questions are available yet today" } },
        },
      },
    },
    409: {
      description: "The caller's first attempt scored zero correct answers, so there's nothing to practice",
      content: {
        "application/json": {
          schema: ErrorResponseSchema,
          example: { error: { code: "NOTHING_TO_PRACTICE", message: "No correctly-answered questions to practice yet" } },
        },
      },
    },
  },
});

export const POST = withErrors(async (req: Request) => {
  const user = await requireUser(req);
  await requireFullAccess(user);
  // Flat response - see src/app/api/v1/me/notification-prefs/route.ts.
  return NextResponse.json(await startAttempt(user, requestMeta(req.headers)));
});
