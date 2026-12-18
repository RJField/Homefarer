CREATE TABLE "analytics_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"kind" text NOT NULL,
	"path" text NOT NULL,
	"name" text,
	"props" jsonb,
	"status" integer,
	"duration_ms" integer,
	"visitor" text NOT NULL,
	"person" text,
	"session" text,
	"user_id" text,
	"referrer" text,
	"browser" text,
	"os" text,
	"device" text,
	"platform" text,
	"app_version" text,
	"user_agent" text,
	"ip" text,
	"country" text
);
--> statement-breakpoint
CREATE TABLE "analytics_opt_out" (
	"user_id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "analytics_salt" (
	"day" date PRIMARY KEY NOT NULL,
	"salt" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "analytics_event" ADD CONSTRAINT "analytics_event_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analytics_opt_out" ADD CONSTRAINT "analytics_opt_out_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "analytics_event_at_idx" ON "analytics_event" USING btree ("at");--> statement-breakpoint
CREATE INDEX "analytics_event_kind_at_idx" ON "analytics_event" USING btree ("kind","at");--> statement-breakpoint
CREATE INDEX "analytics_event_user_at_idx" ON "analytics_event" USING btree ("user_id","at");--> statement-breakpoint
CREATE INDEX "analytics_event_session_idx" ON "analytics_event" USING btree ("session");--> statement-breakpoint
-- Only the server itself reads and writes usage analytics: no grant to
-- homefarer_app, so a signed-in request can never see these rows.
REVOKE ALL ON analytics_event, analytics_salt FROM homefarer_app;--> statement-breakpoint
-- Everyone can turn detailed analytics off (and on again) for themselves.
GRANT SELECT, INSERT, DELETE ON analytics_opt_out TO homefarer_app;--> statement-breakpoint
ALTER TABLE analytics_opt_out ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY own ON analytics_opt_out FOR ALL TO homefarer_app
  USING (user_id = app_user()) WITH CHECK (user_id = app_user());
