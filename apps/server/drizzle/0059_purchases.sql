CREATE TABLE "purchase" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" text NOT NULL,
	"list_item_id" uuid NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"quantity" numeric,
	"unit" text,
	"bought_by" text,
	"bought_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "purchase" ADD CONSTRAINT "purchase_household_id_organization_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase" ADD CONSTRAINT "purchase_bought_by_user_id_fk" FOREIGN KEY ("bought_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "purchase_household_key_idx" ON "purchase" USING btree ("household_id","key","bought_at");--> statement-breakpoint
CREATE INDEX "purchase_list_item_idx" ON "purchase" USING btree ("list_item_id");