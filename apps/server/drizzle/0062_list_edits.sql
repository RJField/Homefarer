CREATE TABLE "household_aisle" (
	"household_id" text NOT NULL,
	"key" text NOT NULL,
	"aisle" text NOT NULL,
	"added_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "household_aisle_household_id_key_pk" PRIMARY KEY("household_id","key")
);
--> statement-breakpoint
ALTER TABLE "list_item" ADD COLUMN "adjust_quantity" numeric;--> statement-breakpoint
ALTER TABLE "list_item" ADD COLUMN "adjust_unit" text;--> statement-breakpoint
ALTER TABLE "household_aisle" ADD CONSTRAINT "household_aisle_household_id_organization_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_aisle" ADD CONSTRAINT "household_aisle_added_by_user_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;