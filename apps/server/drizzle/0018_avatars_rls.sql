-- Avatars. A person's avatar is theirs alone to change, and visible to
-- everyone they share a household with. A pet's avatar is changed by the
-- owner and adults, the same people who add and remove pets.
CREATE OR REPLACE FUNCTION app_shares_household(other text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM member mine
    JOIN member theirs ON theirs.organization_id = mine.organization_id
    WHERE mine.user_id = app_user() AND theirs.user_id = other
  )
$$;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON user_avatar TO homefarer_app;--> statement-breakpoint
ALTER TABLE user_avatar ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY seen ON user_avatar FOR SELECT TO homefarer_app
  USING (user_id = app_user() OR app_shares_household(user_id));--> statement-breakpoint
CREATE POLICY own ON user_avatar FOR INSERT TO homefarer_app
  WITH CHECK (user_id = app_user());--> statement-breakpoint
CREATE POLICY change ON user_avatar FOR UPDATE TO homefarer_app
  USING (user_id = app_user()) WITH CHECK (user_id = app_user());--> statement-breakpoint
GRANT UPDATE (avatar) ON household_pet TO homefarer_app;--> statement-breakpoint
CREATE POLICY restyle ON household_pet FOR UPDATE TO homefarer_app
  USING (app_manages_household(household_id)) WITH CHECK (app_manages_household(household_id));
