import { describe, expect, it } from "vitest";

import { defaultAvatar, type AvatarNode } from "../src/avatar";
import { STENCIL_MOTIFS } from "../src/stencil-motifs";
import {
  familySceneArt,
  householdCast,
  motifFor,
  motifShapes,
  namesLabel,
  recipeHeaderArt,
  recipeMotifs,
  recipeTint,
  RECIPE_TINTS,
  sceneShapes,
  type CastMember,
} from "../src/recipe-art";

const tint = RECIPE_TINTS.apricot;
const person = (id: string, kind: "adult" | "kid" = "adult"): CastMember => ({ id, name: id, avatar: defaultAvatar(kind, id) });
const pet = (id: string, kind: "dog" | "cat" = "dog"): CastMember => ({ id, name: id, avatar: defaultAvatar(kind, id) });

function count(nodes: AvatarNode[]): number {
  return nodes.reduce((n, node) => n + (node.tag === "g" ? count(node.children) : 1), 0);
}

describe("ingredient stencil", () => {
  it("finds a motif from the ingredient's name", () => {
    expect(motifFor("2 cloves garlic, crushed")).toBe("garlic");
    expect(motifFor("Rigatoni")).toBe("pasta");
    expect(motifFor("baby spinach")).toBe("leaf");
    expect(motifFor("zest of 1 lemon")).toBe("lemon");
    expect(motifFor("salmon fillets")).toBe("fish");
    expect(motifFor("olive oil")).toBe("spice");
    expect(motifFor("water")).toBeNull();
  });

  it("keeps each motif once, in recipe order, with a fallback for recipes it can't read", () => {
    expect(recipeMotifs(["spaghetti", "garlic", "linguine", "olive oil", "parmesan"])).toEqual(["pasta", "garlic", "spice", "cheese"]);
    expect(recipeMotifs(["water", "ice"])).toEqual(["leaf", "citrus"]);
    expect(recipeMotifs(["eggs"])).toEqual(["egg", "leaf"]);
  });

  it("draws every motif in the stencil and cut-out colors only", () => {
    for (const m of STENCIL_MOTIFS) {
      const shapes = motifShapes(m, "#111111", "#EEEEEE");
      expect(shapes.length, m).toBeGreaterThan(0);
      for (const s of shapes) {
        if (s.tag === "g") continue;
        const colors = [s.fill, s.tag === "path" ? s.stroke : undefined].filter((c) => c && c !== "none");
        for (const c of colors) expect(["#111111", "#EEEEEE"], m).toContain(c);
      }
    }
  });
});

describe("scenes", () => {
  it("puts the cook in, at most three people and two pets", () => {
    const cast = [person("a"), person("b"), person("c"), person("d", "kid"), pet("p1"), pet("p2", "cat"), pet("p3")];
    for (const scene of ["stove", "table"] as const) {
      const { names } = sceneShapes(cast, { x: 0, y: 0, width: 400, height: 150 }, tint, { scene, cookId: "d" });
      expect(names, scene).toContain("d");
      expect(names.filter((n) => !n.startsWith("p")).length, scene).toBe(3);
      expect(names.filter((n) => n.startsWith("p")), scene).toEqual(["p1", "p2"]);
    }
  });

  it("draws nothing without people or pets", () => {
    expect(sceneShapes([], { x: 0, y: 0, width: 300, height: 150 }, tint).nodes).toEqual([]);
  });

  it("keeps a recipe's tint and scene the same every time", () => {
    const input = {
      width: 600,
      height: 230,
      ingredients: ["rigatoni", "lemons"],
      cast: [person("robin"), pet("biscuit")],
      scene: { x: 300, y: 50, width: 280, height: 160 },
      cookId: "robin",
      seed: "recipe-1",
    };
    expect(recipeHeaderArt(input)).toEqual(recipeHeaderArt(input));
    expect(recipeHeaderArt(input).tint).toEqual(RECIPE_TINTS[recipeTint("recipe-1")]);
    expect(recipeHeaderArt(input).names).toEqual(["robin", "biscuit"]);
  });

  it("is only a stencil band when there's no scene box", () => {
    const art = recipeHeaderArt({ width: 300, height: 120, ingredients: ["egg"], cast: [person("a")], seed: "x" });
    expect(art.names).toEqual([]);
    expect(count(art.nodes)).toBeGreaterThan(20);
  });
});

describe("household cast", () => {
  it("gives people and pets without an avatar the app's default look", () => {
    const cast = householdCast(
      [
        { userId: "u1", name: "Robin", role: "owner", avatar: null },
        { userId: "u2", name: "Alex", role: "child", avatar: null },
      ],
      [{ id: "p1", name: "Biscuit", avatar: null }],
    );
    expect(cast.map((m) => m.avatar.kind)).toEqual(["adult", "kid", "dog"]);
    expect(cast[0]!.avatar).toEqual(defaultAvatar("adult", "u1"));
  });

  it("names them the way people say it", () => {
    expect(namesLabel(["Robin"])).toBe("Robin");
    expect(namesLabel(["Robin", "Sam", "Biscuit"])).toBe("Robin, Sam and Biscuit");
  });
});

describe("household hangout scene", () => {
  it("puts the kids in the middle and the pets last, with a ball when there are pets", () => {
    const cast = [person("a"), person("b"), person("k", "kid"), pet("dog"), pet("cat", "cat")];
    const { names, nodes } = sceneShapes(cast, { x: 0, y: 0, width: 400, height: 110 }, tint, { scene: "hangout", align: "center" });
    expect(names).toEqual(["a", "k", "b", "dog", "cat"]);
    // Five actors, the ball and two hearts.
    expect(nodes).toHaveLength(8);
  });

  it("fits up to five people and three pets", () => {
    const cast = [..."abcdefg"].map((id) => person(id)).concat([pet("p1"), pet("p2"), pet("p3"), pet("p4")]);
    const { names } = sceneShapes(cast, { x: 0, y: 0, width: 600, height: 110 }, tint, { scene: "hangout" });
    expect(names.filter((n) => !n.startsWith("p"))).toHaveLength(5);
    expect(names.filter((n) => n.startsWith("p"))).toEqual(["p1", "p2", "p3"]);
  });

  it("draws a framed band that stays the same for a household", () => {
    const input = { width: 360, height: 116, cast: [person("robin"), pet("biscuit")], seed: "home-1" };
    const art = familySceneArt(input);
    expect(art).toEqual(familySceneArt(input));
    expect(art.names).toEqual(["robin", "biscuit"]);
    expect(art.tint).toEqual(RECIPE_TINTS[recipeTint("home-1")]);
  });

  it("uses the colors it's given, so the band can follow the app's theme", () => {
    const dark = { background: "#24251F", stencil: "#3A3A30", ink: "#A3A091", ground: "#30322A" };
    const art = familySceneArt({ width: 360, height: 120, cast: [person("robin")], seed: "home-1", tint: dark });
    expect(art.tint).toEqual(dark);
    expect(art.nodes[0]).toMatchObject({ tag: "rect", fill: dark.background });
    expect(art.nodes).toContainEqual(expect.objectContaining({ tag: "rect", fill: dark.ground }));
  });

  it("outlines each figure when the colors ask for it", () => {
    const input = { width: 360, height: 120, cast: [person("robin"), pet("biscuit")], seed: "home-1" };
    const plain = familySceneArt({ ...input, tint });
    const outlined = familySceneArt({ ...input, tint: { ...tint, outline: "#445566" } });
    expect(count(outlined.nodes)).toBeGreaterThan(count(plain.nodes));
    const fills = (nodes: AvatarNode[]): string[] => nodes.flatMap((n) => (n.tag === "g" ? fills(n.children) : [n.fill]));
    expect(fills(outlined.nodes)).toContain("#445566");
    expect(fills(plain.nodes)).not.toContain("#445566");
  });
});
