import { beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { db } from "../src/db";
import { listItem } from "../src/db/schema";
import { household, signUp, type TestUser } from "./helpers";

let alice: TestUser, bob: TestUser, kid: TestUser, outsider: TestUser, home: string;

beforeAll(async () => {
  [alice, bob, kid, outsider] = await Promise.all([signUp("alice"), signUp("bob"), signUp("kid"), signUp("eve")]);
  home = await household([[alice, "owner"], [bob, "adult"], [kid, "child"]]);
});

async function createList(user: TestUser, body: object) {
  const res = await user.request("/api/lists", { method: "POST", body });
  expect(res.status).toBe(201);
  return (await res.json()) as { id: string };
}

describe("shopping lists", () => {
  it("answers health checks without a session", async () => {
    expect((await app.request("/api/health")).status).toBe(200);
  });

  it("rejects requests without a session", async () => {
    expect((await app.request("/api/lists")).status).toBe(401);
  });

  it("keeps a new list private to its owner by default", async () => {
    const list = await createList(alice, { name: "Alice's own", householdId: home });

    expect((await alice.request(`/api/lists/${list.id}`)).status).toBe(200);
    expect((await bob.request(`/api/lists/${list.id}`)).status).toBe(404);
    const bobsLists = (await (await bob.request("/api/lists")).json()) as { id: string }[];
    expect(bobsLists.map((l) => l.id)).not.toContain(list.id);
  });

  it("shares a household list with members and nobody else", async () => {
    const list = await createList(alice, { name: "Groceries", kind: "household", householdId: home, visibility: "household" });

    expect((await kid.request(`/api/lists/${list.id}`)).status).toBe(200);
    expect((await outsider.request(`/api/lists/${list.id}`)).status).toBe(404);
  });

  it("lets a child add items but not delete the list", async () => {
    const list = await createList(alice, { name: "Weekly", householdId: home, visibility: "household" });

    const add = await kid.request(`/api/lists/${list.id}/items`, { method: "POST", body: { text: "Cereal" } });
    expect(add.status).toBe(201);
    expect((await kid.request(`/api/lists/${list.id}`, { method: "DELETE" })).status).toBe(403);
    expect((await bob.request(`/api/lists/${list.id}`, { method: "DELETE" })).status).toBe(204);
  });

  it("keeps lines added together in place when some are ticked and unticked", async () => {
    const list = await createList(alice, { name: "One recipe", householdId: home });
    // One insert, so they all share a time, as a recipe's groceries do.
    await db.insert(listItem).values(["Onion", "carrot", "Leek", "Apple", "beetroot"].map((text) => ({ listId: list.id, text, addedBy: alice.id })));
    const items = async () => ((await (await alice.request(`/api/lists/${list.id}`)).json()) as { items: { id: string; text: string; checked: boolean }[] }).items;
    const tick = (id: string, checked: boolean) => alice.request(`/api/lists/${list.id}/items/${id}`, { method: "PATCH", body: { checked } });

    const before = await items();
    expect(before.map((i) => i.text)).toEqual(["Apple", "beetroot", "carrot", "Leek", "Onion"]);
    await tick(before[1]!.id, true);
    expect((await items()).filter((i) => !i.checked).map((i) => i.text)).toEqual(["Apple", "carrot", "Leek", "Onion"]);
    await tick(before[0]!.id, true);
    await tick(before[0]!.id, false);
    await tick(before[1]!.id, false);
    expect((await items()).map((i) => i.text)).toEqual(before.map((i) => i.text));
  });

  it("shares with picked members only", async () => {
    const list = await createList(alice, { name: "Surprise dinner", householdId: home });
    const share = await alice.request(`/api/lists/${list.id}/sharing`, {
      method: "PUT",
      body: { householdId: home, visibility: "members", sharedWith: [bob.id] },
    });
    expect(share.status).toBe(200);

    expect((await bob.request(`/api/lists/${list.id}`)).status).toBe(200);
    expect((await kid.request(`/api/lists/${list.id}`)).status).toBe(404);
  });

  it("only lets the owner change sharing", async () => {
    const list = await createList(alice, { name: "Shared", householdId: home, visibility: "household" });
    const res = await bob.request(`/api/lists/${list.id}/sharing`, {
      method: "PUT",
      body: { householdId: home, visibility: "private" },
    });
    expect(res.status).toBe(403);
  });

  it("refuses to file a list under someone else's household", async () => {
    const res = await outsider.request("/api/lists", { method: "POST", body: { name: "Sneaky", householdId: home } });
    expect(res.status).toBe(403);
  });

  it("ticks off items", async () => {
    const list = await createList(alice, { name: "Tick", householdId: home, visibility: "household" });
    const item = (await (await bob.request(`/api/lists/${list.id}/items`, {
      method: "POST",
      body: { text: "Milk", quantity: 2, unit: "l" },
    })).json()) as { id: string };

    const res = await kid.request(`/api/lists/${list.id}/items/${item.id}`, { method: "PATCH", body: { checked: true } });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { checked: boolean }).checked).toBe(true);
  });
});

describe("me and list summaries", () => {
  it("lists my households with their members", async () => {
    const res = await kid.request("/api/me");
    const body = (await res.json()) as { households: { id: string; role: string; members: { name: string }[] }[] };
    const h = body.households.find((x) => x.id === home);
    expect(h?.role).toBe("child");
    expect(h?.members.map((m) => m.name).sort()).toEqual(["alice", "bob", "kid"]);
  });

  it("counts open items per list", async () => {
    const list = await createList(alice, { name: "Counted", householdId: home, visibility: "household" });
    for (const text of ["Eggs", "Bread"]) {
      await alice.request(`/api/lists/${list.id}/items`, { method: "POST", body: { text } });
    }
    const all = (await (await alice.request("/api/lists")).json()) as { id: string; openItems: number }[];
    expect(all.find((l) => l.id === list.id)?.openItems).toBe(2);
  });

  it("previews the newest open items, who added them and how many are ticked", async () => {
    const list = await createList(alice, { name: "Previewed", householdId: home, visibility: "household" });
    const ids: string[] = [];
    for (const text of ["Milk", "Eggs", "Spinach", "Rice"]) {
      const res = await alice.request(`/api/lists/${list.id}/items`, { method: "POST", body: { text } });
      ids.push(((await res.json()) as { id: string }).id);
    }
    await alice.request(`/api/lists/${list.id}/items/${ids[3]}`, { method: "PATCH", body: { checked: true } });
    type Summary = { id: string; openItems: number; checkedItems: number; preview: string[]; lastAdded: { name: string } | null };
    const all = (await (await bob.request("/api/lists")).json()) as Summary[];
    const got = all.find((l) => l.id === list.id)!;
    expect(got.openItems).toBe(3);
    expect(got.checkedItems).toBe(1);
    expect(got.preview).toEqual(["Spinach", "Eggs", "Milk"]);
    expect(got.lastAdded?.name).toBe("alice");
  });
});

describe("archiving lists", () => {
  type Summary = { id: string; archivedAt: string | null; checkedItems: number };
  const ids = async (user: TestUser, path: string) =>
    ((await (await user.request(path)).json()) as Summary[]).map((l) => l.id);

  it("moves a done list from everyone's lists to the archive, and back", async () => {
    const list = await createList(alice, { name: "Done shop", householdId: home, visibility: "household" });
    const item = (await (await alice.request(`/api/lists/${list.id}/items`, { method: "POST", body: { text: "Milk" } })).json()) as { id: string };
    await alice.request(`/api/lists/${list.id}/items/${item.id}`, { method: "PATCH", body: { checked: true } });

    const res = await bob.request(`/api/lists/${list.id}/archived`, { method: "PUT", body: { archived: true } });
    expect(res.status).toBe(200);
    expect(((await res.json()) as Summary).archivedAt).not.toBeNull();
    expect(await ids(kid, "/api/lists")).not.toContain(list.id);
    const archived = (await (await kid.request("/api/lists/archived")).json()) as Summary[];
    // Kept as a record of what was bought, still openable.
    expect(archived.find((l) => l.id === list.id)?.checkedItems).toBe(1);
    expect((await kid.request(`/api/lists/${list.id}`)).status).toBe(200);

    expect((await kid.request(`/api/lists/${list.id}/archived`, { method: "PUT", body: { archived: false } })).status).toBe(200);
    expect(await ids(alice, "/api/lists")).toContain(list.id);
    expect(await ids(alice, "/api/lists/archived")).not.toContain(list.id);
  });

  it("shows the archive only to people who could see the list", async () => {
    const list = await createList(alice, { name: "Mine, done", householdId: home });
    await alice.request(`/api/lists/${list.id}/archived`, { method: "PUT", body: { archived: true } });
    expect(await ids(alice, "/api/lists/archived")).toContain(list.id);
    expect(await ids(bob, "/api/lists/archived")).not.toContain(list.id);
    expect((await bob.request(`/api/lists/${list.id}/archived`, { method: "PUT", body: { archived: false } })).status).toBe(404);
    expect((await outsider.request(`/api/lists/${list.id}/archived`, { method: "PUT", body: { archived: false } })).status).toBe(404);
  });

  it("brings a list back when something is added to it", async () => {
    const list = await createList(alice, { name: "Back again", householdId: home, visibility: "household" });
    await alice.request(`/api/lists/${list.id}/archived`, { method: "PUT", body: { archived: true } });
    expect((await bob.request(`/api/lists/${list.id}/items`, { method: "POST", body: { text: "Eggs" } })).status).toBe(201);
    expect(await ids(alice, "/api/lists")).toContain(list.id);
  });
});

describe("households through Better Auth", () => {
  it("creates a household and lets an invited person join by link", async () => {
    const owner = await signUp("owner");
    const created = await owner.request("/api/auth/organization/create", {
      method: "POST",
      body: { name: "The Fields", slug: `fields-${owner.id}` },
    });
    expect(created.status).toBe(200);
    const householdId = ((await created.json()) as { id: string }).id;

    const guest = await signUp("guest");
    const guestEmail = ((await (await guest.request("/api/me")).json()) as { user: { email: string } }).user.email;
    const invited = await owner.request("/api/auth/organization/invite-member", {
      method: "POST",
      body: { email: guestEmail, role: "adult", organizationId: householdId },
    });
    expect(invited.status).toBe(200);
    const invitationId = ((await invited.json()) as { id: string }).id;

    const accepted = await guest.request("/api/auth/organization/accept-invitation", {
      method: "POST",
      body: { invitationId },
    });
    expect(accepted.status).toBe(200);

    const me = (await (await guest.request("/api/me")).json()) as { households: { id: string; role: string }[] };
    expect(me.households).toEqual([expect.objectContaining({ id: householdId, role: "adult" })]);
  });
});
