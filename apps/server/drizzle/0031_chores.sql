CREATE TYPE "public"."chore_status" AS ENUM('open', 'started', 'done', 'skipped');--> statement-breakpoint
CREATE TABLE "chore" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" text NOT NULL,
	"title" text NOT NULL,
	"notes" text,
	"start_day" date NOT NULL,
	"time" text,
	"repeat" jsonb,
	"assignee_id" text,
	"pet_id" uuid,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chore_comment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chore_id" uuid NOT NULL,
	"day" date NOT NULL,
	"author_id" text,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chore_day" (
	"chore_id" uuid NOT NULL,
	"day" date NOT NULL,
	"status" "chore_status" DEFAULT 'open' NOT NULL,
	"status_by" text,
	"status_at" timestamp with time zone,
	CONSTRAINT "chore_day_chore_id_day_pk" PRIMARY KEY("chore_id","day")
);
--> statement-breakpoint
ALTER TABLE "chore" ADD CONSTRAINT "chore_household_id_organization_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chore" ADD CONSTRAINT "chore_assignee_id_user_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chore" ADD CONSTRAINT "chore_pet_id_household_pet_id_fk" FOREIGN KEY ("pet_id") REFERENCES "public"."household_pet"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chore" ADD CONSTRAINT "chore_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chore_comment" ADD CONSTRAINT "chore_comment_chore_id_chore_id_fk" FOREIGN KEY ("chore_id") REFERENCES "public"."chore"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chore_comment" ADD CONSTRAINT "chore_comment_author_id_user_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chore_day" ADD CONSTRAINT "chore_day_chore_id_chore_id_fk" FOREIGN KEY ("chore_id") REFERENCES "public"."chore"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chore_day" ADD CONSTRAINT "chore_day_status_by_user_id_fk" FOREIGN KEY ("status_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chore_household_idx" ON "chore" USING btree ("household_id");--> statement-breakpoint
CREATE INDEX "chore_assignee_idx" ON "chore" USING btree ("assignee_id");--> statement-breakpoint
CREATE INDEX "chore_comment_chore_day_idx" ON "chore_comment" USING btree ("chore_id","day","created_at");