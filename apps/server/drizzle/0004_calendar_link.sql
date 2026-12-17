CREATE TABLE "calendar_link" (
	"user_id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"google_calendar_id" text NOT NULL,
	"time_zone" text NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "calendar_link" ADD CONSTRAINT "calendar_link_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;