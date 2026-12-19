-- The policies and the helper that read the one person go first, so the old
-- columns can go; they come back below reading the list of people.
DROP POLICY take ON chore;--> statement-breakpoint
DROP POLICY let_go ON chore;--> statement-breakpoint
DROP POLICY set_status ON chore_day;--> statement-breakpoint
DROP POLICY change_status ON chore_day;--> statement-breakpoint
DROP POLICY assign ON chore_assignment;--> statement-breakpoint
DROP POLICY reassign ON chore_assignment;--> statement-breakpoint
DROP POLICY back_to_usual ON chore_assignment;--> statement-breakpoint
DROP FUNCTION app_chore_assignee(uuid, date);--> statement-breakpoint
ALTER TABLE "chore" DROP CONSTRAINT "chore_assignee_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "chore_assignment" DROP CONSTRAINT "chore_assignment_assignee_id_user_id_fk";
--> statement-breakpoint
DROP INDEX "chore_assignee_idx";--> statement-breakpoint
DROP INDEX "chore_assignment_assignee_idx";--> statement-breakpoint
ALTER TABLE "chore" DROP COLUMN "assignee_id";--> statement-breakpoint
ALTER TABLE "chore_assignment" DROP COLUMN "assignee_id";--> statement-breakpoint

-- Who does one time of a repeating chore: that time's own people if they were
-- picked, else the chore's usual people. Read as the owner so policies on
-- chore_day and chore_assignment can use it without running into each other.
CREATE FUNCTION app_chore_assignees(chore uuid, on_day date) RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT CASE WHEN a.chore_id IS NOT NULL THEN a.assignee_ids ELSE c.assignee_ids END
  FROM chore c LEFT JOIN chore_assignment a ON a.chore_id = c.id AND a.day = on_day
  WHERE c.id = chore
$$;--> statement-breakpoint

-- Anyone at home can take a chore nobody has yet ("I'll cook"), and let go
-- of one they're on. The owner and adults can still change anything (policy
-- "change" in 0032). The route allows only those changes to the people.
CREATE POLICY take ON chore FOR UPDATE TO homefarer_app
  USING (app_in_household(household_id) AND cardinality(assignee_ids) = 0)
  WITH CHECK (app_in_household(household_id) AND assignee_ids = ARRAY[app_user()]);--> statement-breakpoint
CREATE POLICY let_go ON chore FOR UPDATE TO homefarer_app
  USING (app_in_household(household_id) AND app_user() = ANY(assignee_ids))
  WITH CHECK (app_in_household(household_id) AND NOT app_user() = ANY(assignee_ids));--> statement-breakpoint

-- Setting how a time went: anyone doing it (one tick counts for everyone on
-- it), the owner and adults, or anyone while nobody has it.
CREATE POLICY set_status ON chore_day FOR INSERT TO homefarer_app
  WITH CHECK (status_by = app_user() AND EXISTS (
    SELECT 1 FROM chore c WHERE c.id = chore_id AND (
      cardinality(app_chore_assignees(c.id, day)) = 0
      OR app_user() = ANY(app_chore_assignees(c.id, day))
      OR app_manages_household(c.household_id)
    )
  ));--> statement-breakpoint
CREATE POLICY change_status ON chore_day FOR UPDATE TO homefarer_app
  USING (EXISTS (SELECT 1 FROM chore c WHERE c.id = chore_id))
  WITH CHECK (status_by = app_user() AND EXISTS (
    SELECT 1 FROM chore c WHERE c.id = chore_id AND (
      cardinality(app_chore_assignees(c.id, day)) = 0
      OR app_user() = ANY(app_chore_assignees(c.id, day))
      OR app_manages_household(c.household_id)
    )
  ));--> statement-breakpoint

-- The owner and adults pick anyone for a time, or go back to the usual
-- people; anyone else can take a time nobody has, or let go of their part.
CREATE POLICY assign ON chore_assignment FOR INSERT TO homefarer_app
  WITH CHECK (EXISTS (
    SELECT 1 FROM chore c WHERE c.id = chore_id AND (
      app_manages_household(c.household_id)
      OR (chore_assignment.assignee_ids = ARRAY[app_user()] AND cardinality(c.assignee_ids) = 0)
      OR (app_user() = ANY(c.assignee_ids) AND chore_assignment.assignee_ids = array_remove(c.assignee_ids, app_user()))
    )
  ));--> statement-breakpoint
CREATE POLICY reassign ON chore_assignment FOR UPDATE TO homefarer_app
  USING (EXISTS (
    SELECT 1 FROM chore c WHERE c.id = chore_id AND (
      app_manages_household(c.household_id)
      OR cardinality(chore_assignment.assignee_ids) = 0
      OR app_user() = ANY(chore_assignment.assignee_ids)
    )
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM chore c WHERE c.id = chore_id AND (
      app_manages_household(c.household_id)
      OR chore_assignment.assignee_ids = ARRAY[app_user()]
      OR NOT app_user() = ANY(chore_assignment.assignee_ids)
    )
  ));--> statement-breakpoint
CREATE POLICY back_to_usual ON chore_assignment FOR DELETE TO homefarer_app
  USING (
    app_user() = ANY(assignee_ids)
    OR EXISTS (SELECT 1 FROM chore c WHERE c.id = chore_id AND app_manages_household(c.household_id))
  );
