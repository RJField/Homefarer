-- A household's ingredient categories, such as its staples. Everyone in the
-- household sees, adds and removes them, children included.
GRANT USAGE ON TYPE ingredient_category TO homefarer_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON household_ingredient TO homefarer_app;--> statement-breakpoint
ALTER TABLE household_ingredient ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY members ON household_ingredient FOR SELECT TO homefarer_app
  USING (app_in_household(household_id));--> statement-breakpoint
CREATE POLICY add ON household_ingredient FOR INSERT TO homefarer_app
  WITH CHECK (app_in_household(household_id) AND added_by = app_user());--> statement-breakpoint
CREATE POLICY change ON household_ingredient FOR UPDATE TO homefarer_app
  USING (app_in_household(household_id)) WITH CHECK (app_in_household(household_id) AND added_by = app_user());--> statement-breakpoint
CREATE POLICY remove ON household_ingredient FOR DELETE TO homefarer_app
  USING (app_in_household(household_id));
