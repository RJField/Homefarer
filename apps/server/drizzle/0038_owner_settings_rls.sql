-- The owner runs the household: only they change its settings, its pets, its
-- staples, and remove its own words. Everyone in it still sees them, and
-- anyone can still add a word by keeping a spelling on a list. Chores stay
-- with the owner and adults (app_manages_household).
CREATE OR REPLACE FUNCTION app_owns_household(household text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM member
    WHERE member.organization_id = household AND member.user_id = app_user() AND member.role = 'owner'
  )
$$;--> statement-breakpoint
ALTER POLICY add ON household_setting
  WITH CHECK (app_owns_household(household_id) AND updated_by = app_user());--> statement-breakpoint
ALTER POLICY change ON household_setting
  USING (app_owns_household(household_id)) WITH CHECK (app_owns_household(household_id) AND updated_by = app_user());--> statement-breakpoint
ALTER POLICY add ON household_pet
  WITH CHECK (app_owns_household(household_id) AND added_by = app_user());--> statement-breakpoint
ALTER POLICY remove ON household_pet
  USING (app_owns_household(household_id));--> statement-breakpoint
ALTER POLICY restyle ON household_pet
  USING (app_owns_household(household_id)) WITH CHECK (app_owns_household(household_id));--> statement-breakpoint
ALTER POLICY add ON household_ingredient
  WITH CHECK (app_owns_household(household_id) AND added_by = app_user());--> statement-breakpoint
ALTER POLICY change ON household_ingredient
  USING (app_owns_household(household_id)) WITH CHECK (app_owns_household(household_id) AND added_by = app_user());--> statement-breakpoint
ALTER POLICY remove ON household_ingredient
  USING (app_owns_household(household_id));--> statement-breakpoint
ALTER POLICY remove ON household_word
  USING (app_owns_household(household_id));
