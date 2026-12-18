-- A household's own words for the spelling check on lists. Everyone in the
-- household sees, adds and removes them.
GRANT SELECT, INSERT, DELETE ON household_word TO homefarer_app;--> statement-breakpoint
ALTER TABLE household_word ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY members ON household_word FOR SELECT TO homefarer_app
  USING (app_in_household(household_id));--> statement-breakpoint
CREATE POLICY add ON household_word FOR INSERT TO homefarer_app
  WITH CHECK (app_in_household(household_id) AND added_by = app_user());--> statement-breakpoint
CREATE POLICY remove ON household_word FOR DELETE TO homefarer_app
  USING (app_in_household(household_id));
