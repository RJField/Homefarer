-- Household settings. Everyone in the household sees them; the owner and
-- adults change them.
GRANT SELECT, INSERT, UPDATE ON household_setting TO homefarer_app;--> statement-breakpoint
ALTER TABLE household_setting ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY members ON household_setting FOR SELECT TO homefarer_app
  USING (app_in_household(household_id));--> statement-breakpoint
CREATE POLICY add ON household_setting FOR INSERT TO homefarer_app
  WITH CHECK (app_manages_household(household_id) AND updated_by = app_user());--> statement-breakpoint
CREATE POLICY change ON household_setting FOR UPDATE TO homefarer_app
  USING (app_manages_household(household_id)) WITH CHECK (app_manages_household(household_id) AND updated_by = app_user());
