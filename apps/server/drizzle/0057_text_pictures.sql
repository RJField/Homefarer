CREATE TABLE "text_picture" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"message_id" uuid NOT NULL,
	"media_type" text NOT NULL,
	"data" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "text_setting" ADD COLUMN "pictures" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "text_picture" ADD CONSTRAINT "text_picture_message_id_text_message_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."text_message"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "text_picture_message_idx" ON "text_picture" USING btree ("message_id");--> statement-breakpoint
CREATE INDEX "text_picture_created_idx" ON "text_picture" USING btree ("created_at");