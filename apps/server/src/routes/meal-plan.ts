import {
  createMealSchema, ingredientKey, MEAL_SLOTS, stapleIndexes, NUGGET_DAYS, mealPlanRangeSchema, mealPlanToListSchema, updateMealSchema,
  type ShoppedFor,
} from "@homefarer/shared";
import { and, asc, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { loadAccess, viewersOf, visibleTo } from "../access";
import type { AppEnv } from "../app";
import type { Db } from "../db";
import { chore, mealPlanEntry, recipe, shoppingList } from "../db/schema";
import { ensureMealChores } from "../chores/meal-chores";
import { addIngredientsToList, type IngredientBatch } from "../lists/add-ingredients";
import { restoreForAdding } from "../lists/archive";
import { addMealToList, removeMealFromList } from "../lists/meal-groceries";
import { addUp, boughtFor, ingredientsOf, skipKeysAfterSwap, stillNeeded } from "../lists/meal-needs";
import { mealSwaps } from "../lists/meal-swaps";
import { asUser } from "../db/request";
import { notify } from "../live";
import { mealChanged } from "../calendar/sync";
import { mealConflicts } from "../dietary";
import { dietNuggets, nuggetMeals } from "../diet-nuggets";
import { aiForViewer, mealTimesForViewer } from "../ai/household";
import { householdCategories } from "./ingredients";

const ITEM_TYPE = "meal_plan";
type Entry = typeof mealPlanEntry.$inferSelect;

async function parse<T extends z.ZodType>(schema: T, req: Request): Promise<z.infer<T> | z.ZodError> {
  const body = await req.json().catch(() => undefined);
  const result = schema.safeParse(body);
  return result.success ? result.data : result.error;
}

async function loadEntry(db: Db, id: string) {
  if (!z.uuid().safeParse(id).success) return undefined;
  return db.query.mealPlanEntry.findFirst({ where: eq(mealPlanEntry.id, id) });
}

async function announce(db: Db, ...entries: Entry[]) {
  const ids = new Set<string>();
  for (const e of entries) for (const id of await viewersOf(db, ITEM_TYPE, e)) ids.add(id);
  notify(ids, { type: "plan" });
}

/**
 * What the app gets for each meal. The recipe id is only given to people who
 * can open that recipe; everyone on the plan sees the title. Each meal says
 * whose dietary needs it clashes with, and with which ingredients.
 */
async function present(db: Db, viewer: AppEnv["Variables"]["viewer"], entries: Entry[]) {
  const recipeIds = [...new Set(entries.map((e) => e.recipeId).filter((id): id is string => id !== null))];
  const visible = new Set(
    recipeIds.length === 0
      ? []
      : (
          await db
            .select({ id: recipe.id })
            .from(recipe)
            .where(and(inArray(recipe.id, recipeIds), visibleTo(db, viewer, "recipe", recipe)))
        ).map((r) => r.id),
  );
  const conflicts = await mealConflicts(db, entries);
  // Who cooks and who cleans up: the meal's chore slots.
  const slots =
    entries.length === 0
      ? []
      : await db
          .select({ id: chore.id, mealId: chore.mealId, mealRole: chore.mealRole, assigneeIds: chore.assigneeIds })
          .from(chore)
          .where(inArray(chore.mealId, entries.map((e) => e.id)));
  const slot = (mealId: string, role: string) => {
    const s = slots.find((x) => x.mealId === mealId && x.mealRole === role);
    return s ? { choreId: s.id, assigneeIds: s.assigneeIds } : null;
  };
  return entries.map((e) => ({
    id: e.id,
    day: e.day,
    slot: e.slot,
    title: e.title,
    servings: e.servings,
    recipeId: e.recipeId && visible.has(e.recipeId) ? e.recipeId : null,
    shared: e.visibility !== "private",
    listedAt: e.listedAt,
    listId: e.listId,
    ownerId: e.ownerId,
    conflicts: conflicts.get(e.id) ?? [],
    cook: slot(e.id, "cook"),
    cleanUp: slot(e.id, "clean_up"),
  }));
}

/** Puts a meal on the plan. Undefined when the recipe isn't there or the person can't open it. */
export async function addMeal(db: Db, viewer: AppEnv["Variables"]["viewer"], input: z.infer<typeof createMealSchema>): Promise<Entry | undefined> {
  let title = input.title;
  let skipKeys: string[] = [];
  if (input.recipeId) {
    const r = await db.query.recipe.findFirst({ where: eq(recipe.id, input.recipeId) });
    if (!r || !(await loadAccess(db, viewer, "recipe", r)).view) return undefined;
    title ??= r.title;
    const ings = await ingredientsOf(db, r.id);
    // The household's staples stay off the grocery list unless the person picked them to buy.
    const home = [...viewer.memberships.keys()][0];
    const staples = home ? stapleIndexes(await householdCategories(db, home), ings) : [];
    const buy = new Set(input.buyStaples);
    const skip = new Set([...input.skip, ...staples.filter((i) => !buy.has(i))]);
    // Kept by name, so they still match if the recipe is edited later.
    skipKeys = [...new Set([...skip].flatMap((i) => (ings[i] ? [ingredientKey(ings[i].name)] : [])))];
  }

  // The family plans together: a meal goes on the household's plan unless the person keeps it to themselves.
  const householdId = input.shared ? ([...viewer.memberships.keys()][0] ?? null) : null;
  const [row] = await db
    .insert(mealPlanEntry)
    .values({
      day: input.day, slot: input.slot, recipeId: input.recipeId, title: title!, servings: input.servings, skipKeys,
      ownerId: viewer.userId, householdId, visibility: householdId ? "household" : "private",
    })
    .returning();
  // Planning a meal puts what it needs on the grocery list straight away.
  const listed = await addMealToList(db, viewer, row!);
  await announce(db, listed);
  mealChanged(listed);
  return listed;
}

/**
 * What changes on a planned meal when it becomes another recipe, or a meal
 * with only a title. Undefined when the person can't open the recipe.
 */
async function swapFields(
  db: Db,
  viewer: AppEnv["Variables"]["viewer"],
  entry: Entry,
  recipeId: string | null,
  title: string | undefined,
): Promise<Pick<Entry, "recipeId" | "title" | "skipKeys"> | undefined> {
  if (!recipeId) return { recipeId: null, title: title!, skipKeys: [] };
  const r = await db.query.recipe.findFirst({ where: eq(recipe.id, recipeId) });
  if (!r || !(await loadAccess(db, viewer, "recipe", r)).view) return undefined;
  const home = [...viewer.memberships.keys()][0];
  const before = { ingredients: entry.recipeId ? await ingredientsOf(db, entry.recipeId) : [], skipKeys: entry.skipKeys };
  const skipKeys = skipKeysAfterSwap(home ? await householdCategories(db, home) : [], before, await ingredientsOf(db, r.id));
  return { recipeId: r.id, title: r.title, skipKeys };
}

export const mealPlan = new Hono<AppEnv>()
  /** Meals from `from` to `to` (inclusive), in day and slot order. */
  .get("/", async (c) => {
    const { db, viewer } = c.var;
    const range = mealPlanRangeSchema.safeParse({ from: c.req.query("from"), to: c.req.query("to") });
    if (!range.success) return c.json({ error: "Give from and to as dates, at most 62 days apart" }, 400);
    for (const h of viewer.memberships.keys()) await ensureMealChores(h, range.data.from, range.data.to);
    const rows = await db
      .select()
      .from(mealPlanEntry)
      .where(and(visibleTo(db, viewer, ITEM_TYPE, mealPlanEntry), gte(mealPlanEntry.day, range.data.from), lte(mealPlanEntry.day, range.data.to)))
      .orderBy(asc(mealPlanEntry.day), asc(mealPlanEntry.createdAt));
    rows.sort((a, b) => a.day.localeCompare(b.day) || MEAL_SLOTS.indexOf(a.slot) - MEAL_SLOTS.indexOf(b.slot));
    return c.json(await present(db, viewer, rows));
  })

  /**
   * Three short notes about what's planned for the 7 days from `from` (the
   * person's today): from the AI when it's on, cached per plan, else simple
   * facts. `fresh=1` asks for new ones. Only meal titles, tags and
   * ingredient names are looked at, never who eats what.
   */
  .get("/nuggets", async (c) => {
    const { viewer } = c.var;
    const from = z.iso.date().safeParse(c.req.query("from"));
    if (!from.success) return c.json({ error: "Give from as a date" }, 400);
    const to = addDays(from.data, NUGGET_DAYS - 1);
    // Read in a short transaction, then ask the AI with none open (see app.ts).
    const { meals, ai, times } = await asUser(viewer.userId, async (db) => {
      const meals = await nuggetMeals(db, viewer, from.data, to);
      const [ai, times] = await Promise.all([aiForViewer(db, viewer), mealTimesForViewer(db, viewer)]);
      return { meals, ai, times };
    });
    const result = await dietNuggets(ai, from.data, meals, c.req.query("fresh") === "1", times);
    return c.json({ from: from.data, to, ...result });
  })

  .post("/", async (c) => {
    const { db, viewer } = c.var;
    const input = await parse(createMealSchema, c.req.raw);
    if (input instanceof z.ZodError) return c.json({ error: z.treeifyError(input) }, 400);
    const row = await addMeal(db, viewer, input);
    if (!row) return c.json({ error: "Recipe not found" }, 404);
    return c.json((await present(db, viewer, [row]))[0], 201);
  })

  /**
   * What a planned meal could be swapped for: the recipes the person can see,
   * best first, each with what it would do to the grocery list.
   */
  .get("/:id/swaps", async (c) => {
    const { db, viewer } = c.var;
    const entry = await loadEntry(db, c.req.param("id"));
    const access = entry && (await loadAccess(db, viewer, ITEM_TYPE, entry));
    if (!entry || !access?.view) return c.json({ error: "Not found" }, 404);
    if (!access.edit) return c.json({ error: "Not allowed" }, 403);
    return c.json(await mealSwaps(db, viewer, entry));
  })

  /** Moves a meal to another day or slot, changes how many it serves, or swaps it for something else. */
  .patch("/:id", async (c) => {
    const { db, viewer } = c.var;
    const entry = await loadEntry(db, c.req.param("id"));
    const access = entry && (await loadAccess(db, viewer, ITEM_TYPE, entry));
    if (!entry || !access?.view) return c.json({ error: "Not found" }, 404);
    if (!access.edit) return c.json({ error: "Not allowed" }, 403);
    const input = await parse(updateMealSchema, c.req.raw);
    if (input instanceof z.ZodError) return c.json({ error: z.treeifyError(input) }, 400);
    const swapped = input.recipeId !== undefined && (input.recipeId !== entry.recipeId || input.title !== undefined);
    const change: Partial<Entry> = input;
    if (swapped) {
      const swap = await swapFields(db, viewer, entry, input.recipeId!, input.title);
      if (!swap) return c.json({ error: "Recipe not found" }, 404);
      Object.assign(change, swap);
    }
    let [row] = await db.update(mealPlanEntry).set(change).where(eq(mealPlanEntry.id, entry.id)).returning();
    if (swapped || (input.servings !== undefined && input.servings !== entry.servings && entry.listedAt)) {
      // Another meal, or cooking for more or fewer: swap the old amounts on the grocery list for new ones.
      // What's already bought for the meal stays ticked, and counts towards it.
      row = await addMealToList(db, viewer, await removeMealFromList(db, row!));
    }
    await announce(db, row!);
    mealChanged(row!, { before: entry });
    return c.json((await present(db, viewer, [row!]))[0]);
  })

  /**
   * Takes a meal off the plan. With `unlessShopped=1`, a meal that something
   * has already been bought for stays, and the reply (409) says what, so the
   * app can ask first.
   */
  .delete("/:id", async (c) => {
    const { db, viewer } = c.var;
    const entry = await loadEntry(db, c.req.param("id"));
    const access = entry && (await loadAccess(db, viewer, ITEM_TYPE, entry));
    if (!entry || !access?.view) return c.json({ error: "Not found" }, 404);
    if (!access.edit) return c.json({ error: "Not allowed" }, 403);
    if (c.req.query("unlessShopped") === "1") {
      const shoppedFor = addUp((await boughtFor(db, [entry])).get(entry.id)!);
      if (shoppedFor.length > 0) {
        return c.json({ error: "This has been shopped for", shoppedFor } satisfies ShoppedFor, 409);
      }
    }
    // What only this meal needed comes off the grocery list again.
    await removeMealFromList(db, entry);
    await db.delete(mealPlanEntry).where(eq(mealPlanEntry.id, entry.id));
    await announce(db, entry);
    mealChanged(entry, { removed: true });
    return c.body(null, 204);
  })

  /**
   * Puts the ingredients of every planned meal in the range that isn't on a
   * list yet onto the given grocery list, each scaled to its servings and
   * merged with the rest. Meals already added are left alone, so pressing it
   * twice adds nothing twice.
   */
  .post("/to-list", async (c) => {
    const { db, viewer } = c.var;
    const input = await parse(mealPlanToListSchema, c.req.raw);
    if (input instanceof z.ZodError) return c.json({ error: z.treeifyError(input) }, 400);
    const list = await db.query.shoppingList.findFirst({ where: eq(shoppingList.id, input.listId) });
    if (!list || !(await loadAccess(db, viewer, "shopping_list", list)).edit) return c.json({ error: "List not found" }, 404);
    await restoreForAdding(db, list);

    const result = await db.transaction(async (tx) => {
      const entries = await tx
        .select()
        .from(mealPlanEntry)
        .where(
          and(
            visibleTo(db, viewer, ITEM_TYPE, mealPlanEntry),
            gte(mealPlanEntry.day, input.from),
            lte(mealPlanEntry.day, input.to),
            isNull(mealPlanEntry.listedAt),
          ),
        )
        .orderBy(asc(mealPlanEntry.day))
        .for("update");

      const bought = await boughtFor(tx, entries);
      let meals = 0, notShared = 0, noRecipe = 0;
      const batches: IngredientBatch[] = [];
      const done: Entry[] = [];
      for (const e of entries) {
        if (!e.recipeId) {
          noRecipe++;
          continue;
        }
        const r = await tx.query.recipe.findFirst({ where: eq(recipe.id, e.recipeId) });
        // Someone else's private recipe stays private, ingredients included.
        if (!r || !(await loadAccess(db, viewer, "recipe", r)).view) {
          notShared++;
          continue;
        }
        const ings = await ingredientsOf(tx, r.id);
        batches.push({
          ingredients: stillNeeded(ings, {
            fromServings: r.servings, toServings: e.servings, skipKeys: e.skipKeys, bought: bought.get(e.id)!,
          }),
          // Already scaled to the meal's servings.
          fromServings: 1, toServings: 1,
          // Whoever put the meal on the plan asked for these.
          origin: { recipeId: r.id, mealPlanEntryId: e.id, label: e.title, addedBy: e.ownerId },
        });
        meals++;
        const [row] = await tx
          .update(mealPlanEntry)
          .set({ listedAt: new Date(), listId: list.id })
          .where(eq(mealPlanEntry.id, e.id))
          .returning();
        done.push(row!);
      }
      // All the week's meals are added together, so amounts are totalled before rounding.
      const { added, merged } = batches.length > 0
        ? await addIngredientsToList(tx, { listId: list.id, userId: viewer.userId, source: "meal_plan", batches })
        : { added: 0, merged: 0 };
      return { meals, added, merged, notShared, noRecipe, done };
    });

    if (result.done.length > 0) await announce(db, ...result.done);
    notify(await viewersOf(db, "shopping_list", list), { type: "list", id: list.id });
    const { done: _done, ...counts } = result;
    return c.json(counts);
  });

/** The day `n` days after `day`, both as YYYY-MM-DD. */
function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
