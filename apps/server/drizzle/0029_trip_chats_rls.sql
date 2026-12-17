-- A trip's chat is read by the whole household, like the household chat.
-- (Compared as text: the 'trip' value is new in this same transaction.)
DROP POLICY members ON chat;--> statement-breakpoint
CREATE POLICY members ON chat FOR ALL TO homefarer_app
  USING (app_in_household(household_id) AND (
    kind::text IN ('household', 'trip') OR created_by = app_user()
    OR app_in_chat(id)
  ))
  WITH CHECK (app_in_household(household_id));--> statement-breakpoint
-- Late additions belong to the household. Anyone in it can ask; the person
-- who asked can take it back, and the shopper adds it or says no.
GRANT USAGE ON TYPE trip_request_status TO homefarer_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON trip_request TO homefarer_app;--> statement-breakpoint
ALTER TABLE trip_request ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY household ON trip_request FOR SELECT TO homefarer_app
  USING (app_in_household(household_id));--> statement-breakpoint
CREATE POLICY ask ON trip_request FOR INSERT TO homefarer_app
  WITH CHECK (requested_by = app_user() AND app_in_household(household_id)
    AND EXISTS (SELECT 1 FROM shopping_trip t WHERE t.id = trip_id AND t.household_id = trip_request.household_id));--> statement-breakpoint
CREATE POLICY decide ON trip_request FOR UPDATE TO homefarer_app
  USING (app_in_household(household_id) AND (
    requested_by = app_user()
    OR EXISTS (SELECT 1 FROM shopping_trip t WHERE t.id = trip_id AND t.shopper_id = app_user())
  ))
  WITH CHECK (app_in_household(household_id));
