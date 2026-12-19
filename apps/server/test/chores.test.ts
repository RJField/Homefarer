import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { db } from "../src/db";
import { asUser } from "../src/db/request";
import { chore, choreComment, choreDay, householdPet } from "../src/db/schema";
import { household, signUp, type TestUser } from "./helpers";

type Chore = { id: string; title: string; nextDay: string | null; assigneeIds: string[]; petId: string | null; canManage: boolean };
type ChoreDay = {
  choreId: string;
  day: string;
  title: string;
  assigneeIds: string[];
  status: string;
  statusBy: string | null;
  comments: number;
  canSetStatus: boolean;
};
type ChoreDayDetail = ChoreDay & { comments: { id: string; authorId: string; body: string; mine: boolean }[] };

async function json<T>(res: Promise<Response>): Promise<T> {
  return (await (await res).json()) as T;
}

let robin: TestUser, sam: TestUser, alex: TestUser, eve: TestUser;
let home: string;
let biscuit: string;

beforeAll(async () => {
  [robin, sam, alex, eve] = await Promise.all([signUp("Robin"), signUp("Sam"), signUp("Alex"), signUp("Eve")]);
  home = await household([[robin, "owner"], [sam, "adult"], [alex, "child"]]);
  await household([[eve, "owner"]]);
  const [pet] = await db.insert(householdPet).values({ householdId: home, name: "Biscuit", addedBy: robin.id }).returning();
  biscuit = pet!.id;
});

const create = (who: TestUser, body: Record<string, unknown>) => who.request("/api/chores", { method: "POST", body });

describe("chores", () => {
  let bins: Chore, walk: Chore;

  it("lets the owner and adults set up chores, with who does them and for which pet", async () => {
    // 2026-12-14 is a Monday.
    const res = await create(sam, {
      title: "Bins out",
      startDay: "2026-12-14",
      time: "19:00",
      repeat: { every: 1, unit: "week", weekDays: [2] },
      assigneeIds: [alex.id],
    });
    expect(res.status).toBe(201);
    bins = (await res.json()) as Chore;
    expect(bins).toMatchObject({ title: "Bins out", assigneeIds: [alex.id], nextDay: "2026-12-15", canManage: true });

    walk = await json<Chore>(
      create(robin, { title: "Walk", startDay: "2026-12-14", repeat: { every: 1, unit: "day" }, assigneeIds: [sam.id], petId: biscuit }),
    );
    expect(walk.petId).toBe(biscuit);
  });

  it("keeps children from setting up or changing chores", async () => {
    expect((await create(alex, { title: "Eat all the cake", startDay: "2026-12-14" })).status).toBe(403);
    expect((await alex.request(`/api/chores/${bins.id}`, { method: "PATCH", body: { assigneeIds: [] } })).status).toBe(403);
    expect((await alex.request(`/api/chores/${bins.id}`, { method: "DELETE" })).status).toBe(403);
  });

  it("only assigns people and pets from the household", async () => {
    expect((await create(robin, { title: "Mow", startDay: "2026-12-14", assigneeIds: [eve.id] })).status).toBe(400);
    const [evePet] = await db.insert(householdPet).values({ householdId: (await eveHome()), name: "Rex", addedBy: eve.id }).returning();
    expect((await create(robin, { title: "Mow", startDay: "2026-12-14", petId: evePet!.id })).status).toBe(400);
  });

  it("shows everyone in the household every time a chore comes up, and nobody else", async () => {
    const days = await json<ChoreDay[]>(alex.request("/api/chores/days?from=2026-12-14&to=2026-12-20"));
    expect(days.filter((d) => d.choreId === bins.id).map((d) => d.day)).toEqual(["2026-12-15"]);
    expect(days.filter((d) => d.choreId === walk.id)).toHaveLength(7);
    expect(days.find((d) => d.choreId === bins.id)).toMatchObject({ status: "open", assigneeIds: [alex.id], canSetStatus: true });
    // Alex can't mark Sam's walks.
    expect(days.find((d) => d.choreId === walk.id)!.canSetStatus).toBe(false);

    expect(await json(eve.request("/api/chores"))).toEqual([]);
    expect((await eve.request(`/api/chores/${bins.id}/days/2026-12-15`)).status).toBe(404);
    expect((await eve.request(`/api/chores/${bins.id}/days/2026-12-15`, { method: "PUT", body: { status: "done" } })).status).toBe(404);
  });

  it("lets the person doing it mark how it went, and comment", async () => {
    const done = await json<ChoreDayDetail>(alex.request(`/api/chores/${bins.id}/days/2026-12-15`, { method: "PUT", body: { status: "done" } }));
    expect(done).toMatchObject({ status: "done", statusBy: alex.id });

    const commented = await json<ChoreDayDetail>(
      alex.request(`/api/chores/${bins.id}/days/2026-12-15/comments`, { method: "POST", body: { body: "Recycling was full, put it next to it" } }),
    );
    expect(commented.comments).toMatchObject([{ authorId: alex.id, body: "Recycling was full, put it next to it", mine: true }]);

    // Everyone sees it.
    const days = await json<ChoreDay[]>(robin.request("/api/chores/days?from=2026-12-15&to=2026-12-15"));
    expect(days.find((d) => d.choreId === bins.id)).toMatchObject({ status: "done", comments: 1 });

    // Only on days the chore falls on.
    expect((await alex.request(`/api/chores/${bins.id}/days/2026-12-16`, { method: "PUT", body: { status: "done" } })).status).toBe(404);
  });

  it("lets adults set anyone's status, but not children someone else's", async () => {
    expect((await alex.request(`/api/chores/${walk.id}/days/2026-12-16`, { method: "PUT", body: { status: "done" } })).status).toBe(403);
    const r = await json<ChoreDayDetail>(robin.request(`/api/chores/${walk.id}/days/2026-12-16`, { method: "PUT", body: { status: "skipped" } }));
    expect(r).toMatchObject({ status: "skipped", statusBy: robin.id });
    // Anyone can comment, though.
    const res = await alex.request(`/api/chores/${walk.id}/days/2026-12-16/comments`, { method: "POST", body: { body: "Biscuit was poorly" } });
    expect(res.status).toBe(201);
  });

  it("lets people remove only their own comments", async () => {
    const detail = await json<ChoreDayDetail>(robin.request(`/api/chores/${bins.id}/days/2026-12-15`));
    const id = detail.comments[0]!.id;
    expect((await robin.request(`/api/chores/${bins.id}/days/2026-12-15/comments/${id}`, { method: "DELETE" })).status).toBe(404);
    expect((await alex.request(`/api/chores/${bins.id}/days/2026-12-15/comments/${id}`, { method: "DELETE" })).status).toBe(204);
  });

  it("reassigns, and lists chores soonest first", async () => {
    const changed = await json<Chore>(sam.request(`/api/chores/${bins.id}?today=2026-12-16`, { method: "PATCH", body: { assigneeIds: [robin.id] } }));
    expect(changed).toMatchObject({ assigneeIds: [robin.id], nextDay: "2026-12-22" });
    const list = await json<Chore[]>(alex.request("/api/chores?today=2026-12-16"));
    expect(list.map((c) => c.title).slice(0, 2)).toEqual(["Walk", "Bins out"]);
    expect(list[0]!.canManage).toBe(false);
  });

  it("frees up someone's chores when they leave the household", async () => {
    const leaver = await signUp("Leaver");
    const h = await household([[robin, "owner"], [leaver, "adult"]]);
    const [c] = await db.insert(chore).values({ householdId: h, title: "Hoover", startDay: "2026-12-14", assigneeIds: [leaver.id] }).returning();
    expect((await robin.request(`/api/household/${h}/members/${leaver.id}`, { method: "DELETE" })).status).toBe(204);
    const [after] = await db.select().from(chore).where(eq(chore.id, c!.id));
    expect(after!.assigneeIds).toEqual([]);
  });
});

describe("chores row-level security", () => {
  it("keeps chores to the household, and setting them up to adults", async () => {
    expect(await asUser(eve.id, (tx) => tx.select().from(chore).where(eq(chore.householdId, home)))).toEqual([]);
    await expect(asUser(alex.id, (tx) => tx.insert(chore).values({ householdId: home, title: "Sneaky", startDay: "2026-12-14" }))).rejects.toThrow();
    const changed = await asUser(alex.id, (tx) => tx.update(chore).set({ title: "Mine now" }).where(eq(chore.householdId, home)).returning());
    expect(changed).toEqual([]);
  });

  it("lets only the person doing it, or an adult, set a status; comments stay in the household", async () => {
    const [walk] = await db.select().from(chore).where(and(eq(chore.householdId, home), eq(chore.title, "Walk")));
    await expect(
      asUser(alex.id, (tx) => tx.insert(choreDay).values({ choreId: walk!.id, day: "2026-12-18", status: "done", statusBy: alex.id })),
    ).rejects.toThrow();
    await expect(
      asUser(eve.id, (tx) => tx.insert(choreComment).values({ choreId: walk!.id, day: "2026-12-18", authorId: eve.id, body: "hi" })),
    ).rejects.toThrow();
    expect(await asUser(eve.id, (tx) => tx.select().from(choreComment).where(eq(choreComment.choreId, walk!.id)))).toEqual([]);
  });
});

async function eveHome(): Promise<string> {
  const me = await json<{ households: { id: string }[] }>(eve.request("/api/me"));
  return me.households[0]!.id;
}
