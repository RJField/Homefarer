-- Diet goals are a person's own. They see and change their own; people they
-- share a household with see them only when they chose to share them.
GRANT SELECT, INSERT, UPDATE, DELETE ON diet_goal TO homefarer_app;--> statement-breakpoint
ALTER TABLE diet_goal ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY seen ON diet_goal FOR SELECT TO homefarer_app
  USING (user_id = app_user() OR (shared AND app_shares_household(user_id)));--> statement-breakpoint
CREATE POLICY own ON diet_goal FOR INSERT TO homefarer_app
  WITH CHECK (user_id = app_user());--> statement-breakpoint
CREATE POLICY change ON diet_goal FOR UPDATE TO homefarer_app
  USING (user_id = app_user()) WITH CHECK (user_id = app_user());--> statement-breakpoint
CREATE POLICY remove ON diet_goal FOR DELETE TO homefarer_app
  USING (user_id = app_user());--> statement-breakpoint
-- Treat and skipped marks on meals are only ever their owner's.
ALTER TABLE diet_meal_mark ADD CONSTRAINT diet_meal_mark_mark_check CHECK (mark IN ('treat', 'skipped'));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON diet_meal_mark TO homefarer_app;--> statement-breakpoint
ALTER TABLE diet_meal_mark ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY own ON diet_meal_mark FOR ALL TO homefarer_app
  USING (user_id = app_user()) WITH CHECK (user_id = app_user());
