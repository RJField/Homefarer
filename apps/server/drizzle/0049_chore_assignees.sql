ALTER TABLE "chore" ADD COLUMN "assignee_ids" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "chore_assignment" ADD COLUMN "assignee_ids" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
CREATE INDEX "chore_assignee_ids_idx" ON "chore" USING gin ("assignee_ids");--> statement-breakpoint
CREATE INDEX "chore_assignment_assignee_ids_idx" ON "chore_assignment" USING gin ("assignee_ids");--> statement-breakpoint
-- A chore can now have several people. Everyone who had one keeps it.
UPDATE "chore" SET "assignee_ids" = ARRAY["assignee_id"] WHERE "assignee_id" IS NOT NULL;--> statement-breakpoint
UPDATE "chore_assignment" SET "assignee_ids" = ARRAY["assignee_id"] WHERE "assignee_id" IS NOT NULL;
