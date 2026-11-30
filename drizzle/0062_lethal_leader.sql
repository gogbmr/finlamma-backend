ALTER TABLE "pulse_check_attempts" ADD COLUMN "is_practice" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "pulse_check_attempts" ADD COLUMN "practice_question_ids" jsonb;