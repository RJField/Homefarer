import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { calendarIdle } from "../src/calendar/sync";
import { db } from "../src/db";
import { chore, mealPlanEntry } from "../src/db/schema";
import { household, signUp, type TestUser } from "./helpers";

type Slot = { choreId: string; assigneeIds: string[] } | null;
type Meal = { id: string; day: string; cook: Slot; cleanUp: Slot };
type ChoreDay = { choreId: string; day: string; title: string; time: string | null; mealId: string | null; mealRole: string | null; assigneeIds: string[] };

async function json<T>(res: Promise<Response>): Promise<T> {
  return (await (await res).json()) as T;
}

let robin: TestUser, sam: TestUser, alex: TestUser;
let home: string;
beforeAll(async () => {
  [robin, sam, alex] = await Promise.all([signUp("Robin"), signUp("Sam"), signUp("Alex")]);
  home = await household([[robin, "owner"], [sam, "adult"], [alex, "child"]]);
});

// Far enough ahead never to count as past.
const DAY = "2027-03-10";
const days = (who: TestUser) => json<ChoreDay[]>(who.request(`/api/chores/days?from=2027-03-08&to=2027-03-14`));
const plan = (who: TestUser) => json<Meal[]>(who.request(`/api/meal-plan?from=2027-03-08&to=2027-03-14`));
const mealChores = async (mealId: string) => (await days(robin)).filter((d) => d.mealId === mealId);

describe("cooking as a chore", () => {
  let tacos: Meal;

  it("gives every meal on the household plan a cook slot, held by whoever planned it", async () => {
    tacos = await json<Meal>(alex.request("/api/meal-plan", { method: "POST", body: { day: DAY, slot: "dinner", title: "Tacos" } }));
    await calendarIdle();
    const [cook] = await mealChores(tacos.id);
    expect(cook).toMatchObject({ title: "Cook dinner: Tacos", day: DAY, time: "17:30", mealRole: "cook", assigneeIds: [alex.id] });
    const [meal] = await plan(sam);
    expect(meal!.cook).toEqual({ choreId: cook!.choreId, assigneeIds: [alex.id] });
    expect(meal!.cleanUp).toBeNull();
  });

  it("leaves meals someone keeps to themselves alone", async () => {
    const snack = await json<Meal>(sam.request("/api/meal-plan", { method: "POST", body: { day: DAY, slot: "lunch", title: "Secret snack", shared: false } }));
    await calendarIdle();
    expect(await mealChores(snack.id)).toEqual([]);
  });

  it("lets anyone take an empty slot, once, and let go of their own", async () => {
    const id = tacos.cook?.choreId ?? (await plan(robin))[0]!.cook!.choreId;
    // Alex planned it, so hands it on first.
    expect((await alex.request(`/api/chores/${id}/let-go`, { method: "POST" })).status).toBe(200);
    expect((await plan(robin))[0]!.cook!.assigneeIds).toEqual([]);
    expect((await alex.request(`/api/chores/${id}/take`, { method: "POST" })).status).toBe(200);
    expect((await sam.request(`/api/chores/${id}/take`, { method: "POST" })).status).toBe(409);
    expect((await sam.request(`/api/chores/${id}/let-go`, { method: "POST" })).status).toBe(409);
    expect((await plan(robin))[0]!.cook!.assigneeIds).toEqual([alex.id]);
    expect((await alex.request(`/api/chores/${id}/let-go`, { method: "POST" })).status).toBe(200);
    // An adult can still pick someone.
    expect((await robin.request(`/api/chores/${id}`, { method: "PATCH", body: { assigneeIds: [sam.id] } })).status).toBe(200);
    expect((await plan(alex))[0]!.cook!.assigneeIds).toEqual([sam.id]);
  });

  it("keeps the slot in step with the meal: it moves with it and can't be changed or removed on its own", async () => {
    const id = (await plan(robin))[0]!.cook!.choreId;
    expect((await robin.request(`/api/chores/${id}`, { method: "PATCH", body: { title: "Something else" } })).status).toBe(400);
    expect((await robin.request(`/api/chores/${id}`, { method: "DELETE" })).status).toBe(400);

    await alex.request(`/api/meal-plan/${tacos.id}`, { method: "PATCH", body: { day: "2027-03-11", slot: "lunch" } });
    await calendarIdle();
    const [moved] = await mealChores(tacos.id);
    expect(moved).toMatchObject({ choreId: id, day: "2027-03-11", title: "Cook lunch: Tacos", time: "12:00", assigneeIds: [sam.id] });
  });

  it("adds clean-up slots, or drops cooking ones, when the household says so", async () => {
    for (const who of [alex, sam]) {
      expect((await who.request(`/api/household/${home}/settings`, { method: "PUT", body: { mealChores: { cook: true, cleanUp: true } } })).status).toBe(403);
    }
    const res = await robin.request(`/api/household/${home}/settings`, { method: "PUT", body: { mealChores: { cook: false, cleanUp: true } } });
    expect(await res.json()).toMatchObject({ mealChores: { cook: false, cleanUp: true } });
    await calendarIdle();
    expect((await mealChores(tacos.id)).map((d) => [d.mealRole, d.title, d.time])).toEqual([["clean_up", "Clean up after lunch: Tacos", "13:15"]]);
    const me = await json<{ households: { mealChores: unknown }[] }>(sam.request("/api/me"));
    expect(me.households[0]!.mealChores).toEqual({ cook: false, cleanUp: true });
    await robin.request(`/api/household/${home}/settings`, { method: "PUT", body: { mealChores: { cook: true, cleanUp: false } } });
    await calendarIdle();
  });

  it("goes when the meal comes off the plan", async () => {
    await sam.request(`/api/meal-plan/${tacos.id}`, { method: "DELETE" });
    await calendarIdle();
    expect(await db.select().from(chore).where(eq(chore.mealId, tacos.id))).toEqual([]);
  });

  it("fills in meals planned before, the first time anyone looks", async () => {
    const [old] = await db
      .insert(mealPlanEntry)
      .values({ day: "2027-03-12", slot: "breakfast", title: "Porridge", servings: 4, ownerId: robin.id, householdId: home, visibility: "household" })
      .returning();
    expect(await mealChores(old!.id)).toMatchObject([{ title: "Cook breakfast: Porridge", time: "07:30", assigneeIds: [robin.id] }]);
    // Asking again doesn't make a second one.
    expect(await mealChores(old!.id)).toHaveLength(1);
    // Nor does it show among the household's own chores.
    expect(await json<unknown[]>(robin.request("/api/chores"))).toEqual([]);
  });
});
