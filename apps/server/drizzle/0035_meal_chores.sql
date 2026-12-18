ALTER TABLE "chore" ADD COLUMN "meal_id" uuid;--> statement-breakpoint
ALTER TABLE "chore" ADD COLUMN "meal_role" text;--> statement-breakpoint
ALTER TABLE "household_setting" ADD COLUMN "meal_chores" jsonb;--> statement-breakpoint
CREATE UNIQUE INDEX "chore_meal_role_idx" ON "chore" USING btree ("meal_id","meal_role");