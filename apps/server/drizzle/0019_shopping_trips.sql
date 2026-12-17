CREATE TABLE "notification_setting" (
	"user_id" text PRIMARY KEY NOT NULL,
	"shopping_trips" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shopping_trip" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" text NOT NULL,
	"shopper_id" text NOT NULL,
	"chat_id" uuid NOT NULL,
	"list_ids" uuid[] NOT NULL,
	"announce" boolean DEFAULT true NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "list_item" ADD COLUMN "checked_by" text;--> statement-breakpoint
ALTER TABLE "list_item" ADD COLUMN "checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "notification_setting" ADD CONSTRAINT "notification_setting_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shopping_trip" ADD CONSTRAINT "shopping_trip_household_id_organization_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shopping_trip" ADD CONSTRAINT "shopping_trip_shopper_id_user_id_fk" FOREIGN KEY ("shopper_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shopping_trip" ADD CONSTRAINT "shopping_trip_chat_id_chat_id_fk" FOREIGN KEY ("chat_id") REFERENCES "public"."chat"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shopping_trip_household_idx" ON "shopping_trip" USING btree ("household_id","ended_at");--> statement-breakpoint
CREATE UNIQUE INDEX "shopping_trip_one_open_idx" ON "shopping_trip" USING btree ("shopper_id") WHERE ended_at is null;--> statement-breakpoint
ALTER TABLE "list_item" ADD CONSTRAINT "list_item_checked_by_user_id_fk" FOREIGN KEY ("checked_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;