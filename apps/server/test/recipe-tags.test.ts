import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { setAi } from "../src/ai/current";
import { AiUnavailable } from "../src/ai/provider";
import { fakeAi, signUp, type TestUser } from "./helpers";

let alice: TestUser;
let bob: TestUser;
beforeAll(async () => {
  alice = await signUp("alice");
  bob = await signUp("bob");
});
afterEach(() => setAi(null));

const curry = {
  title: "Chickpea curry",
  ingredients: ["chickpeas", "coconut milk", "onion", "garam masala"],
  steps: ["Fry the onion.", "Add everything and simmer for 20 minutes."],
  prepMinutes: 5,
  cookMinutes: 20,
  tags: [],
};

async function suggest(user: TestUser, body: unknown) {
  const res = await user.request("/api/recipes/suggest-tags", { method: "POST", body });
  return { status: res.status, body: (await res.json()) as { tags: string[]; suggestedWith: string } };
}

describe("tag suggestions", () => {
  it("uses the rules when AI is off", async () => {
    const { status, body } = await suggest(alice, curry);
    expect(status).toBe(200);
    expect(body).toEqual({ tags: ["vegan", "vegetarian", "curry", "indian", "quick"], suggestedWith: "rules" });
    expect(((await (await alice.request("/api/me")).json()) as { ai: boolean }).ai).toBe(false);
  });

  it("puts the AI's ideas first, minus tags the recipe has, and shows it the family's tags", async () => {
    await alice.request("/api/recipes", {
      method: "POST",
      body: { title: "Dal", tags: ["Weeknight", "lentils"], ingredients: [], steps: ["Cook."] },
    });
    // Bob's recipes are private to him, so their tags aren't Alice's to see.
    await bob.request("/api/recipes", { method: "POST", body: { title: "Secret", tags: ["bobs-secret"] } });
    let sent = "";
    setAi(fakeAi(async (text) => {
      sent = text;
      return { tags: ["Weeknight", "chickpeas", "vegan", "Curry"] };
    }));
    const { body } = await suggest(alice, { ...curry, tags: ["curry"] });
    expect(body.suggestedWith).toBe("ai");
    expect(body.tags).toEqual(["weeknight", "chickpeas", "vegan", "vegetarian", "indian", "quick"]);
    expect(sent).toContain("- coconut milk");
    expect(sent).toContain("<family-tags>");
    expect(sent).toContain("weeknight");
    expect(sent).not.toContain("bobs-secret");
    expect(((await (await alice.request("/api/me")).json()) as { ai: boolean }).ai).toBe(true);
  });

  it("falls back to the rules when the AI fails", async () => {
    setAi(fakeAi(async () => {
      throw new AiUnavailable("down");
    }));
    const { body } = await suggest(alice, curry);
    expect(body.suggestedWith).toBe("rules");
    expect(body.tags).toContain("curry");
  });

  it("doesn't ask the AI about an empty recipe", async () => {
    let asked = false;
    setAi(fakeAi(async () => {
      asked = true;
      return { tags: ["x"] };
    }));
    const { body } = await suggest(alice, { title: "" });
    expect(body).toEqual({ tags: [], suggestedWith: "rules" });
    expect(asked).toBe(false);
  });

  it("checks the input and needs a session", async () => {
    expect((await suggest(alice, { title: 5 })).status).toBe(400);
    const { app } = await import("../src/app");
    const anon = await app.request("/api/recipes/suggest-tags", { method: "POST", body: "{}" });
    expect(anon.status).toBe(401);
  });
});
