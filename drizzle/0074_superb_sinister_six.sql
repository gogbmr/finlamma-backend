ALTER TABLE "badges" ADD COLUMN "series_key" text;--> statement-breakpoint
ALTER TABLE "badges" ADD COLUMN "tier_order" integer;--> statement-breakpoint
CREATE INDEX "competition_prizes_user_rank_idx" ON "competition_prizes" USING btree ("user_id","rank");--> statement-breakpoint
CREATE INDEX "quiz_attempts_user_status_completed_idx" ON "quiz_attempts" USING btree ("user_id","status","completed_at");--> statement-breakpoint
CREATE INDEX "orders_user_status_filled_idx" ON "orders" USING btree ("user_id","status","filled_at");--> statement-breakpoint
CREATE INDEX "pulse_check_attempts_user_practice_completed_idx" ON "pulse_check_attempts" USING btree ("user_id","is_practice","completed_at");