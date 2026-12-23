-- A picture is seen by whoever sees the text it came with. Only the server saves them.
GRANT SELECT ON text_picture TO homefarer_app;--> statement-breakpoint
ALTER TABLE text_picture ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY visible ON text_picture FOR SELECT TO homefarer_app
  USING (EXISTS (SELECT 1 FROM text_message m WHERE m.id = message_id));
