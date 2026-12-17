-- Row-level security: a second lock behind the checks in the app code.
--
-- Every signed-in request runs in a transaction as the role homefarer_app,
-- with app.user_id set to the signed-in person (see src/db/request.ts).
-- Postgres then only shows and changes rows that person may see, the same
-- rules as src/access.ts, so one missed check in a route can't leak private
-- data. The server's own work (sign-in, calendar sync in the background,
-- read-only share links) runs as the owner and isn't limited.

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'homefarer_app') THEN
    CREATE ROLE homefarer_app NOLOGIN;
  END IF;
END $$;--> statement-breakpoint
GRANT homefarer_app TO CURRENT_USER;--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO homefarer_app;--> statement-breakpoint
GRANT USAGE ON TYPE visibility, shopping_list_kind, list_item_source, meal_slot, chat_kind, share_link_type TO homefarer_app;--> statement-breakpoint

-- Sign-in tables: only what the app reads, never passwords or tokens.
GRANT SELECT ON member, organization TO homefarer_app;--> statement-breakpoint
GRANT SELECT (id, name, email, image) ON "user" TO homefarer_app;--> statement-breakpoint
GRANT SELECT (id, user_id, provider_id, scope) ON account TO homefarer_app;--> statement-breakpoint

GRANT SELECT, INSERT, UPDATE, DELETE ON
  shopping_list, list_item, recipe, recipe_ingredient, item_share, meal_plan_entry, household_event,
  checkin, checkin_message, calendar_link, chat, chat_member, chat_read, chat_message, share_link
  TO homefarer_app;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app_user() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('app.user_id', true), '')
$$;--> statement-breakpoint

-- These two read member and item_share as the owner (SECURITY DEFINER), so
-- policies that use them don't run into each other's policies.
CREATE OR REPLACE FUNCTION app_in_household(household text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM member WHERE member.organization_id = household AND member.user_id = app_user())
$$;--> statement-breakpoint

-- Mirrors canView in packages/shared/src/sharing.ts.
CREATE OR REPLACE FUNCTION app_can_view(item_type text, item_id uuid, owner text, household text, vis visibility)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT owner = app_user()
    OR (household IS NOT NULL AND app_in_household(household) AND (
      vis = 'household'
      OR (vis = 'members' AND EXISTS (
        SELECT 1 FROM item_share s WHERE s.item_type = $1 AND s.item_id = $2 AND s.user_id = app_user()
      ))
    ))
$$;--> statement-breakpoint

-- Shareable items. Seeing an item is also what allows changing it (children
-- included); who may delete it or change its sharing is checked in the app.
ALTER TABLE shopping_list ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY visible ON shopping_list FOR ALL TO homefarer_app
  USING (app_can_view('shopping_list', id, owner_id, household_id, visibility))
  WITH CHECK (app_can_view('shopping_list', id, owner_id, household_id, visibility));--> statement-breakpoint

ALTER TABLE recipe ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY visible ON recipe FOR ALL TO homefarer_app
  USING (app_can_view('recipe', id, owner_id, household_id, visibility))
  WITH CHECK (app_can_view('recipe', id, owner_id, household_id, visibility));--> statement-breakpoint

ALTER TABLE meal_plan_entry ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY visible ON meal_plan_entry FOR ALL TO homefarer_app
  USING (app_can_view('meal_plan', id, owner_id, household_id, visibility))
  WITH CHECK (app_can_view('meal_plan', id, owner_id, household_id, visibility));--> statement-breakpoint

ALTER TABLE household_event ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY visible ON household_event FOR ALL TO homefarer_app
  USING (app_can_view('event', id, owner_id, household_id, visibility))
  WITH CHECK (app_can_view('event', id, owner_id, household_id, visibility));--> statement-breakpoint

-- Parts of an item follow the item.
ALTER TABLE list_item ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY visible ON list_item FOR ALL TO homefarer_app
  USING (EXISTS (SELECT 1 FROM shopping_list l WHERE l.id = list_id))
  WITH CHECK (EXISTS (SELECT 1 FROM shopping_list l WHERE l.id = list_id));--> statement-breakpoint

ALTER TABLE recipe_ingredient ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY visible ON recipe_ingredient FOR ALL TO homefarer_app
  USING (EXISTS (SELECT 1 FROM recipe r WHERE r.id = recipe_id))
  WITH CHECK (EXISTS (SELECT 1 FROM recipe r WHERE r.id = recipe_id));--> statement-breakpoint

-- Share lists: anyone in the household may read them (needed to work out who
-- sees what); only someone who sees the item may change them.
ALTER TABLE item_share ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY readable ON item_share FOR SELECT TO homefarer_app USING (
  user_id = app_user()
  OR (item_type = 'shopping_list' AND EXISTS (SELECT 1 FROM shopping_list x WHERE x.id = item_id))
  OR (item_type = 'recipe' AND EXISTS (SELECT 1 FROM recipe x WHERE x.id = item_id))
  OR (item_type = 'meal_plan' AND EXISTS (SELECT 1 FROM meal_plan_entry x WHERE x.id = item_id))
  OR (item_type = 'event' AND EXISTS (SELECT 1 FROM household_event x WHERE x.id = item_id))
);--> statement-breakpoint
CREATE POLICY add ON item_share FOR INSERT TO homefarer_app WITH CHECK (
  (item_type = 'shopping_list' AND EXISTS (SELECT 1 FROM shopping_list x WHERE x.id = item_id))
    OR (item_type = 'recipe' AND EXISTS (SELECT 1 FROM recipe x WHERE x.id = item_id))
    OR (item_type = 'meal_plan' AND EXISTS (SELECT 1 FROM meal_plan_entry x WHERE x.id = item_id))
    OR (item_type = 'event' AND EXISTS (SELECT 1 FROM household_event x WHERE x.id = item_id))
);--> statement-breakpoint
CREATE POLICY remove ON item_share FOR DELETE TO homefarer_app USING (
  (item_type = 'shopping_list' AND EXISTS (SELECT 1 FROM shopping_list x WHERE x.id = item_id))
    OR (item_type = 'recipe' AND EXISTS (SELECT 1 FROM recipe x WHERE x.id = item_id))
    OR (item_type = 'meal_plan' AND EXISTS (SELECT 1 FROM meal_plan_entry x WHERE x.id = item_id))
    OR (item_type = 'event' AND EXISTS (SELECT 1 FROM household_event x WHERE x.id = item_id))
);--> statement-breakpoint

-- The weekly check-in belongs to the household.
ALTER TABLE checkin ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY household ON checkin FOR ALL TO homefarer_app
  USING (app_in_household(household_id)) WITH CHECK (app_in_household(household_id));--> statement-breakpoint
ALTER TABLE checkin_message ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY household ON checkin_message FOR ALL TO homefarer_app
  USING (EXISTS (SELECT 1 FROM checkin c WHERE c.id = checkin_id))
  WITH CHECK (EXISTS (SELECT 1 FROM checkin c WHERE c.id = checkin_id));--> statement-breakpoint

-- Chats: the household chat is for the whole household, others for their members.
CREATE OR REPLACE FUNCTION app_in_chat(chat uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM chat_member m WHERE m.chat_id = chat AND m.user_id = app_user())
$$;--> statement-breakpoint
ALTER TABLE chat ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY members ON chat FOR ALL TO homefarer_app
  USING (app_in_household(household_id) AND (
    kind = 'household' OR created_by = app_user()
    OR app_in_chat(id)
  ))
  WITH CHECK (app_in_household(household_id));--> statement-breakpoint
ALTER TABLE chat_member ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Who is in a chat is visible to people in the same household; that's also what the chat policy reads.
CREATE POLICY members ON chat_member FOR SELECT TO homefarer_app
  USING (user_id = app_user() OR EXISTS (
    SELECT 1 FROM member a JOIN member b ON a.organization_id = b.organization_id
    WHERE a.user_id = app_user() AND b.user_id = chat_member.user_id
  ));--> statement-breakpoint
CREATE POLICY add ON chat_member FOR INSERT TO homefarer_app
  WITH CHECK (EXISTS (SELECT 1 FROM chat c WHERE c.id = chat_id));--> statement-breakpoint
CREATE POLICY remove ON chat_member FOR DELETE TO homefarer_app
  USING (EXISTS (SELECT 1 FROM chat c WHERE c.id = chat_id));--> statement-breakpoint
ALTER TABLE chat_message ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY members ON chat_message FOR ALL TO homefarer_app
  USING (EXISTS (SELECT 1 FROM chat c WHERE c.id = chat_id))
  WITH CHECK (author_id = app_user() AND EXISTS (SELECT 1 FROM chat c WHERE c.id = chat_id));--> statement-breakpoint
ALTER TABLE chat_read ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY own ON chat_read FOR ALL TO homefarer_app
  USING (user_id = app_user()) WITH CHECK (user_id = app_user());--> statement-breakpoint

-- A share link is managed by people who can see what it points to.
ALTER TABLE share_link ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY item ON share_link FOR ALL TO homefarer_app
  USING (
    (item_type = 'recipe' AND EXISTS (SELECT 1 FROM recipe r WHERE r.id = item_id))
    OR (item_type = 'list' AND EXISTS (SELECT 1 FROM shopping_list l WHERE l.id = item_id))
  )
  WITH CHECK (
    (item_type = 'recipe' AND EXISTS (SELECT 1 FROM recipe r WHERE r.id = item_id))
    OR (item_type = 'list' AND EXISTS (SELECT 1 FROM shopping_list l WHERE l.id = item_id))
  );--> statement-breakpoint

-- A person's own calendar link.
ALTER TABLE calendar_link ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY own ON calendar_link FOR ALL TO homefarer_app
  USING (user_id = app_user()) WITH CHECK (user_id = app_user());
