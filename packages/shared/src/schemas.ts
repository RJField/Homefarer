import { z } from "zod";
import { VISIBILITIES } from "./sharing";
import { UNITS, type Unit } from "./units";

export const visibilitySchema = z.enum(VISIBILITIES);
export const unitSchema = z.enum(Object.keys(UNITS) as [Unit, ...Unit[]]);

export const shoppingListKindSchema = z.enum(["personal", "household", "store"]);

export const createShoppingListSchema = z.object({
  name: z.string().trim().min(1).max(100),
  kind: shoppingListKindSchema.default("personal"),
  householdId: z.string().nullable().default(null),
  visibility: visibilitySchema.default("private"),
});
export type CreateShoppingList = z.infer<typeof createShoppingListSchema>;

export const listItemSourceSchema = z.enum(["manual", "recipe", "meal_plan", "chat"]);

export const createListItemSchema = z.object({
  /** Chosen by the app so an edit made offline can be sent twice without adding the item twice. */
  id: z.uuid().optional(),
  text: z.string().trim().min(1).max(200),
  quantity: z.number().positive().nullable().default(null),
  unit: unitSchema.nullable().default(null),
  source: listItemSourceSchema.default("manual"),
});
export type CreateListItem = z.infer<typeof createListItemSchema>;

export const updateListItemSchema = z.object({
  text: z.string().trim().min(1).max(200).optional(),
  quantity: z.number().positive().nullable().optional(),
  unit: unitSchema.nullable().optional(),
  checked: z.boolean().optional(),
});
export type UpdateListItem = z.infer<typeof updateListItemSchema>;

// ---- Recipes ----------------------------------------------------------------------------

export const recipeIngredientSchema = z.object({
  quantity: z.number().positive().nullable().default(null),
  unit: unitSchema.nullable().default(null),
  name: z.string().trim().min(1).max(200),
  note: z.string().trim().max(200).nullable().default(null),
  /** Heading the ingredient sits under, such as "For the sauce". */
  group: z.string().trim().max(100).nullable().default(null),
});
export type RecipeIngredient = z.infer<typeof recipeIngredientSchema>;

export const recipeInputSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).nullable().default(null),
  servings: z.number().int().positive().max(100).default(4),
  prepMinutes: z.number().int().nonnegative().max(10_000).nullable().default(null),
  cookMinutes: z.number().int().nonnegative().max(10_000).nullable().default(null),
  ingredients: z.array(recipeIngredientSchema).max(200).default([]),
  /**
   * Mise en place: everything to wash, chop, measure and set out before the
   * heat goes on. Cooking steps then only use prepared ingredients.
   */
  prepSteps: z.array(z.string().trim().min(1).max(1000)).max(100).default([]),
  /** Cooking steps, in order. */
  steps: z.array(z.string().trim().min(1).max(4000)).max(200).default([]),
  tags: z.array(z.string().trim().min(1).max(50)).max(30).default([]),
  sourceUrl: z.url().nullable().default(null),
  imageUrl: z.url().nullable().default(null),
  householdId: z.string().nullable().default(null),
  visibility: visibilitySchema.default("private"),
});
export type RecipeInput = z.infer<typeof recipeInputSchema>;

/** A recipe read from a web page or PDF, not yet saved. The person checks it first. */
export type RecipeDraft = Omit<RecipeInput, "householdId" | "visibility">;

export const addRecipeToListSchema = z.object({
  listId: z.uuid(),
  servings: z.number().int().positive().max(100),
  /** Indexes of ingredients to leave out, such as salt already in the cupboard. */
  skip: z.array(z.number().int().nonnegative()).default([]),
});
