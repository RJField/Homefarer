import { beforeAll, describe, expect, it } from "vitest";

import { app } from "../src/app";
import { withPreview } from "../src/routes/share-page";
import { household, signUp, type TestUser } from "./helpers";

let alice: TestUser;
let home: string;

beforeAll(async () => {
  alice = await signUp("Hardening");
  home = await household([[alice, "owner"]]);
});

const newList = (headers: Record<string, string>, body = JSON.stringify({ name: "Groceries", householdId: null })) =>
  app.request("/api/lists", { method: "POST", headers: { Cookie: alice.cookie, ...headers }, body });

describe("changes from another website", () => {
  it("are refused when the browser names another origin", async () => {
    const res = await newList({ "Content-Type": "text/plain", Origin: "https://evil.example" });
    expect(res.status).toBe(403);
  });

  it("are refused when the browser says the request is cross-site", async () => {
    const res = await newList({ "Content-Type": "text/plain", "Sec-Fetch-Site": "cross-site" });
    expect(res.status).toBe(403);
  });

  it("are allowed from the app itself, and from the phone apps which send no origin", async () => {
    expect((await newList({ "Content-Type": "application/json", Origin: "http://localhost:3000" })).status).toBe(201);
    expect((await newList({ "Content-Type": "application/json" })).status).toBe(201);
    expect((await newList({ "Content-Type": "application/json", Origin: "homefarer://" })).status).toBe(201);
  });

  it("don't apply to reading", async () => {
    const res = await app.request("/api/lists", { headers: { Cookie: alice.cookie, Origin: "https://evil.example" } });
    expect(res.status).toBe(200);
  });
});

describe("request size", () => {
  it("refuses an oversized body, with or without a length", async () => {
    const big = JSON.stringify({ name: "x".repeat(3 * 1024 * 1024), householdId: null });
    expect((await newList({ "Content-Type": "application/json" }, big)).status).toBe(413);
    const stream = new Blob([big]).stream();
    const chunked = await app.request("/api/lists", {
      method: "POST",
      headers: { Cookie: alice.cookie, "Content-Type": "application/json" },
      body: stream,
      // @ts-expect-error Node's fetch needs this for a streamed body.
      duplex: "half",
    });
    expect(chunked.status).toBe(413);
  });
});

describe("household deletion through the sign-in service", () => {
  it("is closed", async () => {
    const res = await alice.request("/api/auth/organization/delete", { method: "POST", body: { organizationId: home } });
    expect(res.status).toBe(404);
  });
});

it("sends security headers", async () => {
  const res = await app.request("/api/health");
  expect(res.status).toBe(200);
  expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  expect(res.headers.get("x-frame-options")).toBe("DENY");
  expect(res.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
});

it("keeps a $ in a shared recipe's title as it is", () => {
  const html = withPreview("<html><head><title>x</title></head><body></body></html>", {
    title: "$' and $& dinners",
    description: "A recipe",
    url: "http://localhost:3000/s/abc",
  });
  expect(html).toContain("<title>$&#39; and $&amp; dinners</title>");
  expect(html.match(/<\/head>/g)).toHaveLength(1);
});
