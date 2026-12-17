-- Everyone in a household sees its pets; only the owner and adults add or
-- remove them, the same rule as inviting people.
CREATE OR REPLACE FUNCTION app_manages_household(household text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM member
    WHERE member.organization_id = household AND member.user_id = app_user() AND member.role IN ('owner', 'adult')
  )
$$;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON household_pet TO homefarer_app;--> statement-breakpoint
ALTER TABLE household_pet ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY members ON household_pet FOR SELECT TO homefarer_app
  USING (app_in_household(household_id));--> statement-breakpoint
CREATE POLICY add ON household_pet FOR INSERT TO homefarer_app
  WITH CHECK (app_manages_household(household_id) AND added_by = app_user());--> statement-breakpoint
CREATE POLICY remove ON household_pet FOR DELETE TO homefarer_app
  USING (app_manages_household(household_id));
