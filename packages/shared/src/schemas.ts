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

export const MEAL_SLOTS = ["breakfast", "lunch", "dinner"] as const;
export type MealSlot = (typeof MEAL_SLOTS)[number];
export const mealSlotSchema = z.enum(MEAL_SLOTS);

/** A calendar day, "2026-12-17". */
export const daySchema = z.iso.date();

export const createMealSchema = z
  .object({
    day: daySchema,
    slot: mealSlotSchema.default("dinner"),
    recipeId: z.uuid().nullable().default(null),
    /** For meals without a recipe, such as "Leftovers" or "Pizza night". */
    title: z.string().trim().min(1).max(200).nullable().default(null),
    servings: z.number().int().positive().max(100).default(4),
    /** Indexes of the recipe's ingredients already at home. */
    skip: z.array(z.number().int().nonnegative()).max(200).default([]),
    /** Put it on the household's shared plan (the default when there is one), or keep it to yourself. */
    shared: z.boolean().default(true),
  })
  .refine((m) => m.recipeId !== null || m.title !== null, { message: "A meal needs a recipe or a title" });
export type CreateMeal = z.input<typeof createMealSchema>;

export const updateMealSchema = z.object({
  day: daySchema.optional(),
  slot: mealSlotSchema.optional(),
  servings: z.number().int().positive().max(100).optional(),
});
export type UpdateMeal = z.infer<typeof updateMealSchema>;

export const mealPlanRangeSchema = z
  .object({ from: daySchema, to: daySchema })
  .refine((r) => r.from <= r.to, { message: "from must be before to" })
  .refine((r) => (Date.parse(r.to) - Date.parse(r.from)) / 86_400_000 <= 62, { message: "At most 62 days at once" });

export const mealPlanToListSchema = z.object({
  from: daySchema,
  to: daySchema,
  listId: z.uuid(),
});

export const chatAttachmentSchema = z.object({ type: z.enum(["recipe", "list"]), id: z.uuid() });

export const createChatSchema = z.object({
  /** Other household members to chat with. One person makes a direct chat. */
  memberIds: z.array(z.string().min(1)).min(1).max(20),
  title: z.string().trim().min(1).max(100).nullable().default(null),
});
export type CreateChat = z.input<typeof createChatSchema>;

export const sendChatMessageSchema = z
  .object({
    id: z.uuid(),
    body: z.string().trim().max(4000).default(""),
    attachment: chatAttachmentSchema.nullable().default(null),
  })
  .refine((m) => m.body.length > 0 || m.attachment !== null, { message: "A message needs text or an attachment" });
export type SendChatMessage = z.input<typeof sendChatMessageSchema>;

export const createShareLinkSchema = z.object({
  type: z.enum(["recipe", "list"]),
  id: z.uuid(),
  /** Days until the link stops working, or null for a link that lasts until revoked. */
  expiresInDays: z.union([z.literal(1), z.literal(7), z.literal(30)]).nullable().default(7),
});
export type CreateShareLink = z.input<typeof createShareLinkSchema>;
