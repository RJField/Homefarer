CREATE TYPE "public"."meal_proposal_status" AS ENUM('open', 'accepted', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."meal_vote_choice" AS ENUM('yes', 'meh', 'no');--> statement-breakpoint
CREATE TABLE "meal_proposal" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" text NOT NULL,
	"proposed_by" text NOT NULL,
	"meal" jsonb NOT NULL,
	"title" text NOT NULL,
	"status" "meal_proposal_status" DEFAULT 'open' NOT NULL,
	"meal_id" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "meal_vote" (
	"proposal_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"choice" "meal_vote_choice" NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "meal_vote_proposal_id_user_id_pk" PRIMARY KEY("proposal_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "meal_proposal" ADD CONSTRAINT "meal_proposal_household_id_organization_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_proposal" ADD CONSTRAINT "meal_proposal_proposed_by_user_id_fk" FOREIGN KEY ("proposed_by") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_proposal" ADD CONSTRAINT "meal_proposal_meal_id_meal_plan_entry_id_fk" FOREIGN KEY ("meal_id") REFERENCES "public"."meal_plan_entry"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_vote" ADD CONSTRAINT "meal_vote_proposal_id_meal_proposal_id_fk" FOREIGN KEY ("proposal_id") REFERENCES "public"."meal_proposal"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_vote" ADD CONSTRAINT "meal_vote_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "meal_proposal_household_idx" ON "meal_proposal" USING btree ("household_id");