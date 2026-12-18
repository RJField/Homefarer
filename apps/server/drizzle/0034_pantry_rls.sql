-- The household pantry. Everyone in the household sees and changes it,
-- children included: anyone can say the milk ran out.
GRANT SELECT, INSERT, UPDATE, DELETE ON pantry_item TO homefarer_app;--> statement-breakpoint
ALTER TABLE pantry_item ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY members ON pantry_item FOR SELECT TO homefarer_app
  USING (app_in_household(household_id));--> statement-breakpoint
CREATE POLICY add ON pantry_item FOR INSERT TO homefarer_app
  WITH CHECK (app_in_household(household_id) AND updated_by = app_user());--> statement-breakpoint
CREATE POLICY change ON pantry_item FOR UPDATE TO homefarer_app
  USING (app_in_household(household_id)) WITH CHECK (app_in_household(household_id) AND updated_by = app_user());--> statement-breakpoint
CREATE POLICY remove ON pantry_item FOR DELETE TO homefarer_app
  USING (app_in_household(household_id));
