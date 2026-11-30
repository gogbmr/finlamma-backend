CREATE TYPE "public"."news_rejection_reason" AS ENUM('not_finance_related', 'unsuitable_for_minors', 'graphic_violence_or_crime', 'party_politics', 'unverified_rumour', 'facts_too_thin');--> statement-breakpoint
ALTER TABLE "news_raw" ADD COLUMN "skipped_reason" "news_rejection_reason";--> statement-breakpoint
ALTER TABLE "news_raw" ADD COLUMN "skipped_explanation" text;