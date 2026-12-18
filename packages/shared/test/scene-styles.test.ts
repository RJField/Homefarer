import { describe, expect, it } from "vitest";

import { homeSceneFor, ROOM_STYLES, roomStyleFor, sceneMomentFor } from "../src/scene-styles";

describe("roomStyleFor", () => {
  it("keeps a chosen style in every room", () => {
    for (const style of ROOM_STYLES) expect(roomStyleFor(style, "kitchen", "2026-12-18", "h")).toBe(style);
  });

  it("mixes styles day by day, the same all day, and differently in different rooms", () => {
    expect(roomStyleFor("daily", "kitchen", "2026-12-18", "h")).toBe(roomStyleFor("daily", "kitchen", "2026-12-18", "h"));
    const seen = new Set<string>();
    for (let d = 1; d <= 28; d++) for (const room of ["kitchen", "pantry", "utility", "living"]) seen.add(roomStyleFor("daily", room, `2026-02-${String(d).padStart(2, "0")}`, "h"));
    expect([...seen].sort()).toEqual([...ROOM_STYLES].sort());
  });
});

describe("sceneMomentFor", () => {
  it("follows the seasons", () => {
    expect(sceneMomentFor("2026-12-05")).toBe("garland");
    expect(sceneMomentFor("2026-12-24")).toBe("lights");
    expect(sceneMomentFor("2027-01-03")).toBe("lights");
    expect(sceneMomentFor("2027-01-20")).toBe("snow");
    expect(sceneMomentFor("2027-04-10")).toBe("blossom");
    expect(sceneMomentFor("2027-07-10")).toBeNull();
    expect(sceneMomentFor("2027-10-10")).toBe("leaves");
  });

  it("turns the seasons round in the south, but keeps the holidays", () => {
    expect(sceneMomentFor("2027-01-20", true)).toBeNull();
    expect(sceneMomentFor("2027-07-10", true)).toBe("snow");
    expect(sceneMomentFor("2027-10-10", true)).toBe("blossom");
    expect(sceneMomentFor("2026-12-24", true)).toBe("lights");
  });
});

describe("homeSceneFor", () => {
  it("is the living room in one style everywhere", () => {
    for (const style of ROOM_STYLES) expect(homeSceneFor(style, "2026-12-18", "h")).toBe("living");
  });

  it("visits the places when mixing it up, the same all day", () => {
    expect(homeSceneFor("daily", "2026-12-18", "h")).toBe(homeSceneFor("daily", "2026-12-18", "h"));
    const seen = new Set<string>();
    for (let d = 1; d <= 28; d++) seen.add(homeSceneFor("daily", `2026-02-${String(d).padStart(2, "0")}`, "h"));
    expect(seen.has("living")).toBe(true);
    expect(seen.size).toBeGreaterThan(4);
  });
});
