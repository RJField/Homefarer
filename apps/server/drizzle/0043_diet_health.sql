CREATE TABLE "diet_goal" (
	"user_id" text PRIMARY KEY NOT NULL,
	"goals" jsonb NOT NULL,
	"shared" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "diet_meal_mark" (
	"user_id" text NOT NULL,
	"meal_id" uuid NOT NULL,
	"mark" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "diet_meal_mark_user_id_meal_id_pk" PRIMARY KEY("user_id","meal_id")
);
--> statement-breakpoint
ALTER TABLE "diet_goal" ADD CONSTRAINT "diet_goal_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diet_meal_mark" ADD CONSTRAINT "diet_meal_mark_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diet_meal_mark" ADD CONSTRAINT "diet_meal_mark_meal_id_meal_plan_entry_id_fk" FOREIGN KEY ("meal_id") REFERENCES "public"."meal_plan_entry"("id") ON DELETE cascade ON UPDATE no action;