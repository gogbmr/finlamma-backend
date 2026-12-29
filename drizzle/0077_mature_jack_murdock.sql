CREATE TYPE "public"."home_popup_instance_kind" AS ENUM('milestone', 'news');--> statement-breakpoint
CREATE TYPE "public"."home_popup_metric" AS ENUM('streak_days_current', 'return_after_break_days', 'lessons_completed', 'chapters_cleared', 'worlds_cleared', 'perfect_quizzes', 'news_stories_read', 'pulse_checks_done', 'perfect_pulse_checks', 'vmoney_earned_total', 'xp_total', 'badge_earned_count', 'contest_joined', 'contest_top_n_finish', 'trades_filled', 'sip_plans_created', 'booked_profit_total', 'booked_profit_one_sale', 'daily_goal_completed', 'daily_goal_percent');--> statement-breakpoint
CREATE TYPE "public"."home_popup_position" AS ENUM('top', 'bottom');--> statement-breakpoint
CREATE TYPE "public"."home_popup_screen" AS ENUM('home', 'lessons', 'world_map', 'quiz', 'trade', 'portfolio', 'badges', 'arena_contests', 'pulse_check', 'news_feed', 'settings', 'none');--> statement-breakpoint
CREATE TYPE "public"."home_popup_status" AS ENUM('draft', 'published', 'off');--> statement-breakpoint
CREATE TABLE "home_popup_instances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" uuid NOT NULL,
	"rule_id" uuid,
	"kind" "home_popup_instance_kind" NOT NULL,
	"occurrence_key" text NOT NULL,
	"combo_group_id" uuid,
	"title" jsonb NOT NULL,
	"text" jsonb NOT NULL,
	"button_label" jsonb,
	"picture_key" text,
	"button_destination" "home_popup_screen",
	"position" "home_popup_position" NOT NULL,
	"priority" integer NOT NULL,
	"params" jsonb,
	"news_story_id" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"shown_at" timestamp with time zone,
	"tapped_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"skipped_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "home_popup_instances" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "home_popup_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"metric" "home_popup_metric" NOT NULL,
	"value" integer NOT NULL,
	"metric_param" integer,
	"repeatable" boolean DEFAULT false NOT NULL,
	"min_days_between_repeats" integer,
	"position" "home_popup_position" DEFAULT 'bottom' NOT NULL,
	"title" jsonb NOT NULL,
	"text" jsonb NOT NULL,
	"button_label" jsonb,
	"picture_key" text,
	"button_destination" "home_popup_screen",
	"priority" integer DEFAULT 0 NOT NULL,
	"start_date" timestamp with time zone,
	"end_date" timestamp with time zone,
	"status" "home_popup_status" DEFAULT 'draft' NOT NULL,
	"published_at" timestamp with time zone,
	"published_by" uuid
);
--> statement-breakpoint
ALTER TABLE "home_popup_rules" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "home_popup_instances" ADD CONSTRAINT "home_popup_instances_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "home_popup_instances" ADD CONSTRAINT "home_popup_instances_rule_id_home_popup_rules_id_fk" FOREIGN KEY ("rule_id") REFERENCES "public"."home_popup_rules"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "home_popup_instances" ADD CONSTRAINT "home_popup_instances_news_story_id_news_stories_id_fk" FOREIGN KEY ("news_story_id") REFERENCES "public"."news_stories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "home_popup_rules" ADD CONSTRAINT "home_popup_rules_published_by_staff_members_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."staff_members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "home_popup_instances_rule_occurrence_idx" ON "home_popup_instances" USING btree ("user_id","rule_id","occurrence_key") WHERE "home_popup_instances"."kind" = 'milestone';--> statement-breakpoint
CREATE UNIQUE INDEX "home_popup_instances_news_occurrence_idx" ON "home_popup_instances" USING btree ("user_id","occurrence_key") WHERE "home_popup_instances"."kind" = 'news';--> statement-breakpoint
CREATE INDEX "home_popup_instances_user_waiting_idx" ON "home_popup_instances" USING btree ("user_id","priority","created_at") WHERE "home_popup_instances"."shown_at" is null and "home_popup_instances"."skipped_at" is null;--> statement-breakpoint
CREATE INDEX "home_popup_instances_user_shown_idx" ON "home_popup_instances" USING btree ("user_id","shown_at") WHERE "home_popup_instances"."shown_at" is not null;--> statement-breakpoint
CREATE INDEX "home_popup_rules_status_idx" ON "home_popup_rules" USING btree ("status");--> statement-breakpoint
CREATE INDEX "home_popup_rules_status_metric_idx" ON "home_popup_rules" USING btree ("status","metric");