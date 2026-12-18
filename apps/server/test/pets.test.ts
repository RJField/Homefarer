import { beforeAll, describe, expect, it } from "vitest";

import { asUser } from "../src/db/request";
import { householdPet } from "../src/db/schema";
import { household, signUp, type TestUser } from "./helpers";

type Me = { households: { id: string; members: { userId: string }[]; pets: { id: string; name: string }[] }[] };

async function json<T>(res: Promise<Response>): Promise<T> {
  return (await (await res).json()) as T;
}

let alice: TestUser, bob: TestUser, kid: TestUser, outsider: TestUser;
let home: string;
beforeAll(async () => {
  [alice, bob, kid, outsider] = await Promise.all([signUp("Alice"), signUp("Bob"), signUp("Kid"), signUp("Eve")]);
  home = await household([[alice, "owner"], [bob, "adult"], [kid, "child"]]);
  await household([[outsider, "owner"]]);
});

describe("pets", () => {
  it("lets the owner add a pet with just a name, and everyone in the household sees it", async () => {
    const res = await alice.request("/api/pets", { method: "POST", body: { householdId: home, name: "  Biscuit " } });
    expect(res.status).toBe(201);
    const pet = (await res.json()) as { id: string; name: string };
    expect(pet.name).toBe("Biscuit");

    for (const who of [alice, bob, kid]) {
      const me = await json<Me>(who.request("/api/me"));
      expect(me.households[0]!.pets).toEqual([{ id: pet.id, name: "Biscuit", avatar: null }]);
      // A pet isn't an account, so it never shows up among the people.
      expect(me.households[0]!.members).toHaveLength(3);
    }
    const eve = await json<Me>(outsider.request("/api/me"));
    expect(eve.households[0]!.pets).toEqual([]);
  });

  it("needs a name", async () => {
    expect((await alice.request("/api/pets", { method: "POST", body: { householdId: home, name: "  " } })).status).toBe(400);
  });

  it("doesn't let adults, children or outsiders add or remove pets", async () => {
    expect((await bob.request("/api/pets", { method: "POST", body: { householdId: home, name: "Rex" } })).status).toBe(403);
    expect((await kid.request("/api/pets", { method: "POST", body: { householdId: home, name: "Rex" } })).status).toBe(403);
    expect((await outsider.request("/api/pets", { method: "POST", body: { householdId: home, name: "Rex" } })).status).toBe(404);

    const { id } = await json<{ id: string }>(alice.request("/api/pets", { method: "POST", body: { householdId: home, name: "Mittens" } }));
    expect((await bob.request(`/api/pets/${id}`, { method: "DELETE" })).status).toBe(403);
    expect((await kid.request(`/api/pets/${id}`, { method: "DELETE" })).status).toBe(403);
    expect((await outsider.request(`/api/pets/${id}`, { method: "DELETE" })).status).toBe(404);

    expect((await alice.request(`/api/pets/${id}`, { method: "DELETE" })).status).toBe(204);
    const me = await json<Me>(kid.request("/api/me"));
    expect(me.households[0]!.pets.map((p) => p.name)).toEqual(["Biscuit"]);
  });

  it("is enforced by the database too", async () => {
    await expect(
      asUser(kid.id, (tx) => tx.insert(householdPet).values({ householdId: home, name: "Sneaky", addedBy: kid.id })),
    ).rejects.toThrow();
    await expect(
      asUser(bob.id, (tx) => tx.insert(householdPet).values({ householdId: home, name: "Sneaky", addedBy: bob.id })),
    ).rejects.toThrow();
    await expect(
      asUser(outsider.id, (tx) => tx.insert(householdPet).values({ householdId: home, name: "Sneaky", addedBy: outsider.id })),
    ).rejects.toThrow();
    expect(await asUser(outsider.id, (tx) => tx.select().from(householdPet))).toEqual([]);
  });
});
