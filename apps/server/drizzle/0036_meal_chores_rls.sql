-- Anyone at home can take a chore nobody has yet ("I'll cook"), and let go
-- of one that's theirs. The owner and adults can still change anything
-- (policy "change" in 0032). The route allows only the assignee to change.
CREATE POLICY take ON chore FOR UPDATE TO homefarer_app
  USING (app_in_household(household_id) AND assignee_id IS NULL)
  WITH CHECK (app_in_household(household_id) AND assignee_id = app_user());--> statement-breakpoint
CREATE POLICY let_go ON chore FOR UPDATE TO homefarer_app
  USING (app_in_household(household_id) AND assignee_id = app_user())
  WITH CHECK (app_in_household(household_id) AND assignee_id IS NULL);
