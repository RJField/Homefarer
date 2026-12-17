import {
  addRecipeToListSchema, ingredientKey, recipeInputSchema, scaleAmount, sumAmounts, UNITS, visibilitySchema,
  type Amount, type RecipeDraft, type Unit,
} from "@homefarer/shared";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { loadAccess, viewersOf, visibleTo } from "../access";
import type { AppEnv } from "../app";
import type { Db } from "../db";
import { itemShare, listItem, recipe, recipeIngredient, shoppingList } from "../db/schema";
import { notify } from "../live";
import { FetchRefused, safeFetchText } from "../recipes/safe-fetch";
import { cookbookZip } from "../recipes/cookbook";
import { recipeFromHtml } from "../recipes/schema-org";
import { AiUnavailable, MAX_RECIPE_TEXT } from "../ai";
import { recipeAi } from "../ai/current";
import { draftToText, pageText, recipeFromText } from "../recipes/from-text";
import { looksLikePdf, MAX_PDF_BYTES, pdfText } from "../recipes/pdf-text";
import { toDraft } from "../ai/recipe-format";

const ITEM_TYPE = "recipe";

const shareSchema = z
  .object({
    householdId: z.string().nullable(),
    visibility: visibilitySchema,
    sharedWith: z.array(z.string()).default([]),
  })
  .refine((s) => s.visibility === "private" || s.householdId !== null, { message: "Sharing needs a household" });

async function parse<T extends z.ZodType>(schema: T, req: Request): Promise<z.infer<T> | z.ZodError> {
  const body = await req.json().catch(() => undefined);
  const result = schema.safeParse(body);
  return result.success ? result.data : result.error;
}

async function loadRecipe(db: Db, id: string) {
  if (!z.uuid().safeParse(id).success) return undefined;
  return db.query.recipe.findFirst({ where: eq(recipe.id, id) });
}

async function withIngredients(db: Db, r: typeof recipe.$inferSelect) {
  const ingredients = await db
    .select()
    .from(recipeIngredient)
    .where(eq(recipeIngredient.recipeId, r.id))
    .orderBy(asc(recipeIngredient.position));
  const shares = await db
    .select({ userId: itemShare.userId })
    .from(itemShare)
    .where(and(eq(itemShare.itemType, ITEM_TYPE), eq(itemShare.itemId, r.id)));
  return {
    ...r,
    sharedWith: shares.map((s) => s.userId),
    ingredients: ingredients.map(({ quantity, unit, name, note, group }) => ({ quantity, unit, name, note, group })),
  };
}

export const recipes = new Hono<AppEnv>()
  .get("/", async (c) => {
    const { db, viewer } = c.var;
    const rows = await db
      .select({
        id: recipe.id, title: recipe.title, servings: recipe.servings, prepMinutes: recipe.prepMinutes,
        cookMinutes: recipe.cookMinutes, tags: recipe.tags, imageUrl: recipe.imageUrl, ownerId: recipe.ownerId,
        householdId: recipe.householdId, visibility: recipe.visibility, updatedAt: recipe.updatedAt,
      })
      .from(recipe)
      .where(visibleTo(db, viewer, ITEM_TYPE, recipe))
      .orderBy(desc(recipe.updatedAt));
    return c.json(rows);
  })

  /**
   * Cookbook export: a zip with one PDF per recipe. Without ids, every recipe
   * the person can see; with ids, just those (any they can't see are skipped).
   */
  .get("/export", async (c) => {
    const { db, viewer } = c.var;
    // A GET with ?ids=a,b so phones can hand the address straight to a download.
    const raw = c.req.query("ids");
    const ids = z.array(z.uuid()).max(500).safeParse(raw ? raw.split(",") : undefined);
    if (raw && !ids.success) return c.json({ error: "Unknown recipe ids" }, 400);
    const input = { ids: raw ? ids.data : undefined };
    const where = input.ids
      ? and(visibleTo(db, viewer, ITEM_TYPE, recipe), inArray(recipe.id, input.ids))
      : visibleTo(db, viewer, ITEM_TYPE, recipe);
    const rows = await db.select().from(recipe).where(where).orderBy(asc(recipe.title));
    if (rows.length === 0) return c.json({ error: "No recipes to export" }, 404);
    const full = await Promise.all(rows.map((r) => withIngredients(db, r)));
    const zip = await cookbookZip(full);
    const date = new Date().toISOString().slice(0, 10);
    return c.body(zip as Uint8Array<ArrayBuffer>, 200, {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="homefarer-cookbook-${date}.zip"`,
    });
  })

  /** Reads a recipe from a web page. Nothing is saved: the app shows it for checking first. */
  .post("/import/url", async (c) => {
    const input = await parse(z.object({ url: z.url() }), c.req.raw);
    if (input instanceof z.ZodError) return c.json({ error: "That doesn't look like a web link" }, 400);
    let page: { text: string; url: string };
    try {
      page = await safeFetchText(input.url);
    } catch (e) {
      // undici wraps connection errors, so look for the refusal in the cause too.
      const refused = e instanceof FetchRefused ? e : (e as { cause?: unknown })?.cause;
      if (refused instanceof FetchRefused) return c.json({ error: refused.message }, 422);
      return c.json({ error: "Couldn't open that page" }, 502);
    }
    const ruled = recipeFromHtml(page.text, page.url);
    const text = ruled ? draftToText(ruled) : pageText(page.text);
    const result = await withAi(ruled, text, page.url, ruled?.imageUrl ?? null);
    if (!result) {
      return c.json({ error: "No recipe found on that page. Try the PDF import, or type it in." }, 422);
    }
    return c.json(result);
  })

  /** Reads a recipe from an uploaded PDF (form field "file"). */
  .post("/import/pdf", async (c) => {
    const length = Number(c.req.header("content-length") ?? 0);
    if (length > MAX_PDF_BYTES + 64 * 1024) return c.json({ error: "That PDF is too big (10 MB at most)" }, 413);
    const form = await c.req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) return c.json({ error: "Choose a PDF file" }, 400);
    if (file.size > MAX_PDF_BYTES) return c.json({ error: "That PDF is too big (10 MB at most)" }, 413);
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!looksLikePdf(bytes)) return c.json({ error: "That file isn't a PDF" }, 400);
    let text: string;
    try {
      text = await pdfText(bytes);
    } catch {
      return c.json({ error: "Couldn't read that PDF" }, 422);
    }
    if (text.length < 20) {
      return c.json({ error: "That PDF has no text to read. Scanned pages aren't supported yet." }, 422);
    }
    if (text.length > MAX_RECIPE_TEXT) return c.json({ error: "That PDF has too much text for one recipe" }, 413);
    const result = await withAi(recipeFromText(text), text, null, null);
    if (!result) {
      return c.json({ error: "No recipe found in that PDF. Try typing it in instead." }, 422);
    }
    return c.json(result);
  })

  .post("/", async (c) => {
    const { db, viewer } = c.var;
    const input = await parse(recipeInputSchema, c.req.raw);
    if (input instanceof z.ZodError) return c.json({ error: z.treeifyError(input) }, 400);
    if (input.householdId !== null && !viewer.memberships.has(input.householdId)) {
      return c.json({ error: "Not a member of that household" }, 403);
    }
    if (input.visibility !== "private" && input.householdId === null) {
      return c.json({ error: "Sharing needs a household" }, 400);
    }
    const { ingredients, ...fields } = input;
    const saved = await db.transaction(async (tx) => {
      const [row] = await tx.insert(recipe).values({ ...fields, ownerId: viewer.userId }).returning();
      if (ingredients.length > 0) {
        await tx.insert(recipeIngredient).values(ingredients.map((i, position) => ({ ...i, recipeId: row!.id, position })));
      }
      return row!;
    });
    notify(await viewersOf(db, ITEM_TYPE, saved), { type: "recipe", id: saved.id });
    return c.json(await withIngredients(db, saved), 201);
  })

  .get("/:id", async (c) => {
    const { db, viewer } = c.var;
    const r = await loadRecipe(db, c.req.param("id"));
    if (!r || !(await loadAccess(db, viewer, ITEM_TYPE, r)).view) return c.json({ error: "Not found" }, 404);
    return c.json(await withIngredients(db, r));
  })

  /** Replaces the recipe's content. Anyone who can manage it may edit it. */
  .put("/:id", async (c) => {
    const { db, viewer } = c.var;
    const r = await loadRecipe(db, c.req.param("id"));
    const access = r && (await loadAccess(db, viewer, ITEM_TYPE, r));
    if (!r || !access?.view) return c.json({ error: "Not found" }, 404);
    if (!access.manage) return c.json({ error: "Not allowed" }, 403);
    const input = await parse(recipeInputSchema.omit({ householdId: true, visibility: true }), c.req.raw);
    if (input instanceof z.ZodError) return c.json({ error: z.treeifyError(input) }, 400);
    const { ingredients, ...fields } = input;
    const saved = await db.transaction(async (tx) => {
      const [row] = await tx.update(recipe).set(fields).where(eq(recipe.id, r.id)).returning();
      await tx.delete(recipeIngredient).where(eq(recipeIngredient.recipeId, r.id));
      if (ingredients.length > 0) {
        await tx.insert(recipeIngredient).values(ingredients.map((i, position) => ({ ...i, recipeId: r.id, position })));
      }
      return row!;
    });
    notify(await viewersOf(db, ITEM_TYPE, saved), { type: "recipe", id: saved.id });
    return c.json(await withIngredients(db, saved));
  })

  .put("/:id/sharing", async (c) => {
    const { db, viewer } = c.var;
    const r = await loadRecipe(db, c.req.param("id"));
    if (!r || !(await loadAccess(db, viewer, ITEM_TYPE, r)).view) return c.json({ error: "Not found" }, 404);
    if (r.ownerId !== viewer.userId) return c.json({ error: "Only the owner can change sharing" }, 403);
    const input = await parse(shareSchema, c.req.raw);
    if (input instanceof z.ZodError) return c.json({ error: z.treeifyError(input) }, 400);
    if (input.householdId !== null && !viewer.memberships.has(input.householdId)) {
      return c.json({ error: "Not a member of that household" }, 403);
    }
    const before = await viewersOf(db, ITEM_TYPE, r);
    const updated = await db.transaction(async (tx) => {
      await tx.delete(itemShare).where(and(eq(itemShare.itemType, ITEM_TYPE), eq(itemShare.itemId, r.id)));
      if (input.visibility === "members" && input.sharedWith.length > 0) {
        await tx.insert(itemShare).values(input.sharedWith.map((userId) => ({ itemType: ITEM_TYPE, itemId: r.id, userId })));
      }
      const [row] = await tx
        .update(recipe)
        .set({ householdId: input.householdId, visibility: input.visibility })
        .where(eq(recipe.id, r.id))
        .returning();
      return row!;
    });
    notify([...before, ...(await viewersOf(db, ITEM_TYPE, updated))], { type: "recipe", id: r.id });
    return c.json(await withIngredients(db, updated));
  })

  .delete("/:id", async (c) => {
    const { db, viewer } = c.var;
    const r = await loadRecipe(db, c.req.param("id"));
    const access = r && (await loadAccess(db, viewer, ITEM_TYPE, r));
    if (!r || !access?.view) return c.json({ error: "Not found" }, 404);
    if (!access.manage) return c.json({ error: "Not allowed" }, 403);
    const viewers = await viewersOf(db, ITEM_TYPE, r);
    await db.delete(recipe).where(eq(recipe.id, r.id));
    await db.delete(itemShare).where(and(eq(itemShare.itemType, ITEM_TYPE), eq(itemShare.itemId, r.id)));
    notify(viewers, { type: "recipe", id: r.id });
    return c.body(null, 204);
  })

  /**
   * Puts the recipe's ingredients on a shopping list, scaled to the servings
   * wanted. Lines for the same thing are merged with what is already on the
   * list and still unticked: 200 g butter + 0.5 kg butter = 700 g butter.
   */
  .post("/:id/to-list", async (c) => {
    const { db, viewer } = c.var;
    const r = await loadRecipe(db, c.req.param("id"));
    if (!r || !(await loadAccess(db, viewer, ITEM_TYPE, r)).view) return c.json({ error: "Not found" }, 404);
    const input = await parse(addRecipeToListSchema, c.req.raw);
    if (input instanceof z.ZodError) return c.json({ error: z.treeifyError(input) }, 400);
    const list = await db.query.shoppingList.findFirst({ where: eq(shoppingList.id, input.listId) });
    if (!list || !(await loadAccess(db, viewer, "shopping_list", list)).edit) {
      return c.json({ error: "List not found" }, 404);
    }

    const ingredients = await db
      .select()
      .from(recipeIngredient)
      .where(eq(recipeIngredient.recipeId, r.id))
      .orderBy(asc(recipeIngredient.position));
    const wanted = ingredients.filter((_, i) => !input.skip.includes(i));
    const existing = await db
      .select()
      .from(listItem)
      .where(and(eq(listItem.listId, list.id), eq(listItem.checked, false)));

    let added = 0;
    let merged = 0;
    await db.transaction(async (tx) => {
      for (const ing of wanted) {
        // "3 cloves garlic" has no unit but is still a count, so it is counted in pieces.
        const unit = ing.unit && ing.unit in UNITS ? (ing.unit as Unit) : ing.quantity !== null && !ing.unit ? "piece" : null;
        let amount: Amount | null =
          ing.quantity !== null && unit ? scaleAmount({ quantity: ing.quantity, unit }, r.servings, input.servings) : null;
        // Nobody buys 1.5 onions: whole things are rounded up for the shop.
        if (amount?.unit === "piece") amount = { ...amount, quantity: Math.ceil(amount.quantity - 1e-9) };
        const match = existing.find(
          (e) =>
            ingredientKey(e.text) === ingredientKey(ing.name) &&
            ((amount === null && e.quantity === null) ||
              (amount !== null && e.quantity !== null && e.unit !== null && e.unit in UNITS &&
                UNITS[e.unit as Unit].dimension === UNITS[amount.unit].dimension)),
        );
        if (match && amount && match.quantity !== null) {
          const [sum] = sumAmounts([{ quantity: match.quantity, unit: match.unit as Unit }, amount]);
          await tx.update(listItem).set({ quantity: sum!.quantity, unit: sum!.unit }).where(eq(listItem.id, match.id));
          match.quantity = sum!.quantity;
          match.unit = sum!.unit;
          merged++;
        } else if (match && !amount) {
          merged++; // Already on the list, and there's no amount to add.
        } else {
          const [row] = await tx
            .insert(listItem)
            .values({
              listId: list.id, text: ing.name, quantity: amount?.quantity ?? null, unit: amount?.unit ?? null,
              addedBy: viewer.userId, source: "recipe",
            })
            .returning();
          existing.push(row!);
          added++;
        }
      }
      await tx.update(shoppingList).set({ updatedAt: new Date() }).where(eq(shoppingList.id, list.id));
    });

    notify(await viewersOf(db, "shopping_list", list), { type: "list", id: list.id });
    return c.json({ added, merged });
  });

type ImportResult = RecipeDraft & { importedWith: "ai" | "rules"; notice: string | null };

/**
 * Hands the recipe text to the AI when one is set up, so the result is in the
 * house format with the prep moved up front. Falls back to what the rules
 * read when there is no AI or it fails.
 */
async function withAi(ruled: RecipeDraft | null, text: string, sourceUrl: string | null, imageUrl: string | null): Promise<ImportResult | null> {
  const ai = recipeAi();
  if (ai && text.length <= MAX_RECIPE_TEXT) {
    try {
      const draft = toDraft(await ai.structureRecipe(text), sourceUrl, imageUrl);
      if (draft) return { ...draft, importedWith: "ai", notice: null };
    } catch (e) {
      if (!(e instanceof AiUnavailable)) console.error(`Recipe AI (${ai.name}) failed:`, e);
      const notice = "The AI couldn't read this recipe, so it was read with simple rules. Check the steps.";
      return ruled ? { ...ruled, importedWith: "rules", notice } : null;
    }
  }
  return ruled ? { ...ruled, importedWith: "rules", notice: null } : null;
}
