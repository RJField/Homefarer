-- Meal suggestions belong to the household. Anyone in it can see them and
-- suggest one; only the person who suggested a meal can decide on it.
GRANT USAGE ON TYPE meal_proposal_status, meal_vote_choice TO homefarer_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON meal_proposal TO homefarer_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON meal_vote TO homefarer_app;--> statement-breakpoint
ALTER TABLE meal_proposal ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY household ON meal_proposal FOR SELECT TO homefarer_app
  USING (app_in_household(household_id));--> statement-breakpoint
CREATE POLICY suggest ON meal_proposal FOR INSERT TO homefarer_app
  WITH CHECK (proposed_by = app_user() AND app_in_household(household_id));--> statement-breakpoint
CREATE POLICY decide ON meal_proposal FOR UPDATE TO homefarer_app
  USING (proposed_by = app_user() AND app_in_household(household_id))
  WITH CHECK (proposed_by = app_user() AND app_in_household(household_id));--> statement-breakpoint
-- Everyone in the household sees the votes; each person only casts their own.
ALTER TABLE meal_vote ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY household ON meal_vote FOR SELECT TO homefarer_app
  USING (EXISTS (SELECT 1 FROM meal_proposal p WHERE p.id = proposal_id));--> statement-breakpoint
CREATE POLICY own ON meal_vote FOR INSERT TO homefarer_app
  WITH CHECK (user_id = app_user() AND EXISTS (SELECT 1 FROM meal_proposal p WHERE p.id = proposal_id));--> statement-breakpoint
CREATE POLICY change ON meal_vote FOR UPDATE TO homefarer_app
  USING (user_id = app_user()) WITH CHECK (user_id = app_user());--> statement-breakpoint
CREATE POLICY remove ON meal_vote FOR DELETE TO homefarer_app
  USING (user_id = app_user());
