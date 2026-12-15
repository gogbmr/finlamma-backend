ALTER TABLE "instruments" ALTER COLUMN "about" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "instruments" ALTER COLUMN "tip" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "instruments" ADD COLUMN "featured" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "instruments" ADD COLUMN "logo_url" text;