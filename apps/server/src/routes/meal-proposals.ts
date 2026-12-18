import { createMealSchema } from "@homefarer/shared";
import { and, asc, eq, inArray } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { loadAccess, visibleTo } from "../access";
import type { AppEnv } from "../app";
import type { Db } from "../db";
import { mealProposal, mealVote, recipe, user } from "../db/schema";
import { postToHouseholdChat, refreshHouseholdChat } from "./chats";
import { addMeal } from "./meal-plan";

type Viewer = AppEnv["Variables"]["viewer"];
type Proposal = typeof mealProposal.$inferSelect;

const voteSchema = z.object({ choice: z.enum(["yes", "meh", "no"]).nullable() });

async function load(db: Db, id: string): Promise<Proposal | undefined> {
  if (!z.uuid().safeParse(id).success) return undefined;
  // Row-level security already limits this to the person's households.
  return db.query.mealProposal.findFirst({ where: eq(mealProposal.id, id) });
}

/** A suggestion as the chat shows it: the meal, who suggested it, the votes and what was decided. */
export async function proposalView(db: Db, viewer: Viewer, id: string) {
  const p = await load(db, id);
  if (!p || !viewer.memberships.has(p.householdId)) return null;
  const votes = await db
    .select({ userId: mealVote.userId, name: user.name, choice: mealVote.choice })
    .from(mealVote)
    .innerJoin(user, eq(user.id, mealVote.userId))
    .where(eq(mealVote.proposalId, p.id));
  const by = await db.query.user.findFirst({ where: eq(user.id, p.proposedBy), columns: { name: true } });
  // The recipe link only for people who can open the recipe; the title is for everyone.
  let recipeId: string | null = null;
  if (p.meal.recipeId) {
    const [r] = await db
      .select({ id: recipe.id })
      .from(recipe)
      .where(and(eq(recipe.id, p.meal.recipeId), visibleTo(db, viewer, "recipe", recipe)));
    recipeId = r?.id ?? null;
  }
  return {
    id: p.id,
    title: p.title,
    day: p.meal.day,
    slot: p.meal.slot,
    servings: p.meal.servings,
    recipeId,
    status: p.status,
    proposedBy: { id: p.proposedBy, name: by?.name ?? "Former member" },
    mine: p.proposedBy === viewer.userId,
    votes,
    myVote: votes.find((v) => v.userId === viewer.userId)?.choice ?? null,
  };
}

/**
 * Meal suggestions: instead of adding a meal to the household plan straight
 * away, ask in the household chat first. Everyone can vote yes, meh or no;
 * the person who suggested it decides.
 */
export const mealProposals = new Hono<AppEnv>()
  .post("/", async (c) => {
    const { db, viewer } = c.var;
    const input = createMealSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: z.treeifyError(input.error) }, 400);
    const householdId = [...viewer.memberships.keys()][0];
    if (!householdId) return c.json({ error: "Join or create a household to suggest meals" }, 400);
    let title = input.data.title;
    if (input.data.recipeId) {
      const r = await db.query.recipe.findFirst({ where: eq(recipe.id, input.data.recipeId) });
      if (!r || !(await loadAccess(db, viewer, "recipe", r)).view) return c.json({ error: "Recipe not found" }, 404);
      title ??= r.title;
    }
    const { day, slot, recipeId, servings, skip, buyStaples } = input.data;
    const [row] = await db
      .insert(mealProposal)
      .values({ householdId, proposedBy: viewer.userId, title: title!, meal: { day, slot, recipeId, title: input.data.title, servings, skip, buyStaples } })
      .returning();
    const chatId = await postToHouseholdChat(db, viewer, householdId, {
      body: `How about ${title}?`,
      attachment: { type: "meal_proposal", id: row!.id },
    });
    return c.json({ id: row!.id, chatId }, 201);
  })

  /** Suggestions still waiting for a decision, in the person's households, oldest first. For the home screen. */
  .get("/", async (c) => {
    const { db, viewer } = c.var;
    const households = [...viewer.memberships.keys()];
    if (!households.length) return c.json([]);
    const rows = await db
      .select({ id: mealProposal.id })
      .from(mealProposal)
      .where(and(eq(mealProposal.status, "open"), inArray(mealProposal.householdId, households)))
      .orderBy(asc(mealProposal.createdAt));
    const views = await Promise.all(rows.map((r) => proposalView(db, viewer, r.id)));
    return c.json(views.filter((v) => v !== null));
  })

  .get("/:id", async (c) => {
    const view = await proposalView(c.var.db, c.var.viewer, c.req.param("id"));
    return view ? c.json(view) : c.json({ error: "Not found" }, 404);
  })

  /** Yes, meh or no; null takes the vote back. Only while it's still open. */
  .post("/:id/vote", async (c) => {
    const { db, viewer } = c.var;
    const p = await load(db, c.req.param("id"));
    if (!p) return c.json({ error: "Not found" }, 404);
    if (p.status !== "open") return c.json({ error: "This suggestion was already decided" }, 409);
    const input = voteSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "Vote yes, meh or no" }, 400);
    if (input.data.choice === null) {
      await db.delete(mealVote).where(and(eq(mealVote.proposalId, p.id), eq(mealVote.userId, viewer.userId)));
    } else {
      await db
        .insert(mealVote)
        .values({ proposalId: p.id, userId: viewer.userId, choice: input.data.choice })
        .onConflictDoUpdate({ target: [mealVote.proposalId, mealVote.userId], set: { choice: input.data.choice, updatedAt: new Date() } });
    }
    await refreshHouseholdChat(db, p.householdId);
    return c.json((await proposalView(db, viewer, p.id))!);
  })

  /** The person who suggested it puts it on the household plan. */
  .post("/:id/accept", async (c) => {
    const { db, viewer } = c.var;
    const p = await load(db, c.req.param("id"));
    if (!p) return c.json({ error: "Not found" }, 404);
    if (p.proposedBy !== viewer.userId) return c.json({ error: "Only the person who suggested it can decide" }, 403);
    if (p.status !== "open") return c.json({ error: "This suggestion was already decided" }, 409);
    const meal = await addMeal(db, viewer, { buyStaples: [], ...p.meal, shared: true });
    if (!meal) return c.json({ error: "That recipe isn't there any more" }, 404);
    await db.update(mealProposal).set({ status: "accepted", mealId: meal.id, decidedAt: new Date() }).where(eq(mealProposal.id, p.id));
    await refreshHouseholdChat(db, p.householdId);
    return c.json((await proposalView(db, viewer, p.id))!);
  })

  .post("/:id/cancel", async (c) => {
    const { db, viewer } = c.var;
    const p = await load(db, c.req.param("id"));
    if (!p) return c.json({ error: "Not found" }, 404);
    if (p.proposedBy !== viewer.userId) return c.json({ error: "Only the person who suggested it can decide" }, 403);
    if (p.status !== "open") return c.json({ error: "This suggestion was already decided" }, 409);
    await db.update(mealProposal).set({ status: "cancelled", decidedAt: new Date() }).where(eq(mealProposal.id, p.id));
    await refreshHouseholdChat(db, p.householdId);
    return c.json((await proposalView(db, viewer, p.id))!);
  });
