CREATE TYPE "public"."trading_access_mode" AS ENUM('default', 'force_enabled', 'force_disabled');--> statement-breakpoint
ALTER TYPE "public"."order_cancel_reason" ADD VALUE 'admin_disabled';--> statement-breakpoint
CREATE TABLE "user_trading_access" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"mode" "trading_access_mode" DEFAULT 'default' NOT NULL,
	"reason" text,
	"set_by_staff_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_trading_access" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "user_trading_access" ADD CONSTRAINT "user_trading_access_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_trading_access" ADD CONSTRAINT "user_trading_access_set_by_staff_id_staff_members_id_fk" FOREIGN KEY ("set_by_staff_id") REFERENCES "public"."staff_members"("id") ON DELETE set null ON UPDATE no action;