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

export const listItemSourceSchema = z.enum(["manual", "meal_plan", "chat"]);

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
