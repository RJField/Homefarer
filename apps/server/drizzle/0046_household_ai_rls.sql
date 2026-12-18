-- Where a household's AI comes from. Everyone in the household reads it, as
-- every AI call they make goes through it; the API shows it only to the owner
-- and never sends the key back. Only the owner changes it.
GRANT SELECT, INSERT, UPDATE, DELETE ON household_ai TO homefarer_app;--> statement-breakpoint
ALTER TABLE household_ai ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY members ON household_ai FOR SELECT TO homefarer_app
  USING (app_in_household(household_id));--> statement-breakpoint
CREATE POLICY add ON household_ai FOR INSERT TO homefarer_app
  WITH CHECK (app_owns_household(household_id) AND updated_by = app_user());--> statement-breakpoint
CREATE POLICY change ON household_ai FOR UPDATE TO homefarer_app
  USING (app_owns_household(household_id)) WITH CHECK (app_owns_household(household_id) AND updated_by = app_user());--> statement-breakpoint
CREATE POLICY remove ON household_ai FOR DELETE TO homefarer_app
  USING (app_owns_household(household_id));
