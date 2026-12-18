import { and, asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import type { AppEnv } from "../app";
import { householdWord } from "../db/schema";

const addSchema = z.object({ words: z.array(z.string().trim().toLowerCase().min(2).max(40)).min(1).max(20) });

function householdOf(viewer: AppEnv["Variables"]["viewer"]): string | undefined {
  return [...viewer.memberships.keys()][0];
}

/**
 * The household's own words for things it buys, which the spelling check on
 * lists accepts as they are. Anyone in the household adds one by keeping a
 * spelling on a list; only the owner removes one.
 */
export const words = new Hono<AppEnv>()
  .get("/", async (c) => {
    const { db, viewer } = c.var;
    const householdId = householdOf(viewer);
    if (!householdId) return c.json([]);
    const rows = await db
      .select({ word: householdWord.word })
      .from(householdWord)
      .where(eq(householdWord.householdId, householdId))
      .orderBy(asc(householdWord.word));
    return c.json(rows.map((r) => r.word));
  })

  .post("/", async (c) => {
    const { db, viewer } = c.var;
    const householdId = householdOf(viewer);
    if (!householdId) return c.json({ error: "Set up a household first" }, 404);
    const input = addSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "Give one or more words" }, 400);
    await db
      .insert(householdWord)
      .values([...new Set(input.data.words)].map((word) => ({ householdId, word, addedBy: viewer.userId })))
      .onConflictDoNothing();
    return c.body(null, 204);
  })

  .delete("/:word", async (c) => {
    const { db, viewer } = c.var;
    const householdId = householdOf(viewer);
    if (!householdId) return c.json({ error: "Not found" }, 404);
    if (viewer.memberships.get(householdId) !== "owner") return c.json({ error: "Only the adult who runs the household can remove words" }, 403);
    const word = decodeURIComponent(c.req.param("word")).toLowerCase();
    await db.delete(householdWord).where(and(eq(householdWord.householdId, householdId), eq(householdWord.word, word)));
    return c.body(null, 204);
  });
