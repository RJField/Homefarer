-- Who does one time of a repeating chore: that time's own person if one was
-- picked, else the chore's usual person. Read as the owner so policies on
-- chore_day and chore_assignment can use it without running into each other.
CREATE OR REPLACE FUNCTION app_chore_assignee(chore uuid, on_day date) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT CASE WHEN a.chore_id IS NOT NULL THEN a.assignee_id ELSE c.assignee_id END
  FROM chore c LEFT JOIN chore_assignment a ON a.chore_id = c.id AND a.day = on_day
  WHERE c.id = chore
$$;--> statement-breakpoint

-- Setting how a time went now follows that time's person.
DROP POLICY set_status ON chore_day;--> statement-breakpoint
DROP POLICY change_status ON chore_day;--> statement-breakpoint
CREATE POLICY set_status ON chore_day FOR INSERT TO homefarer_app
  WITH CHECK (status_by = app_user() AND EXISTS (
    SELECT 1 FROM chore c WHERE c.id = chore_id
      AND (coalesce(app_chore_assignee(c.id, day), app_user()) = app_user() OR app_manages_household(c.household_id))
  ));--> statement-breakpoint
CREATE POLICY change_status ON chore_day FOR UPDATE TO homefarer_app
  USING (EXISTS (SELECT 1 FROM chore c WHERE c.id = chore_id))
  WITH CHECK (status_by = app_user() AND EXISTS (
    SELECT 1 FROM chore c WHERE c.id = chore_id
      AND (coalesce(app_chore_assignee(c.id, day), app_user()) = app_user() OR app_manages_household(c.household_id))
  ));--> statement-breakpoint

-- Everyone at home sees who does which time. The owner and adults pick anyone
-- or go back to the usual person; anyone else can take a time nobody has, or
-- let go of their own.
GRANT SELECT, INSERT, UPDATE, DELETE ON chore_assignment TO homefarer_app;--> statement-breakpoint
ALTER TABLE chore_assignment ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY household ON chore_assignment FOR SELECT TO homefarer_app
  USING (EXISTS (SELECT 1 FROM chore c WHERE c.id = chore_id));--> statement-breakpoint
CREATE POLICY assign ON chore_assignment FOR INSERT TO homefarer_app
  WITH CHECK (EXISTS (
    SELECT 1 FROM chore c WHERE c.id = chore_id AND (
      app_manages_household(c.household_id)
      OR (chore_assignment.assignee_id = app_user() AND c.assignee_id IS NULL)
      OR (chore_assignment.assignee_id IS NULL AND c.assignee_id = app_user())
    )
  ));--> statement-breakpoint
CREATE POLICY reassign ON chore_assignment FOR UPDATE TO homefarer_app
  USING (EXISTS (
    SELECT 1 FROM chore c WHERE c.id = chore_id
      AND (app_manages_household(c.household_id) OR chore_assignment.assignee_id IS NULL OR chore_assignment.assignee_id = app_user())
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM chore c WHERE c.id = chore_id
      AND (app_manages_household(c.household_id) OR chore_assignment.assignee_id IS NULL OR chore_assignment.assignee_id = app_user())
  ));--> statement-breakpoint
CREATE POLICY back_to_usual ON chore_assignment FOR DELETE TO homefarer_app
  USING (
    assignee_id = app_user()
    OR EXISTS (SELECT 1 FROM chore c WHERE c.id = chore_id AND app_manages_household(c.household_id))
  );
