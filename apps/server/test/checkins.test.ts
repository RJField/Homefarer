import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { AiUnavailable } from "../src/ai";
import { setAi } from "../src/ai/current";
import { extractWithRules } from "../src/checkin/extract";
import { fakeAi, household, signUp, type TestUser } from "./helpers";

let alice: TestUser, bob: TestUser, kid: TestUser, outsider: TestUser;

beforeAll(async () => {
  [alice, bob, kid, outsider] = await Promise.all([signUp("alice"), signUp("bob"), signUp("kid"), signUp("eve")]);
  await household([[alice, "owner"], [bob, "adult"], [kid, "child"]]);
});
afterEach(() => setAi(null));

interface View {
  id: string;
  list: { id: string; name: string } | null;
  members: { userId: string; answered: boolean }[];
  messages: { authorId: string | null; body: string; added: { text: string }[] }[];
}

async function json<T>(res: Promise<Response>): Promise<T> {
  return (await (await res).json()) as T;
}

const say = (u: TestUser, id: string, body: string) => json<View>(u.request(`/api/checkins/${id}/messages`, { method: "POST", body: { body } }));

describe("weekly check-in", () => {
  it("starts one chat per household and week, on a new shared list", async () => {
    expect(await json(alice.request("/api/checkins/current?week=2027-01-04&create=0"))).toBeNull();
    const a = await json<View>(alice.request("/api/checkins/current?week=2027-01-04"));
    const b = await json<View>(bob.request("/api/checkins/current?week=2027-01-04"));
    expect(b.id).toBe(a.id);
    expect(a.list?.name).toBe("Weekly groceries");
    expect(a.messages).toHaveLength(1);
    expect(a.messages[0]!.body).toMatch(/What do we need this week\?.*alice, bob and kid/);
    expect((await outsider.request("/api/checkins/current?week=2027-01-04")).status).toBe(404);
    expect((await outsider.request(`/api/checkins/${a.id}/messages`, { method: "POST", body: { body: "milk" } })).status).toBe(404);
    expect((await alice.request("/api/checkins/current?week=2027-01-05")).status).toBe(400);
  });

  it("puts what people mention on the list and tracks who has answered", async () => {
    const { id, list } = await json<View>(alice.request("/api/checkins/current?week=2027-01-04"));
    let v = await say(kid, id, "we're out of cereal, and I need 2 lemons please");
    expect(v.messages.at(-2)!.added.map((i) => i.text)).toEqual(["cereal", "lemons"]);
    expect(v.messages.at(-1)).toMatchObject({ authorId: null });
    expect(v.messages.at(-1)!.body).toBe("Added cereal and 2 lemons to Weekly groceries. Still waiting to hear from alice and bob.");

    v = await say(bob, id, "3 lemons");
    expect(v.messages.at(-1)!.body).toMatch(/Still waiting to hear from alice\.$/);
    v = await say(alice, id, "nothing this week");
    expect(v.messages.at(-1)!.body).toBe("Got it, nothing for you this week. That's everyone for this week.");
    expect(v.members.every((m) => m.answered)).toBe(true);

    const items = (await json<{ items: { text: string; quantity: number | null; source: string }[] }>(alice.request(`/api/lists/${list!.id}`))).items;
    expect(items.map((i) => `${i.text}:${i.quantity}:${i.source}`).sort()).toEqual(["cereal:null:chat", "lemons:5:chat"]);
  });

  it("says so when it finds nothing to add", async () => {
    const { id } = await json<View>(alice.request("/api/checkins/current?week=2027-01-11"));
    const v = await say(bob, id, "what time is dinner?");
    expect(v.messages.at(-1)!.body).toMatch(/couldn't find anything/);
  });

  it("uses the AI when it is on, sending only the message text", async () => {
    const seen: string[] = [];
    setAi(fakeAi(async (text) => (seen.push(text), { items: [{ name: "oat milk", quantity: 2, unit: "litre" }], nothingNeeded: false })));
    const { id } = await json<View>(alice.request("/api/checkins/current?week=2027-01-18"));
    const v = await say(bob, id, "the oaty stuff, two cartons");
    expect(v.messages.at(-1)!.body).toMatch(/^Added 2 l oat milk to Weekly groceries\./);
    expect(seen[0]).toContain("the oaty stuff");
    expect(seen[0]).not.toMatch(/bob|alice/);
  });

  it("keeps the AI's note on the choices with the item", async () => {
    setAi(fakeAi(async () => ({ items: [{ name: "cold cuts", quantity: null, unit: null, note: "ham or salami" }], nothingNeeded: false })));
    const { id } = await json<View>(alice.request("/api/checkins/current?week=2027-02-01"));
    const v = await say(bob, id, "Oh, and some cold cuts. Maybe ham or Salami?");
    expect(v.messages.at(-2)!.added.map((i) => i.text)).toEqual(["cold cuts (ham or salami)"]);
  });

  it("falls back to the rules when the AI fails", async () => {
    setAi(fakeAi(async () => Promise.reject(new AiUnavailable("down"))));
    const { id } = await json<View>(alice.request("/api/checkins/current?week=2027-01-25"));
    const v = await say(bob, id, "bananas");
    expect(v.messages.at(-1)!.body).toMatch(/^Added bananas/);
  });
});

describe("extractWithRules", () => {
  it.each([
    ["we're out of oat milk, and I need 2 lemons please", ["oat milk", "lemons"]],
    ["Can we get some cereal? Also bananas", ["cereal", "bananas"]],
    ["2 l milk\n500g flour\neggs", ["milk", "flour", "eggs"]],
    ["Could someone pick up AA batteries", ["AA batteries"]],
    ["ice cream & crisps thanks", ["ice cream", "crisps"]],
    ["when are we going shopping?", []],
    ["Can we get 2 IPAs please?", ["IPAs"]],
    ["Oh, and some cold cuts. Maybe ham or Salami?", ["cold cuts (ham or Salami)"]],
    ["Some yogurt, maybe strawberry. And bread!", ["yogurt (strawberry)", "bread"]],
    ["Maybe ham or salami?", ["ham or salami"]],
    ["Could you also grab tea? Who is cooking on Friday?", ["tea"]],
    ["We're low on coffee. Also dish soap if possible.", ["coffee", "dish soap"]],
  ])("%s", (message, names) => {
    expect(extractWithRules(message).items.map((i) => i.text)).toEqual(names);
  });

  it("knows when someone needs nothing", () => {
    expect(extractWithRules("Nope!").nothingNeeded).toBe(true);
  });
});
