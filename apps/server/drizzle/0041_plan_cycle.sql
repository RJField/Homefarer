CREATE TABLE "plan_cycle_reset" (
	"household_id" text NOT NULL,
	"cycle_start" date NOT NULL,
	"list_id" uuid,
	"reset_by" text,
	"reset_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plan_cycle_reset_household_id_cycle_start_pk" PRIMARY KEY("household_id","cycle_start")
);
--> statement-breakpoint
ALTER TABLE "household_setting" ADD COLUMN "plan_cycle" jsonb;--> statement-breakpoint
ALTER TABLE "plan_cycle_reset" ADD CONSTRAINT "plan_cycle_reset_household_id_organization_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_cycle_reset" ADD CONSTRAINT "plan_cycle_reset_list_id_shopping_list_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."shopping_list"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_cycle_reset" ADD CONSTRAINT "plan_cycle_reset_reset_by_user_id_fk" FOREIGN KEY ("reset_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;