-- Shopping trips belong to the household: everyone in it sees who is out
-- shopping. Only the shopper starts or ends their own trip.
GRANT SELECT, INSERT, UPDATE ON shopping_trip TO homefarer_app;--> statement-breakpoint
ALTER TABLE shopping_trip ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY household ON shopping_trip FOR SELECT TO homefarer_app
  USING (app_in_household(household_id));--> statement-breakpoint
CREATE POLICY start ON shopping_trip FOR INSERT TO homefarer_app
  WITH CHECK (shopper_id = app_user() AND app_in_household(household_id));--> statement-breakpoint
CREATE POLICY finish ON shopping_trip FOR UPDATE TO homefarer_app
  USING (shopper_id = app_user()) WITH CHECK (shopper_id = app_user() AND app_in_household(household_id));--> statement-breakpoint
-- Each person's notification choices are their own. Sending reads them as the server.
GRANT SELECT, INSERT, UPDATE ON notification_setting TO homefarer_app;--> statement-breakpoint
ALTER TABLE notification_setting ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY own ON notification_setting FOR ALL TO homefarer_app
  USING (user_id = app_user()) WITH CHECK (user_id = app_user());
