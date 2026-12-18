-- A planning cycle's reset belongs to the household: whoever in it opens the
-- app first in a new cycle records that the lists were reset.
GRANT SELECT, INSERT, UPDATE ON plan_cycle_reset TO homefarer_app;--> statement-breakpoint
ALTER TABLE plan_cycle_reset ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY household ON plan_cycle_reset FOR ALL TO homefarer_app
  USING (app_in_household(household_id)) WITH CHECK (app_in_household(household_id) AND reset_by = app_user());
