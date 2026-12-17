CREATE TABLE "household_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"day" date NOT NULL,
	"end_day" date,
	"start_time" text,
	"end_time" text,
	"location" text,
	"notes" text,
	"owner_id" text NOT NULL,
	"household_id" text,
	"visibility" "visibility" DEFAULT 'private' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "household_event" ADD CONSTRAINT "household_event_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_event" ADD CONSTRAINT "household_event_household_id_organization_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "household_event_household_day_idx" ON "household_event" USING btree ("household_id","day");--> statement-breakpoint
CREATE INDEX "household_event_owner_day_idx" ON "household_event" USING btree ("owner_id","day");