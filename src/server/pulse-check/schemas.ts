import { z } from "zod";
// Side-effect import: registers Zod's .openapi() extension method, used
// below. Must be imported before any .openapi() call in this file runs -
// see src/lib/openapi.ts.
import "@/lib/openapi";
import { LocalizedTextSchema } from "@/server/shared/schemas";

// D51 (docs/ARCHITECTURE.md): every constant here is prototype-sourced
// (FEATURE_MAP NW-25/NW-26) except dailyVmCap, which is the founder's own
// deliberately-conservative addition after reviewing the farming math - see
// D51 for the full reasoning. No fever-mode multiplier (unlike
// lesson_flow_scoring) - nothing in NW-25/26 describes one for Pulse Check.
export const PulseCheckScoringSchema = z.object({
  speedBonusThresholdPct: z.number().int().min(1).max(100),
  speedBonusVm: z.number().int().min(0).max(200),
  comboBonusPerStep: z.number().int().min(0).max(50),
  comboBonusCap: z.number().int().min(1).max(20),
  allCorrectBonusVm: z.number().int().min(0).max(1000),
  dailyVmCap: z.number().int().min(0).max(5000),
});
export type PulseCheckScoring = z.infer<typeof PulseCheckScoringSchema>;

// D51 amendment (chat history, 2026-12-01): flat 20 VM/correct, no
// bonuses - speedBonusThresholdPct/comboBonusCap keep schema-valid
// minimums (both have a min of 1) but are inert once their paired *Vm/
// *PerStep value is 0 (Math.min(x, 1) * 0 is always 0 regardless of x).
export const DEFAULT_PULSE_CHECK_SCORING: PulseCheckScoring = {
  speedBonusThresholdPct: 100,
  speedBonusVm: 0,
  comboBonusPerStep: 0,
  comboBonusCap: 1,
  allCorrectBonusVm: 0,
  dailyVmCap: 200,
};
export const PULSE_CHECK_SCORING_SETTINGS_KEY = "pulse_check_scoring";

// --- App-facing (learner) ---

export const PulseCheckAttemptParamsSchema = z.object({ attemptId: z.uuid() });
export const PulseCheckStepParamsSchema = z.object({
  attemptId: z.uuid(),
  n: z.coerce.number().int().positive(),
});

export const PulseCheckCurrentResponseSchema = z.object({
  editionId: z.uuid().nullable().openapi({ description: "null if today's edition hasn't been built yet" }),
  date: z.string().openapi({ example: "2026-09-28", description: "IST calendar date, YYYY-MM-DD" }),
  questionCount: z.number().int(),
  perQuestionTimerSeconds: z.number().int(),
  baseVmPerQuestion: z.number().int(),
  // App asks batch, item A14: additive paise-suffixed siblings only - the
  // existing whole-VM fields above are unchanged, same values, same units.
  baseVmPerQuestionPaise: z.number().int(),
  maxVmPayout: z.number().int().openapi({ description: "Best-case total: every question correct and fast, plus the all-correct bonus, before today's daily cap" }),
  maxVmPayoutPaise: z.number().int(),
  // pulse-check-per-answer-rewards: real, already-credited VM for today
  // (IST) - VM is credited per correct answer at submit time now, not just
  // at finish, so the app can show "you've earned X VM today" live as the
  // user plays. Across every Pulse Check attempt/edition today, not just
  // the current one.
  vmEarnedToday: z.number().int().openapi({ example: 60, description: "Real VM already credited today (IST) from Pulse Check, across all attempts" }),
  vmEarnedTodayPaise: z.number().int(),
  alreadyCompletedToday: z.boolean(),
  inProgressAttemptId: z.uuid().nullable(),
  // App asks batch, item A15.
  resumeStepIndex: z.number().int().positive().nullable().openapi({
    description: "The next step to serve for the in-progress attempt. null when inProgressAttemptId is null.",
  }),
  // D51 amendment (chat history, 2026-12-01): practice mode. Same
  // underlying check as alreadyCompletedToday (the user's first,
  // VM-eligible attempt is done) - added as its own named field so the
  // app's practice-mode UI doesn't have to infer it from a field named
  // for the old concept.
  firstAttemptCompleted: z.boolean(),
  practiceAvailable: z.boolean().openapi({
    description: "True when firstAttemptCompleted and practiceQuestionCount > 0 - i.e. starting now would return a real practice attempt, not NOTHING_TO_PRACTICE.",
  }),
  practiceQuestionCount: z.number().int().openapi({
    description: "How many questions a practice attempt would have right now (the first attempt's correctly-answered questions). 0 before the first attempt is completed, or if it scored zero correct.",
  }),
}).openapi("PulseCheckCurrent");

export const PulseCheckStartResponseSchema = z.object({
  attemptId: z.uuid(),
  editionId: z.uuid(),
  totalSteps: z.number().int(),
  resumed: z.boolean().openapi({ description: "true if this returned an already-in-progress attempt rather than creating a new one" }),
  // D51 amendment: true for every attempt after the user's first
  // (VM-eligible) one - never earns VM regardless of score. Not in the
  // original app-asks batch; added here because the app needs to know
  // it's in practice mode during play, not just from GET .../current
  // beforehand.
  isPractice: z.boolean(),
  // App asks batch, item A15: meaningful only when resumed is true; null
  // for a freshly created attempt (which always starts at step 1).
  resumeStepIndex: z.number().int().positive().nullable(),
});

const PulseCheckQuestionSchema = z.object({
  questionId: z.uuid(),
  format: z.string(),
  topic: LocalizedTextSchema.nullable(),
  sourceHeadline: LocalizedTextSchema.nullable().openapi({ description: "NW-13: this question's source story headline" }),
  prompt: LocalizedTextSchema,
  payload: z.record(z.string(), z.unknown()),
  timerSeconds: z.number().int(),
});

export const PulseCheckServeResponseSchema = z.object({
  stepIndex: z.number().int(),
  totalSteps: z.number().int(),
  question: PulseCheckQuestionSchema,
});

export const PulseCheckSubmitAnswerRequestSchema = z.object({
  answer: z.unknown().describe("Shape depends on the question's format - same per-format answer shapes as lesson questions"),
});

// D51 amendment (chat history, 2026-12-01): speedBonusAwarded/comboAfter
// are always false/0 under the flat 20-VM-per-correct scoring (no bonuses
// exist anymore) - kept, not removed, so an old app build reading them
// doesn't break; marked deprecated in the contract so a new build knows
// not to rely on them.
export const PulseCheckAnswerResponseSchema = z.object({
  isCorrect: z.boolean(),
  timedOut: z.boolean(),
  speedBonusAwarded: z.boolean().openapi({ deprecated: true, description: "Always false - speed bonuses were removed (D51 amendment, flat 20 VM/correct)." }),
  comboAfter: z.number().int().openapi({ deprecated: true, description: "Always 0 - combo bonuses were removed (D51 amendment, flat 20 VM/correct)." }),
  // pulse-check-per-answer-rewards: real, already-credited VM (not a
  // theoretical/pending amount) - the ledger credit for a correct,
  // non-practice answer happens in the same transaction as this grade, so
  // by the time this response is sent, the amount shown is already on the
  // user's balance (or 0 if today's daily cap was hit).
  vmAwarded: z.number().int().openapi({ description: "This question's own REAL, already-credited VM (20 if correct, within the timer, non-practice, and under today's daily cap; else 0)." }),
  vmAwardedPaise: z.number().int().openapi({ description: "Additive paise-suffixed sibling of vmAwarded (app ask A14) - same value, same meaning, just in paise." }),
  correctAnswer: z.unknown(),
  explanation: LocalizedTextSchema,
});

export const PulseCheckFinishResponseSchema = z.object({
  accuracyPct: z.number().int(),
  bestCombo: z.number().int(),
  allCorrectBonusAwarded: z.boolean().openapi({ deprecated: true, description: "Always false - the all-correct bonus was removed (D51 amendment, flat 20 VM/correct)." }),
  rawVmEarnedPaise: z.number().int(),
  totalVmAwardedPaise: z.number().int(),
  dailyCapReached: z.boolean(),
  // D51 amendment: true for a practice attempt - rawVmEarnedPaise/
  // totalVmAwardedPaise above are always 0 for one.
  isPractice: z.boolean(),
});

export const PulseCheckResultResponseSchema = z.object({
  attemptId: z.uuid(),
  accuracyPct: z.number().int(),
  bestCombo: z.number().int(),
  allCorrectBonusAwarded: z.boolean().openapi({ deprecated: true, description: "Always false - the all-correct bonus was removed (D51 amendment, flat 20 VM/correct)." }),
  rawVmEarnedPaise: z.number().int(),
  totalVmAwardedPaise: z.number().int(),
  dailyCapReached: z.boolean(),
  // D51 amendment: true for a practice attempt (every attempt after the
  // user's first) - vmAwarded/vmAwardedPaise above are always 0 for one.
  isPractice: z.boolean(),
  answers: z.array(
    z.object({
      stepIndex: z.number().int(),
      isCorrect: z.boolean().nullable(),
      timedOut: z.boolean().nullable(),
      speedBonusAwarded: z.boolean().nullable().openapi({ deprecated: true, description: "Always false - speed bonuses were removed (D51 amendment, flat 20 VM/correct)." }),
      vmAwarded: z.number().int().nullable(),
      vmAwardedPaise: z.number().int().nullable(), // app ask A14: additive paise sibling
    }),
  ),
});
