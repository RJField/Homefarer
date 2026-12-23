-- Texting people outside the household. Adults keep the numbers and do the
-- asking; whoever can see an event sees who was asked and what they said.
GRANT USAGE ON TYPE text_request_status, text_direction, text_state TO homefarer_app;--> statement-breakpoint

GRANT SELECT, INSERT, DELETE ON outside_contact TO homefarer_app;--> statement-breakpoint
ALTER TABLE outside_contact ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY adults ON outside_contact FOR SELECT TO homefarer_app
  USING (app_manages_household(household_id));--> statement-breakpoint
CREATE POLICY add ON outside_contact FOR INSERT TO homefarer_app
  WITH CHECK (app_manages_household(household_id) AND added_by = app_user());--> statement-breakpoint
CREATE POLICY remove ON outside_contact FOR DELETE TO homefarer_app
  USING (app_manages_household(household_id));--> statement-breakpoint

-- The event's own policy decides whether its requests can be seen.
GRANT SELECT, INSERT ON text_request TO homefarer_app;--> statement-breakpoint
GRANT UPDATE (status, answered_at) ON text_request TO homefarer_app;--> statement-breakpoint
ALTER TABLE text_request ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY visible ON text_request FOR SELECT TO homefarer_app
  USING (app_in_household(household_id) AND EXISTS (SELECT 1 FROM household_event e WHERE e.id = event_id));--> statement-breakpoint
CREATE POLICY ask ON text_request FOR INSERT TO homefarer_app
  WITH CHECK (
    app_manages_household(household_id) AND asked_by = app_user()
    AND EXISTS (SELECT 1 FROM household_event e WHERE e.id = event_id AND e.household_id = text_request.household_id)
    AND EXISTS (SELECT 1 FROM outside_contact c WHERE c.id = contact_id AND c.household_id = text_request.household_id)
  );--> statement-breakpoint
CREATE POLICY change ON text_request FOR UPDATE TO homefarer_app
  USING (app_manages_household(household_id) AND EXISTS (SELECT 1 FROM household_event e WHERE e.id = event_id))
  WITH CHECK (app_manages_household(household_id));--> statement-breakpoint

-- Texts: a request's, for whoever sees the request, and your own with
-- Homefarer. The number itself isn't readable here. The server writes every
-- text except the ones an adult sends in a request.
GRANT SELECT (id, household_id, request_id, user_id, direction, place, body, state, error, created_at) ON text_message TO homefarer_app;--> statement-breakpoint
GRANT INSERT ON text_message TO homefarer_app;--> statement-breakpoint
ALTER TABLE text_message ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY visible ON text_message FOR SELECT TO homefarer_app
  USING (user_id = app_user() OR (request_id IS NOT NULL AND EXISTS (SELECT 1 FROM text_request r WHERE r.id = request_id)));--> statement-breakpoint
CREATE POLICY send ON text_message FOR INSERT TO homefarer_app
  WITH CHECK (
    app_manages_household(household_id) AND direction = 'out' AND place = 'request' AND user_id IS NULL
    AND EXISTS (SELECT 1 FROM text_request r WHERE r.id = request_id AND r.household_id = text_message.household_id)
  );--> statement-breakpoint

-- Only keyed hashes, so a request can check a number it already knows.
GRANT SELECT ON text_stop TO homefarer_app;--> statement-breakpoint
ALTER TABLE text_stop ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY readable ON text_stop FOR SELECT TO homefarer_app USING (true);--> statement-breakpoint

-- Read in requests; only the server itself changes it, for whoever runs it.
GRANT SELECT ON text_setting TO homefarer_app;--> statement-breakpoint
ALTER TABLE text_setting ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY readable ON text_setting FOR SELECT TO homefarer_app USING (true);--> statement-breakpoint

-- No grants: only the server itself reads members' own numbers and codes.
ALTER TABLE member_phone ENABLE ROW LEVEL SECURITY;
