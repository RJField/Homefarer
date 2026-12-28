import { beforeAll, describe, expect, it } from "vitest";

import { env } from "../src/env";
import { household, signUp, type TestUser } from "./helpers";

/**
 * Each signed-in request holds a database connection until it's done. Some
 * also read something as the server on the way, which takes a second one.
 * With more requests at once than there are connections, that must never
 * leave them all waiting for each other.
 */
let robin: TestUser;
const many = env.DB_POOL_MAX * 3;
const range = "?from=2027-02-01&to=2027-02-14";

beforeAll(async () => {
  robin = await signUp("Many-at-once");
  await household([[robin, "owner"]]);
});

describe("more requests at once than database connections", () => {
  it.each([`/api/meal-plan${range}`, `/api/chores/days${range}`, "/api/me/invitations"])("all get an answer from %s", async (path) => {
    const answers = await Promise.all(Array.from({ length: many }, () => robin.request(path)));
    expect(answers.map((r) => r.status)).toEqual(Array.from({ length: many }, () => 200));
  }, 15_000);
});
