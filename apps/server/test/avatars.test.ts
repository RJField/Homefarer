import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";

import { asUser } from "../src/db/request";
import { householdPet, userAvatar } from "../src/db/schema";
import { household, signUp, type TestUser } from "./helpers";

type Avatar = { kind: string; colors: Record<string, string>; hairStyle: string; dogShape: string; version: number };
type Me = {
  user: { id: string; avatar: Avatar | null };
  households: { members: { userId: string; avatar: Avatar | null }[]; pets: { id: string; avatar: Avatar | null }[] }[];
};

async function json<T>(res: Promise<Response>): Promise<T> {
  return (await (await res).json()) as T;
}

const colors = { base: "#F2C6A0", hair: "#3B2A22", top: "#4F7CF0", bottom: "#2E3A59" };
const robinLook = { kind: "adult", colors, hairStyle: "short" };
const dobermann = { kind: "dog", dogShape: "doberman", colors: { base: "#26211F", hair: "#B8692E", top: "#E2524A", bottom: "#2E3A59" } };

let robin: TestUser, sam: TestUser, kid: TestUser, outsider: TestUser;
let petId: string;
beforeAll(async () => {
  [robin, sam, kid, outsider] = await Promise.all([signUp("Robin"), signUp("Sam"), signUp("Alex"), signUp("Eve")]);
  const home = await household([[robin, "owner"], [sam, "adult"], [kid, "child"]]);
  await household([[outsider, "owner"]]);
  ({ id: petId } = await json<{ id: string }>(robin.request("/api/pets", { method: "POST", body: { householdId: home, name: "Biscuit" } })));
});

describe("people's avatars", () => {
  it("starts with none, so the app draws a default", async () => {
    const me = await json<Me>(sam.request("/api/me"));
    expect(me.user.avatar).toBeNull();
    expect(me.households[0]!.members.every((m) => m.avatar === null)).toBe(true);
  });

  it("lets anyone pick their own, and the household sees it", async () => {
    const res = await robin.request("/api/me/avatar", { method: "PUT", body: robinLook });
    expect(res.status).toBe(200);
    const saved = { version: 1, kind: "adult", colors, hairStyle: "short", dogShape: "classic" };

    expect((await json<Me>(robin.request("/api/me"))).user.avatar).toEqual(saved);
    for (const who of [sam, kid]) {
      const me = await json<Me>(who.request("/api/me"));
      expect(me.households[0]!.members.find((m) => m.userId === robin.id)!.avatar).toEqual(saved);
    }

    // Changing it again replaces it.
    await kid.request("/api/me/avatar", { method: "PUT", body: { kind: "kid", colors, hairStyle: "bun" } });
    await kid.request("/api/me/avatar", { method: "PUT", body: { kind: "kid", colors, hairStyle: "long" } });
    expect((await json<Me>(kid.request("/api/me"))).user.avatar!.hairStyle).toBe("long");
  });

  it("refuses shapes that aren't a person, and colors that aren't colors", async () => {
    expect((await sam.request("/api/me/avatar", { method: "PUT", body: { kind: "cat", colors } })).status).toBe(400);
    expect((await sam.request("/api/me/avatar", { method: "PUT", body: { ...robinLook, colors: { ...colors, top: "url(#x)" } } })).status).toBe(400);
    expect((await sam.request("/api/me/avatar", { method: "PUT", body: "nonsense" })).status).toBe(400);
  });

  it("is only visible to people who share a household, and only changed by its owner", async () => {
    expect(await asUser(outsider.id, (tx) => tx.select().from(userAvatar).where(eq(userAvatar.userId, robin.id)))).toEqual([]);
    expect(await asUser(sam.id, (tx) => tx.select().from(userAvatar).where(eq(userAvatar.userId, robin.id)))).toHaveLength(1);
    await expect(
      asUser(sam.id, (tx) => tx.insert(userAvatar).values({ userId: outsider.id, avatar: { version: 1, kind: "adult", colors, hairStyle: "none", dogShape: "classic" } })),
    ).rejects.toThrow();
    const changed = await asUser(sam.id, (tx) =>
      tx.update(userAvatar).set({ updatedAt: new Date() }).where(eq(userAvatar.userId, robin.id)).returning(),
    );
    expect(changed).toEqual([]);
  });
});

describe("pets' avatars", () => {
  it("lets the owner pick a pet's look, and everyone sees it", async () => {
    expect((await sam.request(`/api/pets/${petId}/avatar`, { method: "PUT", body: dobermann })).status).toBe(403);
    const res = await robin.request(`/api/pets/${petId}/avatar`, { method: "PUT", body: dobermann });
    expect(res.status).toBe(200);
    const me = await json<Me>(kid.request("/api/me"));
    expect(me.households[0]!.pets[0]!.avatar).toMatchObject({ kind: "dog", dogShape: "doberman", colors: dobermann.colors });
  });

  it("keeps adults, children and outsiders out, and pets as dogs or cats", async () => {
    expect((await kid.request(`/api/pets/${petId}/avatar`, { method: "PUT", body: dobermann })).status).toBe(403);
    expect((await outsider.request(`/api/pets/${petId}/avatar`, { method: "PUT", body: dobermann })).status).toBe(404);
    expect((await robin.request(`/api/pets/${petId}/avatar`, { method: "PUT", body: robinLook })).status).toBe(400);
    expect((await robin.request(`/api/pets/not-a-uuid/avatar`, { method: "PUT", body: dobermann })).status).toBe(404);
  });

  it("is enforced by the database too", async () => {
    for (const who of [kid, sam]) {
      const changed = await asUser(who.id, (tx) =>
        tx.update(householdPet).set({ avatar: null }).where(eq(householdPet.id, petId)).returning({ id: householdPet.id }),
      );
      expect(changed).toEqual([]);
    }
    // A pet's name can't be changed this way, only its avatar.
    await expect(asUser(robin.id, (tx) => tx.update(householdPet).set({ name: "Rex" }).where(eq(householdPet.id, petId)))).rejects.toThrow();
  });
});
