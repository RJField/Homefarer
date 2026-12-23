import { createShareLinkSchema } from "@homefarer/shared";
import { and, asc, desc, eq, gt, isNull, or } from "drizzle-orm";
import { createHash, randomBytes } from "node:crypto";
import { Hono, type Context } from "hono";
import { z } from "zod";

import { loadAccess } from "../access";
import type { AppEnv } from "../app";
import { db as database, type Db } from "../db";
import { listItem, recipe, recipeIngredient, shareLink, shoppingList } from "../db/schema";
import { env } from "../env";
import { itemOrder } from "../lists/order";

const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const ITEM_TYPE = { recipe: "recipe", list: "shopping_list" } as const;

async function loadItem(db: Db, type: "recipe" | "list", id: string) {
  return type === "recipe"
    ? db.query.recipe.findFirst({ where: eq(recipe.id, id) })
    : db.query.shoppingList.findFirst({ where: eq(shoppingList.id, id) });
}

const active = () => and(isNull(shareLink.revokedAt), or(isNull(shareLink.expiresAt), gt(shareLink.expiresAt, new Date())));

/** Managing links: only people who can manage the item (owner, or adults for household items). */
export const shares = new Hono<AppEnv>()
  .get("/", async (c) => {
    const { db, viewer } = c.var;
    const q = z.object({ type: z.enum(["recipe", "list"]), id: z.uuid() }).safeParse(c.req.query());
    if (!q.success) return c.json({ error: "Give type and id" }, 400);
    const item = await loadItem(db, q.data.type, q.data.id);
    if (!item || !(await loadAccess(db, viewer, ITEM_TYPE[q.data.type], item)).manage) return c.json({ error: "Not found" }, 404);
    const links = await db
      .select({ id: shareLink.id, expiresAt: shareLink.expiresAt, createdAt: shareLink.createdAt })
      .from(shareLink)
      .where(and(eq(shareLink.itemType, q.data.type), eq(shareLink.itemId, q.data.id), active()))
      .orderBy(desc(shareLink.createdAt));
    return c.json(links);
  })

  /** Makes a link. The address is only ever shown here, once. */
  .post("/", async (c) => {
    const { db, viewer } = c.var;
    const input = createShareLinkSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "Pick what to share" }, 400);
    const { type, id, expiresInDays } = input.data;
    const item = await loadItem(db, type, id);
    const access = item && (await loadAccess(db, viewer, ITEM_TYPE[type], item));
    if (!item || !access?.view) return c.json({ error: "Not found" }, 404);
    if (!access.manage) return c.json({ error: "Only an adult can share a link" }, 403);
    const token = randomBytes(24).toString("base64url");
    const [row] = await db
      .insert(shareLink)
      .values({
        tokenHash: hash(token), itemType: type, itemId: id, createdBy: viewer.userId,
        expiresAt: expiresInDays ? new Date(Date.now() + expiresInDays * 86_400_000) : null,
      })
      .returning();
    return c.json({ id: row!.id, expiresAt: row!.expiresAt, url: `${env.PUBLIC_URL}/s/${token}` }, 201);
  })

  .delete("/:id", async (c) => {
    const { db, viewer } = c.var;
    if (!z.uuid().safeParse(c.req.param("id")).success) return c.json({ error: "Not found" }, 404);
    const link = await db.query.shareLink.findFirst({ where: eq(shareLink.id, c.req.param("id")) });
    const item = link && (await loadItem(db, link.itemType, link.itemId));
    const allowed = link && (link.createdBy === viewer.userId || (item && (await loadAccess(db, viewer, ITEM_TYPE[link.itemType], item)).manage));
    if (!link || !allowed) return c.json({ error: "Not found" }, 404);
    await db.update(shareLink).set({ revokedAt: new Date() }).where(eq(shareLink.id, link.id));
    return c.body(null, 204);
  });

/** The link's row and what it points to, or nothing if it doesn't work (wrong, turned off, expired, or the item is gone). */
export async function openLink(token: string) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return undefined;
  const db = database;
  const link = await db.query.shareLink.findFirst({ where: and(eq(shareLink.tokenHash, hash(token)), active()) });
  if (!link) return undefined;
  if (link.itemType === "recipe") {
    const r = await db.query.recipe.findFirst({ where: eq(recipe.id, link.itemId) });
    return r && { link, type: "recipe" as const, recipe: r };
  }
  const l = await db.query.shoppingList.findFirst({ where: eq(shoppingList.id, link.itemId) });
  return l && { link, type: "list" as const, list: l };
}

/** Headers for anything a share link serves: never cached, indexed or passed on as a referrer. */
export function privateHeaders(c: Context) {
  c.header("Cache-Control", "no-store");
  c.header("X-Robots-Tag", "noindex, nofollow");
  c.header("Referrer-Policy", "no-referrer");
}

/**
 * What a link shows, to anyone holding it, without signing in. Read-only, and
 * nothing about who made it or who is in the household.
 */
export const publicShares = new Hono().get("/:token", async (c) => {
  const db = database;
  privateHeaders(c);
  const token = c.req.param("token");
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return c.json({ error: "This link doesn't work" }, 404);
  const opened = await openLink(token);
  if (!opened) return c.json({ error: "This link doesn't work any more" }, 404);
  const { link } = opened;

  if (opened.type === "recipe") {
    const r = opened.recipe;
    const ingredients = await db
      .select({ quantity: recipeIngredient.quantity, unit: recipeIngredient.unit, name: recipeIngredient.name, note: recipeIngredient.note, group: recipeIngredient.group })
      .from(recipeIngredient)
      .where(eq(recipeIngredient.recipeId, r.id))
      .orderBy(asc(recipeIngredient.position));
    return c.json({
      type: "recipe" as const,
      expiresAt: link.expiresAt,
      recipe: {
        title: r.title, description: r.description, servings: r.servings, prepMinutes: r.prepMinutes, cookMinutes: r.cookMinutes,
        tags: r.tags, sourceUrl: r.sourceUrl, ingredients, prepSteps: r.prepSteps, steps: r.steps,
      },
    });
  }
  const l = opened.list;
  const items = await db
    .select({ text: listItem.text, quantity: listItem.quantity, unit: listItem.unit, checked: listItem.checked })
    .from(listItem)
    .where(eq(listItem.listId, l.id))
    .orderBy(asc(listItem.checked), ...itemOrder);
  return c.json({ type: "list" as const, expiresAt: link.expiresAt, list: { name: l.name, items } });
});
