CREATE TYPE "public"."text_direction" AS ENUM('in', 'out');--> statement-breakpoint
CREATE TYPE "public"."text_request_status" AS ENUM('waiting', 'yes', 'no', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."text_state" AS ENUM('queued', 'sent', 'failed');--> statement-breakpoint
CREATE TABLE "member_phone" (
	"user_id" text PRIMARY KEY NOT NULL,
	"phone" text NOT NULL,
	"verified_at" timestamp with time zone,
	"code_hash" text,
	"code_expires_at" timestamp with time zone,
	"code_tries" integer DEFAULT 0 NOT NULL,
	"time_zone" text NOT NULL,
	"checkin_texts" boolean DEFAULT true NOT NULL,
	"checkin_texted_for" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "outside_contact" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" text NOT NULL,
	"name" text NOT NULL,
	"phone" text NOT NULL,
	"added_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "text_message" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" text NOT NULL,
	"request_id" uuid,
	"user_id" text,
	"phone" text NOT NULL,
	"direction" text_direction NOT NULL,
	"place" text NOT NULL,
	"body" text NOT NULL,
	"state" text_state DEFAULT 'queued' NOT NULL,
	"error" text,
	"provider_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "text_request" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" text NOT NULL,
	"event_id" uuid NOT NULL,
	"contact_id" uuid NOT NULL,
	"contact_name" text NOT NULL,
	"asked_by" text,
	"question" text NOT NULL,
	"day" date NOT NULL,
	"start_time" text,
	"time_zone" text NOT NULL,
	"status" text_request_status DEFAULT 'waiting' NOT NULL,
	"answered_at" timestamp with time zone,
	"nudge_at" timestamp with time zone,
	"nudged_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "text_setting" (
	"id" text PRIMARY KEY DEFAULT 'texts' NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"ask_outside" boolean DEFAULT true NOT NULL,
	"members" boolean DEFAULT true NOT NULL,
	"ai_reads" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "text_stop" (
	"phone_hash" text PRIMARY KEY NOT NULL,
	"stopped_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "member_phone" ADD CONSTRAINT "member_phone_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outside_contact" ADD CONSTRAINT "outside_contact_household_id_organization_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outside_contact" ADD CONSTRAINT "outside_contact_added_by_user_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "text_message" ADD CONSTRAINT "text_message_household_id_organization_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "text_message" ADD CONSTRAINT "text_message_request_id_text_request_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."text_request"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "text_message" ADD CONSTRAINT "text_message_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "text_request" ADD CONSTRAINT "text_request_household_id_organization_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "text_request" ADD CONSTRAINT "text_request_event_id_household_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."household_event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "text_request" ADD CONSTRAINT "text_request_contact_id_outside_contact_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."outside_contact"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "text_request" ADD CONSTRAINT "text_request_asked_by_user_id_fk" FOREIGN KEY ("asked_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "member_phone_phone_idx" ON "member_phone" USING btree ("phone");--> statement-breakpoint
CREATE UNIQUE INDEX "outside_contact_phone_idx" ON "outside_contact" USING btree ("household_id","phone");--> statement-breakpoint
CREATE UNIQUE INDEX "text_message_provider_idx" ON "text_message" USING btree ("provider_id");--> statement-breakpoint
CREATE INDEX "text_message_phone_idx" ON "text_message" USING btree ("phone","created_at");--> statement-breakpoint
CREATE INDEX "text_message_request_idx" ON "text_message" USING btree ("request_id","created_at");--> statement-breakpoint
CREATE INDEX "text_message_household_idx" ON "text_message" USING btree ("household_id","created_at");--> statement-breakpoint
CREATE INDEX "text_request_event_idx" ON "text_request" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "text_request_contact_idx" ON "text_request" USING btree ("contact_id");--> statement-breakpoint
CREATE INDEX "text_request_nudge_idx" ON "text_request" USING btree ("nudge_at");