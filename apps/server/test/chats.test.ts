import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { household, signUp, type TestUser } from "./helpers";

let alice: TestUser, bob: TestUser, kid: TestUser, outsider: TestUser;

beforeAll(async () => {
  [alice, bob, kid, outsider] = await Promise.all([signUp("alice"), signUp("bob"), signUp("kid"), signUp("eve")]);
  await household([[alice, "owner"], [bob, "adult"], [kid, "child"]]);
  await household([[outsider, "owner"]]);
});

interface Summary { id: string; kind: string; title: string; unread: number; members: { userId: string }[]; lastMessage: { body: string } | null }
interface Thread extends Summary { messages: { id: string; body: string; authorName: string; attachment: { title: string | null; visible: boolean } | null }[] }

async function json<T>(res: Promise<Response>): Promise<T> {
  return (await (await res).json()) as T;
}
const send = (u: TestUser, chatId: string, body: string, extra: object = {}) =>
  u.request(`/api/chats/${chatId}/messages`, { method: "POST", body: { id: randomUUID(), body, ...extra } });

describe("chats", () => {
  it("gives every household one chat with everyone in it", async () => {
    const [a] = await json<Summary[]>(alice.request("/api/chats"));
    const [b] = await json<Summary[]>(bob.request("/api/chats"));
    expect(a!.id).toBe(b!.id);
    expect(a).toMatchObject({ kind: "household", title: "Test home" });
    expect(a!.members).toHaveLength(3);
    const theirs = await json<Summary[]>(outsider.request("/api/chats"));
    expect(theirs.map((c) => c.id)).not.toContain(a!.id);
    expect((await outsider.request(`/api/chats/${a!.id}`)).status).toBe(404);
    expect((await send(outsider, a!.id, "hi")).status).toBe(404);
  });

  it("delivers messages, counts unread, and stores a resent message once", async () => {
    const [h] = await json<Summary[]>(alice.request("/api/chats"));
    const id = randomUUID();
    expect((await alice.request(`/api/chats/${h!.id}/messages`, { method: "POST", body: { id, body: "Dinner at 7?" } })).status).toBe(201);
    expect((await alice.request(`/api/chats/${h!.id}/messages`, { method: "POST", body: { id, body: "Dinner at 7?" } })).status).toBe(200);
    await send(kid, h!.id, "yes!");

    const forBob = await json<Summary[]>(bob.request("/api/chats"));
    expect(forBob[0]).toMatchObject({ unread: 2, lastMessage: { body: "yes!" } });
    const forAlice = await json<Summary[]>(alice.request("/api/chats"));
    expect(forAlice[0]!.unread).toBe(1);

    const thread = await json<Thread>(bob.request(`/api/chats/${h!.id}`));
    expect(thread.messages.map((m) => `${m.authorName}: ${m.body}`)).toEqual(["alice: Dinner at 7?", "kid: yes!"]);
    await bob.request(`/api/chats/${h!.id}/read`, { method: "POST" });
    expect((await json<Summary[]>(bob.request("/api/chats")))[0]!.unread).toBe(0);
  });

  it("keeps direct chats between the two people, one per pair", async () => {
    const dm = await json<Summary>(alice.request("/api/chats", { method: "POST", body: { memberIds: [bob.id] } }));
    expect(dm).toMatchObject({ kind: "direct", title: "bob" });
    const again = await json<Summary>(bob.request("/api/chats", { method: "POST", body: { memberIds: [alice.id] } }));
    expect(again.id).toBe(dm.id);
    await send(alice, dm.id, "Birthday present for kid?");
    expect((await kid.request(`/api/chats/${dm.id}`)).status).toBe(404);
    expect((await json<Summary[]>(kid.request("/api/chats"))).map((c) => c.id)).not.toContain(dm.id);
    expect((await alice.request("/api/chats", { method: "POST", body: { memberIds: [outsider.id] } })).status).toBe(400);
  });

  it("makes named group chats", async () => {
    const g = await json<Summary>(kid.request("/api/chats", { method: "POST", body: { memberIds: [bob.id], title: "Lego club" } }));
    expect(g).toMatchObject({ kind: "group", title: "Lego club" });
  });

  it("shows a shared recipe only to people who can open it", async () => {
    const [h] = await json<Summary[]>(alice.request("/api/chats"));
    const r = await json<{ id: string }>(alice.request("/api/recipes", { method: "POST", body: { title: "Secret sauce" } }));
    expect((await send(bob, h!.id, "", { attachment: { type: "recipe", id: r.id } })).status).toBe(404);
    expect((await send(alice, h!.id, "Try this", { attachment: { type: "recipe", id: r.id } })).status).toBe(201);
    const forAlice = await json<Thread>(alice.request(`/api/chats/${h!.id}`));
    expect(forAlice.messages.at(-1)!.attachment).toMatchObject({ title: "Secret sauce", visible: true });
    const forBob = await json<Thread>(bob.request(`/api/chats/${h!.id}`));
    expect(forBob.messages.at(-1)!.attachment).toMatchObject({ title: null, visible: false });
  });
});
