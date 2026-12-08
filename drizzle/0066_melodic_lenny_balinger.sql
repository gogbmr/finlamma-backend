CREATE TYPE "public"."competition_criterion" AS ENUM('roi_pct', 'win_rate_pct', 'total_realized_profit');--> statement-breakpoint
CREATE TYPE "public"."competition_model" AS ENUM('sandbox', 'trade_tab');--> statement-breakpoint
CREATE TABLE "contest_leaderboard_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"competition_id" uuid NOT NULL,
	"rankings" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "contest_leaderboard_snapshots" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "competition_entries" ADD COLUMN "joined_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "competition_prizes" ADD COLUMN "xp_awarded" integer;--> statement-breakpoint
ALTER TABLE "competition_prizes" ADD COLUMN "criterion_value_scaled" bigint;--> statement-breakpoint
ALTER TABLE "competitions" ADD COLUMN "model" "competition_model" DEFAULT 'sandbox' NOT NULL;--> statement-breakpoint
ALTER TABLE "competitions" ADD COLUMN "criterion" "competition_criterion";--> statement-breakpoint
ALTER TABLE "competitions" ADD COLUMN "entry_window_pct" integer;--> statement-breakpoint
ALTER TABLE "competitions" ADD COLUMN "min_qualifying_trades" integer;--> statement-breakpoint
ALTER TABLE "competitions" ADD COLUMN "min_invested_vm" integer;--> statement-breakpoint
ALTER TABLE "competitions" ADD COLUMN "settlement_closing_price_paise" bigint;--> statement-breakpoint
ALTER TABLE "contest_leaderboard_snapshots" ADD CONSTRAINT "contest_leaderboard_snapshots_competition_id_competitions_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "contest_leaderboard_snapshots_competition_idx" ON "contest_leaderboard_snapshots" USING btree ("competition_id");--> statement-breakpoint
CREATE INDEX "orders_user_instrument_filled_idx" ON "orders" USING btree ("user_id","instrument_id","filled_at");