import { describe, expect, it } from "vitest";
import { canEdit, canManage, canView, type Role, type Shareable, type Viewer } from "../src/sharing";

const viewer = (userId: string, memberships: Record<string, Role> = {}): Viewer => ({
  userId,
  memberships: new Map(Object.entries(memberships)),
});

const item = (over: Partial<Shareable> = {}): Shareable => ({
  ownerId: "alice",
  householdId: "home",
  visibility: "private",
  ...over,
});

describe("canView", () => {
  it("lets the owner see a private item", () => {
    expect(canView(viewer("alice", { home: "adult" }), item())).toBe(true);
  });

  it("hides a private item from other household members", () => {
    expect(canView(viewer("bob", { home: "owner" }), item())).toBe(false);
  });

  it("shows household items to members only", () => {
    const shared = item({ visibility: "household" });
    expect(canView(viewer("bob", { home: "child" }), shared)).toBe(true);
    expect(canView(viewer("eve", { other: "owner" }), shared)).toBe(false);
  });

  it("shows members-only items to the picked members", () => {
    const picked = item({ visibility: "members", sharedWith: ["bob"] });
    expect(canView(viewer("bob", { home: "adult" }), picked)).toBe(true);
    expect(canView(viewer("carol", { home: "adult" }), picked)).toBe(false);
  });

  it("does not let a picked user in after they leave the household", () => {
    const picked = item({ visibility: "members", sharedWith: ["bob"] });
    expect(canView(viewer("bob"), picked)).toBe(false);
  });

  it("keeps items with no household private to the owner", () => {
    const personal = item({ householdId: null, visibility: "household" });
    expect(canView(viewer("bob", { home: "adult" }), personal)).toBe(false);
  });
});

describe("canEdit and canManage", () => {
  const shared = item({ visibility: "household" });

  it("lets a child add to a shared list but not delete it", () => {
    const kid = viewer("kid", { home: "child" });
    expect(canEdit(kid, shared)).toBe(true);
    expect(canManage(kid, shared)).toBe(false);
  });

  it("lets other adults manage household items", () => {
    expect(canManage(viewer("bob", { home: "adult" }), shared)).toBe(true);
  });

  it("only lets the owner manage members-only items", () => {
    const picked = item({ visibility: "members", sharedWith: ["bob"] });
    expect(canManage(viewer("bob", { home: "owner" }), picked)).toBe(false);
    expect(canManage(viewer("alice", { home: "adult" }), picked)).toBe(true);
  });
});
