import { bigint, boolean, index, integer, jsonb, pgEnum, pgTable, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { idAndTimestamps } from "./_helpers";
import { newsEditions } from "./news";
import { questions } from "./questions";
import { users } from "./users";

export const pulseCheckAttemptStatusEnum = pgEnum("pulse_check_attempt_status", ["in_progress", "completed"]);

// Mirrors quiz_attempts/question_answers' server-timed, idempotent shape
// (docs/ARCHITECTURE.md D21) but scoped to a news edition, not a lesson -
// there is no real `quizzes` table to reuse (docs/DATA_MODEL.md's
// description of one predates the actual Phase 2b/3 build, which uses
// quiz_attempts + questions + id-references instead).
//
// D51 (docs/ARCHITECTURE.md): a daily VM cap (settings_kv
// pulse_check_scoring.dailyVmCap) bounds how much of what's earned actually
// gets credited. `rawVmEarnedPaise` is the uncapped sum of every answer's
// vmAwardedPaise plus the all-correct bonus - what the learner actually
// scored. `totalVmAwardedPaise` is what was actually written to
// vmoney_ledger, `min(rawVmEarnedPaise, remaining daily cap)`. The two
// differ exactly when `dailyCapReached` is true, which the result screen
// uses to show "cap reached" explicitly rather than a silently-smaller
// number the learner has no way to explain. Both are set once, at finish,
// never recomputed on replay.
export const pulseCheckAttempts = pgTable(
  "pulse_check_attempts",
  {
    ...idAndTimestamps(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // Phase 1 (news-real-source): nullable with ON DELETE SET NULL, not
    // the original NOT NULL/RESTRICT - the 7-day hard-purge job deletes
    // news_editions rows outright, and RESTRICT would block that purge for
    // as long as any attempt (even one finished months ago) still pointed
    // at it. Safe to null out on a purged attempt: an attempt is only ever
    // looked up by edition while in_progress (and an in_progress attempt
    // past its own edition's IST day is already permanently expired per
    // requireCurrentEditionAttempt - see pulse-check/service.ts), and
    // getResult() for a completed attempt never reads editionId at all.
    // vmoney_ledger rows crediting this attempt are untouched either way -
    // sourceId there is a bare uuid with no FK (src/db/schema/economy.ts).
    editionId: uuid("edition_id").references(() => newsEditions.id, { onDelete: "set null" }),
    status: pulseCheckAttemptStatusEnum("status").default("in_progress").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    accuracyPct: integer("accuracy_pct"),
    bestCombo: integer("best_combo"),
    allCorrectBonusAwarded: boolean("all_correct_bonus_awarded"),
    rawVmEarnedPaise: bigint("raw_vm_earned_paise", { mode: "number" }),
    totalVmAwardedPaise: bigint("total_vm_awarded_paise", { mode: "number" }),
    dailyCapReached: boolean("daily_cap_reached"),
    // D51 amendment (chat history, 2026-12-01): the user's FIRST completed
    // attempt for an edition is the only one that can EVER credit VM,
    // regardless of its score - every attempt after that is explicitly
    // practice. Set once at creation (startAttempt), never changed later.
    // finishAttempt branches on this directly and never calls
    // finishAttemptTx (the crediting path) for a practice attempt - this
    // column, not vmoney_ledger's unique index, is the real guard;  the
    // index stays only as a second safety net.
    isPractice: boolean("is_practice").default(false).notNull(),
    // Null for a normal (non-practice) attempt, which still plays the
    // edition's full questionIds. For a practice attempt, the exact
    // subset of question ids the user answered CORRECTLY on their first
    // completed attempt (wrong AND timed-out both excluded) - computed
    // once at creation, not re-derived on every serve, so the step
    // sequence a practice attempt presents can never shift mid-play even
    // if something about the first attempt's rows changed later.
    practiceQuestionIds: jsonb("practice_question_ids").$type<string[]>(),
  },
  (t) => [
    index("pulse_check_attempts_user_edition_idx").on(t.userId, t.editionId),
    index("pulse_check_attempts_status_idx").on(t.status),
    // badge-conditions: the pulse_checks_completed metric counts this
    // user's completed, non-practice attempts by completedAt.
    index("pulse_check_attempts_user_practice_completed_idx").on(t.userId, t.isPractice, t.completedAt),
  ],
).enableRLS();

// One row per graded question within an attempt - same server-timed,
// no-skip-ahead, no-answer-leak design as question_answers (D21).
// `servedRevision` is questions.revision at serve time, graded against
// question_revisions, never the live questions row (D22).
export const pulseCheckAnswers = pgTable(
  "pulse_check_answers",
  {
    ...idAndTimestamps(),
    attemptId: uuid("attempt_id")
      .notNull()
      .references(() => pulseCheckAttempts.id, { onDelete: "cascade" }),
    questionId: uuid("question_id")
      .notNull()
      .references(() => questions.id, { onDelete: "restrict" }),
    stepIndex: integer("step_index").notNull(),
    servedAt: timestamp("served_at", { withTimezone: true }).notNull(),
    timerSeconds: integer("timer_seconds").notNull(),
    servedRevision: integer("question_revision").notNull(),
    answeredAt: timestamp("answered_at", { withTimezone: true }),
    submittedAnswer: jsonb("submitted_answer").$type<unknown>(),
    isCorrect: boolean("is_correct"),
    timedOut: boolean("timed_out"),
    speedBonusAwarded: boolean("speed_bonus_awarded"),
    comboAfter: integer("combo_after"),
    vmAwardedPaise: bigint("vm_awarded_paise", { mode: "number" }),
  },
  (t) => [
    uniqueIndex("pulse_check_answers_attempt_step_idx").on(t.attemptId, t.stepIndex),
    index("pulse_check_answers_attempt_id_idx").on(t.attemptId),
  ],
).enableRLS();
