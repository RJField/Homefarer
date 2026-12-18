CREATE TABLE "analytics_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"kind" text NOT NULL,
	"path" text NOT NULL,
	"status" integer,
	"duration_ms" integer,
	"visitor" text NOT NULL,
	"person" text,
	"referrer" text,
	"browser" text,
	"os" text,
	"device" text
);
--> statement-breakpoint
CREATE TABLE "analytics_salt" (
	"day" date PRIMARY KEY NOT NULL,
	"salt" text NOT NULL
);
--> statement-breakpoint
CREATE INDEX "analytics_event_at_idx" ON "analytics_event" USING btree ("at");--> statement-breakpoint
CREATE INDEX "analytics_event_kind_at_idx" ON "analytics_event" USING btree ("kind","at");--> statement-breakpoint
-- Only the server itself reads and writes visitor analytics: no grant to
-- homefarer_app, so a signed-in request can never see these rows.
REVOKE ALL ON analytics_event, analytics_salt FROM homefarer_app;