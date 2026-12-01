ALTER TYPE "public"."news_rejection_reason" ADD VALUE 'draft_failed';--> statement-breakpoint
ALTER TYPE "public"."news_rejection_reason" ADD VALUE 'daily_budget_exhausted';--> statement-breakpoint
ALTER TABLE "news_raw" ADD COLUMN "draft_attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "news_raw" ADD COLUMN "last_draft_error" text;--> statement-breakpoint
ALTER TABLE "news_raw" ADD COLUMN "last_draft_failed_at" timestamp with time zone;