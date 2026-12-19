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
  ai: boolean;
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
    expect(a.list?.name).toBe("Weekly groceries · 4–10 Jan");
    expect(a.messages).toHaveLength(1);
    expect(a.messages[0]!.body).toMatch(/What do we need this week\?.*alice, bob and kid/);
    expect((await outsider.request("/api/checkins/current?week=2027-01-04")).status).toBe(404);
    expect((await outsider.request(`/api/checkins/${a.id}/messages`, { method: "POST", body: { body: "milk" } })).status).toBe(404);
    // Any day reads as the cycle it's in: a Tuesday is that week's check-in.
    expect((await json<View>(alice.request("/api/checkins/current?week=2027-01-05"))).id).toBe(a.id);
    expect((await alice.request("/api/checkins/current?week=soon")).status).toBe(400);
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
    expect(v.messages.at(-1)!.body).toMatch(/couldn't tell what to add/);
  });

  it("uses the AI when it is on, sending only this person's side of the chat", async () => {
    const seen: string[] = [];
    setAi(fakeAi(async (text) => (seen.push(text), { say: "", add: [{ name: "oat milk", quantity: 2, unit: "litre", note: null }], change: [], remove: [], nothingNeeded: false })));
    const { id } = await json<View>(alice.request("/api/checkins/current?week=2027-01-18"));
    await say(kid, id, "my secret: crisps");
    const v = await say(bob, id, "the oaty stuff, two cartons");
    expect(v.ai).toBe(true);
    expect(v.messages.at(-1)!.body).toMatch(/^Added 2 l oat milk to Weekly groceries\./);
    expect(seen[1]).toContain("the oaty stuff");
    expect(seen[1]).not.toMatch(/bob|alice|my secret/);
  });

  it("holds a conversation: asks, then changes what it added, answers chat, and takes things off", async () => {
    const seen: string[] = [];
    const answers = [
      { say: "Ham, salami or both? And roughly how much?", add: [{ name: "cold cuts", quantity: null, unit: null, note: "ham or salami" }], change: [], remove: [], nothingNeeded: false },
      { say: "", add: [], change: [{ ref: "1", name: "salami", quantity: 200, unit: "g", note: null }], remove: [], nothingNeeded: false },
      { say: "Of course! I'll ask when an amount matters.", add: [], change: [], remove: [], nothingNeeded: false },
      { say: "", add: [], change: [], remove: ["1", "9"], nothingNeeded: false },
    ];
    setAi(fakeAi(async (text) => (seen.push(text), answers[seen.length - 1])));
    const { id, list } = await json<View>(alice.request("/api/checkins/current?week=2027-02-01"));
    const items = async () => (await json<{ items: { text: string; quantity: number | null; unit: string | null }[] }>(alice.request(`/api/lists/${list!.id}`))).items;

    let v = await say(bob, id, "I'd like some cold cuts. Ham or Salami maybe?");
    expect(v.messages.at(-1)!.body).toBe(
      "Added cold cuts (ham or salami) to Weekly groceries. Ham, salami or both? And roughly how much? Still waiting to hear from alice and kid.",
    );
    expect((await items()).map((i) => i.text)).toContain("cold cuts (ham or salami)");

    v = await say(bob, id, "salami, about 200g");
    expect(seen[1]).toContain("ref 1: cold cuts (ham or salami)");
    expect(seen[1]).toContain("You: Added cold cuts");
    expect(v.messages.at(-1)!.body).toBe("Changed cold cuts (ham or salami) to 200 g salami.");
    expect((await items()).map((i) => `${i.text}:${i.quantity}:${i.unit}`)).toContain("salami:200:g");
    expect((await items()).map((i) => i.text)).not.toContain("cold cuts (ham or salami)");

    v = await say(bob, id, "Don't you care how much?");
    expect(v.messages.at(-2)!.added).toEqual([]);
    expect(v.messages.at(-1)!.body).toBe("Of course! I'll ask when an amount matters.");

    v = await say(bob, id, "actually skip the salami");
    expect(seen[3]).toContain("ref 1: 200 g salami");
    expect(v.messages.at(-1)!.body).toBe("Took 200 g salami off the list.");
    expect((await items()).map((i) => i.text)).not.toContain("salami");
  });

  it("only takes off this person's part of a line others asked for too", async () => {
    const { id, list } = await json<View>(alice.request("/api/checkins/current?week=2027-02-08"));
    setAi(fakeAi(async () => ({ say: "", add: [{ name: "lemons", quantity: 2, unit: null, note: null }], change: [], remove: [], nothingNeeded: false })));
    await say(alice, id, "2 lemons");
    await say(bob, id, "2 lemons");
    const lemons = async () =>
      (await json<{ items: { text: string; quantity: number | null }[] }>(alice.request(`/api/lists/${list!.id}`))).items
        .filter((i) => i.text === "lemons").map((i) => i.quantity);
    const [before] = await lemons();
    setAi(fakeAi(async () => ({ say: "", add: [], change: [], remove: ["1"], nothingNeeded: false })));
    await say(bob, id, "no lemons for me after all");
    expect(await lemons()).toEqual([before! - 2]);
  });

  it("falls back to the rules when the AI fails", async () => {
    setAi(fakeAi(async () => Promise.reject(new AiUnavailable("down"))));
    const { id } = await json<View>(alice.request("/api/checkins/current?week=2027-01-25"));
    const v = await say(bob, id, "bananas");
    expect(v.messages.at(-1)!.body).toMatch(/^Added bananas/);
  });

  it("without AI, never adds questions or sentences, and says what it can do", async () => {
    const { id, ai } = await json<View>(alice.request("/api/checkins/current?week=2027-03-01"));
    expect(ai).toBe(false);
    let v = await say(bob, id, "I'd like some cold cuts. Ham or Salami maybe?");
    expect(v.messages.at(-2)!.added.map((i) => i.text)).toEqual(["cold cuts (Ham or Salami)"]);
    v = await say(bob, id, "Don't you care how much?");
    expect(v.messages.at(-2)!.added).toEqual([]);
    expect(v.messages.at(-1)!.body).toMatch(/Without AI I only pick up plain lists/);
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
    ["I'd like some cold cuts. Ham or Salami maybe?", ["cold cuts (Ham or Salami)"]],
    ["Don't you care how much?", []],
    ["Thanks, that's it for now", []],
    ["I think we have enough bread", []],
    ["Is there any milk left", []],
    ["any chance you could make lasagne this week", []],
    ["oat milk, 2 lemons", ["oat milk", "lemons"]],
    ["We're low on coffee. Also dish soap if possible.", ["coffee", "dish soap"]],
  ])("%s", (message, names) => {
    expect(extractWithRules(message).items.map((i) => i.text)).toEqual(names);
  });

  it("knows when someone needs nothing", () => {
    expect(extractWithRules("Nope!").nothingNeeded).toBe(true);
  });
});
