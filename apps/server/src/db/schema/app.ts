import { relations } from "drizzle-orm";
import {
  boolean, index, numeric, pgEnum, pgTable, primaryKey, text, timestamp, uuid,
} from "drizzle-orm/pg-core";
import { organization, user } from "./auth";

/**
 * App tables. Every shareable table carries owner_id, household_id and
 * visibility, so one access rule (see src/access.ts) covers them all.
 */

export const visibility = pgEnum("visibility", ["private", "household", "members"]);
export const shoppingListKind = pgEnum("shopping_list_kind", ["personal", "household", "store"]);
export const listItemSource = pgEnum("list_item_source", ["manual", "meal_plan", "chat"]);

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
