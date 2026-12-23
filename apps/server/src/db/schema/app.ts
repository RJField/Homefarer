import { relations, sql } from "drizzle-orm";
import {
  boolean, customType, date, index, uniqueIndex, integer, jsonb, numeric, pgEnum, pgTable, primaryKey, text, timestamp, uuid,
} from "drizzle-orm/pg-core";
import type {
  Avatar, ChoreRepeat, DietaryNeeds, HouseholdAiMode, ManagedModel, MealChoreRole, MealChoreSettings, MealTimes, PlanCycle, SelfProvider, Unit,
  Aisle,
} from "@homefarer/shared";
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
    /**
     * Set when someone put the list away once it was done. It leaves the Lists
     * tab and nothing picks it to add to, but it's kept as a record of what
     * was bought and can be brought back.
     */
    archivedAt: timestamp("archived_at", { withTimezone: true }),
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
    /** Who ticked it and when, so a shopper can see "Sam ticked this 2 min ago". */
    checkedBy: text("checked_by").references(() => user.id, { onDelete: "set null" }),
    checkedAt: timestamp("checked_at", { withTimezone: true }),
    /**
     * What someone changed the amount by, on a line that recipes or several
     * people add to: +400 g on top of the 600 g they need. It stays when
     * another meal adds to the line. Below zero when they want less.
     */
    adjustQuantity: numeric("adjust_quantity", { mode: "number" }),
    adjustUnit: text("adjust_unit"),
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
    /** One of the shared units; the routes check it before saving. */
    unit: text("unit").$type<Unit>(),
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

export const mealSlot = pgEnum("meal_slot", ["breakfast", "lunch", "dinner"]);

/**
 * One meal on the plan: a recipe (or just a title) on a day and in a slot.
 * Shared with the household like any other item, so the whole family plans
 * the same week.
 */
export const mealPlanEntry = pgTable(
  "meal_plan_entry",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    day: date("day", { mode: "string" }).notNull(),
    slot: mealSlot("slot").notNull().default("dinner"),
    recipeId: uuid("recipe_id").references(() => recipe.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    servings: integer("servings").notNull(),
    /** Ingredients already at home, by ingredient key, left off the grocery list. */
    skipKeys: text("skip_keys").array().notNull().default(sql`'{}'::text[]`),
    /** Set once the meal's ingredients went onto a grocery list. */
    listedAt: timestamp("listed_at", { withTimezone: true }),
    listId: uuid("list_id").references(() => shoppingList.id, { onDelete: "set null" }),
    /**
     * What was bought for this meal and has since been cleared off the list (a new planning cycle empties the
     * basket). With the meal's lines still ticked on a list, this is everything it has been shopped for.
     */
    bought: jsonb("bought").$type<{ text: string; quantity: number | null; unit: string | null }[]>().notNull().default([]),
    ...shareable,
    ...timestamps,
  },
  (t) => [index("meal_plan_household_day_idx").on(t.householdId, t.day), index("meal_plan_owner_day_idx").on(t.ownerId, t.day)],
);

/**
 * Where a grocery line came from: each recipe, planned meal or check-in
 * message that put an amount on it, and who asked. A line merged from three
 * recipes has three of these. Follows its list item for who can see it.
 */
export const listItemContribution = pgTable(
  "list_item_contribution",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    listItemId: uuid("list_item_id").notNull().references(() => listItem.id, { onDelete: "cascade" }),
    source: listItemSource("source").notNull(),
    recipeId: uuid("recipe_id").references(() => recipe.id, { onDelete: "set null" }),
    mealPlanEntryId: uuid("meal_plan_entry_id").references(() => mealPlanEntry.id, { onDelete: "set null" }),
    /** The recipe or meal title when it was added, shown only to people who can see that recipe or meal. */
    label: text("label"),
    quantity: numeric("quantity", { mode: "number" }),
    unit: text("unit"),
    addedBy: text("added_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("list_item_contribution_item_idx").on(t.listItemId)],
);

/**
 * The weekly check-in: one chat per household per week where everyone says
 * what they need. What people mention goes onto the week's grocery list.
 * Visible to every member of the household.
 */
export const checkin = pgTable(
  "checkin",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: text("household_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
    /** First day of the planning cycle: a Monday unless the household changed when cycles start. */
    weekStart: date("week_start", { mode: "string" }).notNull(),
    listId: uuid("list_id").references(() => shoppingList.id, { onDelete: "set null" }),
    /** Who last answered "are the staples stocked?" this week, and when. */
    staplesCheckedBy: text("staples_checked_by").references(() => user.id, { onDelete: "set null" }),
    staplesCheckedAt: timestamp("staples_checked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("checkin_household_week_idx").on(t.householdId, t.weekStart)],
);

/**
 * A planning cycle the household's grocery lists were reset for. The first
 * person to open the app in a new cycle resets them, once: this row is how
 * everyone after them knows it's done.
 */
export const planCycleReset = pgTable(
  "plan_cycle_reset",
  {
    householdId: text("household_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
    /** First day of the cycle. */
    cycleStart: date("cycle_start", { mode: "string" }).notNull(),
    /** The list the cycle's check-in uses, when the reset made or picked one. */
    listId: uuid("list_id").references(() => shoppingList.id, { onDelete: "set null" }),
    resetBy: text("reset_by").references(() => user.id, { onDelete: "set null" }),
    resetAt: timestamp("reset_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.householdId, t.cycleStart] })],
);

export const checkinMessage = pgTable(
  "checkin_message",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    checkinId: uuid("checkin_id").notNull().references(() => checkin.id, { onDelete: "cascade" }),
    /** Null for the app's own replies. */
    authorId: text("author_id").references(() => user.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    /** What this message put on the list, for the app to show. */
    added: jsonb("added").$type<{ text: string; quantity: number | null; unit: string | null }[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("checkin_message_checkin_idx").on(t.checkinId, t.createdAt)],
);

/**
 * A person's link to their own Google Calendar. The app only has access to
 * calendars it created (scope calendar.app.created), and puts the meal plan
 * in one called "Homefarer" (older links: "Homefarer meals").
 */
export const calendarLink = pgTable("calendar_link", {
  userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
  /** Better Auth's account row that holds the Google tokens. */
  accountId: text("account_id").notNull(),
  googleCalendarId: text("google_calendar_id").notNull(),
  /** IANA time zone the meal times are in, such as "America/Los_Angeles". */
  timeZone: text("time_zone").notNull(),
  lastError: text("last_error"),
  /** The person also asked to see and change their own Google calendars here. */
  ownCalendars: boolean("own_calendars").notNull().default(false),
  /** Google's marker for "changes since last time" on the Homefarer calendar. */
  syncToken: text("sync_token"),
  lastPulledAt: timestamp("last_pulled_at", { withTimezone: true }),
  ...timestamps,
});

export const chatKind = pgEnum("chat_kind", ["household", "group", "direct", "trip"]);

/**
 * Conversations between members of one household. Every household has one
 * "household" chat with everyone in it; people can also start direct and
 * group chats. Each shopping trip gets a "trip" chat that, like the household
 * chat, everyone in the household reads. Only the chat's members can read it.
 */
export const chat = pgTable(
  "chat",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: text("household_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
    kind: chatKind("kind").notNull(),
    title: text("title"),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    /** Time of the latest message, for sorting. */
    lastMessageAt: timestamp("last_message_at", { withTimezone: true }).notNull().defaultNow(),
    /** Set when a trip's chat is done with: it leaves the chat list and is read-only, but can still be looked up. */
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("chat_household_idx").on(t.householdId),
    // One household chat per household.
    uniqueIndex("chat_one_household_chat_idx").on(t.householdId).where(sql`kind = 'household'`),
  ],
);

/** Who is in a group or direct chat. The household chat uses household membership instead. */
export const chatMember = pgTable(
  "chat_member",
  {
    chatId: uuid("chat_id").notNull().references(() => chat.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.chatId, t.userId] }), index("chat_member_user_idx").on(t.userId)],
);

/** How far each person has read in each chat, for unread counts. */
export const chatRead = pgTable(
  "chat_read",
  {
    chatId: uuid("chat_id").notNull().references(() => chat.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    readAt: timestamp("read_at", { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.chatId, t.userId] })],
);

export const chatMessage = pgTable(
  "chat_message",
  {
    /** Chosen by the app, so a message sent twice from an offline queue is stored once. */
    id: uuid("id").primaryKey(),
    chatId: uuid("chat_id").notNull().references(() => chat.id, { onDelete: "cascade" }),
    authorId: text("author_id").references(() => user.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    /** A recipe or list shared into the chat. Shown only to people who can open it. */
    /**
     * A recipe or list shared into the chat, a meal suggestion, a shopping
     * trip, or one item ticked off on a trip (`shopping_tick`, by item id).
     */
    attachment: jsonb("attachment").$type<ChatAttachment | null>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("chat_message_chat_idx").on(t.chatId, t.createdAt)],
);

export type ChatAttachment = { type: "recipe" | "list" | "meal_proposal" | "shopping_trip" | "shopping_tick" | "trip_request"; id: string };

export const shareLinkType = pgEnum("share_link_type", ["recipe", "list"]);

/**
 * A read-only link to one recipe or list, for people outside the household.
 * Only a hash of the link's secret is stored, so a database leak gives no
 * working links. Links can expire and can be revoked.
 */
export const shareLink = pgTable(
  "share_link",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenHash: text("token_hash").notNull(),
    itemType: shareLinkType("item_type").notNull(),
    itemId: uuid("item_id").notNull(),
    createdBy: text("created_by").notNull().references(() => user.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("share_link_token_idx").on(t.tokenHash), index("share_link_item_idx").on(t.itemType, t.itemId)],
);

/**
 * A family calendar event: an appointment, a birthday, practice. Times are
 * the household's wall-clock time; each person's Google calendar gets them in
 * the time zone they connected with. `start_time` null means all day.
 */
export const householdEvent = pgTable(
  "household_event",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: text("title").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    /** Last day of an all-day event over several days; null for one day. */
    endDay: date("end_day", { mode: "string" }),
    startTime: text("start_time"),
    endTime: text("end_time"),
    location: text("location"),
    notes: text("notes"),
    ...shareable,
    ...timestamps,
  },
  (t) => [index("household_event_household_day_idx").on(t.householdId, t.day), index("household_event_owner_day_idx").on(t.ownerId, t.day)],
);

/**
 * One row per device that turned on notifications. The endpoint is the push
 * service's address for that browser; the keys encrypt what we send, so the
 * push service can't read it.
 */
export const pushSubscription = pgTable(
  "push_subscription",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    /** A label for the settings list, such as "Chrome on Mac". */
    device: text("device"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("push_subscription_user_idx").on(t.userId)],
);

/** The server's own generated secrets, such as its Web Push keys. Never readable by requests. */
export const serverKey = pgTable("server_key", {
  name: text("name").primaryKey(),
  value: text("value").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const mealProposalStatus = pgEnum("meal_proposal_status", ["open", "accepted", "cancelled"]);
export const mealVoteChoice = pgEnum("meal_vote_choice", ["yes", "meh", "no"]);

/**
 * A meal someone suggests for the household plan. It's posted in the
 * household chat; everyone can vote, and the person who suggested it adds it
 * to the plan or drops it. Votes are only advice.
 */
export const mealProposal = pgTable(
  "meal_proposal",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: text("household_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
    proposedBy: text("proposed_by").notNull().references(() => user.id, { onDelete: "cascade" }),
    /** The meal as it will be added: day, slot, recipe or title, servings, ingredients left out. */
    meal: jsonb("meal").$type<{ day: string; slot: "breakfast" | "lunch" | "dinner"; recipeId: string | null; title: string | null; servings: number; skip: number[]; buyStaples?: number[] }>().notNull(),
    /** The meal's name when suggested, shown to everyone in the household. */
    title: text("title").notNull(),
    status: mealProposalStatus("status").notNull().default("open"),
    /** The meal on the plan, once added. */
    mealId: uuid("meal_id").references(() => mealPlanEntry.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("meal_proposal_household_idx").on(t.householdId)],
);

export const mealVote = pgTable(
  "meal_vote",
  {
    proposalId: uuid("proposal_id").notNull().references(() => mealProposal.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    choice: mealVoteChoice("choice").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.proposalId, t.userId] })],
);

/**
 * A pet in the household. Pets have no account: they're a name on the
 * household's member list, added and removed by the owner or an adult.
 */
export const householdPet = pgTable(
  "household_pet",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: text("household_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    addedBy: text("added_by").references(() => user.id, { onDelete: "set null" }),
    /** Picked by an adult in the household; null until then (the app draws a default). */
    avatar: jsonb("avatar").$type<Avatar>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("household_pet_household_idx").on(t.householdId)],
);

/**
 * Each person's avatar: one per person, shown in every household they're in.
 * Only they change it; everyone they share a household with sees it.
 */
export const userAvatar = pgTable("user_avatar", {
  userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
  avatar: jsonb("avatar").$type<Avatar>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Someone going shopping. Each trip gets its own chat with the whole
 * household, where a card shows who is shopping, for which lists and how far
 * along they are. Finishing the trip archives that chat. A person has at most
 * one trip going at a time.
 */
export const shoppingTrip = pgTable(
  "shopping_trip",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: text("household_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
    shopperId: text("shopper_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    chatId: uuid("chat_id").notNull().references(() => chat.id, { onDelete: "cascade" }),
    /** The lists being shopped for. Lists deleted since simply drop out. */
    listIds: uuid("list_ids").array().notNull(),
    /** The shopper chose to notify the household. */
    announce: boolean("announce").notNull().default(true),
    /** Shopping only for the meals planned on these days, in the shopper's calendar. Null: every meal. */
    days: date("days", { mode: "string" }).array(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  (t) => [
    index("shopping_trip_household_idx").on(t.householdId, t.endedAt),
    uniqueIndex("shopping_trip_one_open_idx").on(t.shopperId).where(sql`ended_at is null`),
  ],
);

export const tripRequestStatus = pgEnum("trip_request_status", ["open", "added", "declined", "withdrawn"]);

/**
 * "Can you also get...?": something the family asks the shopper for once the
 * trip has started. It's a card in the trip's chat and a notification to the
 * shopper, who adds it to the list or says no. Like a meal suggestion, nothing
 * goes on the list until the shopper says so.
 */
export const tripRequest = pgTable(
  "trip_request",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tripId: uuid("trip_id").notNull().references(() => shoppingTrip.id, { onDelete: "cascade" }),
    householdId: text("household_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
    requestedBy: text("requested_by").notNull().references(() => user.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    quantity: numeric("quantity", { mode: "number" }),
    unit: text("unit"),
    status: tripRequestStatus("status").notNull().default("open"),
    /** The line on the list, once the shopper added it. */
    itemId: uuid("item_id").references(() => listItem.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("trip_request_trip_idx").on(t.tripId)],
);

/** Which notifications a person wants, on every device they turned notifications on for. */
export const notificationSetting = pgTable("notification_setting", {
  userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
  /** Someone in the household started or finished a shopping trip. */
  shoppingTrips: boolean("shopping_trips").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Each person's dietary needs: diets, allergies and faith rules they follow,
 * and single ingredients they avoid, each a must or a preference. One per
 * person, shown in every household they're in, so meals on the shared plan
 * can be checked against everyone who eats them. Only they change it.
 */
export const dietaryNeed = pgTable("dietary_need", {
  userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
  needs: jsonb("needs").$type<DietaryNeeds>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * A household's own words for things it buys, such as "pomelo" or "Oma's
 * cake", so the spelling check on lists doesn't question them. Everyone in
 * the household can add and remove them.
 */
export const householdWord = pgTable(
  "household_word",
  {
    householdId: text("household_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
    /** Lowercase. */
    word: text("word").notNull(),
    addedBy: text("added_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.householdId, t.word] })],
);

/**
 * Where the household finds something in its shop, once someone moved it to
 * another aisle. Kept by aisleKey (@homefarer/shared). Only set from lists the
 * whole household sees, so nothing on a private list shows up here.
 */
export const householdAisle = pgTable(
  "household_aisle",
  {
    householdId: text("household_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    aisle: text("aisle").$type<Aisle>().notNull(),
    addedBy: text("added_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.householdId, t.key] })],
);

/**
 * Household-wide settings, changed by the owner and adults. A household with
 * no row has the defaults.
 */
export const householdSetting = pgTable("household_setting", {
  householdId: text("household_id").primaryKey().references(() => organization.id, { onDelete: "cascade" }),
  /** Use the server's AI, when it has one. Off keeps everything on the rules. */
  aiEnabled: boolean("ai_enabled").notNull().default(true),
  /** With AI on, the Home assistant may look through the recipes each person can see. */
  aiRecipes: boolean("ai_recipes").notNull().default(true),
  /** With AI on, the language imported recipes are translated into (a code from RECIPE_LANGUAGES). Null keeps each recipe's own language. */
  recipeLanguage: text("recipe_language"),
  /** Which meals the household plans: days of the week and breakfast, lunch, dinner. Null is everything. */
  mealTimes: jsonb("meal_times").$type<MealTimes>(),
  /** Whether planned meals need a cook, and someone to clean up after. Null is the default. */
  mealChores: jsonb("meal_chores").$type<MealChoreSettings>(),
  /** How often, and from which day, planning starts over. Null is every Monday, one list. */
  planCycle: jsonb("plan_cycle").$type<PlanCycle>(),
  updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Where a household's AI comes from (see @homefarer/shared household-ai.ts).
 * A household with no row uses Homefarer's AI with the default model. Only
 * the owner sees or changes it. The API key is encrypted with a key made from
 * BETTER_AUTH_SECRET (src/ai/secret.ts) and never sent back to anyone.
 */
export const householdAi = pgTable("household_ai", {
  householdId: text("household_id").primaryKey().references(() => organization.id, { onDelete: "cascade" }),
  /** "managed" or "self". */
  mode: text("mode").$type<HouseholdAiMode>().notNull().default("managed"),
  /** The Claude model picked on Homefarer's AI. Null is the default. */
  managedModel: text("managed_model").$type<ManagedModel>(),
  /** The household's own AI, kept while it's on Homefarer's so switching back is one tap. */
  provider: text("provider").$type<SelfProvider>(),
  model: text("model"),
  baseUrl: text("base_url"),
  apiKey: text("api_key"),
  keyHint: text("key_hint"),
  linked: boolean("linked").notNull().default(false),
  updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const choreStatus = pgEnum("chore_status", ["open", "started", "done", "skipped"]);

/**
 * A job around the home that comes back: bins out every Tuesday, the gutters
 * every 6 months, a pet's flea treatment every month. It belongs to the
 * household: everyone in it sees every chore, and the owner and adults set
 * them up. The schedule is a first day plus a repeat (see chores.ts in
 * @homefarer/shared); the days it falls on are worked out, not stored.
 */
export const chore = pgTable(
  "chore",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: text("household_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    notes: text("notes"),
    startDay: date("start_day", { mode: "string" }).notNull(),
    /** "HH:MM" in the household's time; null for any time that day. */
    time: text("time"),
    /** Null: it happens once. */
    repeat: jsonb("repeat").$type<ChoreRepeat | null>(),
    /**
     * Who does it, picked by hand: one person, several who share it, or
     * nobody yet (empty). People leaving the household come off it in
     * handOver (routes/household.ts), since an array can't have a foreign key.
     */
    assigneeIds: text("assignee_ids").array().notNull().default(sql`'{}'::text[]`),
    /** A pet the chore is for. */
    petId: uuid("pet_id").references(() => householdPet.id, { onDelete: "set null" }),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    /**
     * For a meal's chore slot (cooking it, cleaning up after): the meal on the
     * plan. The app makes and removes these with the meal, so there's no
     * foreign key: when a meal goes, its chores are taken out of calendars first.
     */
    mealId: uuid("meal_id"),
    mealRole: text("meal_role").$type<MealChoreRole>(),
    ...timestamps,
  },
  (t) => [
    index("chore_household_idx").on(t.householdId),
    index("chore_assignee_ids_idx").using("gin", t.assigneeIds),
    uniqueIndex("chore_meal_role_idx").on(t.mealId, t.mealRole),
  ],
);

/**
 * One time a chore comes up, once someone has done something with it: its
 * status and who set it. Days nobody touched have no row and are "open".
 */
export const choreDay = pgTable(
  "chore_day",
  {
    choreId: uuid("chore_id").notNull().references(() => chore.id, { onDelete: "cascade" }),
    day: date("day", { mode: "string" }).notNull(),
    status: choreStatus("status").notNull().default("open"),
    statusBy: text("status_by").references(() => user.id, { onDelete: "set null" }),
    statusAt: timestamp("status_at", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.choreId, t.day] })],
);

/** A note on one time a chore comes up: "Did the front only, ran out of bags". */
export const choreComment = pgTable(
  "chore_comment",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    choreId: uuid("chore_id").notNull().references(() => chore.id, { onDelete: "cascade" }),
    day: date("day", { mode: "string" }).notNull(),
    authorId: text("author_id").references(() => user.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("chore_comment_chore_day_idx").on(t.choreId, t.day, t.createdAt)],
);

export const ingredientCategory = pgEnum("ingredient_category", ["staple", "not_staple"]);

/**
 * What a household says about an ingredient once, for every recipe: that
 * it's a staple the household always keeps, or that it isn't (so the app
 * stops asking). Matched by key (categoryKey in @homefarer/shared), so
 * "garlic cloves" and "Garlic" are one; every other name is its own item.
 * Everyone in the household sees and changes them.
 */
export const householdIngredient = pgTable(
  "household_ingredient",
  {
    householdId: text("household_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    /** As the person typed it, for showing. */
    name: text("name").notNull(),
    category: ingredientCategory("category").notNull().default("staple"),
    addedBy: text("added_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.householdId, t.key] })],
);

/**
 * What the household bought and when: one row each time something is ticked
 * off a list the whole household sees. Kept after the line is cleared off the
 * list, so the app can learn how often things run out. Things on private
 * lists are never noted here.
 */
export const purchase = pgTable(
  "purchase",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: text("household_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
    /** The line that was ticked, to undo a slip. Not a link: the line is cleared long before this row. */
    listItemId: uuid("list_item_id").notNull(),
    /** categoryKey of the name, the same as a household ingredient's. */
    key: text("key").notNull(),
    name: text("name").notNull(),
    quantity: numeric("quantity", { mode: "number" }),
    unit: text("unit"),
    boughtBy: text("bought_by").references(() => user.id, { onDelete: "set null" }),
    boughtAt: timestamp("bought_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("purchase_household_key_idx").on(t.householdId, t.key, t.boughtAt), index("purchase_list_item_idx").on(t.listItemId)],
);

/**
 * Who does one time a repeating chore comes up, when it isn't the chore's
 * usual people: "Sam does the bins this Tuesday". No row: the usual people.
 * A row with nobody in it: nobody that time, so anyone can take it.
 */
export const choreAssignment = pgTable(
  "chore_assignment",
  {
    choreId: uuid("chore_id").notNull().references(() => chore.id, { onDelete: "cascade" }),
    day: date("day", { mode: "string" }).notNull(),
    assigneeIds: text("assignee_ids").array().notNull().default(sql`'{}'::text[]`),
    assignedBy: text("assigned_by").references(() => user.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.choreId, t.day] }), index("chore_assignment_assignee_ids_idx").using("gin", t.assigneeIds)],
);

/**
 * Usage analytics (see src/analytics/visitors.ts): one row per screen view,
 * action, client error, screen timing or API call, only when ANALYTICS is on.
 *
 * ANALYTICS=on keeps it anonymous: `visitor` is a hash that changes every
 * day, `person` a keyed hash of a signed-in account, and session, user,
 * user agent and the detailed columns stay empty. ANALYTICS=detailed fills
 * them: `visitor` is a lasting id the device keeps, `session` one sitting in
 * the app, and `user_id` the account, along with the IP address and user agent. The
 * anonymous mode stores no IP address.
 * Only the server reads and writes these: the homefarer_app role gets no access.
 */
export const analyticsEvent = pgTable(
  "analytics_event",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    /** page: a screen shown. event: an action. error: a client error. timing: time spent on a screen. api: an API call. */
    kind: text("kind").$type<"page" | "event" | "error" | "timing" | "api">().notNull(),
    /** The screen's route pattern, or the API route as "METHOD /api/lists/:id". */
    path: text("path").notNull(),
    /** An action's or error's name, such as "theme_changed" or the error message. */
    name: text("name"),
    /** An action's details, or an error's stack. Small and flat; never anything a person typed. */
    props: jsonb("props").$type<Record<string, string | number | boolean>>(),
    status: integer("status"),
    durationMs: integer("duration_ms"),
    visitor: text("visitor").notNull(),
    person: text("person"),
    /** Detailed mode only: the sitting in the app, and the signed-in account. */
    session: text("session"),
    /** Deleting the account deletes its rows too, with the device and IP address they hold. */
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    referrer: text("referrer"),
    browser: text("browser"),
    os: text("os"),
    device: text("device"),
    /** web, ios or android, and the app's version. */
    platform: text("platform"),
    appVersion: text("app_version"),
    /** Detailed mode only: the full user agent, and the IP address the request came from. */
    userAgent: text("user_agent"),
    ip: text("ip"),
    /** The country code a proxy in front of the server reports (Cloudflare's CF-IPCountry), if any. */
    country: text("country"),
  },
  (t) => [
    index("analytics_event_at_idx").on(t.at),
    index("analytics_event_kind_at_idx").on(t.kind, t.at),
    index("analytics_event_user_at_idx").on(t.userId, t.at),
    index("analytics_event_session_idx").on(t.session),
  ],
);

/** The day's random salt for anonymous visitor hashes. Past days' salts are deleted, so old hashes can't be recomputed. */
export const analyticsSalt = pgTable("analytics_salt", {
  day: date("day", { mode: "string" }).primaryKey(),
  salt: text("salt").notNull(),
});

/** People who turned off detailed analytics for themselves on their Household page. */
export const analyticsOptOut = pgTable("analytics_opt_out", {
  userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Someone outside the household who can be asked for help by text, such as a
 * grandparent or a sitter. They have no account; only adults see the number.
 */
export const outsideContact = pgTable(
  "outside_contact",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: text("household_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** With its country code, as "+447700900123". */
    phone: text("phone").notNull(),
    addedBy: text("added_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("outside_contact_phone_idx").on(t.householdId, t.phone)],
);

export const textRequestStatus = pgEnum("text_request_status", ["waiting", "yes", "no", "cancelled"]);

/**
 * One person outside the household asked, by text, to help with a family
 * event. Whoever can see the event sees the request. The day and time are the
 * ones they were told, which the event may have moved away from since.
 */
export const textRequest = pgTable(
  "text_request",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: text("household_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
    eventId: uuid("event_id").notNull().references(() => householdEvent.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id").notNull().references(() => outsideContact.id, { onDelete: "cascade" }),
    /** Copied here, since not everyone who sees the event sees the household's contacts. */
    contactName: text("contact_name").notNull(),
    askedBy: text("asked_by").references(() => user.id, { onDelete: "set null" }),
    question: text("question").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    startTime: text("start_time"),
    timeZone: text("time_zone").notNull(),
    status: textRequestStatus("status").notNull().default("waiting"),
    answeredAt: timestamp("answered_at", { withTimezone: true }),
    nudgeAt: timestamp("nudge_at", { withTimezone: true }),
    nudgedAt: timestamp("nudged_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("text_request_event_idx").on(t.eventId), index("text_request_contact_idx").on(t.contactId), index("text_request_nudge_idx").on(t.nudgeAt)],
);

export const textDirection = pgEnum("text_direction", ["in", "out"]);
export const textState = pgEnum("text_state", ["queued", "sent", "failed"]);

/**
 * Every text sent or received: part of a request (request_id), or a member's
 * own conversation with Homefarer (user_id), which only they see. Texts from
 * numbers nobody here knows are never kept.
 */
export const textMessage = pgTable(
  "text_message",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: text("household_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
    requestId: uuid("request_id").references(() => textRequest.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    /** The other end's number, which decides where their next reply goes. */
    phone: text("phone").notNull(),
    direction: textDirection("direction").notNull(),
    /** Which conversation it belongs to. */
    place: text("place").$type<"request" | "checkin" | "home" | "notice">().notNull(),
    body: text("body").notNull(),
    state: textState("state").notNull().default("queued"),
    error: text("error"),
    /** The provider's id for an incoming text, so one delivered twice counts once. */
    providerId: text("provider_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("text_message_provider_idx").on(t.providerId),
    index("text_message_phone_idx").on(t.phone, t.createdAt),
    index("text_message_request_idx").on(t.requestId, t.createdAt),
    index("text_message_household_idx").on(t.householdId, t.createdAt),
  ],
);

const bytea = customType<{ data: Uint8Array; driverData: Buffer }>({
  dataType: () => "bytea",
  toDriver: (v) => Buffer.from(v),
});

/**
 * A picture that came with a text about a request, for whoever sees the
 * event. Kept TEXT_PICTURE_DAYS. Members' own pictures are never kept.
 */
export const textPicture = pgTable(
  "text_picture",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    messageId: uuid("message_id").notNull().references(() => textMessage.id, { onDelete: "cascade" }),
    mediaType: text("media_type").$type<"image/jpeg" | "image/png" | "image/webp">().notNull(),
    data: bytea("data").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("text_picture_message_idx").on(t.messageId), index("text_picture_created_idx").on(t.createdAt)],
);

/**
 * A member's own phone, for answering the weekly check-in and the Home
 * assistant by text. It counts only once they've typed in the code texted to
 * it. Read and changed by the server alone (no row-level access), so the code
 * can't leak.
 */
export const memberPhone = pgTable(
  "member_phone",
  {
    userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
    phone: text("phone").notNull(),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    codeHash: text("code_hash"),
    codeExpiresAt: timestamp("code_expires_at", { withTimezone: true }),
    codeTries: integer("code_tries").notNull().default(0),
    timeZone: text("time_zone").notNull(),
    /** Text me each week's check-in. */
    checkinTexts: boolean("checkin_texts").notNull().default(true),
    /** The last planning cycle whose check-in was texted. */
    checkinTextedFor: date("checkin_texted_for", { mode: "string" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("member_phone_phone_idx").on(t.phone)],
);

/**
 * Numbers that replied STOP, as a keyed hash. Kept apart from households and
 * contacts so that removing someone and adding them again doesn't undo it.
 */
export const textStop = pgTable("text_stop", {
  phoneHash: text("phone_hash").primaryKey(),
  stoppedAt: timestamp("stopped_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * What texting may be used for on this server, set by whoever runs it. One
 * row at most, "texts"; without it everything is allowed (see text/settings.ts).
 */
export const textSetting = pgTable("text_setting", {
  id: text("id").primaryKey().default("texts"),
  enabled: boolean("enabled").notNull().default(true),
  askOutside: boolean("ask_outside").notNull().default(true),
  members: boolean("members").notNull().default(true),
  aiReads: boolean("ai_reads").notNull().default(true),
  pictures: boolean("pictures").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
