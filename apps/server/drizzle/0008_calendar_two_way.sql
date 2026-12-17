ALTER TABLE "calendar_link" ADD COLUMN "own_calendars" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "calendar_link" ADD COLUMN "sync_token" text;--> statement-breakpoint
ALTER TABLE "calendar_link" ADD COLUMN "last_pulled_at" timestamp with time zone;