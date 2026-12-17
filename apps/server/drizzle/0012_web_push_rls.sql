-- Each person sees and manages only their own devices' push subscriptions.
-- server_key (the Web Push signing key) gets no grant at all: only the
-- server's own connection can read it.
GRANT SELECT, INSERT, UPDATE, DELETE ON push_subscription TO homefarer_app;--> statement-breakpoint
ALTER TABLE push_subscription ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY own ON push_subscription FOR ALL TO homefarer_app
  USING (user_id = app_user())
  WITH CHECK (user_id = app_user());
