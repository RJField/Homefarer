CREATE TYPE "public"."trip_request_status" AS ENUM('open', 'added', 'declined', 'withdrawn');--> statement-breakpoint
ALTER TYPE "public"."chat_kind" ADD VALUE 'trip';--> statement-breakpoint
CREATE TABLE "trip_request" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trip_id" uuid NOT NULL,
	"household_id" text NOT NULL,
	"requested_by" text NOT NULL,
	"text" text NOT NULL,
	"quantity" numeric,
	"unit" text,
	"status" "trip_request_status" DEFAULT 'open' NOT NULL,
	"item_id" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "chat" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "trip_request" ADD CONSTRAINT "trip_request_trip_id_shopping_trip_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."shopping_trip"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_request" ADD CONSTRAINT "trip_request_household_id_organization_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_request" ADD CONSTRAINT "trip_request_requested_by_user_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_request" ADD CONSTRAINT "trip_request_item_id_list_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."list_item"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "trip_request_trip_idx" ON "trip_request" USING btree ("trip_id");