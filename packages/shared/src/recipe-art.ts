import { avatarShapes, defaultAvatar, type Avatar, type AvatarMood, type AvatarNode, type AvatarPose } from "./avatar";

/**
 * Recipe header art: a repeating "stencil" of the recipe's ingredients across
 * a soft colored band, with the family standing in front of it in a small
 * scene (cooking at the stove, or gathered round the table).
 *
 * Like the avatars, the art is plain shape data, so the app draws it with
 * react-native-svg and the server draws it into PDFs. The caller says how big
 * the header is and where the scene goes; everything else follows from the
 * recipe, so the same recipe always gets the same header.
 */

// ---------------------------------------------------------------------------
// Colors

export interface RecipeTint {
  /** The band itself, and the "cut-out" lines inside each stencil motif. */
  background: string;
  /** The stencil motifs: a shade darker than the band. */
  stencil: string;
  /** Small text on the band, such as the household name. */
  ink: string;
  /** The strip the family stands on. */
  ground: string;
}

export const RECIPE_TINTS = {
  apricot: { background: "#FBEDE3", stencil: "#F3D8C4", ink: "#8A4B2A", ground: "#EAD8C8" },
  sage: { background: "#E8F1E4", stencil: "#D3E4CC", ink: "#3F6B3A", ground: "#D3E2CB" },
  sky: { background: "#E6ECF7", stencil: "#D2DCF0", ink: "#3B5A8F", ground: "#D0DAEC" },
  butter: { background: "#FBF3DA", stencil: "#F2E3B5", ink: "#7A5C17", ground: "#EADDB5" },
  rose: { background: "#F6E6EE", stencil: "#EBD0DD", ink: "#86405F", ground: "#E6CEDA" },
} as const satisfies Record<string, RecipeTint>;
export type RecipeTintName = keyof typeof RECIPE_TINTS;

/** The title color that reads on every tint. */
export const RECIPE_TITLE_INK = "#15171C";

// ---------------------------------------------------------------------------
// Ingredient stencil

export const STENCIL_MOTIFS = [
  "lemon",
  "citrus",
  "pasta",
  "leaf",
  "garlic",
  "cheese",
  "tomato",
  "carrot",
  "egg",
  "chili",
  "mushroom",
  "bread",
  "onion",
  "fish",
  "grain",
  "pea",
] as const;
export type StencilMotif = (typeof STENCIL_MOTIFS)[number];

/** Words in an ingredient's name that pick its motif, checked in this order. */
const MOTIF_WORDS: [StencilMotif, string[]][] = [
  ["garlic", ["garlic"]],
  ["onion", ["onion", "shallot", "leek", "scallion"]],
  ["lemon", ["lemon", "lime"]],
  ["citrus", ["orange", "grapefruit", "clementine", "mandarin", "citrus", "cucumber", "kiwi"]],
  ["pasta", ["pasta", "spaghetti", "rigatoni", "penne", "noodle", "macaroni", "fusilli", "linguine", "tagliatelle", "lasagne", "lasagna", "orzo", "gnocchi"]],
  ["cheese", ["cheese", "parmesan", "ricotta", "cheddar", "mozzarella", "feta", "halloumi", "gruyere", "pecorino", "butter", "mascarpone"]],
  ["tomato", ["tomato", "passata", "apple", "cherry", "bell pepper", "red pepper", "radish"]],
  ["carrot", ["carrot", "parsnip", "potato", "squash", "pumpkin"]],
  ["egg", ["egg"]],
  ["chili", ["chili", "chilli", "jalape", "cayenne", "paprika", "curry", "harissa", "sriracha"]],
  ["mushroom", ["mushroom", "porcini", "shiitake", "chanterelle"]],
  ["fish", ["fish", "salmon", "tuna", "cod", "prawn", "shrimp", "anchov", "sardine", "mackerel", "haddock"]],
  ["grain", ["rice", "oat", "quinoa", "couscous", "barley", "bulgur", "polenta", "wheat"]],
  ["bread", ["bread", "flour", "baguette", "toast", "bun", "tortilla", "dough", "yeast", "pita", "naan", "brioche"]],
  ["pea", ["pea", "bean", "chickpea", "lentil", "edamame"]],
  ["leaf", ["spinach", "basil", "herb", "parsley", "cilantro", "coriander", "lettuce", "kale", "mint", "salad", "thyme", "rosemary", "oregano", "dill", "sage", "leaves", "greens", "cabbage", "rocket", "arugula", "chard", "bay"]],
];

/** The motif for one ingredient, or null when nothing fits it. */
export function motifFor(ingredient: string): StencilMotif | null {
  const name = ingredient.toLowerCase();
  for (const [motif, words] of MOTIF_WORDS) if (words.some((w) => name.includes(w))) return motif;
  return null;
}

/** The recipe's motifs in ingredient order, each once. Recipes with none get herbs and citrus. */
export function recipeMotifs(ingredients: string[]): StencilMotif[] {
  const found: StencilMotif[] = [];
  for (const i of ingredients) {
    const m = motifFor(i);
    if (m && !found.includes(m)) found.push(m);
  }
  if (found.length === 0) return ["leaf", "citrus"];
  // A lone motif looks like wallpaper; a herb sprig keeps it lively.
  if (found.length === 1) found.push(found[0] === "leaf" ? "citrus" : "leaf");
  return found;
}

const p = (d: string, fill: string): AvatarNode => ({ tag: "path", d, fill });
const line = (d: string, stroke: string, strokeWidth: number): AvatarNode => ({ tag: "path", d, fill: "none", stroke, strokeWidth });
const circle = (cx: number, cy: number, r: number, fill: string): AvatarNode => ({ tag: "circle", cx, cy, r, fill });
const ellipse = (cx: number, cy: number, rx: number, ry: number, fill: string): AvatarNode => ({ tag: "ellipse", cx, cy, rx, ry, fill });
const rect = (x: number, y: number, width: number, height: number, rx: number, fill: string): AvatarNode => ({ tag: "rect", x, y, width, height, rx, fill });

/**
 * One stencil motif, centred on 0,0 and about 36 units across. `s` is the
 * stencil color and `c` the cut-out lines (the band's own color).
 */
export function motifShapes(motif: StencilMotif, s: string, c: string): AvatarNode[] {
  switch (motif) {
    case "lemon":
      return [circle(-17, 0, 3.5, s), circle(17, 0, 3.5, s), ellipse(0, 0, 17, 11.5, s), line("M-9 -4Q-3 -8 4 -7", c, 2.2)];
    case "citrus":
      return [circle(0, 0, 14, s), circle(0, 0, 10.5, c), line("M0 -11V11M-9.5 -5.5L9.5 5.5M9.5 -5.5L-9.5 5.5", s, 2.4)];
    case "pasta":
      return [rect(-15, -6.5, 30, 13, 4, s), line("M-8 -3.5V3.5M-2.5 -3.5V3.5M3 -3.5V3.5M8.5 -3.5V3.5", c, 1.8)];
    case "leaf":
      return [p("M-18 0Q0 -14 18 0Q0 14 -18 0Z", s), line("M-12 0H13M-3 0L2 -5M5 0L9 -4M-3 0L2 5", c, 1.8)];
    case "garlic":
      return [p("M0 -16Q4 -8 11 -3Q14 11 0 13Q-14 11 -11 -3Q-4 -8 0 -16Z", s), line("M0 -6V10M-5 -1Q-7 6 -3 10M5 -1Q7 6 3 10", c, 1.6)];
    case "cheese":
      return [p("M-17 10H17V-3L-17 -10Z", s), circle(-6, 3, 2.8, c), circle(7, 1, 2, c)];
    case "tomato":
      return [circle(0, 2, 13, s), line("M0 -10V-17", s, 2.6), line("M-6 -8Q0 -4 6 -8", c, 2), circle(-5, 0, 2.4, c)];
    case "carrot":
      return [
        p("M-12 -6Q-14 0 -12 6L16 1Q18 0 16 -1Z", s),
        line("M-12 -3L-19 -9M-12 0H-20M-12 3L-19 9", s, 2.4),
        line("M-5 -4V-1M3 -3V0M-1 2V4", c, 1.6),
      ];
    case "egg":
      return [
        p("M-16 2Q-18 -10 -6 -12Q4 -16 12 -8Q19 -2 14 8Q6 15 -4 12Q-15 11 -16 2Z", s),
        circle(1, 0, 6.5, c),
        circle(1, 0, 4, s),
      ];
    case "chili":
      return [
        p("M-12 -8Q-14 4 0 8Q10 10 17 4Q6 4 -2 -2Q-6 -6 -6 -9Z", s),
        line("M-9 -9Q-10 -14 -6 -16", s, 2.4),
        line("M-8 -2Q-4 4 4 5", c, 1.6),
      ];
    case "mushroom":
      return [
        p("M-16 0Q-16 -14 0 -14Q16 -14 16 0Z", s),
        rect(-5, 0, 10, 13, 3, s),
        line("M-13 0.5H13", c, 1.6),
        circle(-6, -7, 2.2, c),
        circle(5, -9, 1.8, c),
        circle(9, -3.5, 1.5, c),
      ];
    case "bread":
      return [p("M-17 9V-2Q-17 -12 -6 -12H6Q17 -12 17 -2V9Z", s), line("M-9 -6L-4 -1M-1 -7L4 -2M7 -7L11 -3", c, 2)];
    case "onion":
      return [
        p("M0 -16Q3 -10 10 -6Q16 0 12 8Q6 14 0 14Q-6 14 -12 8Q-16 0 -10 -6Q-3 -10 0 -16Z", s),
        line("M0 -8Q-6 1 0 12M0 -8Q6 1 0 12", c, 1.6),
        line("M-3 14L-4 17M0 14V18M3 14L4 17", s, 1.6),
      ];
    case "fish":
      return [p("M-15 0Q-4 -11 8 -5L16 -11V11L8 5Q-4 11 -15 0Z", s), circle(-8, -2, 1.8, c), line("M-3 -5Q0 0 -3 5", c, 1.6)];
    case "grain":
      return [
        line("M0 17V-12", s, 2.2),
        ellipse(0, -15, 2.8, 4.2, s),
        ellipse(-4.2, -9, 2.8, 4.2, s),
        ellipse(4.2, -6, 2.8, 4.2, s),
        ellipse(-4.2, -2, 2.8, 4.2, s),
        ellipse(4.2, 1, 2.8, 4.2, s),
        ellipse(-4.2, 5, 2.8, 4.2, s),
      ];
    case "pea":
      return [
        p("M-17 2Q-10 -9 4 -8Q15 -7 17 -2Q8 6 -6 6Q-14 6 -17 2Z", s),
        ellipse(0, -1, 12, 4.2, c),
        circle(-7, -1, 3, s),
        circle(0, -1.2, 3, s),
        circle(7, -1.4, 3, s),
      ];
  }
}

function hash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** The stencil, tiled to cover a width × height area. */
export function stencilShapes(motifs: StencilMotif[], width: number, height: number, tint: RecipeTint, seed = ""): AvatarNode[] {
  const nodes: AvatarNode[] = [];
  const dx = 54;
  const dy = 38;
  const shift = hash(seed) % 7;
  const cols = Math.ceil(width / dx) + 2;
  const rows = Math.ceil(height / dy) + 1;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const motif = motifs[(col * 3 + r * 5 + shift) % motifs.length]!;
      const x = col * dx + (r % 2 ? dx / 2 : 0) - 4;
      const y = r * dy + 12;
      const rot = ((col * 37 + r * 53 + shift * 11) % 70) - 35;
      nodes.push({
        tag: "g",
        transform: `translate(${x} ${y}) rotate(${rot}) scale(0.82)`,
        children: motifShapes(motif, tint.stencil, tint.background),
      });
    }
  }
  return nodes;
}

// ---------------------------------------------------------------------------
// The family

/** Someone in a scene: a person or a pet, with the avatar to draw. */
export interface CastMember {
  id: string;
  name: string;
  avatar: Avatar;
}

/**
 * The household as a cast, people first. Anyone without a saved avatar gets
 * the same default the app shows for them.
 */
export function householdCast(
  people: { userId: string; name: string; role?: string; avatar: Avatar | null }[],
  pets: { id: string; name: string; avatar: Avatar | null }[] = [],
): CastMember[] {
  return [
    ...people.map((m) => ({
      id: m.userId,
      name: m.name,
      avatar: m.avatar ?? defaultAvatar(m.role === "child" ? "kid" : "adult", m.userId),
    })),
    ...pets.map((pet) => ({ id: pet.id, name: pet.name, avatar: pet.avatar ?? defaultAvatar("dog", pet.id) })),
  ];
}

const isPet = (m: CastMember) => m.avatar.kind === "dog" || m.avatar.kind === "cat";

// ---------------------------------------------------------------------------
// Scenes

export const RECIPE_SCENES = ["stove", "table"] as const;
export type RecipeScene = (typeof RECIPE_SCENES)[number];

interface Actor {
  member: CastMember;
  mood: AvatarMood;
  pose: AvatarPose;
  flip: boolean;
}

type Slot = { kind: "actor"; actor: Actor; width: number } | { kind: "prop"; prop: RecipeScene; width: number };

/** Widths, as a share of the scene's height, that each kind of slot takes. */
const WIDTH = { adult: 0.44, kid: 0.34, pet: 0.44, stove: 0.62, table: 0.78 } as const;
/** Pets are drawn smaller than people. */
const PET_SCALE = 0.6;

function propShapes(prop: RecipeScene, tint: RecipeTint): AvatarNode[] {
  // Drawn on a 0..120 × 0..94 grid with the floor at y = 94.
  if (prop === "stove") {
    return [
      line("M50 -8Q45 -15 50 -22M62 -10Q57 -17 62 -24", tint.ink, 2.2),
      rect(8, 38, 104, 56, 2, "#DCC9B3"),
      rect(0, 30, 120, 10, 4, "#B99B7C"),
      rect(28, 4, 64, 26, 8, "#3B414C"),
      rect(21, 0, 78, 6, 3, "#2A2F37"),
      circle(60, -2, 3.5, "#2A2F37"),
    ];
  }
  return [
    rect(10, 52, 8, 42, 2, "#A88A6B"),
    rect(102, 52, 8, 42, 2, "#A88A6B"),
    rect(0, 44, 120, 9, 4, "#B99B7C"),
    p("M38 26Q60 12 82 26Z", "#E8865A"),
    p("M34 26H86Q84 44 60 44Q36 44 34 26Z", "#FFFFFF"),
    rect(14, 36, 14, 8, 2, "#FFFFFF"),
    rect(92, 36, 14, 8, 2, "#FFFFFF"),
  ];
}

/**
 * Who stands where. At most three people and two pets fit. The cook (the
 * person who added the recipe) is always in it when they're in the cast.
 */
function arrange(cast: CastMember[], scene: RecipeScene, cookId: string | null, seed: number): Slot[] {
  const people = cast.filter((m) => !isPet(m));
  const pets = cast.filter(isPet).slice(0, 2);
  const cook = people.find((m) => m.id === cookId) ?? people[0];
  const others = people.filter((m) => m !== cook).slice(0, 2);
  const width = (m: CastMember) => (isPet(m) ? WIDTH.pet : m.avatar.kind === "kid" ? WIDTH.kid : WIDTH.adult);
  const actor = (member: CastMember, mood: AvatarMood, pose: AvatarPose, flip = false): Slot => ({
    kind: "actor",
    actor: { member, mood, pose, flip },
    width: width(member),
  });
  const cheer: AvatarMood[] = ["joy", "happy", "wink"];
  const slots: Slot[] = [];

  if (scene === "stove") {
    // Helpers to the left, the cook at the pot, pets on the other side looking up at it.
    others.forEach((m, i) =>
      slots.push(actor(m, cheer[(seed + i) % cheer.length]!, m.avatar.kind === "kid" ? "up" : i % 2 ? "point" : "wave")),
    );
    if (cook) slots.push(actor(cook, "happy", "hold"));
    slots.push({ kind: "prop", prop: "stove", width: WIDTH.stove });
    pets.forEach((m, i) => slots.push(actor(m, i === 0 ? "wow" : "happy", "down", true)));
  } else {
    // Round the table: the cook and one other on the left, the rest and the pets on the right.
    const left = [cook, others[0]].filter((m): m is CastMember => !!m);
    const right = others.slice(1);
    left.forEach((m, i) => slots.push(actor(m, i === 0 ? "joy" : "happy", i === 0 ? "point" : "wave")));
    slots.push({ kind: "prop", prop: "table", width: WIDTH.table });
    right.forEach((m) => slots.push(actor(m, cheer[seed % cheer.length]!, "wave")));
    pets.forEach((m, i) => slots.push(actor(m, i === 0 ? "wow" : "joy", "down", true)));
  }
  // A scene with only a prop says nothing.
  return slots.some((s) => s.kind === "actor") ? slots : [];
}

export interface SceneBox {
  x: number;
  y: number;
  width: number;
  /** The family stands on the bottom edge of the box. */
  height: number;
}

/**
 * The scene's shapes inside `box`, right-aligned. People are as tall as the
 * box allows; a wide cast is shrunk to fit.
 */
export function sceneShapes(
  cast: CastMember[],
  box: SceneBox,
  tint: RecipeTint,
  options: { scene?: RecipeScene; cookId?: string | null; seed?: string } = {},
): { nodes: AvatarNode[]; names: string[] } {
  const seed = hash(options.seed ?? "");
  const scene = options.scene ?? RECIPE_SCENES[seed % RECIPE_SCENES.length]!;
  const slots = arrange(cast, scene, options.cookId ?? null, seed);
  if (slots.length === 0) return { nodes: [], names: [] };

  const total = slots.reduce((sum, s) => sum + s.width, 0);
  // An avatar is drawn in a square `size` wide; the figure stands at y = 116 of 120.
  const size = Math.min(box.height * 1.02, box.width / total);
  const ground = box.y + box.height;
  let x = box.x + box.width - total * size;
  const nodes: AvatarNode[] = [];
  const names: string[] = [];

  for (const slot of slots) {
    const w = slot.width * size;
    const centre = x + w / 2;
    if (slot.kind === "prop") {
      // Props are drawn on a 120-wide grid and stand 94 tall at a person's 150.
      const k = (size * 0.94) / 150;
      const propWidth = 120 * k;
      const scaleToSlot = Math.min(1, w / propWidth);
      const s = k * scaleToSlot;
      nodes.push({
        tag: "g",
        transform: `translate(${round(centre - 60 * s)} ${round(ground - 94 * s)}) scale(${round(s, 4)})`,
        children: propShapes(slot.prop, tint),
      });
    } else {
      const { member, mood, pose, flip } = slot.actor;
      const k = (size / 120) * (isPet(member) ? PET_SCALE : 1);
      nodes.push({
        tag: "g",
        transform: `translate(${round(centre - 60 * k)} ${round(ground - 116 * k)}) scale(${round(k, 4)})`,
        children: avatarShapes(member.avatar, { mood, pose, flip }),
      });
      names.push(member.name);
    }
    x += w;
  }
  return { nodes, names };
}

// ---------------------------------------------------------------------------
// The whole header

export interface RecipeHeaderInput {
  width: number;
  height: number;
  /** Ingredient names, for the stencil. */
  ingredients: string[];
  cast: CastMember[];
  /** Where the family stands. Leave out for a stencil-only band. */
  scene?: SceneBox | null;
  /** Who added the recipe: they're the one cooking. */
  cookId?: string | null;
  /** Usually the recipe id, so a recipe keeps its header. */
  seed: string;
  tint?: RecipeTintName;
  sceneKind?: RecipeScene;
}

export interface RecipeHeaderArt {
  tint: RecipeTint;
  nodes: AvatarNode[];
  /** Who is in the scene, for a screen reader label. */
  names: string[];
}

/** Picks a tint from the recipe, so it stays the same everywhere. */
export function recipeTint(seed: string): RecipeTintName {
  const names = Object.keys(RECIPE_TINTS) as RecipeTintName[];
  return names[hash(`tint:${seed}`) % names.length]!;
}

export function recipeHeaderArt(input: RecipeHeaderInput): RecipeHeaderArt {
  const tint = RECIPE_TINTS[input.tint ?? recipeTint(input.seed)];
  const groundTop = input.scene ? input.scene.y + input.scene.height : input.height;
  const nodes: AvatarNode[] = [
    rect(0, 0, input.width, input.height, 0, tint.background),
    ...stencilShapes(recipeMotifs(input.ingredients), input.width, input.height, tint, input.seed),
  ];
  let names: string[] = [];
  if (input.scene) {
    nodes.push(rect(0, groundTop, input.width, Math.max(0, input.height - groundTop), 0, tint.ground));
    const scene = sceneShapes(input.cast, input.scene, tint, { cookId: input.cookId, seed: input.seed, scene: input.sceneKind });
    nodes.push(...scene.nodes);
    names = scene.names;
  }
  return { tint, nodes, names };
}

/** "Robin, Sam and Biscuit" */
export function namesLabel(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

function round(n: number, places = 2): number {
  const f = 10 ** places;
  return Math.round(n * f) / f;
}
