import { describe, expect, it } from "vitest";

import { defaultAvatar, type AvatarNode } from "../src/avatar";
import { STENCIL_MOTIFS } from "../src/stencil-motifs";
import { SCENE_PLACES } from "../src/scene-styles";
import {
  familySceneArt,
  householdCast,
  motifFor,
  motifShapes,
  namesLabel,
  pickCast,
  recipeHeaderArt,
  recipeMotifs,
  recipeTint,
  RECIPE_TINTS,
  ROOM_SCENE_ROOMS,
  roomSceneArt,
  ROOM_ACTIVITIES,
  sceneShapes,
  type CastMember,
  type RoomSceneRoom,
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
    expect(motifFor("olive oil")).toBe("oil");
    expect(motifFor("water")).toBe("water");
    expect(motifFor("xanthan gum")).toBeNull();
  });

  it("keeps each motif once, in recipe order, with a fallback for recipes it can't read", () => {
    expect(recipeMotifs(["spaghetti", "garlic", "linguine", "olive oil", "parmesan"])).toEqual(["pasta", "garlic", "oil", "cheese"]);
    expect(recipeMotifs(["xanthan gum", "agar"])).toEqual(["leaf", "citrus"]);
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
      expect(names.filter((n) => n.startsWith("p")), scene).toHaveLength(2);
    }
  });

  it("gives a different mix of the household to different recipes when they don't all fit", () => {
    const cast = [..."abcdefgh"].map((id) => person(id));
    const mixes = new Set(
      Array.from({ length: 12 }, (_, i) =>
        sceneShapes(cast, { x: 0, y: 0, width: 400, height: 150 }, tint, { scene: "table", cookId: "a", seed: `recipe-${i}` })
          .names.slice()
          .sort()
          .join(","),
      ),
    );
    expect(mixes.size).toBeGreaterThan(3);
    for (const mix of mixes) expect(mix.split(",")).toContain("a");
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
    // Five actors and the ball: no hearts or anything romantic.
    expect(nodes).toHaveLength(6);
  });

  it("fits up to five people and three pets", () => {
    const cast = [..."abcdefg"].map((id) => person(id)).concat([pet("p1"), pet("p2"), pet("p3"), pet("p4")]);
    const { names } = sceneShapes(cast, { x: 0, y: 0, width: 600, height: 110 }, tint, { scene: "hangout" });
    expect(names.filter((n) => !n.startsWith("p"))).toHaveLength(5);
    expect(names.filter((n) => n.startsWith("p"))).toHaveLength(3);
  });

  it("takes turns when the household is bigger than the scene", () => {
    const cast = [..."abcdefg"].map((id) => person(id)).concat([pet("p1"), pet("p2"), pet("p3"), pet("p4")]);
    const input = { width: 600, height: 116, cast, seed: "home-1", tint };
    const day = (rotation: string) => familySceneArt({ ...input, rotation });
    // The same day always shows the same people, in the same colors.
    expect(day("2026-12-18")).toEqual(day("2026-12-18"));
    const seen = new Set<string>();
    for (let d = 1; d <= 14; d++) {
      const art = day(`2026-12-${String(d).padStart(2, "0")}`);
      expect(art.tint).toEqual(tint);
      art.names.forEach((n) => seen.add(n));
    }
    // Over a fortnight everyone gets a turn.
    expect([...seen].sort()).toEqual(cast.map((m) => m.name).sort());
  });

  it("leaves everyone in, in household order, when the household fits", () => {
    const cast = [person("a"), person("k", "kid"), person("b"), pet("dog")];
    const art = (rotation: string) => familySceneArt({ width: 400, height: 116, cast, seed: "home-1", tint, rotation });
    expect(art("2026-12-18").names).toEqual(["a", "k", "b", "dog"]);
    expect(art("2026-12-19").names).toEqual(art("2026-12-18").names);
  });

  it("has no hearts in the band", () => {
    const art = familySceneArt({ width: 400, height: 116, cast: [person("a"), person("b")], seed: "home-1", tint });
    const paths = (nodes: AvatarNode[]): string[] => nodes.flatMap((n) => (n.tag === "g" ? paths(n.children) : n.tag === "path" ? [n.d] : []));
    expect(paths(art.nodes)).not.toContain("M0 3C-6 -2 -5 -8 0 -5C5 -8 6 -2 0 3Z");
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

describe("picking who's in a scene", () => {
  it("keeps everyone in order when they fit, and picks a seeded few when they don't", () => {
    expect(pickCast([1, 2, 3], 5, 7)).toEqual([1, 2, 3]);
    const picked = pickCast([1, 2, 3, 4, 5, 6], 3, 7);
    expect(picked).toHaveLength(3);
    expect(new Set(picked).size).toBe(3);
    expect(pickCast([1, 2, 3, 4, 5, 6], 3, 7)).toEqual(picked);
  });
});

describe("the household in the app's rooms", () => {
  const household = [person("robin"), pet("powder")];
  const family = [person("robin"), person("sam"), person("alex", "kid"), pet("powder")];
  const big = [..."abcdefg"].map((id) => person(id)).concat([person("k1", "kid"), person("k2", "kid"), pet("p1"), pet("p2"), pet("p3")]);
  const paths = (nodes: AvatarNode[]): string[] => nodes.flatMap((n) => (n.tag === "g" ? paths(n.children) : n.tag === "path" ? [n.d] : []));

  it("puts the household's own people and pets in every room", () => {
    for (const room of ROOM_SCENE_ROOMS) {
      expect(roomSceneArt({ room, cast: household, seed: "home-1" }).names.sort()).toEqual(["powder", "robin"]);
    }
  });

  it("fits two grown-ups, a child and a pet in every room and place", () => {
    for (const room of [...ROOM_SCENE_ROOMS, ...SCENE_PLACES]) {
      expect(roomSceneArt({ room, cast: family, seed: "h" }).names.sort()).toEqual(["alex", "powder", "robin", "sam"]);
    }
  });

  it("never holds more than two grown-ups, one child and one pet", () => {
    for (const room of ROOM_SCENE_ROOMS) {
      const { names } = roomSceneArt({ room, cast: big, seed: "h", rotation: "2026-12-18" });
      expect(names.filter((n) => n.length === 1)).toHaveLength(2);
      expect(names.filter((n) => n.startsWith("k"))).toHaveLength(1);
      expect(names.filter((n) => n.startsWith("p"))).toHaveLength(1);
    }
  });

  it("keeps everyone between x = 100 and 500, so a 2:1 crop shows them whole", () => {
    for (const room of [...ROOM_SCENE_ROOMS, ...SCENE_PLACES]) {
      for (const node of roomSceneArt({ room, cast: family, seed: "h" }).nodes) {
        const [, x, scale] = /translate\(([-\d.]+) [-\d.]+\) scale\(([\d.]+)\)/.exec((node as { transform: string }).transform)!;
        // A figure's body reaches about 36 either side of the middle of its 120-wide box.
        expect(Number(x) + 24 * Number(scale)).toBeGreaterThanOrEqual(100);
        expect(Number(x) + 96 * Number(scale)).toBeLessThanOrEqual(500);
      }
    }
  });

  it("draws nobody when the household has nobody in it, and still draws people without pets", () => {
    expect(roomSceneArt({ room: "kitchen", cast: [], seed: "h" }).nodes).toEqual([]);
    expect(roomSceneArt({ room: "utility", cast: [person("a")], seed: "h" }).names).toEqual(["a"]);
    expect(roomSceneArt({ room: "kitchen", cast: [person("k", "kid")], seed: "h" }).names).toEqual(["k"]);
  });

  it("takes turns in a big household, the same all day", () => {
    const day = (room: RoomSceneRoom, rotation: string) => roomSceneArt({ room, cast: big, seed: "home-1", rotation }).names;
    expect(day("kitchen", "2026-12-18")).toEqual(day("kitchen", "2026-12-18"));
    const seen = new Set<string>();
    for (let d = 1; d <= 28; d++) day("living", `2026-12-${String(d).padStart(2, "0")}`).forEach((n) => seen.add(n));
    expect([...seen].sort()).toEqual(big.map((m) => m.name).sort());
  });

  it("shows people doing something that fits the room, changing day to day", () => {
    const svg = (room: RoomSceneRoom, rotation: string) => JSON.stringify(roomSceneArt({ room, cast: family, seed: "home-1", rotation }).nodes);
    for (const room of ROOM_SCENE_ROOMS) {
      expect(svg(room, "2026-12-18")).toEqual(svg(room, "2026-12-18"));
      const looks = new Set<string>();
      for (let d = 1; d <= 14; d++) looks.add(svg(room, `2026-12-${String(d).padStart(2, "0")}`));
      expect(looks.size).toBeGreaterThan(4);
    }
    for (const [room, activities] of Object.entries(ROOM_ACTIVITIES)) {
      expect(activities.grown.length, room).toBeGreaterThanOrEqual(4);
      expect(activities.kid.length, room).toBeGreaterThanOrEqual(4);
    }
  });

  it("lets the pet steal a sock in the utility room some days", () => {
    const sockDays = Array.from({ length: 30 }, (_, d) => `2026-11-${String(d + 1).padStart(2, "0")}`).filter((rotation) =>
      paths(roomSceneArt({ room: "utility", cast: family, seed: "home-1", rotation }).nodes).some((d) => d.startsWith("M-3.4 -1.6H3.4")),
    );
    expect(sockDays.length).toBeGreaterThan(3);
    expect(sockDays.length).toBeLessThan(20);
  });

  it("has no hearts", () => {
    for (const room of ROOM_SCENE_ROOMS) {
      expect(paths(roomSceneArt({ room, cast: big, seed: "home-1" }).nodes)).not.toContain("M0 3C-6 -2 -5 -8 0 -5C5 -8 6 -2 0 3Z");
    }
  });
});
