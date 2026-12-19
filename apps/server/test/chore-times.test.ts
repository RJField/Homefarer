import { arrayContains, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { db } from "../src/db";
import { asUser } from "../src/db/request";
import { chore, choreAssignment } from "../src/db/schema";
import { household, signUp, type TestUser } from "./helpers";

type ChoreDay = {
  choreId: string;
  day: string;
  assigneeIds: string[];
  usualAssigneeId: string | null;
  reassigned: boolean;
  repeats: boolean;
  canSetStatus: boolean;
};

async function json<T>(res: Promise<Response>): Promise<T> {
  return (await (await res).json()) as T;
}

let robin: TestUser, sam: TestUser, alex: TestUser, eve: TestUser;
let home: string;
let bins: string, dishes: string, mow: string;

beforeAll(async () => {
  [robin, sam, alex, eve] = await Promise.all([signUp("Robin"), signUp("Sam"), signUp("Alex"), signUp("Eve")]);
  home = await household([[robin, "owner"], [sam, "adult"], [alex, "child"]]);
  await household([[eve, "owner"]]);
  // 2026-12-14 is a Monday. Bins every Tuesday, usually Sam; dishes every day, nobody yet; mowing once.
  const rows = await db
    .insert(chore)
    .values([
      { householdId: home, title: "Bins out", startDay: "2026-12-14", repeat: { every: 1, unit: "week", weekDays: [2] }, assigneeIds: [sam.id] },
      { householdId: home, title: "Dishes", startDay: "2026-12-14", repeat: { every: 1, unit: "day" } },
      { householdId: home, title: "Mow", startDay: "2026-12-14" },
    ])
    .returning();
  [bins, dishes, mow] = rows.map((r) => r.id) as [string, string, string];
});

const assign = (who: TestUser, id: string, day: string, assigneeId: string | null) =>
  who.request(`/api/chores/${id}/days/${day}/assignee`, { method: "PUT", body: { assigneeIds: assigneeId ? [assigneeId] : [] } });
const daysFor = async (who: TestUser, id: string, from: string, to: string) =>
  (await json<ChoreDay[]>(who.request(`/api/chores/days?from=${from}&to=${to}`))).filter((d) => d.choreId === id);

describe("who does each time a chore comes up", () => {
  it("lets an adult hand one time to someone else, leaving the rest with the usual person", async () => {
    const res = await assign(robin, bins, "2026-12-22", alex.id);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ day: "2026-12-22", assigneeIds: [alex.id], usualAssigneeIds: [sam.id], reassigned: true, repeats: true });

    const days = await daysFor(alex, bins, "2026-12-14", "2026-12-29");
    expect(days.map((d) => [d.day, d.assigneeIds, d.reassigned, d.canSetStatus])).toEqual([
      ["2026-12-15", [sam.id], false, false],
      ["2026-12-22", [alex.id], true, true],
      ["2026-12-29", [sam.id], false, false],
    ]);
  });

  it("lets whoever does that time mark it, and not the usual person unless they're an adult", async () => {
    expect((await alex.request(`/api/chores/${bins}/days/2026-12-22`, { method: "PUT", body: { status: "done" } })).status).toBe(200);
    expect((await alex.request(`/api/chores/${bins}/days/2026-12-15`, { method: "PUT", body: { status: "done" } })).status).toBe(403);
  });

  it("can leave one time with nobody, and put it back to the usual person", async () => {
    const nobody = await json<ChoreDay>(assign(sam, bins, "2026-12-29", null));
    expect(nobody).toMatchObject({ assigneeIds: [], usualAssigneeIds: [sam.id], reassigned: true });
    const back = await json<ChoreDay>(sam.request(`/api/chores/${bins}/days/2026-12-29/assignee`, { method: "DELETE" }));
    expect(back).toMatchObject({ assigneeIds: [sam.id], reassigned: false });
    // Picking the usual person again needs no override either.
    await assign(robin, bins, "2026-12-22", sam.id);
    expect(await db.select().from(choreAssignment).where(eq(choreAssignment.choreId, bins))).toEqual([]);
  });

  it("lets a child take a time nobody has, or let go of their own, but nothing else", async () => {
    expect((await assign(alex, dishes, "2026-12-16", alex.id)).status).toBe(200);
    // Someone already has it now.
    expect((await assign(sam, dishes, "2026-12-16", sam.id)).status).toBe(200);
    expect((await assign(alex, dishes, "2026-12-16", alex.id)).status).toBe(403);
    // Can't hand it to someone else, or take one from the usual person.
    expect((await assign(alex, dishes, "2026-12-17", sam.id)).status).toBe(403);
    expect((await assign(alex, bins, "2026-12-15", alex.id)).status).toBe(403);
    expect((await alex.request(`/api/chores/${bins}/days/2026-12-15/assignee`, { method: "DELETE" })).status).toBe(403);

    // Taking then letting go leaves it with nobody again.
    expect((await assign(alex, dishes, "2026-12-18", alex.id)).status).toBe(200);
    const gone = await json<ChoreDay>(assign(alex, dishes, "2026-12-18", null));
    expect(gone).toMatchObject({ assigneeIds: [], reassigned: false });
  });

  it("lets the usual person let go of one time", async () => {
    const r = await json<ChoreDay>(assign(sam, bins, "2027-01-05", null));
    expect(r).toMatchObject({ assigneeIds: [], usualAssigneeIds: [sam.id], reassigned: true });
  });

  it("only works for repeating chores, on days they fall on, with people from the household", async () => {
    expect((await assign(robin, mow, "2026-12-14", sam.id)).status).toBe(400);
    expect((await assign(robin, bins, "2026-12-16", sam.id)).status).toBe(404);
    expect((await assign(robin, bins, "2026-12-15", eve.id)).status).toBe(400);
    expect((await assign(eve, bins, "2026-12-15", eve.id)).status).toBe(404);
  });

  it("gives back the times someone had taken on when they leave", async () => {
    const leaver = await signUp("Leaver");
    const h = await household([[robin, "owner"], [leaver, "adult"]]);
    const [c] = await db
      .insert(chore)
      .values({ householdId: h, title: "Hoover", startDay: "2026-12-14", repeat: { every: 1, unit: "day" }, assigneeIds: [robin.id] })
      .returning();
    await assign(robin, c!.id, "2026-12-20", leaver.id);
    expect((await robin.request(`/api/household/${h}/members/${leaver.id}`, { method: "DELETE" })).status).toBe(204);
    expect(await db.select().from(choreAssignment).where(eq(choreAssignment.choreId, c!.id))).toEqual([]);
  });
});

describe("chore times row-level security", () => {
  it("keeps a child to taking empty times and letting go of their own", async () => {
    await expect(
      asUser(alex.id, (tx) => tx.insert(choreAssignment).values({ choreId: bins, day: "2027-01-12", assigneeIds: [alex.id], assignedBy: alex.id })),
    ).rejects.toThrow();
    await expect(
      asUser(alex.id, (tx) => tx.insert(choreAssignment).values({ choreId: dishes, day: "2027-01-12", assigneeIds: [sam.id], assignedBy: alex.id })),
    ).rejects.toThrow();
    await asUser(alex.id, (tx) => tx.insert(choreAssignment).values({ choreId: dishes, day: "2027-01-12", assigneeIds: [alex.id], assignedBy: alex.id }));
    // Sam's time stays Sam's.
    const moved = await asUser(alex.id, (tx) =>
      tx.update(choreAssignment).set({ assigneeIds: [alex.id] }).where(arrayContains(choreAssignment.assigneeIds, [sam.id])).returning(),
    );
    expect(moved).toEqual([]);
    expect(await asUser(eve.id, (tx) => tx.select().from(choreAssignment).where(eq(choreAssignment.choreId, dishes)))).toEqual([]);
  });
});
