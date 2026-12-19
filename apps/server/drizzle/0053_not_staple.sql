-- A household can say an ingredient is not a staple, so the app stops asking about it.
ALTER TYPE "public"."ingredient_category" ADD VALUE 'not_staple';
