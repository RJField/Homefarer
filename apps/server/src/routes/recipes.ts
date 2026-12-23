import {
  addRecipeToListSchema, autoChapters, coverCast, cookbookRequestSchema, defaultCookbookTitle, MAX_COOKBOOK_RECIPES,
  settleChapters, type ChapterPlan, MAX_TAG_SUGGESTIONS, normalizeTag, recipeInputSchema, suggestTags, visibilitySchema,
  ingredientKey, categoryKey, type RecipeDraft, type RenamedIngredient, MAX_PHOTO_BYTES, MAX_PHOTO_PAGES, MAX_PHOTOS_BYTES,
} from "@homefarer/shared";
import { and, asc, count, desc, eq, inArray } from "drizzle-orm";
import { strToU8, zipSync } from "fflate";
import { Hono } from "hono";
import { z } from "zod";
import { loadAccess, viewersOf, visibleTo } from "../access";
import type { AppEnv } from "../app";
import type { Db } from "../db";
import { itemShare, member, recipe, recipeIngredient, shoppingList } from "../db/schema";
import { conflictsAmong, loadNeeds } from "../dietary";
import { asUser } from "../db/request";
import { notify } from "../live";
import { FetchRefused, safeFetchText } from "../recipes/safe-fetch";
import { cookbookZip } from "../recipes/cookbook";
import { cookbookPdf, cookbookPrint, printNotes } from "../recipes/cookbook-book";
import { aiChapters } from "../ai/cookbook-chapters";
import { exportFamilies } from "../recipes/family";
import { recipeFromHtml } from "../recipes/schema-org";
import { aiFailure, AiNoImages, AiUnavailable, MAX_RECIPE_TEXT, type Ai, type AiImage } from "../ai";
import { AiLimitReached } from "../ai/limit";
import { aiForViewer, recipeLanguageForViewer } from "../ai/household";
import { draftToText, pageText, recipeFromText } from "../recipes/from-text";
import { looksLikePdf, MAX_PDF_BYTES, pdfText } from "../recipes/pdf-text";
import { photoDraft, settleNames, structureRecipe, structureRecipeFromPhotos, toDraft } from "../ai/recipe-format";
import { imageType } from "../recipes/photos";
import { addIngredientsToList } from "../lists/add-ingredients";
import { recipeChanged } from "../lists/meal-groceries";
import { ingredientsOf } from "../lists/meal-needs";
import { restoreForAdding } from "../lists/archive";
import { aiTagSuggestions } from "../ai/recipe-tags";
import { householdCategories } from "./ingredients";

const ITEM_TYPE = "recipe";

const shareSchema = z
  .object({
    householdId: z.string().nullable(),
    visibility: visibilitySchema,
    sharedWith: z.array(z.string()).default([]),
  })
  .refine((s) => s.visibility === "private" || s.householdId !== null, { message: "Sharing needs a household" });

/** The recipe as it stands on the check screen, unsaved, for tag ideas. */
const suggestTagsSchema = z.object({
  title: z.string().trim().max(200).default(""),
  ingredients: z.array(z.string().trim().max(400)).max(200).default([]),
  steps: z.array(z.string().trim().max(4000)).max(300).default([]),
  prepMinutes: z.number().int().nonnegative().max(10_000).nullable().default(null),
  cookMinutes: z.number().int().nonnegative().max(10_000).nullable().default(null),
  tags: z.array(z.string().trim().max(50)).max(30).default([]),
});

/** Most of the family's own tags shown to the AI, so it reuses their words. */
const MAX_KNOWN_TAGS = 80;
/** Most of the household's ingredient names shown to the AI on import. */
const MAX_KNOWN_NAMES = 200;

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
        description: recipe.description,
      })
      .from(recipe)
      .where(visibleTo(db, viewer, ITEM_TYPE, recipe))
      .orderBy(desc(recipe.updatedAt));
    // Ingredient names so the app can search by them. Only for the recipes above, which the viewer can see.
    const names = rows.length
      ? await db
          .select({ recipeId: recipeIngredient.recipeId, name: recipeIngredient.name })
          .from(recipeIngredient)
          .where(inArray(recipeIngredient.recipeId, rows.map((r) => r.id)))
          .orderBy(asc(recipeIngredient.position))
      : [];
    const byRecipe = new Map<string, string[]>(rows.map((r) => [r.id, []]));
    for (const n of names) byRecipe.get(n.recipeId)?.push(n.name);
    return c.json(rows.map((r) => ({ ...r, ingredients: byRecipe.get(r.id) ?? [] })));
  })

  /**
   * Cookbook export: a zip with one PDF per recipe. Without ids, every recipe
   * the person can see; with ids, just those (any they can't see are skipped).
   * Each PDF's header shows the recipe's household (or the viewer's) cooking it.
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
    const [full, familyOf] = await Promise.all([Promise.all(rows.map((r) => withIngredients(db, r))), exportFamilies(db, viewer)]);
    const zip = await cookbookZip(full, familyOf);
    const date = new Date().toISOString().slice(0, 10);
    return c.body(zip as Uint8Array<ArrayBuffer>, 200, {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="homefarer-cookbook-${date}.zip"`,
    });
  })

  /**
   * The cookbook as one A5 PDF: a cover with the household drawn in, a page of
   * who's in the household today, contents, chapters and a back cover. With
   * `print`, a zip of the files a print-on-demand printer asks for instead. The
   * recipes are the ones picked (or every recipe the person can see), or,
   * with custom chapters, the ones the chapters name. Recipes the person
   * can't see are skipped.
   */
  .post("/cookbook", async (c) => {
    const { db, viewer } = c.var;
    const input = await parse(cookbookRequestSchema, c.req.raw);
    if (input instanceof z.ZodError) return c.json({ error: z.treeifyError(input) }, 400);
    if (input.chapters === "custom" && !input.plan?.length) return c.json({ error: "Custom chapters need a plan" }, 400);
    const ids = input.chapters === "custom" ? [...new Set(input.plan!.flatMap((ch) => ch.recipeIds))] : input.ids;
    if (ids && ids.length > MAX_COOKBOOK_RECIPES) return c.json({ error: `A cookbook holds ${MAX_COOKBOOK_RECIPES} recipes at most` }, 400);
    const where = ids
      ? and(visibleTo(db, viewer, ITEM_TYPE, recipe), inArray(recipe.id, ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]))
      : visibleTo(db, viewer, ITEM_TYPE, recipe);
    const rows = await db.select().from(recipe).where(where).orderBy(asc(recipe.title)).limit(MAX_COOKBOOK_RECIPES);
    if (rows.length === 0) return c.json({ error: "No recipes to put in the cookbook" }, 404);
    const [full, familyOf] = await Promise.all([Promise.all(rows.map((r) => withIngredients(db, r))), exportFamilies(db, viewer)]);
    const byId = new Map(full.map((r) => [r.id, r]));
    const chapterInput = full.map((r) => ({ id: r.id, title: r.title, tags: r.tags, ingredients: r.ingredients.map((i) => i.name) }));
    const plan: ChapterPlan[] =
      input.chapters === "custom" ? settleChapters(input.plan!, chapterInput) : autoChapters(chapterInput, input.chapters);
    // The book belongs to the viewer's own household, whoever added each recipe.
    const family = familyOf({ householdId: null });
    const householdId = [...viewer.memberships.keys()][0] ?? viewer.userId;
    const book = {
      title: input.title || defaultCookbookTitle(family.householdName),
      subtitle: input.subtitle || null,
      cover: input.cover,
      palette: input.palette,
      chaptered: input.chapters !== "none",
      chapters: plan.map((ch) => ({ title: ch.title, recipes: ch.recipeIds.map((id) => byId.get(id)!) })),
      family,
      coverCast: coverCast(family.cast, input.castIds),
      seed: householdId,
    };
    const date = new Date().toISOString().slice(0, 10);
    if (input.print) {
      const files = await cookbookPrint(book, { spineMm: input.spineMm });
      const zip = zipSync({
        "cookbook-interior.pdf": files.interior,
        "cookbook-cover.pdf": files.cover,
        "README.txt": strToU8(printNotes(files.pages, files.spineMm, input.spineMm !== undefined)),
      }, { level: 0 });
      return c.body(zip as Uint8Array<ArrayBuffer>, 200, {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="homefarer-cookbook-print-${date}.zip"`,
      });
    }
    const pdf = await cookbookPdf(book);
    return c.body(pdf as Uint8Array<ArrayBuffer>, 200, {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="homefarer-cookbook-${date}.pdf"`,
    });
  })

  /**
   * Chapter ideas for the cookbook from the household's AI, for the person to
   * check and change before the book is made. Without AI (or if it fails),
   * the rules sort by kind of dish instead, and say so.
   */
  .post("/cookbook/chapters", async (c) => {
    const { viewer } = c.var;
    const input = await parse(z.object({ ids: z.array(z.uuid()).max(MAX_COOKBOOK_RECIPES).optional() }), c.req.raw);
    if (input instanceof z.ZodError) return c.json({ error: z.treeifyError(input) }, 400);
    // Read in a short transaction, then ask the AI with none open (see app.ts).
    const { list, ai } = await asUser(viewer.userId, async (db) => {
      const where = input.ids
        ? and(visibleTo(db, viewer, ITEM_TYPE, recipe), inArray(recipe.id, input.ids.length ? input.ids : ["00000000-0000-0000-0000-000000000000"]))
        : visibleTo(db, viewer, ITEM_TYPE, recipe);
      const rows = await db.select({ id: recipe.id, title: recipe.title, tags: recipe.tags }).from(recipe).where(where).orderBy(asc(recipe.title));
      const names = rows.length
        ? await db
            .select({ recipeId: recipeIngredient.recipeId, name: recipeIngredient.name })
            .from(recipeIngredient)
            .where(inArray(recipeIngredient.recipeId, rows.map((r) => r.id)))
            .orderBy(asc(recipeIngredient.position))
        : [];
      const byRecipe = new Map<string, string[]>(rows.map((r) => [r.id, []]));
      for (const n of names) byRecipe.get(n.recipeId)?.push(n.name);
      const list = rows.map((r) => ({ ...r, ingredients: byRecipe.get(r.id) ?? [] }));
      return { list, ai: await aiForViewer(db, viewer) };
    });
    const ruled = { chapters: autoChapters(list, "meal"), suggestedWith: "rules" as const };
    if (!ai || list.length < 2) return c.json(ruled);
    try {
      return c.json({ chapters: await aiChapters(ai, list), suggestedWith: "ai" as const });
    } catch (e) {
      aiFailure(ai, "suggesting cookbook chapters", e);
      return c.json(ruled);
    }
  })

  /** What the household calls its ingredients, for ideas while typing a recipe. */
  .get("/ingredient-names", async (c) => c.json(await ingredientNames(c.var.db, c.var.viewer)))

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
    const result = await withAi(await importWith(c.var.viewer), ruled, text, page.url, ruled?.imageUrl ?? null);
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
      return c.json({ error: "That PDF has no text to read. For a scan, use From a photo instead." }, 422);
    }
    if (text.length > MAX_RECIPE_TEXT) return c.json({ error: "That PDF has too much text for one recipe" }, 413);
    const result = await withAi(await importWith(c.var.viewer), recipeFromText(text), text, null, null);
    if (!result) {
      return c.json({ error: "No recipe found in that PDF. Try typing it in instead." }, 422);
    }
    return c.json(result);
  })

  /**
   * Reads a recipe from photos of its printed pages (form fields "page", in
   * order). Only the household's AI can read pictures, so there's no rules
   * fallback. The photos are only held in memory for the request.
   */
  .post("/import/photos", async (c) => {
    const length = Number(c.req.header("content-length") ?? 0);
    if (length > MAX_PHOTOS_BYTES + 64 * 1024) return c.json({ error: "Those photos are too big together" }, 413);
    const form = await c.req.formData().catch(() => null);
    const files = (form?.getAll("page") ?? []).filter((f): f is File => f instanceof File);
    if (files.length === 0) return c.json({ error: "Add a photo of the recipe" }, 400);
    if (files.length > MAX_PHOTO_PAGES) return c.json({ error: `Up to ${MAX_PHOTO_PAGES} pages at a time` }, 400);
    const images: AiImage[] = [];
    for (const [n, file] of files.entries()) {
      if (file.size > MAX_PHOTO_BYTES) return c.json({ error: `Page ${n + 1} is too big` }, 413);
      const data = new Uint8Array(await file.arrayBuffer());
      const mediaType = imageType(data);
      if (!mediaType) return c.json({ error: `Page ${n + 1} isn't a photo the app can read (JPEG, PNG or WebP)` }, 400);
      images.push({ mediaType, data });
    }
    const using = await importWith(c.var.viewer);
    if (!using) {
      return c.json({ error: "Reading photos needs AI, and it's turned off for your household.", code: "ai_off" }, 422);
    }
    let read;
    let named;
    try {
      named = settleNames(await structureRecipeFromPhotos(using.ai, images, using.language, using.known), using.known);
      read = photoDraft(named.answer, images.length);
    } catch (e) {
      const reason = aiFailure(using.ai, "reading recipe photos", e);
      if (e instanceof AiNoImages) {
        return c.json({ error: "Your household's AI model can't read pictures. Pick one that can in Household › AI.", code: "ai_no_images" }, 422);
      }
      if (e instanceof AiLimitReached) return c.json({ error: reason, code: "ai_failed" }, 429);
      return c.json({ error: "Couldn't reach the AI to read your photos. Try again in a moment.", code: "ai_failed" }, 502);
    }
    if (!read) {
      return c.json({ error: "No recipe found in these photos. Check they show the recipe's pages, in good light.", code: "no_recipe" }, 422);
    }
    return c.json({ ...read.draft, importedWith: "ai" as const, notice: null, renamed: named.renamed, photos: read.info });
  })

  /**
   * Tag ideas for a recipe that's being checked or edited. The rules always
   * give some; when an AI is set up its ideas come first, in the family's own
   * words where it can. Nothing is saved.
   */
  .post("/suggest-tags", async (c) => {
    const { viewer } = c.var;
    const input = await parse(suggestTagsSchema, c.req.raw);
    if (input instanceof z.ZodError) return c.json({ error: z.treeifyError(input) }, 400);
    const recipeText = { ...input, ingredients: input.ingredients.filter(Boolean), steps: input.steps.filter(Boolean) };
    const ruled = suggestTags(recipeText, input.tags);
    const ai = await importAi(viewer);
    const size = input.title.length + recipeText.ingredients.join("").length + recipeText.steps.join("").length;
    if (!ai || !input.title || size > MAX_RECIPE_TEXT) return c.json({ tags: ruled, suggestedWith: "rules" as const });

    const rows = await asUser(viewer.userId, (db) => db.select({ tags: recipe.tags }).from(recipe).where(visibleTo(db, viewer, ITEM_TYPE, recipe)));
    const counts = new Map<string, number>();
    for (const t of rows.flatMap((r) => r.tags).map(normalizeTag)) counts.set(t, (counts.get(t) ?? 0) + 1);
    const known = [...counts].sort((a, b) => b[1] - a[1]).slice(0, MAX_KNOWN_TAGS).map(([t]) => t);
    try {
      const fromAi = await aiTagSuggestions(ai, recipeText, known);
      const tags = [...new Set([...fromAi, ...ruled])].slice(0, MAX_TAG_SUGGESTIONS);
      return c.json({ tags, suggestedWith: "ai" as const });
    } catch (e) {
      aiFailure(ai, "suggesting tags", e);
      return c.json({ tags: ruled, suggestedWith: "rules" as const });
    }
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
    const full = await withIngredients(db, r);
    // Who in the family it would clash with, for when it's picked for the plan.
    const household = (r.householdId && viewer.memberships.has(r.householdId) ? r.householdId : null) ?? [...viewer.memberships.keys()][0];
    const people = household
      ? (await db.select({ userId: member.userId }).from(member).where(eq(member.organizationId, household))).map((m) => m.userId)
      : [viewer.userId];
    const conflicts = conflictsAmong(people, await loadNeeds(db, people), full.ingredients.map((i) => i.name));
    return c.json({ ...full, conflicts });
  })

  /**
   * Replaces the recipe's content. Anyone who can manage it may edit it. Meals
   * still to come that use it get the new ingredients on their grocery list.
   */
  .put("/:id", async (c) => {
    const { db, viewer } = c.var;
    const r = await loadRecipe(db, c.req.param("id"));
    const access = r && (await loadAccess(db, viewer, ITEM_TYPE, r));
    if (!r || !access?.view) return c.json({ error: "Not found" }, 404);
    if (!access.manage) return c.json({ error: "Not allowed" }, 403);
    const input = await parse(recipeInputSchema.omit({ householdId: true, visibility: true }), c.req.raw);
    if (input instanceof z.ZodError) return c.json({ error: z.treeifyError(input) }, 400);
    const { ingredients, ...fields } = input;
    const before = { ingredients: await ingredientsOf(db, r.id), servings: r.servings };
    const saved = await db.transaction(async (tx) => {
      const [row] = await tx.update(recipe).set(fields).where(eq(recipe.id, r.id)).returning();
      await tx.delete(recipeIngredient).where(eq(recipeIngredient.recipeId, r.id));
      if (ingredients.length > 0) {
        await tx.insert(recipeIngredient).values(ingredients.map((i, position) => ({ ...i, recipeId: r.id, position })));
      }
      return row!;
    });
    const home = [...viewer.memberships.keys()][0];
    await recipeChanged(db, viewer, r.id, before, home ? await householdCategories(db, home) : []);
    notify(await viewersOf(db, ITEM_TYPE, saved), { type: "recipe", id: saved.id });
    return c.json(await withIngredients(db, saved));
  })

  .put("/:id/sharing", async (c) => {
    const { db, viewer } = c.var;
    const r = await loadRecipe(db, c.req.param("id"));
    if (!r || !(await loadAccess(db, viewer, ITEM_TYPE, r)).view) return c.json({ error: "Not found" }, 404);
    if (r.ownerId !== viewer.userId) return c.json({ error: "Only whoever made it can change sharing" }, 403);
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
    await restoreForAdding(db, list);

    const ingredients = await db
      .select()
      .from(recipeIngredient)
      .where(eq(recipeIngredient.recipeId, r.id))
      .orderBy(asc(recipeIngredient.position));
    const wanted = ingredients.filter((_, i) => !input.skip.includes(i));
    const { added, merged } = await db.transaction((tx) =>
      addIngredientsToList(tx, {
        listId: list.id, userId: viewer.userId, source: "recipe",
        batches: [{
          ingredients: wanted, fromServings: r.servings, toServings: input.servings,
          origin: { recipeId: r.id, label: r.title, addedBy: viewer.userId },
        }],
      }),
    );

    notify(await viewersOf(db, "shopping_list", list), { type: "list", id: list.id });
    return c.json({ added, merged });
  });

/**
 * The person's AI, for routes that run outside the request's transaction
 * (see app.ts): it reads the household's AI setting in a short one of its own.
 */
function importAi(viewer: AppEnv["Variables"]["viewer"]): Promise<Ai | null> {
  return asUser(viewer.userId, (tx) => aiForViewer(tx, viewer));
}

/** The person's AI for reading an imported recipe, with their household's recipe language. */
function importWith(viewer: AppEnv["Variables"]["viewer"]): Promise<ImportAi | null> {
  return asUser(viewer.userId, async (tx) => {
    const ai = await aiForViewer(tx, viewer);
    if (!ai) return null;
    const known = (await ingredientNames(tx, viewer)).slice(0, MAX_KNOWN_NAMES);
    return { ai, language: await recipeLanguageForViewer(tx, viewer), known };
  });
}

/**
 * What the household calls its ingredients, most used first: one name for each,
 * as most of the recipes the person can see write it, then its staples and
 * other answered ingredients that no recipe uses yet.
 */
async function ingredientNames(db: Db, viewer: AppEnv["Variables"]["viewer"]): Promise<string[]> {
  const rows = await db
    .select({ name: recipeIngredient.name, uses: count() })
    .from(recipeIngredient)
    .innerJoin(recipe, eq(recipe.id, recipeIngredient.recipeId))
    .where(visibleTo(db, viewer, ITEM_TYPE, recipe))
    .groupBy(recipeIngredient.name)
    .orderBy(desc(count()), asc(recipeIngredient.name));
  const byKey = new Map<string, { name: string; uses: number }>();
  for (const r of rows) {
    const name = r.name.replace(/\s+/g, " ").trim();
    // A line the rules couldn't read is kept whole as its name. That's no name to reuse.
    if (!name || name.length > 60) continue;
    const same = byKey.get(ingredientKey(name));
    if (same) same.uses += r.uses;
    else byKey.set(ingredientKey(name), { name, uses: r.uses });
  }
  const names = [...byKey.values()].sort((a, b) => b.uses - a.uses).map((n) => n.name);
  const home = [...viewer.memberships.keys()][0];
  const have = new Set(names.map(categoryKey));
  const others = home ? (await householdCategories(db, home)).filter((e) => !have.has(e.key)).map((e) => e.name) : [];
  return [...names, ...others];
}

/** The AI for an import, the household's recipe language (null keeps the source's own) and its ingredient names. */
type ImportAi = { ai: Ai; language: string | null; known: string[] };

type ImportResult = RecipeDraft & { importedWith: "ai" | "rules"; notice: string | null; renamed?: RenamedIngredient[] };

/**
 * Hands the recipe text to the AI when one is set up, so the result is in the
 * house format with the prep moved up front. Falls back to what the rules
 * read when there is no AI or it fails.
 */
async function withAi(
  using: ImportAi | null, ruled: RecipeDraft | null, text: string, sourceUrl: string | null, imageUrl: string | null,
): Promise<ImportResult | null> {
  if (using && text.length <= MAX_RECIPE_TEXT) {
    const { ai, language, known } = using;
    try {
      const { answer, renamed } = settleNames(await structureRecipe(ai, text, language, known), known);
      const draft = toDraft(answer, sourceUrl, imageUrl);
      if (draft) return { ...draft, importedWith: "ai", notice: null, renamed };
    } catch (e) {
      aiFailure(ai, "reading a recipe", e);
      const notice = "The AI couldn't read this recipe, so it was read with simple rules. Check the steps.";
      return ruled ? { ...ruled, importedWith: "rules", notice } : null;
    }
  }
  return ruled ? { ...ruled, importedWith: "rules", notice: null } : null;
}
