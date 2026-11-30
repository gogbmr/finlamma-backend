ALTER TYPE "public"."news_story_status" ADD VALUE 'archived';--> statement-breakpoint
ALTER TABLE "pulse_check_attempts" DROP CONSTRAINT "pulse_check_attempts_edition_id_news_editions_id_fk";
--> statement-breakpoint
ALTER TABLE "news_stories" ALTER COLUMN "category" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."news_category";--> statement-breakpoint
CREATE TYPE "public"."news_category" AS ENUM('banking_rbi', 'scams_fraud', 'economy_inflation', 'markets_investor_protection', 'ipos_new_listings', 'mutual_funds', 'global_markets', 'tax', 'jobs_skills_startups', 'upi_digital_payments');--> statement-breakpoint
ALTER TABLE "news_stories" ALTER COLUMN "category" SET DATA TYPE "public"."news_category" USING "category"::"public"."news_category";--> statement-breakpoint
ALTER TABLE "pulse_check_attempts" ALTER COLUMN "edition_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "news_stories" ADD COLUMN "news_day" date NOT NULL;--> statement-breakpoint
ALTER TABLE "pulse_check_attempts" ADD CONSTRAINT "pulse_check_attempts_edition_id_news_editions_id_fk" FOREIGN KEY ("edition_id") REFERENCES "public"."news_editions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "news_stories_news_day_idx" ON "news_stories" USING btree ("news_day");