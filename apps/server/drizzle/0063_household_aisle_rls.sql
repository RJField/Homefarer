-- Where the household finds things in its shop. Everyone in it can move
-- something, as themselves.
GRANT SELECT, INSERT, UPDATE ON household_aisle TO homefarer_app;--> statement-breakpoint
ALTER TABLE household_aisle ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY members ON household_aisle FOR SELECT TO homefarer_app
  USING (app_in_household(household_id));--> statement-breakpoint
CREATE POLICY add ON household_aisle FOR INSERT TO homefarer_app
  WITH CHECK (app_in_household(household_id) AND added_by = app_user());--> statement-breakpoint
CREATE POLICY change ON household_aisle FOR UPDATE TO homefarer_app
  USING (app_in_household(household_id)) WITH CHECK (app_in_household(household_id) AND added_by = app_user());
