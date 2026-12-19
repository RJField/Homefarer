import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { db } from "../src/db";
import { asUser } from "../src/db/request";
import { chore, choreAssignment } from "../src/db/schema";
import { household, signUp, type TestUser } from "./helpers";

type Chore = { id: string; assigneeIds: string[] };
type ChoreDay = {
  choreId: string;
  day: string;
  assigneeIds: string[];
  usualAssigneeIds: string[];
  reassigned: boolean;
  status: string;
  statusBy: string | null;
  canSetStatus: boolean;
};

async function json<T>(res: Promise<Response>): Promise<T> {
  return (await (await res).json()) as T;
}

let robin: TestUser, sam: TestUser, alex: TestUser, jo: TestUser, eve: TestUser;
let home: string;

beforeAll(async () => {
  [robin, sam, alex, jo, eve] = await Promise.all([signUp("Robin"), signUp("Sam"), signUp("Alex"), signUp("Jo"), signUp("Eve")]);
  home = await household([[robin, "owner"], [sam, "adult"], [alex, "child"], [jo, "child"]]);
  await household([[eve, "owner"]]);
});

const create = (who: TestUser, body: Record<string, unknown>) => who.request("/api/chores", { method: "POST", body });
const assign = (who: TestUser, id: string, day: string, assigneeIds: string[]) =>
  who.request(`/api/chores/${id}/days/${day}/assignee`, { method: "PUT", body: { assigneeIds } });
const dayOf = (who: TestUser, id: string, day: string) => json<ChoreDay>(who.request(`/api/chores/${id}/days/${day}`));

describe("chores shared by several people", () => {
  let tidy: Chore;

  it("lets an adult put several people on a chore, each once", async () => {
    // 2026-12-14 is a Monday.
    const res = await create(robin, {
      title: "Tidy the playroom",
      startDay: "2026-12-14",
      repeat: { every: 1, unit: "week", weekDays: [6] },
      assigneeIds: [alex.id, jo.id, alex.id],
    });
    expect(res.status).toBe(201);
    tidy = (await res.json()) as Chore;
    expect(tidy.assigneeIds).toEqual([alex.id, jo.id]);
    // Everyone on it must be at home.
    expect((await create(robin, { title: "Mow", startDay: "2026-12-14", assigneeIds: [sam.id, eve.id] })).status).toBe(400);
  });

  it("lets anyone on it tick it off, which counts for all of them", async () => {
    const before = await dayOf(jo, tidy.id, "2026-12-19");
    expect(before).toMatchObject({ assigneeIds: [alex.id, jo.id], canSetStatus: true });
    expect((await dayOf(sam, tidy.id, "2026-12-19")).canSetStatus).toBe(true);
    const done = await json<ChoreDay>(alex.request(`/api/chores/${tidy.id}/days/2026-12-19`, { method: "PUT", body: { status: "done" } }));
    expect(done).toMatchObject({ status: "done", statusBy: alex.id });
    expect(await dayOf(jo, tidy.id, "2026-12-19")).toMatchObject({ status: "done", statusBy: alex.id });
  });

  it("keeps someone who isn't on it from ticking it off", async () => {
    const bins = await json<Chore>(create(robin, { title: "Bins", startDay: "2026-12-14", assigneeIds: [sam.id, jo.id] }));
    expect((await alex.request(`/api/chores/${bins.id}/days/2026-12-14`, { method: "PUT", body: { status: "done" } })).status).toBe(403);
    expect((await jo.request(`/api/chores/${bins.id}/days/2026-12-14`, { method: "PUT", body: { status: "done" } })).status).toBe(200);
  });

  it("lets one person let go of a chore while the others keep it", async () => {
    const res = await alex.request(`/api/chores/${tidy.id}/let-go`, { method: "POST" });
    expect(res.status).toBe(200);
    expect(((await res.json()) as Chore).assigneeIds).toEqual([jo.id]);
    // Taking is for chores nobody has.
    expect((await alex.request(`/api/chores/${tidy.id}/take`, { method: "POST" })).status).toBe(409);
    await robin.request(`/api/chores/${tidy.id}`, { method: "PATCH", body: { assigneeIds: [alex.id, jo.id] } });
  });

  it("lets an adult pick several people for one time", async () => {
    const r = await json<ChoreDay>(assign(robin, tidy.id, "2026-12-26", [sam.id, alex.id, jo.id]));
    expect(r).toMatchObject({ assigneeIds: [sam.id, alex.id, jo.id], usualAssigneeIds: [alex.id, jo.id], reassigned: true });
    // The same people in another order is the usual people again: no row.
    const back = await json<ChoreDay>(assign(robin, tidy.id, "2026-12-26", [jo.id, alex.id]));
    expect(back).toMatchObject({ assigneeIds: [alex.id, jo.id], reassigned: false });
  });

  it("lets a child let go of their part of one time, but not join or change the others", async () => {
    const mine = await json<ChoreDay>(assign(jo, tidy.id, "2027-01-02", [alex.id]));
    expect(mine).toMatchObject({ assigneeIds: [alex.id], reassigned: true });
    expect((await assign(jo, tidy.id, "2027-01-09", [jo.id])).status).toBe(403);
    expect((await assign(jo, tidy.id, "2027-01-09", [jo.id, alex.id, sam.id])).status).toBe(403);
    const shared = await json<Chore>(create(robin, { title: "Dishes", startDay: "2026-12-14", repeat: { every: 1, unit: "day" }, assigneeIds: [sam.id] }));
    const join = await assign(alex, shared.id, "2026-12-15", [sam.id, alex.id]);
    expect(join.status).toBe(403);
    expect(await join.json()).toMatchObject({ error: "Someone already does this one" });
  });

  it("takes someone off shared chores when they leave, and leaves the others on", async () => {
    const [leaver, kim] = await Promise.all([signUp("Leaver"), signUp("Kim")]);
    const h = await household([[robin, "owner"], [leaver, "adult"], [kim, "adult"]]);
    const [c] = await db
      .insert(chore)
      .values({ householdId: h, title: "Hoover", startDay: "2026-12-14", repeat: { every: 1, unit: "day" }, assigneeIds: [robin.id, leaver.id] })
      .returning();
    await assign(robin, c!.id, "2026-12-20", [leaver.id]);
    await assign(robin, c!.id, "2026-12-22", [leaver.id]);
    await assign(robin, c!.id, "2026-12-22", [leaver.id, kim.id]);
    expect((await robin.request(`/api/household/${h}/members/${leaver.id}`, { method: "DELETE" })).status).toBe(204);
    const [after] = await db.select().from(chore).where(eq(chore.id, c!.id));
    expect(after!.assigneeIds).toEqual([robin.id]);
    const times = await db.select().from(choreAssignment).where(eq(choreAssignment.choreId, c!.id));
    expect(times.map((t) => [t.day, t.assigneeIds])).toEqual([["2026-12-22", [kim.id]]]);
  });
});

describe("shared chores row-level security", () => {
  it("lets a child take a chore nobody has only for themselves, and let go only of themselves", async () => {
    const [free] = await db.insert(chore).values({ householdId: home, title: "Feed the fish", startDay: "2026-12-14", assigneeIds: [] }).returning();
    await expect(asUser(alex.id, (tx) => tx.update(chore).set({ assigneeIds: [alex.id, jo.id] }).where(eq(chore.id, free!.id)))).rejects.toThrow();
    await asUser(alex.id, (tx) => tx.update(chore).set({ assigneeIds: [alex.id] }).where(eq(chore.id, free!.id)));

    const [both] = await db.insert(chore).values({ householdId: home, title: "Lay the table", startDay: "2026-12-14", assigneeIds: [sam.id, jo.id] }).returning();
    // Alex isn't on it, so can't change it at all.
    const changed = await asUser(alex.id, (tx) => tx.update(chore).set({ assigneeIds: [alex.id] }).where(eq(chore.id, both!.id)).returning());
    expect(changed).toEqual([]);
    // A child can't hand a time of someone else's chore to anyone.
    await expect(
      asUser(alex.id, (tx) => tx.insert(choreAssignment).values({ choreId: both!.id, day: "2026-12-14", assigneeIds: [alex.id], assignedBy: alex.id })),
    ).rejects.toThrow();
    // Jo can leave a time to Sam alone.
    await asUser(jo.id, (tx) => tx.insert(choreAssignment).values({ choreId: both!.id, day: "2026-12-14", assigneeIds: [sam.id], assignedBy: jo.id }));
  });
});
