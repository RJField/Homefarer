-- Dietary needs. A person's needs are theirs alone to change, and visible to
-- everyone they share a household with, so the family's meal plan can warn
-- about meals that clash with them.
GRANT SELECT, INSERT, UPDATE ON dietary_need TO homefarer_app;--> statement-breakpoint
ALTER TABLE dietary_need ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY seen ON dietary_need FOR SELECT TO homefarer_app
  USING (user_id = app_user() OR app_shares_household(user_id));--> statement-breakpoint
CREATE POLICY own ON dietary_need FOR INSERT TO homefarer_app
  WITH CHECK (user_id = app_user());--> statement-breakpoint
CREATE POLICY change ON dietary_need FOR UPDATE TO homefarer_app
  USING (user_id = app_user()) WITH CHECK (user_id = app_user());
