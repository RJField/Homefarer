-- What the household bought. Everyone in the household can tick things off, so
-- everyone adds rows, as themselves, and takes one back by unticking.
GRANT SELECT, INSERT, DELETE ON purchase TO homefarer_app;--> statement-breakpoint
ALTER TABLE purchase ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY members ON purchase FOR SELECT TO homefarer_app
  USING (app_in_household(household_id));--> statement-breakpoint
CREATE POLICY add ON purchase FOR INSERT TO homefarer_app
  WITH CHECK (app_in_household(household_id) AND bought_by = app_user());--> statement-breakpoint
CREATE POLICY remove ON purchase FOR DELETE TO homefarer_app
  USING (app_in_household(household_id));
