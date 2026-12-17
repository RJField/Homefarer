import { beforeAll, describe, expect, it } from "vitest";

import { household, signUp, type TestUser } from "./helpers";

interface Ev {
  id: string;
  title: string;
  day: string;
  endDay: string | null;
  startTime: string | null;
  endTime: string | null;
  visibility: string;
  sharedWith: string[];
  canEdit: boolean;
  canManage: boolean;
}

let parent: TestUser, other: TestUser, kid: TestUser, outsider: TestUser;
beforeAll(async () => {
  [parent, other, kid, outsider] = await Promise.all([signUp("parent"), signUp("other"), signUp("kid"), signUp("outsider")]);
  await household([[parent, "owner"], [other, "adult"], [kid, "child"]]);
  await household([[outsider, "owner"]]);
});

async function json<T>(res: Promise<Response>): Promise<T> {
  return (await (await res).json()) as T;
}
const create = (u: TestUser, body: Record<string, unknown>) => u.request("/api/events", { method: "POST", body });
const week = (u: TestUser, from = "2027-05-03", to = "2027-05-09") => json<Ev[]>(u.request(`/api/events?from=${from}&to=${to}`));

describe("family calendar", () => {
  it("shares a new event with the household and no one else", async () => {
    const res = await create(parent, { title: "Swimming", day: "2027-05-04", startTime: "17:00", endTime: "18:00" });
    expect(res.status).toBe(201);
    const ev = (await res.json()) as Ev;
    expect(ev).toMatchObject({ visibility: "household", canEdit: true, canManage: true });
    expect((await week(other)).map((e) => e.title)).toContain("Swimming");
    expect((await week(kid)).find((e) => e.id === ev.id)).toMatchObject({ canEdit: true, canManage: false });
    expect(await week(outsider)).toEqual([]);
    expect((await json<Ev>(other.request(`/api/events/${ev.id}`))).title).toBe("Swimming");
    expect((await outsider.request(`/api/events/${ev.id}`)).status).toBe(404);
    expect((await outsider.request(`/api/events/${ev.id}`, { method: "PATCH", body: { title: "Mine" } })).status).toBe(404);
  });

  it("shows multi-day events on every day they touch, all-day ones first", async () => {
    await create(parent, { title: "School trip", day: "2027-05-01", endDay: "2027-05-05" });
    await create(parent, { title: "Bins out", day: "2027-05-05", startTime: "07:00" });
    await create(parent, { title: "Holiday", day: "2027-05-05" });
    const may5 = await week(parent, "2027-05-05", "2027-05-05");
    expect(may5.map((e) => e.title)).toEqual(["School trip", "Holiday", "Bins out"]);
    expect((await week(parent, "2027-05-06", "2027-05-06")).map((e) => e.title)).not.toContain("School trip");
  });

  it("keeps picked-members and private events to those people", async () => {
    const surprise = await json<Ev>(create(parent, { title: "Surprise for kid", day: "2027-05-06", visibility: "members", sharedWith: [other.id] }));
    expect(surprise.sharedWith).toEqual([other.id]);
    const mine = await json<Ev>(create(kid, { title: "My diary", day: "2027-05-06", visibility: "private" }));
    expect((await week(other)).map((e) => e.id)).toContain(surprise.id);
    expect((await week(kid)).map((e) => e.id)).not.toContain(surprise.id);
    expect((await week(parent)).map((e) => e.id)).not.toContain(mine.id);
    expect((await kid.request(`/api/events/${surprise.id}`, { method: "DELETE" })).status).toBe(404);
  });

  it("only lets household members be picked", async () => {
    const res = await create(parent, { title: "Leak", day: "2027-05-06", visibility: "members", sharedWith: [outsider.id] });
    expect(res.status).toBe(400);
  });

  it("checks the times, also on the event as it will be after a change", async () => {
    expect((await create(parent, { title: "Bad", day: "2027-05-06", endDay: "2027-05-05" })).status).toBe(400);
    expect((await create(parent, { title: "Bad", day: "2027-05-06", startTime: "10:00", endTime: "09:00" })).status).toBe(400);
    expect((await create(parent, { title: "Bad", day: "2027-05-06", startTime: "25:00" })).status).toBe(400);
    expect((await create(parent, { title: "Bad", day: "2027-05-06", startTime: "10:00", endDay: "2027-05-07" })).status).toBe(400);
    const ev = await json<Ev>(create(parent, { title: "Call", day: "2027-05-07", startTime: "10:00" }));
    expect((await parent.request(`/api/events/${ev.id}`, { method: "PATCH", body: { endTime: "09:30" } })).status).toBe(400);
    const ok = await json<Ev>(parent.request(`/api/events/${ev.id}`, { method: "PATCH", body: { endTime: "10:30", day: "2027-05-08" } }));
    expect(ok).toMatchObject({ day: "2027-05-08", startTime: "10:00", endTime: "10:30" });
  });

  it("lets children change details but not who sees it or remove it", async () => {
    const ev = await json<Ev>(create(parent, { title: "Piano", day: "2027-05-07", startTime: "16:00" }));
    const renamed = await kid.request(`/api/events/${ev.id}`, { method: "PATCH", body: { title: "Piano lesson" } });
    expect(renamed.status).toBe(200);
    expect((await kid.request(`/api/events/${ev.id}`, { method: "PATCH", body: { visibility: "private" } })).status).toBe(403);
    expect((await kid.request(`/api/events/${ev.id}`, { method: "DELETE" })).status).toBe(403);
    expect((await other.request(`/api/events/${ev.id}`, { method: "DELETE" })).status).toBe(204);
    expect((await week(parent)).map((e) => e.id)).not.toContain(ev.id);
  });

  it("needs a household to share, and a sane range", async () => {
    const loner = await signUp("loner");
    expect((await create(loner, { title: "Solo", day: "2027-05-04" })).status).toBe(400);
    expect((await create(loner, { title: "Solo", day: "2027-05-04", visibility: "private" })).status).toBe(201);
    expect((await parent.request("/api/events?from=2027-05-09&to=2027-05-01")).status).toBe(400);
    expect((await parent.request("/api/events?from=2027-01-01&to=2027-12-31")).status).toBe(400);
  });
});
