import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { app } from "../src/app";
import { calendarIdle, familyEventId, setGoogleForTests } from "../src/calendar/sync";
import { db } from "../src/db";
import { calendarLink, chat, chatMember, householdEvent, itemShare, member, recipe, shoppingList } from "../src/db/schema";
import { household, signUp, type TestUser } from "./helpers";

type Me = { households: { id: string; members: { userId: string; role: string }[] }[] };

async function json<T>(res: Promise<Response>): Promise<T> {
  return (await (await res).json()) as T;
}

const remove = (who: TestUser, home: string, userId: string) =>
  who.request(`/api/household/${home}/members/${userId}`, { method: "DELETE" });

/** Google's calendar API, as far as deleting events goes. */
const deleted: string[] = [];
let server: Server;
beforeAll(async () => {
  server = createServer((req, res) => {
    if (req.method === "DELETE") deleted.push(decodeURIComponent(req.url ?? ""));
    res.writeHead(204).end();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  setGoogleForTests({ base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, token: async () => "token" });
});
afterAll(() => new Promise((r) => server.close(r)));

let owner: TestUser, adult: TestUser, kid: TestUser, outsider: TestUser;
let home: string;
beforeAll(async () => {
  [owner, adult, kid, outsider] = await Promise.all([signUp("Robin"), signUp("Sam"), signUp("Alex"), signUp("Eve")]);
  home = await household([[owner, "owner"], [adult, "adult"], [kid, "child"]]);
  await household([[outsider, "owner"]]);
});

describe("removing someone from the household", () => {
  it("is only for the household owner", async () => {
    expect((await remove(adult, home, kid.id)).status).toBe(403);
    expect((await remove(kid, home, adult.id)).status).toBe(403);
    expect((await remove(adult, home, owner.id)).status).toBe(403);
    expect((await remove(outsider, home, kid.id)).status).toBe(404);
    expect((await remove(owner, home, owner.id)).status).toBe(400);
    expect((await remove(owner, home, outsider.id)).status).toBe(404);

    const me = await json<Me>(owner.request("/api/me"));
    expect(me.households[0]!.members).toHaveLength(3);
  });

  it("can't be done around the hand-over through Better Auth", async () => {
    const [kidMember] = await db.select().from(member).where(eq(member.userId, kid.id));
    const viaAuth = await adult.request("/api/auth/organization/remove-member", {
      method: "POST",
      body: { memberIdOrEmail: kidMember!.id, organizationId: home },
    });
    expect(viaAuth.status).toBe(404);
    expect((await kid.request("/api/auth/organization/leave", { method: "POST", body: { organizationId: home } })).status).toBe(404);
    expect(await db.select().from(member).where(eq(member.organizationId, home))).toHaveLength(3);
  });

  it("keeps what they shared with the family, gives back what they didn't, and cuts their access", async () => {
    // Sam's things: a list for the whole family, a private recipe, a surprise
    // for Alex only, and an event shared with Robin.
    const [familyList] = await db
      .insert(shoppingList)
      .values({ name: "Groceries", kind: "household", ownerId: adult.id, householdId: home, visibility: "household" })
      .returning();
    const [privateRecipe] = await db
      .insert(recipe)
      .values({ title: "Sam's chili", ownerId: adult.id, householdId: home, visibility: "private" })
      .returning();
    const day = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
    const [surprise] = await db
      .insert(householdEvent)
      .values({ title: "Surprise for Alex", day, ownerId: adult.id, householdId: home, visibility: "members" })
      .returning();
    const [withRobin] = await db
      .insert(householdEvent)
      .values({ title: "Dinner with Robin", day, ownerId: adult.id, householdId: home, visibility: "members" })
      .returning();
    // Robin's own event, shared with Sam and Alex.
    const [robins] = await db
      .insert(householdEvent)
      .values({ title: "Robin's party", day, ownerId: owner.id, householdId: home, visibility: "members" })
      .returning();
    await db.insert(itemShare).values([
      { itemType: "event", itemId: surprise!.id, userId: kid.id },
      { itemType: "event", itemId: withRobin!.id, userId: owner.id },
      { itemType: "event", itemId: robins!.id, userId: adult.id },
      { itemType: "event", itemId: robins!.id, userId: kid.id },
    ]);
    const [group] = await db.insert(chat).values({ householdId: home, kind: "group", createdBy: owner.id }).returning();
    await db.insert(chatMember).values([
      { chatId: group!.id, userId: owner.id },
      { chatId: group!.id, userId: adult.id },
    ]);
    // Sam and Alex have the family calendar in Google.
    await db.insert(calendarLink).values([
      { userId: adult.id, accountId: "a", googleCalendarId: "sam-cal", timeZone: "UTC" },
      { userId: kid.id, accountId: "b", googleCalendarId: "alex-cal", timeZone: "UTC" },
    ]);

    expect((await remove(owner, home, adult.id)).status).toBe(204);
    await calendarIdle();

    // Sam is out of the household.
    const robinMe = await json<Me>(owner.request("/api/me"));
    expect(robinMe.households[0]!.members.map((m) => m.userId).sort()).toEqual([owner.id, kid.id].sort());
    expect((await json<Me>(adult.request("/api/me"))).households).toEqual([]);

    // The family list stays with the family, now Robin's, and Sam can't open it.
    const [list] = await db.select().from(shoppingList).where(eq(shoppingList.id, familyList!.id));
    expect(list).toMatchObject({ ownerId: owner.id, householdId: home, visibility: "household" });
    expect((await kid.request(`/api/lists/${familyList!.id}`)).status).toBe(200);
    expect((await adult.request(`/api/lists/${familyList!.id}`)).status).toBe(404);

    // The private recipe goes with Sam.
    const [rec] = await db.select().from(recipe).where(eq(recipe.id, privateRecipe!.id));
    expect(rec).toMatchObject({ ownerId: adult.id, householdId: null, visibility: "private" });
    expect((await adult.request(`/api/recipes/${privateRecipe!.id}`)).status).toBe(200);

    // Robin never saw the surprise, so Robin doesn't get it: it goes back to Sam, private.
    const [s] = await db.select().from(householdEvent).where(eq(householdEvent.id, surprise!.id));
    expect(s).toMatchObject({ ownerId: adult.id, householdId: null, visibility: "private" });
    expect((await kid.request(`/api/events/${surprise!.id}`)).status).toBe(404);
    expect((await owner.request(`/api/events/${surprise!.id}`)).status).toBe(404);

    // Robin could see this one, so it stays, now Robin's.
    const [w] = await db.select().from(householdEvent).where(eq(householdEvent.id, withRobin!.id));
    expect(w).toMatchObject({ ownerId: owner.id, householdId: home, visibility: "members" });
    expect((await owner.request(`/api/events/${withRobin!.id}`)).status).toBe(200);
    expect((await adult.request(`/api/events/${withRobin!.id}`)).status).toBe(404);

    // Sam is off the share lists and out of the household's chats.
    expect(await db.select().from(itemShare).where(eq(itemShare.userId, adult.id))).toEqual([]);
    expect((await adult.request(`/api/events/${robins!.id}`)).status).toBe(404);
    expect(await db.select().from(chatMember).where(eq(chatMember.userId, adult.id))).toEqual([]);

    // Calendars: Sam loses the family's events, Alex loses the surprise. Sam's own surprise stays in Sam's.
    expect(deleted).toEqual(
      expect.arrayContaining([
        `/calendars/sam-cal/events/${familyEventId(withRobin!.id)}`,
        `/calendars/sam-cal/events/${familyEventId(robins!.id)}`,
        `/calendars/alex-cal/events/${familyEventId(surprise!.id)}`,
      ]),
    );
    expect(deleted).not.toContain(`/calendars/sam-cal/events/${familyEventId(surprise!.id)}`);
    expect(deleted).not.toContain(`/calendars/alex-cal/events/${familyEventId(robins!.id)}`);
  });

  it("lets only the owner invite people, and nobody change roles", async () => {
    const [boss, grownUp, child] = await Promise.all([signUp("Inv-owner"), signUp("Inv-adult"), signUp("Inv-kid")]);
    const house = await household([[boss, "owner"], [grownUp, "adult"], [child, "child"]]);
    const invite = (u: TestUser) =>
      u.request("/api/auth/organization/invite-member", { method: "POST", body: { email: `new-${u.id}@example.test`, role: "adult", organizationId: house } });
    expect((await invite(grownUp)).status).toBe(403);
    expect((await invite(child)).status).toBe(403);
    expect((await invite(boss)).status).toBe(200);
    const [childMember] = await db.select().from(member).where(eq(member.userId, child.id));
    // Roles can't be changed through Better Auth at all, not even by the owner: a second owner, or an owner
    // who demotes themselves, would leave the household without the one adult who runs it.
    for (const who of [grownUp, boss]) {
      const promote = await who.request("/api/auth/organization/update-member-role", {
        method: "POST",
        body: { memberId: childMember!.id, role: "owner", organizationId: house },
      });
      expect(promote.status).toBe(404);
    }
    expect((await db.select().from(member).where(eq(member.userId, child.id)))[0]!.role).toBe("child");
  });

  it("lets the owner remove a child too", async () => {
    expect((await remove(owner, home, kid.id)).status).toBe(204);
    expect((await json<Me>(kid.request("/api/me"))).households).toEqual([]);
    expect((await remove(owner, home, kid.id)).status).toBe(404);
  });
});

it("needs a signed-in person", async () => {
  const res = await app.request("/api/household/x/members/y", { method: "DELETE" });
  expect(res.status).toBe(401);
});
