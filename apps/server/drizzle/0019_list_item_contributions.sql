CREATE TABLE "list_item_contribution" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"list_item_id" uuid NOT NULL,
	"source" "list_item_source" NOT NULL,
	"recipe_id" uuid,
	"meal_plan_entry_id" uuid,
	"label" text,
	"quantity" numeric,
	"unit" text,
	"added_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "list_item_contribution" ADD CONSTRAINT "list_item_contribution_list_item_id_list_item_id_fk" FOREIGN KEY ("list_item_id") REFERENCES "public"."list_item"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "list_item_contribution" ADD CONSTRAINT "list_item_contribution_recipe_id_recipe_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipe"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "list_item_contribution" ADD CONSTRAINT "list_item_contribution_meal_plan_entry_id_meal_plan_entry_id_fk" FOREIGN KEY ("meal_plan_entry_id") REFERENCES "public"."meal_plan_entry"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "list_item_contribution" ADD CONSTRAINT "list_item_contribution_added_by_user_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "list_item_contribution_item_idx" ON "list_item_contribution" USING btree ("list_item_id");CREATE INDEX "list_item_contribution_item_idx" ON "list_item_contribution" USING btree ("list_item_id");--> statement-breakpoint
-- Parts of an item follow the item: whoever sees the grocery line sees where it came from.
GRANT SELECT, INSERT, UPDATE, DELETE ON list_item_contribution TO homefarer_app;--> statement-breakpoint
ALTER TABLE list_item_contribution ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY visible ON list_item_contribution FOR ALL TO homefarer_app
  USING (EXISTS (SELECT 1 FROM list_item i WHERE i.id = list_item_id))
  WITH CHECK (EXISTS (SELECT 1 FROM list_item i WHERE i.id = list_item_id));
