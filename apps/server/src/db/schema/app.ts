import { relations } from "drizzle-orm";
import {
  boolean, index, integer, jsonb, numeric, pgEnum, pgTable, primaryKey, text, timestamp, uuid,
} from "drizzle-orm/pg-core";
import { organization, user } from "./auth";

/**
 * App tables. Every shareable table carries owner_id, household_id and
 * visibility, so one access rule (see src/access.ts) covers them all.
 */

export const visibility = pgEnum("visibility", ["private", "household", "members"]);
export const shoppingListKind = pgEnum("shopping_list_kind", ["personal", "household", "store"]);
export const listItemSource = pgEnum("list_item_source", ["manual", "recipe", "meal_plan", "chat"]);

const shareable = {
  ownerId: text("owner_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  householdId: text("household_id").references(() => organization.id, { onDelete: "cascade" }),
  visibility: visibility("visibility").notNull().default("private"),
};

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

/** Who an item with visibility "members" is shared with. */
export const itemShare = pgTable(
  "item_share",
  {
    itemType: text("item_type").notNull(),
    itemId: uuid("item_id").notNull(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.itemType, t.itemId, t.userId] }), index("item_share_user_idx").on(t.userId)],
);

export const shoppingList = pgTable(
  "shopping_list",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    kind: shoppingListKind("kind").notNull().default("personal"),
    ...shareable,
    ...timestamps,
  },
  (t) => [index("shopping_list_owner_idx").on(t.ownerId), index("shopping_list_household_idx").on(t.householdId)],
);

export const listItem = pgTable(
  "list_item",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    listId: uuid("list_id").notNull().references(() => shoppingList.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    quantity: numeric("quantity", { mode: "number" }),
    unit: text("unit"),
    checked: boolean("checked").notNull().default(false),
    addedBy: text("added_by").references(() => user.id, { onDelete: "set null" }),
    source: listItemSource("source").notNull().default("manual"),
    ...timestamps,
  },
  (t) => [index("list_item_list_idx").on(t.listId)],
);

export const shoppingListRelations = relations(shoppingList, ({ many }) => ({
  items: many(listItem),
}));

export const listItemRelations = relations(listItem, ({ one }) => ({
  list: one(shoppingList, { fields: [listItem.listId], references: [shoppingList.id] }),
}));

export const recipe = pgTable(
  "recipe",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: text("title").notNull(),
    description: text("description"),
    servings: integer("servings").notNull().default(4),
    prepMinutes: integer("prep_minutes"),
    cookMinutes: integer("cook_minutes"),
    /** Mise en place: prep done before cooking starts. */
    prepSteps: jsonb("prep_steps").$type<string[]>().notNull().default([]),
    steps: jsonb("steps").$type<string[]>().notNull().default([]),
    tags: text("tags").array().notNull().default([]),
    sourceUrl: text("source_url"),
    imageUrl: text("image_url"),
    ...shareable,
    ...timestamps,
  },
  (t) => [index("recipe_owner_idx").on(t.ownerId), index("recipe_household_idx").on(t.householdId)],
);

export const recipeIngredient = pgTable(
  "recipe_ingredient",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    recipeId: uuid("recipe_id").notNull().references(() => recipe.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    quantity: numeric("quantity", { mode: "number" }),
    unit: text("unit"),
    name: text("name").notNull(),
    note: text("note"),
    group: text("group"),
  },
  (t) => [index("recipe_ingredient_recipe_idx").on(t.recipeId, t.position)],
);

export const recipeRelations = relations(recipe, ({ many }) => ({
  ingredients: many(recipeIngredient),
}));

export const recipeIngredientRelations = relations(recipeIngredient, ({ one }) => ({
  recipe: one(recipe, { fields: [recipeIngredient.recipeId], references: [recipe.id] }),
}));
