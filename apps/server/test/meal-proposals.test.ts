import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { asUser } from "../src/db/request";
import { household, signUp, type TestUser } from "./helpers";

let robin: TestUser, sam: TestUser, alex: TestUser, eve: TestUser;
let recipeId: string;

async function json<T>(res: Promise<Response>): Promise<T> {
  return (await (await res).json()) as T;
}

interface ProposalView {
  id: string;
  title: string;
  status: "open" | "accepted" | "cancelled";
  mine: boolean;
  myVote: string | null;
  votes: { name: string; choice: string }[];
  recipeId: string | null;
}

beforeAll(async () => {
  [robin, sam, alex, eve] = await Promise.all([signUp("Robin"), signUp("Sam"), signUp("Alex"), signUp("Eve")]);
  const home = await household([[robin, "owner"], [sam, "adult"], [alex, "child"]]);
  await household([[eve, "owner"]]);
  const r = await json<{ id: string }>(
    robin.request("/api/recipes", { method: "POST", body: { title: "Tomato pasta", householdId: home, visibility: "household", ingredients: [{ quantity: 400, unit: "g", name: "spaghetti" }] } }),
  );
  recipeId = r.id;
});

const suggest = (u: TestUser, body: object = {}) =>
  u.request("/api/meal-proposals", { method: "POST", body: { day: "2027-03-04", slot: "dinner", recipeId, servings: 4, ...body } });

describe("meal suggestions", () => {
  it("posts the suggestion in the household chat instead of adding it straight away", async () => {
    const res = await suggest(robin);
    expect(res.status).toBe(201);
    const { id, chatId } = (await res.json()) as { id: string; chatId: string };
    const thread = await json<{ kind: string; messages: { body: string; authorName: string; attachment: { type: string; proposal: ProposalView } | null }[] }>(
      sam.request(`/api/chats/${chatId}`),
    );
    expect(thread.kind).toBe("household");
    const msg = thread.messages.at(-1)!;
    expect(msg.body).toBe("How about Tomato pasta?");
    expect(msg.authorName).toBe("Robin");
    expect(msg.attachment).toMatchObject({ type: "meal_proposal", proposal: { id, title: "Tomato pasta", status: "open", mine: false, recipeId } });
    // Nothing on the plan yet.
    await expect(json(robin.request("/api/meal-plan?from=2027-03-04&to=2027-03-04"))).resolves.toEqual([]);
  });

  it("lets everyone vote, change their vote and take it back; votes are only advice", async () => {
    const { id } = await json<{ id: string }>(suggest(robin));
    await sam.request(`/api/meal-proposals/${id}/vote`, { method: "POST", body: { choice: "yes" } });
    await alex.request(`/api/meal-proposals/${id}/vote`, { method: "POST", body: { choice: "no" } });
    let v = await json<ProposalView>(alex.request(`/api/meal-proposals/${id}/vote`, { method: "POST", body: { choice: "meh" } }));
    expect(v.myVote).toBe("meh");
    expect(v.votes.map((x) => `${x.name}:${x.choice}`).sort()).toEqual(["Alex:meh", "Sam:yes"]);
    v = await json<ProposalView>(sam.request(`/api/meal-proposals/${id}/vote`, { method: "POST", body: { choice: null } }));
    expect(v.votes.map((x) => x.name)).toEqual(["Alex"]);
    expect((await sam.request(`/api/meal-proposals/${id}/vote`, { method: "POST", body: { choice: "maybe" } })).status).toBe(400);
  });

  it("only lets the person who suggested it decide; accepting puts it on the household plan", async () => {
    const { id } = await json<{ id: string }>(suggest(robin, { day: "2027-03-05" }));
    await alex.request(`/api/meal-proposals/${id}/vote`, { method: "POST", body: { choice: "no" } });
    expect((await sam.request(`/api/meal-proposals/${id}/accept`, { method: "POST" })).status).toBe(403);
    expect((await sam.request(`/api/meal-proposals/${id}/cancel`, { method: "POST" })).status).toBe(403);
    const v = await json<ProposalView>(robin.request(`/api/meal-proposals/${id}/accept`, { method: "POST" }));
    expect(v.status).toBe("accepted");
    const plan = await json<{ title: string; shared: boolean; day: string }[]>(sam.request("/api/meal-plan?from=2027-03-05&to=2027-03-05"));
    expect(plan).toMatchObject([{ title: "Tomato pasta", shared: true, day: "2027-03-05" }]);
    // Decided once: no second meal, no more votes.
    expect((await robin.request(`/api/meal-proposals/${id}/accept`, { method: "POST" })).status).toBe(409);
    expect((await sam.request(`/api/meal-proposals/${id}/vote`, { method: "POST", body: { choice: "yes" } })).status).toBe(409);
  });

  it("can be cancelled, and then nothing is added", async () => {
    const { id } = await json<{ id: string }>(suggest(alex, { day: "2027-03-06", recipeId: null, title: "Pizza night" }));
    const v = await json<ProposalView>(alex.request(`/api/meal-proposals/${id}/cancel`, { method: "POST" }));
    expect(v).toMatchObject({ status: "cancelled", mine: true, title: "Pizza night" });
    await expect(json(robin.request("/api/meal-plan?from=2027-03-06&to=2027-03-06"))).resolves.toEqual([]);
  });

  it("lists the open suggestions in the person's household, and no one else's", async () => {
    const { id: open } = await json<{ id: string }>(suggest(sam, { day: "2027-03-08", recipeId: null, title: "Fish tacos" }));
    const { id: decided } = await json<{ id: string }>(suggest(sam, { day: "2027-03-09", recipeId: null, title: "Green curry" }));
    await sam.request(`/api/meal-proposals/${decided}/cancel`, { method: "POST" });
    await robin.request(`/api/meal-proposals/${open}/vote`, { method: "POST", body: { choice: "yes" } });
    const mine = await json<ProposalView[]>(robin.request("/api/meal-proposals"));
    const ids = mine.map((p) => p.id);
    expect(ids).toContain(open);
    expect(ids).not.toContain(decided);
    expect(mine.every((p) => p.status === "open")).toBe(true);
    expect(mine.find((p) => p.id === open)).toMatchObject({ title: "Fish tacos", mine: false, myVote: "yes" });
    await expect(json(eve.request("/api/meal-proposals"))).resolves.toEqual([]);
  });

  it("stays inside the household", async () => {
    const { id } = await json<{ id: string }>(suggest(robin));
    expect((await eve.request(`/api/meal-proposals/${id}`)).status).toBe(404);
    expect((await eve.request(`/api/meal-proposals/${id}/vote`, { method: "POST", body: { choice: "yes" } })).status).toBe(404);
    // Row-level security hides it even without the route's checks.
    const seen = await asUser(eve.id, (tx) => tx.execute(sql`select id from meal_proposal where id = ${id}`));
    expect(seen.length).toBe(0);
    // And nobody can vote for someone else.
    const forged = await asUser(eve.id, (tx) => tx.execute(sql`insert into meal_vote (proposal_id, user_id, choice) values (${id}, ${sam.id}, 'no')`)).then(
      () => "allowed",
      () => "refused",
    );
    expect(forged).toBe("refused");
  });

  it("can't suggest a recipe the person can't open", async () => {
    const secret = await json<{ id: string }>(eve.request("/api/recipes", { method: "POST", body: { title: "Eve's secret" } }));
    expect((await suggest(robin, { recipeId: secret.id })).status).toBe(404);
  });

  it("needs a household", async () => {
    const loner = await signUp("Loner");
    expect((await suggest(loner, { recipeId: null, title: "Soup" })).status).toBe(400);
  });

  it("doesn't let people attach suggestions to chat messages themselves", async () => {
    const [chat] = await json<{ id: string }[]>(robin.request("/api/chats"));
    const res = await sam.request(`/api/chats/${chat!.id}/messages`, {
      method: "POST",
      body: { id: randomUUID(), body: "", attachment: { type: "meal_proposal", id: randomUUID() } },
    });
    expect(res.status).toBe(400);
  });
});
