ALTER TABLE "analytics_event" DROP CONSTRAINT "analytics_event_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "analytics_event" ADD CONSTRAINT "analytics_event_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;