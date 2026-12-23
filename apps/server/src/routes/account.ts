import { and, arrayContains, asc, eq, getTableColumns, inArray, ne, or } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { Hono } from "hono";
import { z } from "zod";

import type { AppEnv } from "../app";
import { forgetPerson, personKey } from "../analytics/visitors";
import { auth } from "../auth";
import { calendarAccessLost, clientFor } from "../calendar/sync";
import type { Db } from "../db";
import { systemDb } from "../db/request";
import {
  account,
  analyticsEvent,
  analyticsOptOut,
  calendarLink,
  checkinMessage,
  chatMessage,
  chore,
  choreAssignment,
  choreComment,
  dietaryNeed,
  householdEvent,
  listItem,
  mealPlanEntry,
  mealProposal,
  mealVote,
  memberPhone,
  member,
  notificationSetting,
  organization,
  outsideContact,
  passkey,
  purchase,
  pushSubscription,
  recipe,
  recipeIngredient,
  session,
  shareLink,
  shoppingList,
  shoppingTrip,
  textMessage,
  textRequest,
  tripRequest,
  user,
  userAvatar,
} from "../db/schema";
import { env } from "../env";
import { notify } from "../live";
import { calendarItems, handOver } from "./household";

/**
 * A person's own account: download everything that's theirs, or delete it.
 * Both are rights under the GDPR, and part of the privacy-first promise.
 */

/** Every column of a table but the ones named: secrets never leave the server, not even to their owner. */
function columnsWithout<T extends PgTable>(table: T, ...secret: (keyof T["_"]["columns"])[]) {
  const columns = { ...getTableColumns(table) } as Record<string, unknown>;
  for (const name of secret) delete columns[name as string];
  return columns as ReturnType<typeof getTableColumns<T>>;
}

/** Everything the server holds about one person, as plain JSON. */
export async function exportFor(userId: string) {
  const db = systemDb;
  const mine = <T extends PgTable & { userId: unknown }>(table: T) => eq((table as unknown as { userId: typeof user.id }).userId, userId);

  const [profile] = await db.select().from(user).where(eq(user.id, userId));
  const lists = await db.select().from(shoppingList).where(eq(shoppingList.ownerId, userId)).orderBy(asc(shoppingList.createdAt));
  const recipes = await db.select().from(recipe).where(eq(recipe.ownerId, userId)).orderBy(asc(recipe.createdAt));
  const [items, ingredients] = await Promise.all([
    lists.length ? db.select().from(listItem).where(inArray(listItem.listId, lists.map((l) => l.id))) : [],
    recipes.length ? db.select().from(recipeIngredient).where(inArray(recipeIngredient.recipeId, recipes.map((r) => r.id))) : [],
  ]);

  const [
    signInMethods, passkeys, sessions, avatar, dietary, notifications, devices, calendar, optOut, households,
    meals, events, chores, choreTimes, choreNotes, chatMessages, checkinMessages, proposals, votes, trips, tripRequests, purchases, links, textPhone, texts, contacts, textRequests, analytics,
  ] = await Promise.all([
    db.select(columnsWithout(account, "accessToken", "refreshToken", "idToken", "password")).from(account).where(mine(account)),
    db.select(columnsWithout(passkey, "publicKey", "credentialID", "counter")).from(passkey).where(mine(passkey)),
    db.select(columnsWithout(session, "token")).from(session).where(mine(session)),
    db.select().from(userAvatar).where(mine(userAvatar)),
    db.select().from(dietaryNeed).where(mine(dietaryNeed)),
    db.select().from(notificationSetting).where(mine(notificationSetting)),
    db.select(columnsWithout(pushSubscription, "endpoint", "p256dh", "auth")).from(pushSubscription).where(mine(pushSubscription)),
    db.select(columnsWithout(calendarLink, "accountId", "syncToken")).from(calendarLink).where(mine(calendarLink)),
    db.select().from(analyticsOptOut).where(mine(analyticsOptOut)),
    db
      .select({ id: organization.id, name: organization.name, role: member.role, joinedAt: member.createdAt })
      .from(member)
      .innerJoin(organization, eq(organization.id, member.organizationId))
      .where(eq(member.userId, userId)),
    db.select().from(mealPlanEntry).where(eq(mealPlanEntry.ownerId, userId)),
    db.select().from(householdEvent).where(eq(householdEvent.ownerId, userId)),
    db.select().from(chore).where(or(arrayContains(chore.assigneeIds, [userId]), eq(chore.createdBy, userId))),
    db.select().from(choreAssignment).where(arrayContains(choreAssignment.assigneeIds, [userId])),
    db.select().from(choreComment).where(eq(choreComment.authorId, userId)),
    db.select().from(chatMessage).where(eq(chatMessage.authorId, userId)).orderBy(asc(chatMessage.createdAt)),
    db.select().from(checkinMessage).where(eq(checkinMessage.authorId, userId)).orderBy(asc(checkinMessage.createdAt)),
    db.select().from(mealProposal).where(eq(mealProposal.proposedBy, userId)),
    db.select().from(mealVote).where(mine(mealVote)),
    db.select().from(shoppingTrip).where(eq(shoppingTrip.shopperId, userId)),
    db.select().from(tripRequest).where(eq(tripRequest.requestedBy, userId)),
    db.select().from(purchase).where(eq(purchase.boughtBy, userId)).orderBy(asc(purchase.boughtAt)),
    db.select(columnsWithout(shareLink, "tokenHash")).from(shareLink).where(eq(shareLink.createdBy, userId)),
    db.select(columnsWithout(memberPhone, "codeHash")).from(memberPhone).where(mine(memberPhone)),
    db.select(columnsWithout(textMessage, "providerId")).from(textMessage).where(eq(textMessage.userId, userId)).orderBy(asc(textMessage.createdAt)),
    db.select().from(outsideContact).where(eq(outsideContact.addedBy, userId)),
    db.select().from(textRequest).where(eq(textRequest.askedBy, userId)),
    db
      .select(columnsWithout(analyticsEvent, "id"))
      .from(analyticsEvent)
      .where(or(eq(analyticsEvent.userId, userId), eq(analyticsEvent.person, personKey(userId))))
      .orderBy(asc(analyticsEvent.at)),
  ]);

  return {
    format: "homefarer-export/1",
    exportedAt: new Date().toISOString(),
    server: new URL(env.PUBLIC_URL).origin,
    account: profile,
    signInMethods,
    passkeys,
    sessions,
    avatar: avatar[0]?.avatar ?? null,
    dietaryNeeds: dietary[0]?.needs ?? null,
    notificationSettings: notifications[0] ?? null,
    notificationDevices: devices,
    googleCalendar: calendar[0] ?? null,
    analyticsOptOut: optOut.length > 0,
    households,
    shoppingLists: lists.map((l) => ({ ...l, items: items.filter((i) => i.listId === l.id) })),
    recipes: recipes.map((r) => ({ ...r, ingredients: ingredients.filter((i) => i.recipeId === r.id) })),
    mealPlan: meals,
    events,
    chores,
    choreTimesTakenOn: choreTimes,
    choreComments: choreNotes,
    chatMessages,
    checkinMessages,
    mealProposals: proposals,
    mealVotes: votes,
    shoppingTrips: trips,
    tripRequests,
    purchases,
    shareLinks: links,
    textPhone: textPhone[0] ?? null,
    texts,
    peopleToText: contacts,
    textRequests,
    usageAnalytics: analytics,
  };
}

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** What happens to each of the person's households when they go. */
type Plan =
  | { householdId: string; kind: "leave"; ownerId: string | null }
  | { householdId: string; kind: "hand-on"; successorId: string }
  | { householdId: string; kind: "close" };

export const CHILDREN_ONLY_MESSAGE =
  "Your household still has children in it and no other adult to look after it. Remove them first, or invite another adult, then delete your account.";

/**
 * Works out what happens to each household. Someone who isn't the owner just
 * leaves. An owner hands the household on to the adult who joined first; an
 * owner who is alone closes it. An owner with only children left can't go
 * yet: nobody would be left to run the household (null).
 */
async function planFor(db: Db | Tx, userId: string): Promise<Plan[] | null> {
  const mine = await db.select({ householdId: member.organizationId, role: member.role }).from(member).where(eq(member.userId, userId));
  const plans: Plan[] = [];
  for (const m of mine) {
    const others = await db
      .select({ userId: member.userId, role: member.role })
      .from(member)
      .where(and(eq(member.organizationId, m.householdId), ne(member.userId, userId)))
      .orderBy(asc(member.createdAt));
    if (m.role !== "owner") {
      plans.push({ householdId: m.householdId, kind: "leave", ownerId: others.find((o) => o.role === "owner")?.userId ?? null });
    } else if (others.length === 0) {
      plans.push({ householdId: m.householdId, kind: "close" });
    } else {
      const successor = others.find((o) => o.role === "owner" || o.role === "adult");
      if (!successor) return null;
      plans.push({ householdId: m.householdId, kind: "hand-on", successorId: successor.userId });
    }
  }
  return plans;
}

/**
 * Deletes a person's account and everything that's theirs. What they shared
 * with the family stays with the family (see handOver), now owned by the
 * household's owner, or by the adult who takes the household on. Everything
 * else goes: private things, messages they wrote, sign-ins, devices, and
 * their analytics rows. Returns the people whose screens change, or null if
 * the account can't be deleted yet (see planFor).
 */
export async function deleteAccount(userId: string): Promise<{ people: string[] } | null> {
  const result = await systemDb.transaction(async (tx) => {
    const plans = await planFor(tx, userId);
    if (!plans) return null;
    const people = new Set<string>();
    const before: Parameters<typeof calendarAccessLost>[0] = { meals: [], events: [], chores: [] };
    for (const plan of plans) {
      if (plan.kind === "close") {
        // Nobody else is in it: the household goes, with everything in it.
        await tx.delete(organization).where(eq(organization.id, plan.householdId));
        continue;
      }
      const items = await calendarItems(tx as unknown as Db, plan.householdId);
      before.meals.push(...items.meals);
      before.events.push(...items.events);
      before.chores!.push(...items.chores);
      let newOwner = plan.kind === "hand-on" ? plan.successorId : plan.ownerId;
      if (plan.kind === "hand-on") {
        await tx.update(member).set({ role: "owner" }).where(and(eq(member.organizationId, plan.householdId), eq(member.userId, plan.successorId)));
      }
      // A household with no owner (only in odd older data): what they shared goes back to them, and with them.
      newOwner ??= userId;
      await handOver(tx, plan.householdId, userId, newOwner);
      const left = await tx.select({ userId: member.userId }).from(member).where(eq(member.organizationId, plan.householdId));
      for (const p of left) people.add(p.userId);
    }
    // What they wrote in family chats and on chores goes with them, rather than staying behind with no name.
    await tx.delete(chatMessage).where(eq(chatMessage.authorId, userId));
    await tx.delete(choreComment).where(eq(choreComment.authorId, userId));
    await forgetPerson(tx as unknown as Db, userId);
    // Everything else of theirs goes with the account (the foreign keys cascade): sessions, sign-ins, passkeys,
    // private lists, recipes, meals and events, avatar, dietary needs, devices, calendar link, votes and trips.
    await tx.delete(user).where(eq(user.id, userId));
    return { people: [...people], before };
  });
  if (!result) return null;
  calendarAccessLost(result.before);
  notify(result.people, { type: "household" });
  return { people: result.people };
}

/** Takes the Homefarer calendar out of the person's Google account, best effort, while the tokens still exist. */
async function removeGoogleCalendar(userId: string): Promise<void> {
  const [link] = await systemDb.select().from(calendarLink).where(eq(calendarLink.userId, userId));
  if (!link) return;
  try {
    await clientFor(link).deleteCalendar(link.googleCalendarId);
  } catch {
    // Access may already be gone; the person can delete it in Google.
  }
}

const deleteSchema = z.object({ email: z.string().trim().min(1), password: z.string().optional() });

export const accountRoutes = new Hono<AppEnv>()
  /** Everything the server holds about you, as a JSON file to keep or move elsewhere. */
  .get("/export", async (c) => {
    const data = await exportFor(c.var.viewer.userId);
    const day = data.exportedAt.slice(0, 10);
    c.header("Content-Disposition", `attachment; filename="homefarer-my-data-${day}.json"`);
    c.header("Cache-Control", "no-store");
    return c.body(JSON.stringify(data, null, 2), 200, { "Content-Type": "application/json; charset=utf-8" });
  })

  /**
   * Deletes your account. You type your email address to confirm, and your
   * password too if you have one: a phone left signed in isn't enough.
   */
  .delete("/", async (c) => {
    const { db, viewer } = c.var;
    const input = deleteSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "Type your email address to confirm" }, 400);
    const [self] = await db.select({ email: user.email }).from(user).where(eq(user.id, viewer.userId));
    if (!self || self.email.toLowerCase() !== input.data.email.toLowerCase()) {
      return c.json({ error: "That isn't the email address of this account" }, 400);
    }
    const [credential] = await systemDb
      .select({ id: account.id })
      .from(account)
      .where(and(eq(account.userId, viewer.userId), eq(account.providerId, "credential")));
    if (credential) {
      if (!input.data.password) return c.json({ error: "Type your password to confirm" }, 400);
      const ok = await auth.api
        .verifyPassword({ body: { password: input.data.password }, headers: c.req.raw.headers })
        .then((r) => r.status, () => false);
      if (!ok) return c.json({ error: "That password isn't right" }, 400);
    }
    if (!(await planFor(systemDb, viewer.userId))) return c.json({ error: CHILDREN_ONLY_MESSAGE }, 409);

    await removeGoogleCalendar(viewer.userId);
    const done = await deleteAccount(viewer.userId);
    if (!done) return c.json({ error: CHILDREN_ONLY_MESSAGE }, 409);
    // The session is gone with the account; tell the browser to drop its cookie too.
    for (const name of ["better-auth.session_token", "__Secure-better-auth.session_token", "better-auth.session_data", "__Secure-better-auth.session_data"]) {
      c.header("Set-Cookie", `${name}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${name.startsWith("__Secure") ? "; Secure" : ""}`, { append: true });
    }
    return c.body(null, 204);
  });
