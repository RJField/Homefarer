import { ALL_MEAL_TIMES, avatarSchema, DEFAULT_PLAN_CYCLE, dietaryNeedsSchema, NO_DIETARY_NEEDS, PERSON_KINDS, type Avatar } from "@homefarer/shared";
import { eq, inArray } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { managedAi } from "../ai/current";
import { aiFromRow, aiSourceLabel, householdAiRows } from "../ai/sources";
import { env } from "../env";
import { aiEnabledFor, aiRecipesFor, mealTimesFor, planCyclesFor, recipeLanguagesFor } from "../ai/household";
import { mealChoresFor } from "../chores/meal-chores";
import { notify } from "../live";
import type { AppEnv } from "../app";
import { analyticsOptOut, dietaryNeed, householdPet, member, organization, user, userAvatar } from "../db/schema";
import { asRole } from "../access";
import { isAnalyticsAdmin, rememberOptOut } from "../analytics/visitors";
import { textChannel } from "../text/channel";
import { isServerAdmin } from "./server";
import { afterCommit } from "../db/request";

/**
 * The signed-in user, their households and who else is in them (for sharing),
 * pets included, and whether this server has an AI set up. Everyone comes
 * with their avatar, or null if they haven't picked one (the app then draws a
 * default from their id). Everyone also comes with their dietary needs, so
 * the family can see who eats what.
 */
export const me = new Hono<AppEnv>()
  .get("/", async (c) => {
    const { db, viewer } = c.var;
    const [self] = await db
      .select({ id: user.id, name: user.name, email: user.email, avatar: userAvatar.avatar, dietary: dietaryNeed.needs })
      .from(user)
      .leftJoin(userAvatar, eq(userAvatar.userId, user.id))
      .leftJoin(dietaryNeed, eq(dietaryNeed.userId, user.id))
      .where(eq(user.id, viewer.userId));
    const person = { ...self!, dietary: self!.dietary ?? NO_DIETARY_NEEDS };

    const householdIds = [...viewer.memberships.keys()];
    // aiAvailable: there's an AI to use, Homefarer's or the household's own.
    // ai: it's on for this person, which their household can turn off.
    // aiSetup: what the server offers, so the owner knows what they can pick.
    const [aiSetting, aiRows] = await Promise.all([aiEnabledFor(db, householdIds), householdAiRows(db, householdIds)]);
    const aiAvailable = aiFromRow(householdIds[0] ? aiRows.get(householdIds[0]) : undefined) !== null;
    const ai = aiAvailable && (householdIds.length === 0 || aiSetting.get(householdIds[0]!) !== false);
    const aiSetup = { managed: managedAi(null) !== null, policy: env.HOUSEHOLD_AI };
    // Whoever runs the server can name people who see its visitor analytics.
    const analyticsAdmin = isAnalyticsAdmin(person.email);
    const analyticsOptOutRow = await db.select({ userId: analyticsOptOut.userId }).from(analyticsOptOut).where(eq(analyticsOptOut.userId, viewer.userId));
    const analytics = {
      analyticsAdmin,
      analyticsOptOut: analyticsOptOutRow.length > 0,
      serverAdmin: await isServerAdmin(viewer.userId, person.email),
      texts: textChannel() !== null,
    };
    if (householdIds.length === 0) return c.json({ user: person, households: [], ai, aiAvailable, aiSetup, ...analytics });

    const [households, members, pets, mealTimes, aiRecipes, planCycles, recipeLanguages] = await Promise.all([
      db
        .select({ id: organization.id, name: organization.name })
        .from(organization)
        .where(inArray(organization.id, householdIds)),
      db
        .select({
          householdId: member.organizationId, userId: user.id, name: user.name, role: member.role, avatar: userAvatar.avatar,
          dietary: dietaryNeed.needs,
        })
        .from(member)
        .innerJoin(user, eq(user.id, member.userId))
        .leftJoin(userAvatar, eq(userAvatar.userId, user.id))
        .leftJoin(dietaryNeed, eq(dietaryNeed.userId, user.id))
        .where(inArray(member.organizationId, householdIds)),
      db
        .select({ householdId: householdPet.householdId, id: householdPet.id, name: householdPet.name, avatar: householdPet.avatar })
        .from(householdPet)
        .where(inArray(householdPet.householdId, householdIds))
        .orderBy(householdPet.createdAt),
      mealTimesFor(db, householdIds),
      aiRecipesFor(db, householdIds),
      planCyclesFor(db, householdIds),
      recipeLanguagesFor(db, householdIds),
    ]);

    return c.json({
      user: person,
      ai,
      aiAvailable,
      aiSetup,
      ...analytics,
      households: await Promise.all(households.map(async (h) => ({
        ...h,
        role: viewer.memberships.get(h.id)!,
        aiEnabled: aiSetting.get(h.id) ?? true,
        // Where the household's AI text goes, for everyone to see: Homefarer's AI or its own.
        aiSource: aiSourceLabel(aiRows.get(h.id)),
        // Whether the Home assistant may look through recipes (with AI on).
        aiRecipes: aiRecipes.get(h.id) ?? true,
        // The language AI imports recipes into; null keeps each recipe's own.
        recipeLanguage: recipeLanguages.get(h.id) ?? null,
        // Which meals the household plans: days of the week and breakfast, lunch, dinner.
        mealTimes: mealTimes.get(h.id) ?? ALL_MEAL_TIMES,
        // Whether planned meals need a cook, and someone to clean up after.
        mealChores: await mealChoresFor(db, h.id),
        // How often, and from which day, planning starts over.
        planCycle: planCycles.get(h.id) ?? DEFAULT_PLAN_CYCLE,
        members: members
          .filter((m) => m.householdId === h.id)
          .map(({ userId, name, role, avatar, dietary }) => ({ userId, name, role: asRole(role), avatar, dietary: dietary ?? NO_DIETARY_NEEDS })),
        // Pets have no account; they're listed after the people.
        pets: pets.filter((p) => p.householdId === h.id).map(({ id, name, avatar }) => ({ id, name, avatar })),
      }))),
    });
  })

  /** Pick or change your own avatar. People are a grown-up or a kid shape. */
  .put("/avatar", async (c) => {
    const { db, viewer } = c.var;
    const input = avatarSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success || !(PERSON_KINDS as readonly string[]).includes(input.data.kind)) {
      return c.json({ error: "That avatar isn't one we can draw" }, 400);
    }
    const avatar: Avatar = input.data;
    await db
      .insert(userAvatar)
      .values({ userId: viewer.userId, avatar })
      .onConflictDoUpdate({ target: userAvatar.userId, set: { avatar, updatedAt: new Date() } });
    return c.json({ avatar });
  })

  /**
   * Set your own dietary needs: diets, allergies and faith rules, and single
   * ingredients you avoid, each a must or a preference. Replaces what was there.
   */
  .put("/dietary", async (c) => {
    const { db, viewer } = c.var;
    const input = dietaryNeedsSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "Those dietary needs aren't ones we know" }, 400);
    const needs = input.data;
    await db
      .insert(dietaryNeed)
      .values({ userId: viewer.userId, needs })
      .onConflictDoUpdate({ target: dietaryNeed.userId, set: { needs, updatedAt: new Date() } });
    // The plan's warnings change for everyone who plans with this person.
    const households = [...viewer.memberships.keys()];
    const people = households.length === 0
      ? [viewer.userId]
      : (await db.select({ userId: member.userId }).from(member).where(inArray(member.organizationId, households))).map((m) => m.userId);
    notify(people, { type: "dietary" });
    return c.json({ dietary: needs });
  })

  /** Turn detailed usage analytics off (or back on) for yourself. Nothing of yours is recorded while it's off. */
  .put("/analytics", async (c) => {
    const { db, viewer } = c.var;
    const input = z.object({ optOut: z.boolean() }).safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "Say whether to opt out" }, 400);
    if (input.data.optOut) await db.insert(analyticsOptOut).values({ userId: viewer.userId }).onConflictDoNothing();
    else await db.delete(analyticsOptOut).where(eq(analyticsOptOut.userId, viewer.userId));
    afterCommit(() => rememberOptOut(viewer.userId, input.data.optOut));
    return c.json({ optOut: input.data.optOut });
  });
