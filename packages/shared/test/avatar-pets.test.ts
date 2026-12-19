import { describe, expect, it } from "vitest";

import {
  AVATAR_MOODS,
  CAT_SHAPES,
  COAT_PATTERNS,
  DOG_SHAPES,
  PET_EARS,
  PET_HEADWEAR,
  PET_NECKWEAR,
  PET_TAILS,
  avatarColorSlots,
  avatarSchema,
  avatarShapes,
  avatarSvg,
  coatOf,
  defaultAvatar,
  petFeatures,
  type Avatar,
  type AvatarNode,
} from "../src/avatar";

function flatten(nodes: AvatarNode[]): AvatarNode[] {
  return nodes.flatMap((n) => (n.tag === "g" ? flatten(n.children) : [n]));
}
const colorsOf = (a: Avatar) => flatten(avatarShapes(a)).flatMap((s) => (s.tag === "g" ? [] : [s.fill, "stroke" in s ? s.stroke : undefined]));
const transforms = (n: AvatarNode): string[] => (n.tag === "g" ? [n.transform, ...n.children.flatMap(transforms)] : []);

const dog = (more: Partial<Avatar> = {}): Avatar => ({ ...defaultAvatar("dog", "rex"), colors: { base: "#D9A066", hair: "#8A5A35", top: "#E2524A", bottom: "#2E3A59" }, ...more });
const cat = (more: Partial<Avatar> = {}): Avatar => ({ ...defaultAvatar("cat", "tom"), colors: { base: "#E9A15B", hair: "#B5652A", top: "#6DAA6B", bottom: "#2E3A59" }, ...more });
const every: Avatar[] = [...DOG_SHAPES.map((dogShape) => dog({ dogShape })), ...CAT_SHAPES.map((catShape) => cat({ catShape }))];

describe("pet options", () => {
  it("draws every shape with every ear, tail, coat, neck piece, head piece and mood", () => {
    for (const a of every) {
      const variants: Avatar[] = [
        ...PET_EARS.map((ears) => ({ ...a, ears })),
        ...PET_TAILS.map((tail) => ({ ...a, tail })),
        ...COAT_PATTERNS.map((coat) => ({ ...a, coat })),
        ...PET_NECKWEAR.map((neckwear) => ({ ...a, neckwear })),
        ...PET_HEADWEAR.map((headwear) => ({ ...a, headwear })),
      ];
      for (const v of variants)
        for (const mood of AVATAR_MOODS) {
          const shapes = avatarShapes(v, { mood });
          const flat = flatten(shapes);
          expect(flat.length).toBeGreaterThan(8);
          for (const s of flat) if (s.tag === "path") expect(s.d).toMatch(/^M[^N]*$/);
          // Every renderer, the PDF one included, reads translate/scale/rotate(angle) the same; rotate(a cx cy) it doesn't.
          for (const t of shapes.flatMap(transforms)) expect(t).not.toMatch(/rotate\([^)]*\s[^)]*\)|NaN/);
        }
    }
  });

  it("parses saved pets from before these options, and rejects unknown ones", () => {
    const old = { kind: "dog", colors: { base: "#26211F", hair: "#B8692E", top: "#E2524A", bottom: "#2E3A59" }, dogShape: "doberman" };
    expect(avatarSchema.parse(old).coat).toBeUndefined();
    for (const bad of [{ coat: "tartan" }, { ears: "huge" }, { tail: "none" }, { neckwear: "tie" }, { headwear: "crown" }, { catShape: "sphynx" }, { dogShape: "wolf" }]) {
      expect(avatarSchema.safeParse({ ...old, ...bad }).success).toBe(false);
    }
  });

  it("keeps a saved pet's coat and collar: dogs patches, cats stripes, Dobermans points", () => {
    expect(coatOf(dog())).toBe("patches");
    expect(coatOf(cat())).toBe("stripes");
    expect(coatOf(dog({ dogShape: "doberman" }))).toBe("points");
    for (const a of [dog(), cat(), dog({ dogShape: "doberman" })]) {
      expect(avatarSvg(a)).toBe(avatarSvg({ ...a, coat: coatOf(a), neckwear: "collar" }));
      expect(colorsOf(a)).toContain(a.colors.top);
    }
  });

  it("draws no accessory colour when the pet wears nothing", () => {
    for (const a of every) expect(colorsOf({ ...a, neckwear: "none", headwear: "none" })).not.toContain(a.colors.top);
  });

  it("uses the second colour only for Tricolour", () => {
    for (const a of every) {
      const b = { ...a, colors: { ...a.colors, bottom: "#123456" } };
      expect(colorsOf({ ...b, coat: "tricolour" })).toContain("#123456");
      expect(colorsOf({ ...b, coat: "saddle" })).not.toContain("#123456");
    }
    expect(avatarColorSlots("cat", { coat: "tricolour" }).map((s) => s.label)).toEqual(["Coat", "Markings", "Second colour", "Accessory"]);
    expect(avatarColorSlots("cat", { coat: "spots" }).map((s) => s.label)).toEqual(["Coat", "Markings", "Accessory"]);
  });

  it("draws a plain coat without markings", () => {
    for (const a of every) expect(colorsOf({ ...a, coat: "plain" })).not.toContain(a.colors.hair);
  });

  it("falls back to the shape's own ears when they belong to the other animal", () => {
    expect(petFeatures(cat({ ears: "floppy" })).ears).toBe("pointy");
    expect(petFeatures(cat({ catShape: "round", ears: "floppy" })).ears).toBe("folded");
    expect(avatarSvg(dog({ ears: "folded" }))).toBe(avatarSvg(dog()));
    expect(petFeatures(dog({ dogShape: "fluffy" }))).toEqual({ ears: "pointy", tail: "curled" });
  });

  it("keeps default pets' colours when the editor's palettes grow", () => {
    expect(defaultAvatar("dog", "pet-1")).toEqual(defaultAvatar("dog", "pet-1"));
    expect(["#F4F0E8", "#F3D9A4", "#E9A15B", "#D9A066", "#A8683B", "#6B4A33", "#7A3B22", "#26211F"]).toContain(defaultAvatar("cat", "pet-2").colors.base);
  });
});
