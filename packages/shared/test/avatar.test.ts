import { describe, expect, it } from "vitest";

import {
  AVATAR_KINDS,
  AVATAR_MOODS,
  AVATAR_POSES,
  PERSON_KINDS,
  avatarColorSlots,
  avatarSchema,
  avatarShapes,
  avatarSvg,
  TOP_PATTERNS,
  TOP_STYLES,
  EXTRAS,
  FACIAL_HAIR,
  GLASSES,
  HAIR_GROUPS,
  HAIR_STYLES,
  HATS,
  PICKABLE_TOP_PATTERNS,
  defaultAvatar,
  type AvatarNode,
} from "../src/avatar";

function flatten(nodes: AvatarNode[]): AvatarNode[] {
  return nodes.flatMap((n) => (n.tag === "g" ? flatten(n.children) : [n]));
}

describe("avatar schema", () => {
  it("accepts a full avatar and fills in defaults", () => {
    const parsed = avatarSchema.parse({ kind: "dog", colors: { base: "#26211F", hair: "#B8692E", top: "#E2524A", bottom: "#000000" }, dogShape: "doberman" });
    expect(parsed).toMatchObject({ version: 1, kind: "dog", dogShape: "doberman", hairStyle: "short" });
  });

  it("rejects anything that isn't a plain hex color, so nothing odd ends up in SVG", () => {
    const bad = ["red", "#fff", "#12345G", 'url(#x)"', "#123456; fill:red"];
    for (const base of bad) {
      expect(avatarSchema.safeParse({ kind: "adult", colors: { base, hair: "#000000", top: "#000000", bottom: "#000000" } }).success).toBe(false);
    }
  });

  it("rejects unknown kinds and styles", () => {
    const colors = { base: "#000000", hair: "#000000", top: "#000000", bottom: "#000000" };
    expect(avatarSchema.safeParse({ kind: "fish", colors }).success).toBe(false);
    expect(avatarSchema.safeParse({ kind: "adult", colors, hairStyle: "mohawk" }).success).toBe(false);
  });
});

describe("default avatars", () => {
  it("are steady for the same id and valid", () => {
    for (const kind of AVATAR_KINDS) {
      const a = defaultAvatar(kind, "user-123");
      expect(defaultAvatar(kind, "user-123")).toEqual(a);
      expect(avatarSchema.parse(a)).toEqual(a);
    }
  });

  it("vary between people", () => {
    const looks = new Set(["a", "b", "c", "d", "e", "f", "g", "h"].map((id) => JSON.stringify(defaultAvatar("adult", id).colors)));
    expect(looks.size).toBeGreaterThan(4);
  });
});

describe("drawing", () => {
  it("draws every kind, mood and pose", () => {
    for (const kind of AVATAR_KINDS) {
      for (const dogShape of ["classic", "doberman"] as const) {
        for (const mood of AVATAR_MOODS) {
          for (const pose of AVATAR_POSES) {
            const shapes = flatten(avatarShapes({ ...defaultAvatar(kind, "x"), dogShape }, { mood, pose }));
            expect(shapes.length).toBeGreaterThan(5);
            for (const s of shapes) if (s.tag === "path") expect(s.d).toMatch(/^M/);
          }
        }
      }
    }
  });

  it("uses the picked colors", () => {
    const a = { ...defaultAvatar("adult", "x"), colors: { base: "#111111", hair: "#222222", top: "#333333", bottom: "#444444" } };
    const fills = flatten(avatarShapes(a)).map((s) => (s.tag === "g" ? undefined : s.fill));
    for (const c of ["#111111", "#222222", "#333333", "#444444"]) expect(fills).toContain(c);
  });

  it("draws hair only when there is some", () => {
    const bald = { ...defaultAvatar("adult", "x"), hairStyle: "none" as const };
    expect(flatten(avatarShapes(bald)).map((s) => (s.tag === "g" ? undefined : s.fill))).not.toContain(bald.colors.hair);
  });

  it("gives dark pets light eyes", () => {
    const black = { ...defaultAvatar("cat", "x"), colors: { base: "#111111", hair: "#333333", top: "#E2524A", bottom: "#000000" } };
    const strokes = flatten(avatarShapes(black, { mood: "joy" })).map((s) => (s.tag === "path" ? s.stroke : undefined));
    expect(strokes).toContain("#F4EFE8");
  });

  it("shows only the color slots a kind uses", () => {
    expect(avatarColorSlots("adult").map((s) => s.label)).toEqual(["Skin", "Hair", "Top", "Bottom", "Accent"]);
    expect(avatarColorSlots("dog").map((s) => s.label)).toEqual(["Coat", "Markings", "Accessory"]);
  });

  it("makes a standalone SVG with a label", () => {
    const svg = avatarSvg(defaultAvatar("cat", "x"), { size: 64, label: 'Miso "the cat"' });
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox="0 0 120 120" width="64" height="64"/);
    expect(svg).toContain('aria-label="Miso &#34;the cat&#34;"');
  });

  it("still reads avatars saved before patterns and glasses existed", () => {
    const old = { version: 1, kind: "adult", colors: { base: "#F2C6A0", hair: "#3B2A22", top: "#6DAA6B", bottom: "#2E3A59" }, hairStyle: "short", dogShape: "classic" };
    const parsed = avatarSchema.parse(old);
    expect(parsed.pattern).toBeUndefined();
    expect(parsed.glasses).toBeUndefined();
    expect(avatarSvg(parsed)).toBe(avatarSvg({ ...parsed, pattern: "plain", glasses: false }));
  });

  it("draws every top pattern differently, and glasses on top of the face", () => {
    const base = { ...defaultAvatar("adult", "x"), pattern: "plain" as const, glasses: false };
    const drawn = PICKABLE_TOP_PATTERNS.map((pattern) => avatarSvg({ ...base, pattern }));
    expect(new Set(drawn).size).toBe(PICKABLE_TOP_PATTERNS.length);
    expect(avatarSvg({ ...base, glasses: true })).not.toBe(avatarSvg(base));
    expect(avatarSchema.safeParse({ ...base, pattern: "tartan" }).success).toBe(false);
  });

  it("draws long hair behind the body, so it can't cover the top like a beard", () => {
    const a = { ...defaultAvatar("adult", "x"), hairStyle: "long" as const };
    const order = flatten(avatarShapes(a)).map((s) => (s.tag === "g" ? undefined : s.fill));
    expect(order.indexOf(a.colors.hair)).toBeLessThan(order.indexOf(a.colors.top));
  });

  it("turns heads without rotate(a cx cy), which not every renderer reads", () => {
    const walk = (n: AvatarNode): string[] => (n.tag === "g" ? [n.transform, ...n.children.flatMap(walk)] : []);
    for (const kind of PERSON_KINDS)
      for (const mood of AVATAR_MOODS)
        for (const pattern of TOP_PATTERNS) {
          const transforms = avatarShapes({ ...defaultAvatar(kind, "x"), pattern }, { mood }).flatMap(walk);
          for (const t of transforms) expect(t).not.toMatch(/rotate\([^)]*\s[^)]*\)/);
        }
  });

  it("keeps the new look free of soft glows", () => {
    for (const kind of AVATAR_KINDS) {
      const shapes = flatten(avatarShapes(defaultAvatar(kind, "x"), { mood: "joy", pose: "wave" }));
      expect(shapes.some((s) => s.tag === "circle" && s.opacity !== undefined)).toBe(false);
    }
  });

  it("draws every hair style, top style and accessory differently", () => {
    const base = { ...defaultAvatar("adult", "x"), hairStyle: "short" as const, pattern: "plain" as const };
    const distinct = (looks: object[]) => new Set(looks.map((l) => avatarSvg({ ...base, ...l }))).size;
    expect(distinct(HAIR_STYLES.map((hairStyle) => ({ hairStyle })))).toBe(HAIR_STYLES.length);
    expect(distinct(TOP_STYLES.map((top) => ({ top })))).toBe(TOP_STYLES.length);
    expect(distinct(GLASSES.map((glasses) => ({ glasses })))).toBe(GLASSES.length);
    expect(distinct(HATS.map((hat) => ({ hat })))).toBe(HATS.length);
    expect(distinct(FACIAL_HAIR.map((facialHair) => ({ facialHair })))).toBe(FACIAL_HAIR.length);
    expect(distinct([{}, ...EXTRAS.map((x) => ({ extras: [x] }))])).toBe(EXTRAS.length + 1);
  });

  it("offers every hair style once in the editor's groups", () => {
    const grouped = HAIR_GROUPS.flatMap((g) => g.styles);
    expect([...grouped].sort()).toEqual([...HAIR_STYLES].sort());
  });

  it("keeps old saves looking the same: glasses true is round, pocket is plain, no top is a tee", () => {
    const base = { ...defaultAvatar("adult", "x"), pattern: "plain" as const };
    expect(avatarSvg({ ...base, glasses: true })).toBe(avatarSvg({ ...base, glasses: "round" }));
    expect(avatarSvg({ ...base, pattern: "pocket" })).toBe(avatarSvg(base));
    expect(avatarSvg(base)).toBe(avatarSvg({ ...base, top: "tee", hat: "none", facialHair: "none", extras: [] }));
    expect(avatarSchema.safeParse({ ...base, glasses: "monocle" }).success).toBe(false);
  });

  it("uses the picked accent for patterns and hats", () => {
    const a = { ...defaultAvatar("adult", "x"), pattern: "dots" as const, hat: "beanie" as const, colors: { ...defaultAvatar("adult", "x").colors, accent: "#123456" } };
    expect(flatten(avatarShapes(a)).map((s) => (s.tag === "g" ? undefined : s.fill))).toContain("#123456");
  });

  it("hides all hair under a headscarf", () => {
    const a = { ...defaultAvatar("adult", "x"), hairStyle: "braids" as const, hat: "headscarf" as const, colors: { ...defaultAvatar("adult", "x").colors, hair: "#010203" } };
    const shapes = flatten(avatarShapes(a));
    expect(shapes.some((s) => s.tag !== "g" && (s.fill === "#010203" || ("stroke" in s && s.stroke === "#010203")))).toBe(false);
  });

  it("draws kids with every new option without rotate(a cx cy)", () => {
    const walk = (n: AvatarNode): string[] => (n.tag === "g" ? [n.transform, ...n.children.flatMap(walk)] : []);
    for (const hairStyle of HAIR_STYLES)
      for (const top of TOP_STYLES) {
        const shapes = avatarShapes({ ...defaultAvatar("kid", "x"), hairStyle, top, hat: "cap", extras: ["scarf", "earrings"] }, { mood: "wink" });
        for (const t of shapes.flatMap(walk)) expect(t).not.toMatch(/rotate\([^)]*\s[^)]*\)/);
        for (const s of flatten(shapes)) if (s.tag === "path") expect(s.d).toMatch(/^M/);
      }
  });
});
