CREATE TABLE "chore_assignment" (
	"chore_id" uuid NOT NULL,
	"day" date NOT NULL,
	"assignee_id" text,
	"assigned_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chore_assignment_chore_id_day_pk" PRIMARY KEY("chore_id","day")
);
--> statement-breakpoint
ALTER TABLE "chore_assignment" ADD CONSTRAINT "chore_assignment_chore_id_chore_id_fk" FOREIGN KEY ("chore_id") REFERENCES "public"."chore"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chore_assignment" ADD CONSTRAINT "chore_assignment_assignee_id_user_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chore_assignment" ADD CONSTRAINT "chore_assignment_assigned_by_user_id_fk" FOREIGN KEY ("assigned_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chore_assignment_assignee_idx" ON "chore_assignment" USING btree ("assignee_id");