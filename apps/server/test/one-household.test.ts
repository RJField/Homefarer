import { describe, expect, it } from "vitest";

import { ONE_HOUSEHOLD_MESSAGE } from "../src/auth";
import { household, signUp, type TestUser } from "./helpers";

const create = (u: TestUser, name: string) =>
  u.request("/api/auth/organization/create", { method: "POST", body: { name, slug: `${name.toLowerCase()}-${u.id}` } });

async function inviteAndAccept(owner: TestUser, householdId: string, guest: TestUser): Promise<Response> {
  const invited = await owner.request("/api/auth/organization/invite-member", {
    method: "POST",
    body: { email: guest.email, role: "adult", organizationId: householdId },
  });
  expect(invited.status).toBe(200);
  const { id } = (await invited.json()) as { id: string };
  return guest.request("/api/auth/organization/accept-invitation", { method: "POST", body: { invitationId: id } });
}

describe("one household per person", () => {
  it("lets someone in no household start one, but not a second", async () => {
    const robin = await signUp("One-starter");
    expect((await create(robin, "First")).status).toBe(200);
    const second = await create(robin, "Second");
    expect(second.status).toBe(403);
    expect(((await second.json()) as { message: string }).message).toBe(ONE_HOUSEHOLD_MESSAGE);
  });

  it("doesn't let someone already in a household accept an invite to another", async () => {
    const [owner, guest, other] = await Promise.all([signUp("One-owner"), signUp("One-guest"), signUp("One-other")]);
    const home = await household([[owner, "owner"]]);
    await household([[other, "owner"], [guest, "adult"]]);
    const res = await inviteAndAccept(owner, home, guest);
    expect(res.status).toBe(403);
    const me = (await (await guest.request("/api/me")).json()) as { households: unknown[] };
    expect(me.households).toHaveLength(1);
  });

  it("still lets someone in no household accept an invite", async () => {
    const [owner, guest] = await Promise.all([signUp("One-owner2"), signUp("One-guest2")]);
    const home = await household([[owner, "owner"]]);
    expect((await inviteAndAccept(owner, home, guest)).status).toBe(200);
  });
});
