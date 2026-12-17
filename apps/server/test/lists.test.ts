import { beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app";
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
