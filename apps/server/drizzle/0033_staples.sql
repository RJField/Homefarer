CREATE TYPE "public"."ingredient_category" AS ENUM('staple');--> statement-breakpoint
CREATE TABLE "household_ingredient" (
	"household_id" text NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"category" "ingredient_category" DEFAULT 'staple' NOT NULL,
	"added_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "household_ingredient_household_id_key_pk" PRIMARY KEY("household_id","key")
);
--> statement-breakpoint
ALTER TABLE "checkin" ADD COLUMN "staples_checked_by" text;--> statement-breakpoint
ALTER TABLE "checkin" ADD COLUMN "staples_checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "household_ingredient" ADD CONSTRAINT "household_ingredient_household_id_organization_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_ingredient" ADD CONSTRAINT "household_ingredient_added_by_user_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checkin" ADD CONSTRAINT "checkin_staples_checked_by_user_id_fk" FOREIGN KEY ("staples_checked_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;