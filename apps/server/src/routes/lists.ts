import {
  aisleKey, amountIn, createListItemSchema, createShoppingListSchema, daySchema, ingredientKey, moveAisleSchema, updateListItemSchema, visibilitySchema, type MealSlot,
} from "@homefarer/shared";
import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { loadAccess, viewersOf, visibleTo } from "../access";
import { aiFailure } from "../ai";
import { aiForHousehold, aiForViewer, aiRecipesFor } from "../ai/household";
import { alreadyListed, applyReply, leaveOffListed, otherItems, ownItems, type OwnItem } from "../checkin/apply";
import type { AiImage } from "../ai/provider";
import { PICTURE } from "../text/pictures";
import { converseWithAi, type Reply } from "../checkin/converse";
import { extractWithRules } from "../checkin/extract";
import { asUser } from "../db/request";
import { notify } from "../live";
import { applyChores, choresForAssistant } from "../chores/assistant";
import { recipesForAssistant, type AssistantRecipe } from "../recipes/for-assistant";
import type { AppEnv } from "../app";
import { householdAisle, itemShare, listItem, listItemContribution, mealPlanEntry, recipe, recipeIngredient, shoppingList, user } from "../db/schema";
import { addTyped, findLine, recomputeItems, setAmount } from "../lists/add-ingredients";
import { restoreForAdding } from "../lists/archive";
import { leaveOffMeals } from "../lists/meal-groceries";
import { itemOrder } from "../lists/order";
import { clearPastMeals, pastMeals } from "../lists/past-meals";
import { noteTick } from "../lists/purchases";
import { tripItemTicked } from "./trips";

const ITEM_TYPE = "shopping_list";

/** How far back the Home assistant remembers what it put on a list, so "make that 3" still works. */
const HOME_MEMORY_MS = 12 * 60 * 60 * 1000;
const assistantSchema = z.object({
  message: z.string().trim().min(1).max(1000),
  /** The conversation so far, kept by the app; only this person's own words and the replies. */
  history: z.array(z.object({ from: z.enum(["person", "homefarer"]), text: z.string().max(1000) })).max(20).default([]),
  /** The app's own day, for chores ("starting Monday"). The server's day if left out. */
  today: daySchema.optional(),
});

/** Asked about chores, so the rules (which only know shopping items) shouldn't put it on the list. */
const ABOUT_CHORES = /\bchores?\b/i;

const pastMealsQuery = z.object({ today: z.iso.date(), listId: z.uuid().optional() });

/** How many open items a list's card names on the Lists tab. */
const LIST_PREVIEW = 3;

type Viewer = AppEnv["Variables"]["viewer"];
type ListRow = typeof shoppingList.$inferSelect;

/** Tells everyone who can see the list that it changed. */
async function announce(db: Parameters<typeof viewersOf>[0], list: ListRow, extra: string[] = []) {
  const viewers = await viewersOf(db, ITEM_TYPE, list);
  notify([...viewers, ...extra], { type: "list", id: list.id });
}

export interface ItemSource {
  source: (typeof listItemContribution.$inferSelect)["source"];
  /**
   * Recipe or meal title, or null when the person can't see that recipe or
   * meal. For things asked for in a chat: "Home" when asked on the Home
   * screen, null for the weekly check-in.
   */
  label: string | null;
  recipeId: string | null;
  day: string | null;
  slot: MealSlot | null;
  quantity: number | null;
  unit: string | null;
  addedBy: string | null;
  addedByName: string | null;
  at: Date;
}

/**
 * Where each grocery line came from: the recipes and planned meals that put
 * an amount on it, and who asked. A recipe or meal the viewer can't open shows
 * without its title, so a private recipe stays private on a shared list.
 */
export async function itemSources(
  db: Parameters<typeof viewersOf>[0],
  viewer: AppEnv["Variables"]["viewer"],
  items: (typeof listItem.$inferSelect)[],
) {
  const byItem = new Map<string, ItemSource[]>();
  if (items.length === 0) return byItem;
  const itemIds = items.map((i) => i.id);
  const rows = await db
    .select({
      itemId: listItemContribution.listItemId,
      source: listItemContribution.source,
      label: listItemContribution.label,
      quantity: listItemContribution.quantity,
      unit: listItemContribution.unit,
      addedBy: listItemContribution.addedBy,
      addedByName: user.name,
      at: listItemContribution.createdAt,
      recipeId: recipe.id,
      mealId: mealPlanEntry.id,
      day: mealPlanEntry.day,
      slot: mealPlanEntry.slot,
    })
    .from(listItemContribution)
    .leftJoin(recipe, and(eq(recipe.id, listItemContribution.recipeId), visibleTo(db, viewer, "recipe", recipe)))
    .leftJoin(
      mealPlanEntry,
      and(eq(mealPlanEntry.id, listItemContribution.mealPlanEntryId), visibleTo(db, viewer, "meal_plan", mealPlanEntry)),
    )
    .leftJoin(user, eq(user.id, listItemContribution.addedBy))
    .where(inArray(listItemContribution.listItemId, itemIds))
    // Meals added to the list together share a time: then in the order of the plan.
    .orderBy(asc(listItemContribution.createdAt), sql`${mealPlanEntry.day} asc nulls first`, asc(mealPlanEntry.slot), asc(listItemContribution.id));
  for (const r of rows) {
    const seen = r.recipeId !== null || r.mealId !== null || r.source === "chat";
    const list = byItem.get(r.itemId) ?? [];
    list.push({
      source: r.source, label: seen ? r.label : null, recipeId: r.recipeId, day: r.day, slot: r.slot,
      quantity: r.quantity, unit: r.unit, addedBy: r.addedBy, addedByName: r.addedByName, at: r.at,
    });
    byItem.set(r.itemId, list);
  }
  // A line typed in by hand, or added before this was kept: it came from whoever added it.
  const untracked = items.filter((i) => !byItem.has(i.id) && i.addedBy);
  const people = untracked.length === 0
    ? []
    : await db.select({ id: user.id, name: user.name }).from(user).where(inArray(user.id, [...new Set(untracked.map((i) => i.addedBy!))]));
  for (const i of untracked) {
    byItem.set(i.id, [{
      source: i.source, label: null, recipeId: null, day: null, slot: null, quantity: i.quantity, unit: i.unit,
      addedBy: i.addedBy, addedByName: people.find((p) => p.id === i.addedBy)?.name ?? null, at: i.createdAt,
    }]);
  }
  return byItem;
}

/**
 * What the coming meals on a list use that isn't on it, because it's a staple
 * or someone said it's at home. Named once each, as the first recipe names it.
 */
async function atHome(db: Parameters<typeof viewersOf>[0], viewer: AppEnv["Variables"]["viewer"], listId: string): Promise<string[]> {
  // Yesterday in UTC, so nobody's today is counted as past whatever their time zone.
  const since = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const rows = await db
    .select({ name: recipeIngredient.name, skipKeys: mealPlanEntry.skipKeys })
    .from(mealPlanEntry)
    .innerJoin(recipe, and(eq(recipe.id, mealPlanEntry.recipeId), visibleTo(db, viewer, "recipe", recipe)))
    .innerJoin(recipeIngredient, eq(recipeIngredient.recipeId, recipe.id))
    .where(
      and(
        eq(mealPlanEntry.listId, listId),
        gte(mealPlanEntry.day, since),
        sql`cardinality(${mealPlanEntry.skipKeys}) > 0`,
        visibleTo(db, viewer, "meal_plan", mealPlanEntry),
      ),
    )
    .orderBy(asc(mealPlanEntry.day), asc(recipeIngredient.position));
  const names = new Map<string, string>();
  for (const r of rows) {
    const key = ingredientKey(r.name);
    if (r.skipKeys.includes(key) && !names.has(key)) names.set(key, r.name);
  }
  return [...names.values()];
}

/** Where the household finds things, by aisleKey: only what someone moved. A private list goes by its viewer's household. */
async function householdAisles(db: Parameters<typeof viewersOf>[0], viewer: Viewer, list: ListRow) {
  const home = list.householdId ?? [...viewer.memberships.keys()][0];
  const rows = home ? await db.select().from(householdAisle).where(eq(householdAisle.householdId, home)) : [];
  return new Map(rows.map((r) => [r.key, r.aisle]));
}

const shareSchema = z
  .object({
    householdId: z.string().nullable(),
    visibility: visibilitySchema,
    sharedWith: z.array(z.string()).default([]),
  })
  .refine((s) => s.visibility === "private" || s.householdId !== null, {
    message: "Sharing needs a household",
  });

async function parse<T extends z.ZodType>(schema: T, req: Request): Promise<z.infer<T> | z.ZodError> {
  const body = await req.json().catch(() => undefined);
  const result = schema.safeParse(body);
  return result.success ? result.data : result.error;
}

const archiveSchema = z.object({ archived: z.boolean() });

/**
 * The lists the viewer can see that match `where`, as the Lists tab shows
 * them: what's on each at a glance, who added the newest, and how many are
 * ticked.
 */
async function listSummaries(
  db: Parameters<typeof viewersOf>[0],
  viewer: AppEnv["Variables"]["viewer"],
  where: SQL,
  order: SQL[],
) {
  const openItems = db
    .select({ listId: listItem.listId, count: count().as("open_items") })
    .from(listItem)
    .where(eq(listItem.checked, false))
    .groupBy(listItem.listId)
    .as("open_items");
  const rows = await db
    .select({ list: shoppingList, openItems: openItems.count })
    .from(shoppingList)
    .leftJoin(openItems, eq(openItems.listId, shoppingList.id))
    .where(and(visibleTo(db, viewer, ITEM_TYPE, shoppingList), where))
    .orderBy(...order);
  const ids = rows.map((r) => r.list.id);
  // What's on each list at a glance: a few open items, newest first, who added the newest, and how many are ticked.
  const open = ids.length
    ? await db
      .select({ listId: listItem.listId, text: listItem.text, at: listItem.createdAt, by: user.name })
      .from(listItem)
      .leftJoin(user, eq(user.id, listItem.addedBy))
      .where(and(inArray(listItem.listId, ids), eq(listItem.checked, false)))
      .orderBy(desc(listItem.createdAt), ...itemOrder)
    : [];
  const ticked = ids.length
    ? await db
      .select({ listId: listItem.listId, count: count() })
      .from(listItem)
      .where(and(inArray(listItem.listId, ids), eq(listItem.checked, true)))
      .groupBy(listItem.listId)
    : [];
  return rows.map((r) => {
    const mine = open.filter((i) => i.listId === r.list.id);
    const newest = mine[0];
    return {
      ...r.list,
      openItems: r.openItems ?? 0,
      checkedItems: ticked.find((t) => t.listId === r.list.id)?.count ?? 0,
      preview: mine.slice(0, LIST_PREVIEW).map((i) => i.text),
      lastAdded: newest ? { name: newest.by, at: newest.at } : null,
    };
  });
}

/** One turn with the Home assistant, in the app or by text: see the /:id/assistant route. */
export async function askAssistant(viewer: Viewer, listId: string, asked: unknown, images: AiImage[] = []) {
  const input = assistantSchema.safeParse(asked);
  // The AI can take many seconds, so no transaction is open while it thinks:
  // what it needs is read in a short one first, and its answer saved in another (see app.ts).
  const prep = await asUser(viewer.userId, async (db) => {
    const list = await db.query.shoppingList.findFirst({ where: eq(shoppingList.id, listId) });
    const access = list && (await loadAccess(db, viewer, ITEM_TYPE, list));
    if (!list || !access?.edit) return { error: "Not found", status: 404 } as const;
    if (!input.success) return { error: "Write a message first", status: 400 } as const;
    // A shared list follows its household's choice; a private one, its owner's household.
    const ai = list.householdId ? await aiForHousehold(db, list.householdId, viewer.userId) : await aiForViewer(db, viewer);
    if (!ai) return { error: "AI is off", status: 409 } as const;

    // Recipes follow the person's own household's choice: they're the person's to show.
    const ownHousehold = [...viewer.memberships.keys()][0];
    const recipesOn = !ownHousehold || (await aiRecipesFor(db, [ownHousehold])).get(ownHousehold) !== false;
    const history = input.data.history.slice(-12);
    const mine = await ownItems(db, { listId: list.id, userId: viewer.userId, since: new Date(Date.now() - HOME_MEMORY_MS), label: "Home" });
    const others = await otherItems(db, list.id, new Set(mine.map((m) => m.itemId)));
    // What they asked just now, and what they said just before, so "and something with rice?" still finds rice.
    const asking = [input.data.message, ...history.filter((t) => t.from === "person").slice(-2).map((t) => t.text)].join(" ");
    const found = recipesOn ? await recipesForAssistant(db, viewer, asking) : null;
    const chores = await choresForAssistant(db, viewer, input.data.today ?? new Date().toISOString().slice(0, 10));
    return { list, ai, history, mine, others, found, chores, message: input.data.message };
  });
  if ("error" in prep) return { error: prep.error, status: prep.status };
  const { list, ai, history, mine, others, found, chores, message } = prep;
  const recipes: AssistantRecipe[] = found?.recipes ?? [];

  let reply: Reply | null = null;
  let failure = "";
  try {
    reply = await converseWithAi(ai, {
      history, mine, others, message, place: "home",
      recipes: found ? { list: found.recipes, total: found.total } : null,
      chores: chores?.text,
      images,
    });
  } catch (e) {
    failure = aiFailure(ai, "in the Home assistant", e);
  }
  const fallback = reply === null;

  return asUser(viewer.userId, async (db) => {
    let listed: string[] = [];
    const choreTalk = !reply && ABOUT_CHORES.test(message);
    if (!reply) {
      const extracted = await leaveOffListed(db, list.id, choreTalk || message === PICTURE ? [] : extractWithRules(message).items);
      listed = extracted.listed;
      reply = { say: "", add: extracted.add, change: [], remove: [], nothingNeeded: false, recipes: [] };
    }
    const r = reply;
    const done = await db.transaction((tx) =>
      applyReply(tx, { listId: list.id, listName: list.name, userId: viewer.userId, reply: r, mine, label: "Home" }),
    );
    const choresDone = chores && r.chores ? await applyChores(db, viewer, chores, r.chores) : null;
    const choresChanged = choresDone?.changed ?? false;
    const changed = done.put.length > 0 || done.removed.length > 0;
    const parts = done.summary ? [done.summary] : [];
    if (choresDone?.summary) parts.push(choresDone.summary);
    if (listed.length > 0) parts.push(alreadyListed(listed));
    if (fallback && choreTalk) {
      const why = failure ? ` (${failure.replace(/[.\s]+$/, "")})` : "";
      parts.push(`The AI didn't answer${why}, so I couldn't do anything with chores. Try again, or use the Chores tab.`);
    }
    else if (fallback && images.length > 0) {
      const why = failure ? ` (${failure.replace(/[.\s]+$/, "")})` : "";
      parts.push(`The AI couldn't look at your picture${why}. Could you say it in words?`);
    }
    else if (fallback) {
      // Says why, so whoever runs the server can fix it. Never secret: no keys in these.
      const why = failure ? ` (${failure.replace(/[.\s]+$/, "")})` : "";
      parts.push(
        changed || listed.length > 0
          ? `The AI didn't answer${why}, so I went by what you typed.`
          : `The AI didn't answer${why}. Try a plain item, like "2 lemons".`,
      );
    }
    else if (r.say) parts.push(r.say);
    else if (!changed && !choresDone?.summary) parts.push("Got it.");
    // Something put on an archived list brings it back.
    if (changed) await announce(db, done.put.length > 0 ? await restoreForAdding(db, list) : list);
    // The recipes it named, to open from the reply. Only ones this person can see.
    const pointed = r.recipes.flatMap((ref) => recipes.filter((x) => x.ref === ref).map(({ id, title }) => ({ id, title })));
    return { answer: { reply: parts.join(" "), changed, choresChanged, recipes: pointed } };
  });
}

export const lists = new Hono<AppEnv>()
  /** The lists in use. Archived ones are under /archived. */
  .get("/", async (c) => {
    const { db, viewer } = c.var;
    return c.json(await listSummaries(db, viewer, isNull(shoppingList.archivedAt), [desc(shoppingList.updatedAt)]));
  })

  /** Lists put away once they were done, most recently archived first. */
  .get("/archived", async (c) => {
    const { db, viewer } = c.var;
    return c.json(await listSummaries(db, viewer, isNotNull(shoppingList.archivedAt), [desc(shoppingList.archivedAt)]));
  })

  .post("/", async (c) => {
    const { db, viewer } = c.var;
    const input = await parse(createShoppingListSchema, c.req.raw);
    if (input instanceof z.ZodError) return c.json({ error: z.treeifyError(input) }, 400);
    if (input.householdId !== null && !viewer.memberships.has(input.householdId)) {
      return c.json({ error: "Not a member of that household" }, 403);
    }
    if (input.visibility !== "private" && input.householdId === null) {
      return c.json({ error: "Sharing needs a household" }, 400);
    }
    const [row] = await db.insert(shoppingList).values({ ...input, ownerId: viewer.userId }).returning();
    await announce(db, row!);
    return c.json(row, 201);
  })

  /**
   * Groceries still on the lists for meals planned before `today` (the
   * person's own date), grouped by meal, so the app can show what clearing
   * them would take off. `list` narrows it to one list.
   */
  .get("/past-meals", async (c) => {
    const { db, viewer } = c.var;
    const query = pastMealsQuery.safeParse({ today: c.req.query("today"), listId: c.req.query("list") });
    if (!query.success) return c.json({ error: "Give today as a date" }, 400);
    return c.json(await pastMeals(db, viewer, query.data.today, query.data.listId));
  })

  /** Takes those groceries off: lines only past meals needed go, shared lines go down by what they added. */
  .post("/past-meals/clear", async (c) => {
    const { db, viewer } = c.var;
    const input = await parse(pastMealsQuery, c.req.raw);
    if (input instanceof z.ZodError) return c.json({ error: "Give today as a date" }, 400);
    return c.json(await clearPastMeals(db, viewer, input.today, input.listId));
  })

  .get("/:id", async (c) => {
    const { db, viewer } = c.var;
    const list = await db.query.shoppingList.findFirst({ where: eq(shoppingList.id, c.req.param("id")) });
    // Same answer for "missing" and "not yours", so ids reveal nothing.
    if (!list || !(await loadAccess(db, viewer, ITEM_TYPE, list)).view) return c.json({ error: "Not found" }, 404);
    const items = await db
      .select()
      .from(listItem)
      .where(eq(listItem.listId, list.id))
      .orderBy(asc(listItem.checked), ...itemOrder);
    const shares = await db
      .select({ userId: itemShare.userId })
      .from(itemShare)
      .where(and(eq(itemShare.itemType, ITEM_TYPE), eq(itemShare.itemId, list.id)));
    const sources = await itemSources(db, viewer, items);
    const aisles = await householdAisles(db, viewer, list);
    return c.json({
      ...list,
      sharedWith: shares.map((s) => s.userId),
      atHome: await atHome(db, viewer, list.id),
      items: items.map((i) => ({ ...i, sources: sources.get(i.id) ?? [], aisle: aisles.get(aisleKey(i.text, i.unit)) ?? null })),
    });
  })

  .put("/:id/sharing", async (c) => {
    const { db, viewer } = c.var;
    const list = await db.query.shoppingList.findFirst({ where: eq(shoppingList.id, c.req.param("id")) });
    if (!list || !(await loadAccess(db, viewer, ITEM_TYPE, list)).view) return c.json({ error: "Not found" }, 404);
    if (list.ownerId !== viewer.userId) return c.json({ error: "Only whoever made it can change sharing" }, 403);
    const input = await parse(shareSchema, c.req.raw);
    if (input instanceof z.ZodError) return c.json({ error: z.treeifyError(input) }, 400);
    if (input.householdId !== null && !viewer.memberships.has(input.householdId)) {
      return c.json({ error: "Not a member of that household" }, 403);
    }
    const before = await viewersOf(db, ITEM_TYPE, list);
    const updated = await db.transaction(async (tx) => {
      await tx.delete(itemShare).where(and(eq(itemShare.itemType, ITEM_TYPE), eq(itemShare.itemId, list.id)));
      if (input.visibility === "members" && input.sharedWith.length > 0) {
        await tx
          .insert(itemShare)
          .values(input.sharedWith.map((userId) => ({ itemType: ITEM_TYPE, itemId: list.id, userId })));
      }
      const [row] = await tx
        .update(shoppingList)
        .set({ householdId: input.householdId, visibility: input.visibility })
        .where(eq(shoppingList.id, list.id))
        .returning();
      return row;
    });
    // People who just lost access hear about it too, so the list leaves their screen.
    await announce(db, updated!, before);
    return c.json(updated);
  })

  /**
   * Archives a list, or brings it back. Anyone who can tick things off it can
   * put it away; it leaves everyone's Lists tab, and nothing new goes on it
   * unless someone adds to it, which brings it back.
   */
  .put("/:id/archived", async (c) => {
    const { db, viewer } = c.var;
    const list = await db.query.shoppingList.findFirst({ where: eq(shoppingList.id, c.req.param("id")) });
    const access = list && (await loadAccess(db, viewer, ITEM_TYPE, list));
    if (!list || !access?.view) return c.json({ error: "Not found" }, 404);
    if (!access.edit) return c.json({ error: "Not allowed" }, 403);
    const input = await parse(archiveSchema, c.req.raw);
    if (input instanceof z.ZodError) return c.json({ error: z.treeifyError(input) }, 400);
    // Archiving twice keeps the first time, so the archive's order doesn't jump.
    const archivedAt = input.archived ? (list.archivedAt ?? new Date()) : null;
    const [row] = await db.update(shoppingList).set({ archivedAt }).where(eq(shoppingList.id, list.id)).returning();
    await announce(db, row!);
    return c.json(row);
  })

  .delete("/:id", async (c) => {
    const { db, viewer } = c.var;
    const list = await db.query.shoppingList.findFirst({ where: eq(shoppingList.id, c.req.param("id")) });
    const access = list && (await loadAccess(db, viewer, ITEM_TYPE, list));
    if (!list || !access?.view) return c.json({ error: "Not found" }, 404);
    if (!access.manage) return c.json({ error: "Not allowed" }, 403);
    const viewers = await viewersOf(db, ITEM_TYPE, list);
    await db.delete(shoppingList).where(eq(shoppingList.id, list.id));
    await db.delete(itemShare).where(and(eq(itemShare.itemType, ITEM_TYPE), eq(itemShare.itemId, list.id)));
    notify(viewers, { type: "list", id: list.id });
    return c.body(null, 204);
  })

  .post("/:id/items", async (c) => {
    const { db, viewer } = c.var;
    const list = await db.query.shoppingList.findFirst({ where: eq(shoppingList.id, c.req.param("id")) });
    const access = list && (await loadAccess(db, viewer, ITEM_TYPE, list));
    if (!list || !access?.edit) return c.json({ error: "Not found" }, 404);
    const input = await parse(createListItemSchema, c.req.raw);
    if (input instanceof z.ZodError) return c.json({ error: z.treeifyError(input) }, 400);
    // The same thing still to buy gets the amount added. An offline edit sent again finds what it did the first time.
    const added = await db.transaction((tx) => addTyped(tx, list.id, { ...input, addedBy: viewer.userId }));
    if (!added) return c.json({ error: "Item id already used" }, 409);
    // Adding to an archived list (an edit made offline before it was put away, say) brings it back.
    await db.update(shoppingList).set({ updatedAt: new Date(), archivedAt: null }).where(eq(shoppingList.id, list.id));
    await announce(db, list);
    return c.json(added.item, added.isNew ? 201 : 200);
  })

  /**
   * The Home screen's "add to list" box, as a chat with the assistant. With AI
   * on it reads what the person means, fixes typos, spots what's already on
   * the list, and can change or take off what it added earlier. Unless the
   * household turned it off, it can also look through the recipes this person
   * can see, and answers with links to them. It also looks after the
   * household's chores: sets them up, changes, removes and ticks them off,
   * with the Chores tab's rules (see chores/assistant.ts). If the AI fails,
   * it adds what it can read with the rules.
   */
  .post("/:id/assistant", async (c) => {
    const done = await askAssistant(c.var.viewer, c.req.param("id"), await c.req.json().catch(() => undefined));
    return "error" in done ? c.json({ error: done.error }, done.status) : c.json(done.answer);
  })

  .patch("/:id/items/:itemId", async (c) => {
    const { db, viewer } = c.var;
    const list = await db.query.shoppingList.findFirst({ where: eq(shoppingList.id, c.req.param("id")) });
    const access = list && (await loadAccess(db, viewer, ITEM_TYPE, list));
    if (!list || !access?.edit) return c.json({ error: "Not found" }, 404);
    const input = await parse(updateListItemSchema, c.req.raw);
    if (input instanceof z.ZodError) return c.json({ error: z.treeifyError(input) }, 400);
    const before = (await findLine(db, list.id, c.req.param("itemId")))?.item;
    if (!before) return c.json({ error: "Not found" }, 404);
    const where = eq(listItem.id, before.id);
    // An amount set by hand stays when a meal adds to the line later.
    const amount = input.quantity ? amountIn(input.quantity, input.unit ?? before.unit) : null;
    if (amount) {
      await db.transaction((tx) => setAmount(tx, before, amount));
      delete input.quantity;
      delete input.unit;
    }
    const ticked = input.checked !== undefined && input.checked !== before.checked;
    const [row] = await db
      .update(listItem)
      .set({
        ...input, updatedAt: new Date(),
        ...(ticked ? { checkedBy: input.checked ? viewer.userId : null, checkedAt: input.checked ? new Date() : null } : {}),
      })
      .where(where)
      .returning();
    if (!row) return c.json({ error: "Not found" }, 404);
    if (ticked) {
      await noteTick(db, viewer, list, row);
      await tripItemTicked(db, viewer, list, row);
    }
    await announce(db, list);
    return c.json(row);
  })

  /** Moves an item to another aisle, and remembers it for the household's lists from now on. */
  .put("/:id/items/:itemId/aisle", async (c) => {
    const { db, viewer } = c.var;
    const list = await db.query.shoppingList.findFirst({ where: eq(shoppingList.id, c.req.param("id")) });
    const access = list && (await loadAccess(db, viewer, ITEM_TYPE, list));
    if (!list || !access?.edit) return c.json({ error: "Not found" }, 404);
    // What's on a private list is nobody else's to know, so it isn't remembered for everyone.
    if (list.householdId === null || list.visibility !== "household" || !viewer.memberships.has(list.householdId)) {
      return c.json({ error: "Aisles are remembered from lists the whole household shares" }, 400);
    }
    const input = await parse(moveAisleSchema, c.req.raw);
    if (input instanceof z.ZodError) return c.json({ error: "Pick an aisle" }, 400);
    const line = await findLine(db, list.id, c.req.param("itemId"));
    if (!line) return c.json({ error: "Not found" }, 404);
    await db
      .insert(householdAisle)
      .values({ householdId: list.householdId, key: aisleKey(line.item.text, line.item.unit), aisle: input.aisle, addedBy: viewer.userId })
      .onConflictDoUpdate({ target: [householdAisle.householdId, householdAisle.key], set: { aisle: input.aisle, addedBy: viewer.userId } });
    await announce(db, list);
    return c.json({ aisle: input.aisle });
  })

  .delete("/:id/items/:itemId", async (c) => {
    const { db, viewer } = c.var;
    const list = await db.query.shoppingList.findFirst({ where: eq(shoppingList.id, c.req.param("id")) });
    const access = list && (await loadAccess(db, viewer, ITEM_TYPE, list));
    if (!list || !access?.edit) return c.json({ error: "Not found" }, 404);
    const line = await findLine(db, list.id, c.req.param("itemId"));
    if (line?.partId) {
      // What this person added joined someone else's line: only their part goes.
      const partId = line.partId;
      await db.transaction(async (tx) => {
        await tx.delete(listItemContribution).where(eq(listItemContribution.id, partId));
        await recomputeItems(tx, [line.item.id]);
      });
    } else if (line) {
      await leaveOffMeals(db, line.item);
      await db.delete(listItem).where(eq(listItem.id, line.item.id));
    }
    await announce(db, list);
    return c.body(null, 204);
  });
