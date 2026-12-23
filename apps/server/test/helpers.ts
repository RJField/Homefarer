import { randomUUID } from "node:crypto";
import type { Role } from "@homefarer/shared";
import type { Ai, AiImage } from "../src/ai/provider";
import { app } from "../src/app";
import { db } from "../src/db";
import { member, organization } from "../src/db/schema";

export interface TestUser {
  id: string;
  email: string;
  cookie: string;
  request: (path: string, init?: { method?: string; body?: unknown }) => Promise<Response>;
}

/** Signs up a fresh user and returns a request helper that carries their session. */
export async function signUp(name: string): Promise<TestUser> {
  const email = `${name}-${randomUUID()}@example.test`;
  const res = await app.request("/api/auth/sign-up/email", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
    body: JSON.stringify({ name, email, password: "correct horse battery" }),
  });
  if (!res.ok) throw new Error(`sign-up failed: ${res.status} ${await res.text()}`);
  const cookie = res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  const body = (await res.json()) as { user: { id: string } };

  return {
    id: body.user.id,
    email,
    cookie,
    request: async (path, init = {}) =>
      app.request(path, {
        method: init.method ?? "GET",
        headers: { Cookie: cookie, "Content-Type": "application/json", Origin: "http://localhost:3000" },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      }),
  };
}

/** Creates a household with the given members, straight in the database. */
export async function household(members: [TestUser, Role][]): Promise<string> {
  const id = randomUUID();
  await db.insert(organization).values({ id, name: "Test home", slug: `home-${id}`, createdAt: new Date() });
  await db.insert(member).values(
    members.map(([u, role]) => ({ id: randomUUID(), organizationId: id, userId: u.id, role, createdAt: new Date() })),
  );
  return id;
}

/** An AI that answers every request with `answer(text)`, checked against the request's schema. */
export function fakeAi(answer: (text: string, system: string, images?: AiImage[]) => Promise<unknown>): Ai {
  return { name: "fake", structured: async ({ text, system, schema, images }) => schema.parse(await answer(text, system, images)) };
}
