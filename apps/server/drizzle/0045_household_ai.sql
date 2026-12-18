CREATE TABLE "household_ai" (
	"household_id" text PRIMARY KEY NOT NULL,
	"mode" text DEFAULT 'managed' NOT NULL,
	"managed_model" text,
	"provider" text,
	"model" text,
	"base_url" text,
	"api_key" text,
	"key_hint" text,
	"linked" boolean DEFAULT false NOT NULL,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "household_ai" ADD CONSTRAINT "household_ai_household_id_organization_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_ai" ADD CONSTRAINT "household_ai_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;