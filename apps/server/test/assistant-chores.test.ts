import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { AiUnavailable } from "../src/ai";
import { setAi } from "../src/ai/current";
import { NO_CHORES, type ChoresAnswer } from "../src/chores/assistant";
import { db } from "../src/db";
import { user } from "../src/db/schema";
import { fakeAi, household, signUp, type TestUser } from "./helpers";

/**
 * The Home assistant and chores, with a stand-in AI: what it's shown, and how
 * what it decides is checked against the Chores tab's rules.
 */

let robin: TestUser, sam: TestUser, kid: TestUser;
let listId: string;
const today = "2026-12-19"; // A Saturday.

beforeAll(async () => {
  [robin, sam, kid] = await Promise.all([signUp("robin"), signUp("sam"), signUp("alex")]);
  // Full names, as people write them; first names are enough to find someone.
  await db.update(user).set({ name: "Robin Field" }).where(eq(user.id, robin.id));
  await db.update(user).set({ name: "Sam Field" }).where(eq(user.id, sam.id));
  const householdId = await household([[robin, "owner"], [sam, "adult"], [kid, "child"]]);
  const res = await robin.request("/api/lists", { method: "POST", body: { name: "Groceries", kind: "household", householdId, visibility: "household" } });
  listId = ((await res.json()) as { id: string }).id;
});
afterEach(() => setAi(null));

const quiet = { say: "", add: [], change: [], remove: [], nothingNeeded: false, recipes: [] };
const weekly = (...weekDays: number[]) => ({ every: 1, unit: "week" as const, weekDays });

/** A stand-in AI that answers with these chore changes, and keeps what it was sent. */
function choreAi(chores: Partial<ChoresAnswer>, say = "") {
  const seen: { text: string; system: string }[] = [];
  setAi(fakeAi(async (text, system) => (seen.push({ text, system }), { ...quiet, say, chores: { ...NO_CHORES, ...chores } })));
  return seen;
}

const ask = async (u: TestUser, message: string, day = today) => {
  const res = await u.request(`/api/lists/${listId}/assistant`, { method: "POST", body: { message, today: day } });
  return { status: res.status, body: (await res.json()) as { reply: string; changed: boolean; choresChanged: boolean } };
};

interface ChoreRow { id: string; title: string; startDay: string; time: string | null; repeat: unknown; assigneeIds: string[] }
const chores = async () => (await (await robin.request(`/api/chores?today=${today}`)).json()) as ChoreRow[];
const choreNamed = async (title: string) => (await chores()).find((c) => c.title === title);
const statusOn = async (id: string, day: string) =>
  ((await (await robin.request(`/api/chores/${id}/days/${day}`)).json()) as { status: string }).status;

describe("Home assistant and chores", () => {
  it("sets up a weekly chore from Monday for the person asking", async () => {
    const seen = choreAi({
      create: [{ title: "Water the Christmas tree", notes: null, startDay: "2026-12-21", time: null, repeat: weekly(1), assignees: ["me"] }],
    });
    const r = await ask(robin, "Add watering Christmas tree as a weekly chore, starting Monday. Assign it to me");
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      reply: "Set up “Water the Christmas tree” every week on Mon, starting Mon 21 Dec, for you.",
      changed: false,
      choresChanged: true,
    });
    const tree = await choreNamed("Water the Christmas tree");
    expect(tree).toMatchObject({ startDay: "2026-12-21", time: null, repeat: { every: 1, unit: "week", weekDays: [1] }, assigneeIds: [robin.id] });
    // Told the day, and the rules for chores; never anyone's name.
    expect(seen[0]!.text).toContain('<chores today="Sat 2026-12-19" this_person_can_set_up_chores="yes">');
    expect(seen[0]!.system).toContain("Chores:");
    expect(seen[0]!.text).not.toMatch(/robin|sam|alex/i);
    // Nothing went on the shopping list.
    const list = (await (await robin.request(`/api/lists/${listId}`)).json()) as { items: unknown[] };
    expect(list.items).toHaveLength(0);
  });

  it("shares a chore between people named in the message, and won't guess at a name it can't find", async () => {
    choreAi({
      create: [
        { title: "Tidy the playroom", notes: null, startDay: today, time: "10:00", repeat: { every: 2, unit: "day", weekDays: [] }, assignees: ["me", "sam"] },
        { title: "Wash the car", notes: null, startDay: today, time: null, repeat: { every: 1, unit: "once", weekDays: [] }, assignees: ["Zed"] },
      ],
    });
    const r = await ask(robin, "Tidy the playroom every other day at 10 for me and Sam, and Zed washes the car");
    expect(r.body.reply).toBe(
      "Set up “Tidy the playroom” every 2 days, starting Sat 19 Dec at 10:00, for you and Sam Field. I didn't set up “Wash the car”: I couldn't find “Zed” in your household.",
    );
    expect((await choreNamed("Tidy the playroom"))!.assigneeIds).toEqual([robin.id, sam.id]);
    expect(await choreNamed("Wash the car")).toBeUndefined();
  });

  it("shows the chores it can change, and changes, ticks off and removes them", async () => {
    const tree = (await choreNamed("Water the Christmas tree"))!;
    const seen = choreAi({ change: [{ ref: "c2", title: null, notes: null, startDay: null, time: null, repeat: weekly(1, 3), assignees: ["me", "Sam"] }] });
    let r = await ask(robin, "Water the tree on Wednesdays too, and Sam helps");
    // By title: Tidy the playroom is c1, the tree c2.
    expect(seen[0]!.text).toMatch(/ref c1: Tidy the playroom · every 2 days · first day 2026-12-19 · at 10:00 · done by you and one other · next Sat 2026-12-19: to do/);
    expect(seen[0]!.text).toMatch(/ref c2: Water the Christmas tree · every week on Mon · first day 2026-12-21 · done by you · next Mon 2026-12-21: to do/);
    expect(r.body.reply).toBe("Changed “Water the Christmas tree”: it's now every week on Mon, Wed from Mon 21 Dec, now for you and Sam Field.");
    expect(await choreNamed("Water the Christmas tree")).toMatchObject({ repeat: weekly(1, 3), assigneeIds: [robin.id, sam.id] });

    // Sam waters it on Wednesday and says so the day after: it finds that time.
    choreAi({ status: [{ ref: "c2", day: null, status: "done" }] });
    r = await ask(sam, "I watered the tree", "2026-12-24");
    expect(r.body.reply).toBe("Marked “Water the Christmas tree” on Wed 23 Dec as done.");
    expect(await statusOn(tree.id, "2026-12-23")).toBe("done");

    choreAi({ remove: ["c2"] });
    r = await ask(robin, "Christmas is over, stop the tree chore");
    expect(r.body).toMatchObject({ reply: "Removed the chore “Water the Christmas tree”.", choresChanged: true });
    expect(await choreNamed("Water the Christmas tree")).toBeUndefined();
  });

  it("follows the Chores tab's rules for children", async () => {
    // Robin sets up one for Robin, and one nobody has yet.
    choreAi({
      create: [
        { title: "Bins out", notes: null, startDay: today, time: null, repeat: weekly(6), assignees: ["me"] },
        { title: "Feed the fish", notes: null, startDay: today, time: null, repeat: { every: 1, unit: "day", weekDays: [] }, assignees: [] },
      ],
    });
    await ask(robin, "bins out on Saturdays for me, and feeding the fish daily");
    const bins = (await choreNamed("Bins out"))!;
    const fish = (await choreNamed("Feed the fish"))!;

    const seen = choreAi({
      create: [{ title: "Video games", notes: null, startDay: today, time: null, repeat: { every: 1, unit: "once", weekDays: [] }, assignees: ["me"] }],
      change: [{ ref: "c1", title: "No bins", notes: null, startDay: null, time: null, repeat: null, assignees: null }],
      remove: ["c3"],
      status: [{ ref: "c1", day: null, status: "done" }],
    });
    let r = await ask(kid, "lots of things");
    expect(seen[0]!.text).toContain('this_person_can_set_up_chores="no"');
    expect(r.body).toMatchObject({ choresChanged: false });
    expect(r.body.reply).toBe(
      "I couldn't set up “Video games”: only an adult can set up chores. I couldn't remove “Tidy the playroom”: only an adult can remove chores. I couldn't change “Bins out”: only an adult can set up or change chores. I couldn't mark “Bins out”: only someone doing it, or an adult, can.",
    );
    expect(await choreNamed("Video games")).toBeUndefined();
    expect(await choreNamed("Tidy the playroom")).toBeDefined();
    expect(await statusOn(bins.id, today)).toBe("open");

    // But a child can take a chore nobody has, and tick it off.
    choreAi({
      change: [{ ref: "c2", title: null, notes: null, startDay: null, time: null, repeat: null, assignees: ["me"] }],
      status: [{ ref: "c2", day: null, status: "done" }],
    });
    r = await ask(kid, "I'll feed the fish, done for today");
    expect(r.body.reply).toBe("Changed “Feed the fish”: now for you. Marked “Feed the fish” today as done.");
    expect((await choreNamed("Feed the fish"))!.assigneeIds).toEqual([kid.id]);
    expect(await statusOn(fish.id, today)).toBe("done");

    // And not hand it to someone else.
    choreAi({ change: [{ ref: "c2", title: null, notes: null, startDay: null, time: null, repeat: null, assignees: ["Sam"] }] });
    r = await ask(kid, "Sam feeds the fish now");
    expect(r.body.reply).toBe("I couldn't change “Feed the fish”: only an adult can set up or change chores.");
    expect((await choreNamed("Feed the fish"))!.assigneeIds).toEqual([kid.id]);
  });

  it("doesn't put a chore on the shopping list when the AI is down", async () => {
    setAi(fakeAi(async () => Promise.reject(new AiUnavailable("The AI server answered 503"))));
    const r = await ask(robin, "Add hoovering as a weekly chore");
    expect(r.body.reply).toBe("The AI didn't answer (The AI server answered 503), so I couldn't do anything with chores. Try again, or use the Chores tab.");
    const list = (await (await robin.request(`/api/lists/${listId}`)).json()) as { items: unknown[] };
    expect(list.items).toHaveLength(0);
  });
});
