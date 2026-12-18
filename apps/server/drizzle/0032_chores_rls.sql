-- Chores belong to the household: everyone in it sees them, and the owner and
-- adults set them up, change and remove them.
GRANT USAGE ON TYPE chore_status TO homefarer_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON chore TO homefarer_app;--> statement-breakpoint
ALTER TABLE chore ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY household ON chore FOR SELECT TO homefarer_app
  USING (app_in_household(household_id));--> statement-breakpoint
CREATE POLICY add ON chore FOR INSERT TO homefarer_app
  WITH CHECK (app_manages_household(household_id));--> statement-breakpoint
CREATE POLICY change ON chore FOR UPDATE TO homefarer_app
  USING (app_manages_household(household_id)) WITH CHECK (app_manages_household(household_id));--> statement-breakpoint
CREATE POLICY remove ON chore FOR DELETE TO homefarer_app
  USING (app_manages_household(household_id));--> statement-breakpoint

-- Each time a chore comes up: everyone at home sees how it went. The person
-- it's assigned to, the owner and adults set its status (anyone, while
-- nobody is assigned).
GRANT SELECT, INSERT, UPDATE ON chore_day TO homefarer_app;--> statement-breakpoint
ALTER TABLE chore_day ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY household ON chore_day FOR SELECT TO homefarer_app
  USING (EXISTS (SELECT 1 FROM chore c WHERE c.id = chore_id));--> statement-breakpoint
CREATE POLICY set_status ON chore_day FOR INSERT TO homefarer_app
  WITH CHECK (status_by = app_user() AND EXISTS (
    SELECT 1 FROM chore c WHERE c.id = chore_id
      AND (c.assignee_id IS NULL OR c.assignee_id = app_user() OR app_manages_household(c.household_id))
  ));--> statement-breakpoint
CREATE POLICY change_status ON chore_day FOR UPDATE TO homefarer_app
  USING (EXISTS (SELECT 1 FROM chore c WHERE c.id = chore_id))
  WITH CHECK (status_by = app_user() AND EXISTS (
    SELECT 1 FROM chore c WHERE c.id = chore_id
      AND (c.assignee_id IS NULL OR c.assignee_id = app_user() OR app_manages_household(c.household_id))
  ));--> statement-breakpoint

-- Comments: everyone at home reads and writes them; people remove their own.
GRANT SELECT, INSERT, DELETE ON chore_comment TO homefarer_app;--> statement-breakpoint
ALTER TABLE chore_comment ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY household ON chore_comment FOR SELECT TO homefarer_app
  USING (EXISTS (SELECT 1 FROM chore c WHERE c.id = chore_id));--> statement-breakpoint
CREATE POLICY write ON chore_comment FOR INSERT TO homefarer_app
  WITH CHECK (author_id = app_user() AND EXISTS (SELECT 1 FROM chore c WHERE c.id = chore_id));--> statement-breakpoint
CREATE POLICY remove_own ON chore_comment FOR DELETE TO homefarer_app
  USING (author_id = app_user());
