CREATE TABLE "household_word" (
	"household_id" text NOT NULL,
	"word" text NOT NULL,
	"added_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "household_word_household_id_word_pk" PRIMARY KEY("household_id","word")
);
--> statement-breakpoint
ALTER TABLE "household_word" ADD CONSTRAINT "household_word_household_id_organization_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_word" ADD CONSTRAINT "household_word_added_by_user_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;