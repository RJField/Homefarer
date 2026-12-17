import { AVATAR_KINDS, defaultAvatar, householdCast } from "@homefarer/shared";
import { unzipSync } from "fflate";
import { beforeAll, describe, expect, it } from "vitest";

import { recipePdf } from "../src/recipes/cookbook";
import { household, signUp, type TestUser } from "./helpers";

const pasta = {
  title: "Lemon ricotta pasta",
  servings: 4,
  tags: ["weeknight"],
  ingredients: [
    { quantity: 400, unit: "g", name: "rigatoni" },
    { quantity: 2, unit: "piece", name: "lemons" },
  ],
  steps: ["Cook the pasta.", "Stir in the ricotta and lemon."],
};

/** PDFKit writes the document info as plain strings, so the scene's cast can be read back. */
function subject(pdf: Uint8Array): string | null {
  const text = new TextDecoder("latin1").decode(pdf);
  const ref = /\/Subject (\d+) 0 R/.exec(text);
  if (!ref) return null;
  return new RegExp(`\\n${ref[1]} 0 obj\\n\\((.*)\\)\\nendobj`).exec(text)?.[1] ?? null;
}

async function exportOne(who: TestUser, id: string): Promise<Uint8Array> {
  const res = await who.request(`/api/recipes/export?ids=${id}`);
  expect(res.status).toBe(200);
  const files = unzipSync(new Uint8Array(await res.arrayBuffer()));
  return Object.values(files)[0]!;
}

let robin: TestUser, sam: TestUser, loner: TestUser;
beforeAll(async () => {
  [robin, sam, loner] = await Promise.all([signUp("Robin"), signUp("Sam"), signUp("Lou")]);
  const home = await household([[robin, "owner"], [sam, "adult"]]);
  await robin.request("/api/pets", { method: "POST", body: { householdId: home, name: "Biscuit" } });
});

describe("recipe PDF art", () => {
  it("draws the household in the header, with their saved looks", async () => {
    await robin.request("/api/me/avatar", {
      method: "PUT",
      body: { kind: "adult", colors: { base: "#F2C6A0", hair: "#3B2A22", top: "#4F7CF0", bottom: "#2E3A59" }, hairStyle: "bun" },
    });
    const res = await robin.request("/api/recipes", { method: "POST", body: pasta });
    const { id } = (await res.json()) as { id: string };
    const pdf = await exportOne(robin, id);
    // Who stands where depends on the scene the recipe gets.
    expect(subject(pdf)).toMatch(/^(Robin, Sam|Sam, Robin) and Biscuit with Lemon ricotta pasta$/);
  });

  it("draws someone without a household on their own", async () => {
    const res = await loner.request("/api/recipes", { method: "POST", body: pasta });
    const { id } = (await res.json()) as { id: string };
    expect(subject(await exportOne(loner, id))).toBe("Lou with Lemon ricotta pasta");
  });

  it("draws every kind of avatar, and copes with no family at all", async () => {
    const cast = householdCast(
      AVATAR_KINDS.filter((k) => k === "adult" || k === "kid").map((k, i) => ({ userId: `u${i}`, name: k, role: k === "kid" ? "child" : "adult", avatar: defaultAvatar(k, `u${i}`) })),
      [
        { id: "d1", name: "Rex", avatar: { ...defaultAvatar("dog", "d1"), dogShape: "doberman" } },
        { id: "c1", name: "Miso", avatar: defaultAvatar("cat", "c1") },
      ],
    );
    const recipe = { ...pasta, description: null, prepMinutes: null, cookMinutes: 20, sourceUrl: null, prepSteps: [], ingredients: pasta.ingredients.map((i) => ({ ...i, note: null, group: null })) };
    for (const family of [{ householdName: "Field family", cast }, { householdName: null, cast: [] }]) {
      const pdf = await recipePdf(recipe, family);
      expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe("%PDF-");
    }
  });
});
