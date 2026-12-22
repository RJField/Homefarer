import {
  answerConflicts, buildRecipeSchema, buildTurnSchema, type BuildStart, type BuildTurn, type BuiltRecipe, type PersonConflict,
} from "@homefarer/shared";
import { eq } from "drizzle-orm";
import { Hono } from "hono";

import { aiFailure, type Ai } from "../ai";
import { aiForViewer, recipeLanguageForViewer } from "../ai/household";
import { AiLimitReached } from "../ai/limit";
import { needsForAi, nextTurn, writeRecipe, type BuildContext } from "../ai/recipe-builder";
import type { AppEnv } from "../app";
import { asUser } from "../db/request";
import { member } from "../db/schema";
import { conflictsAmong, loadNeeds } from "../dietary";

type Viewer = AppEnv["Variables"]["viewer"];

const AI_OFF = { error: "Building a recipe needs AI, and it's turned off for your household.", code: "ai_off" } as const;

/** What a turn needs from the database, read in a short transaction before the AI thinks (see app.ts). */
function prepare(viewer: Viewer) {
  return asUser(viewer.userId, async (db) => {
    const ai = await aiForViewer(db, viewer);
    const household = [...viewer.memberships.keys()][0];
    const people = household
      ? (await db.select({ userId: member.userId }).from(member).where(eq(member.organizationId, household))).map((m) => m.userId)
      : [viewer.userId];
    return { ai, people, needs: await loadNeeds(db, people), language: await recipeLanguageForViewer(db, viewer) };
  });
}
type Prepared = Awaited<ReturnType<typeof prepare>>;

const context = (p: Prepared, input: { start: BuildStart; have: string[]; turns: BuildContext["turns"] }): BuildContext => ({
  start: input.start,
  have: input.have,
  turns: input.turns,
  needs: needsForAi([...p.needs.values()].map((n) => n.needs)),
  language: p.language,
});

function failed(ai: Ai, where: string, e: unknown): { body: { error: string; code: string }; status: 429 | 502 } {
  const reason = aiFailure(ai, where, e);
  if (e instanceof AiLimitReached) return { body: { error: reason, code: "ai_failed" }, status: 429 };
  return { body: { error: "The cook lost their train of thought. Try again.", code: "ai_failed" }, status: 502 };
}

/**
 * "Let's build a recipe": questions, ideas and the recipe, all from the
 * household's AI. Nothing is saved here. The app keeps the conversation while
 * its screen is open, and saves the recipe like any other (POST /api/recipes).
 */
export const recipeBuilder = new Hono<AppEnv>()
  .post("/turn", async (c) => {
    const { viewer } = c.var;
    const input = buildTurnSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "That answer couldn't be read" }, 400);
    const p = await prepare(viewer);
    if (!p.ai) return c.json(AI_OFF, 422);
    const last = input.data.turns.at(-1)?.answer;
    const headsUp: PersonConflict[] = last
      ? p.people.flatMap((userId) => {
          const n = p.needs.get(userId);
          return n ? answerConflicts(n.needs, last).map((x) => ({ ...x, userId, name: n.name })) : [];
        })
      : [];
    try {
      const next = await nextTurn(p.ai, { ...context(p, input.data), passed: input.data.passed, asked: input.data.asked, guessNow: input.data.guessNow });
      const ideas = next.ideas.map((i) => ({ ...i, conflicts: conflictsAmong(p.people, p.needs, i.ingredients.length ? i.ingredients : [i.title]) }));
      return c.json({ ...next, ideas, headsUp } satisfies BuildTurn);
    } catch (e) {
      const f = failed(p.ai, "guessing a dish", e);
      return c.json(f.body, f.status);
    }
  })

  .post("/recipe", async (c) => {
    const { viewer } = c.var;
    const input = buildRecipeSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "Pick a dish first" }, 400);
    const p = await prepare(viewer);
    if (!p.ai) return c.json(AI_OFF, 422);
    try {
      const draft = await writeRecipe(p.ai, { ...context(p, input.data), idea: input.data.idea, current: input.data.current, change: input.data.change });
      if (!draft) return c.json({ error: "That recipe didn't come out right. Try again.", code: "ai_failed" }, 502);
      return c.json({ ...draft, conflicts: conflictsAmong(p.people, p.needs, draft.ingredients.map((i) => i.name)) } satisfies BuiltRecipe);
    } catch (e) {
      const f = failed(p.ai, "writing a recipe", e);
      return c.json(f.body, f.status);
    }
  });
