import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { db } from "../src/db";
import { asUser } from "../src/db/request";
import {
  calendarLink, chat, chatMember, chatMessage, householdEvent, itemShare, listItem, recipe, shoppingList,
} from "../src/db/schema";
import { household, signUp, type TestUser } from "./helpers";

/**
 * Row-level security on its own, without the checks in the routes: these
 * queries go straight to the database as a signed-in person would, the way a
 * route with a missing check would.
 */
let alice: TestUser, bob: TestUser, kid: TestUser, stranger: TestUser;
let home: string;
const ids = { privateRecipe: "", householdRecipe: "", privateList: "", pickedEvent: "", chat: "" };

beforeAll(async () => {
  [alice, bob, kid, stranger] = await Promise.all([signUp("rls-alice"), signUp("rls-bob"), signUp("rls-kid"), signUp("rls-stranger")]);
  home = await household([[alice, "owner"], [bob, "adult"], [kid, "child"]]);
  await household([[stranger, "owner"]]);

  // Set up as the server, which isn't limited.
  const [r1] = await db.insert(recipe).values({ title: "Alice's secret", servings: 2, ownerId: alice.id, householdId: home, visibility: "private" }).returning();
  const [r2] = await db.insert(recipe).values({ title: "Family lasagne", servings: 4, ownerId: alice.id, householdId: home, visibility: "household" }).returning();
  const [l1] = await db.insert(shoppingList).values({ name: "Alice's gifts", kind: "personal", ownerId: alice.id, householdId: home, visibility: "private" }).returning();
  await db.insert(listItem).values({ listId: l1!.id, text: "Surprise watch" });
  const [ev] = await db
    .insert(householdEvent)
    .values({ title: "Kid's surprise party", day: "2027-06-01", ownerId: alice.id, householdId: home, visibility: "members" })
    .returning();
  await db.insert(itemShare).values({ itemType: "event", itemId: ev!.id, userId: bob.id });
  const [c] = await db.insert(chat).values({ householdId: home, kind: "direct", createdBy: alice.id }).returning();
  await db.insert(chatMember).values([{ chatId: c!.id, userId: alice.id }, { chatId: c!.id, userId: bob.id }]);
  await db.insert(chatMessage).values({ id: randomUUID(), chatId: c!.id, authorId: alice.id, body: "Just between us" });
  await db.insert(calendarLink).values({ userId: alice.id, accountId: "acc", googleCalendarId: "cal", timeZone: "UTC" });
  Object.assign(ids, { privateRecipe: r1!.id, householdRecipe: r2!.id, privateList: l1!.id, pickedEvent: ev!.id, chat: c!.id });
});

describe("row-level security", () => {
  it("hides private items from everyone else, even with no check in the code", async () => {
    const seen = await asUser(bob.id, (tx) => tx.select({ id: recipe.id }).from(recipe));
    expect(seen.map((r) => r.id)).toContain(ids.householdRecipe);
    expect(seen.map((r) => r.id)).not.toContain(ids.privateRecipe);
    expect(await asUser(bob.id, (tx) => tx.select().from(listItem).where(eq(listItem.listId, ids.privateList)))).toEqual([]);
    expect(await asUser(stranger.id, (tx) => tx.select().from(recipe).where(eq(recipe.id, ids.householdRecipe)))).toEqual([]);
    expect((await asUser(alice.id, (tx) => tx.select().from(recipe))).length).toBe(2);
  });

  it("can't change or remove what it can't see", async () => {
    const changed = await asUser(bob.id, (tx) =>
      tx.update(shoppingList).set({ name: "Mine now" }).where(eq(shoppingList.id, ids.privateList)).returning(),
    );
    expect(changed).toEqual([]);
    await asUser(stranger.id, (tx) => tx.delete(recipe).where(eq(recipe.id, ids.householdRecipe)));
    const [still] = await db.select().from(recipe).where(eq(recipe.id, ids.householdRecipe));
    expect(still).toBeDefined();
  });

  it("refuses to write an item as someone else or into another household", async () => {
    await expect(
      asUser(bob.id, (tx) => tx.insert(recipe).values({ title: "Forged", servings: 1, ownerId: alice.id, visibility: "private" })),
    ).rejects.toThrow();
    await expect(
      asUser(stranger.id, (tx) => tx.insert(listItem).values({ listId: ids.privateList, text: "Sneaky" })),
    ).rejects.toThrow();
    // Nor make a visible item private to someone else by moving it.
    await expect(
      asUser(bob.id, (tx) => tx.update(recipe).set({ ownerId: stranger.id, visibility: "private" }).where(eq(recipe.id, ids.householdRecipe))),
    ).rejects.toThrow();
  });

  it("keeps a picked-people event to those people", async () => {
    const forBob = await asUser(bob.id, (tx) => tx.select().from(householdEvent).where(eq(householdEvent.id, ids.pickedEvent)));
    const forKid = await asUser(kid.id, (tx) => tx.select().from(householdEvent).where(eq(householdEvent.id, ids.pickedEvent)));
    expect(forBob).toHaveLength(1);
    expect(forKid).toEqual([]);
  });

  it("keeps a chat to its members", async () => {
    expect(await asUser(bob.id, (tx) => tx.select().from(chatMessage).where(eq(chatMessage.chatId, ids.chat)))).toHaveLength(1);
    expect(await asUser(kid.id, (tx) => tx.select().from(chatMessage).where(eq(chatMessage.chatId, ids.chat)))).toEqual([]);
    await expect(
      asUser(kid.id, (tx) => tx.insert(chatMessage).values({ id: randomUUID(), chatId: ids.chat, authorId: kid.id, body: "Let me in" })),
    ).rejects.toThrow();
    // Nor post as someone else, even in a chat one is in.
    await expect(
      asUser(bob.id, (tx) => tx.insert(chatMessage).values({ id: randomUUID(), chatId: ids.chat, authorId: alice.id, body: "Forged" })),
    ).rejects.toThrow();
  });

  it("never shows someone else's calendar link, nor anyone's Google tokens", async () => {
    expect(await asUser(bob.id, (tx) => tx.select().from(calendarLink))).toEqual([]);
    const refused = (q: ReturnType<typeof sql>) =>
      asUser(alice.id, (tx) => tx.execute(q)).then(
        () => "allowed",
        (e: Error & { cause?: Error }) => String(e.cause?.message ?? e.message),
      );
    expect(await refused(sql`select access_token from account`)).toMatch(/permission denied/);
    expect(await refused(sql`select password from account`)).toMatch(/permission denied/);
  });

  it("shows nothing when no one is signed in", async () => {
    expect(await asUser("", (tx) => tx.select().from(recipe))).toEqual([]);
  });
});
