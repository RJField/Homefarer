import { avatarShapes, defaultAvatar, type Avatar, type AvatarHeld, type AvatarMood, type AvatarNode, type AvatarPose } from "./avatar";
import { mix, type ScenePlace } from "./scene-styles";
import { matchMotif, STENCIL_LIBRARY, type MotifRole, type MotifShape, type StencilMotif } from "./stencil-motifs";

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
  /**
   * A soft outline around each figure, like a sticker, so dark hair on a dark
   * band (or a white dog on a pale one) still stands out. None when left out.
   */
  outline?: string;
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
// Ingredient stencil (the motifs themselves live in stencil-motifs.ts)

/** The motif for one ingredient, or null when nothing fits it. */
export function motifFor(ingredient: string): StencilMotif | null {
  return matchMotif(ingredient)?.motif ?? null;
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
const rect = (x: number, y: number, width: number, height: number, rx: number, fill: string): AvatarNode => ({ tag: "rect", x, y, width, height, rx, fill });

const MOTIFS_BY_ID = new Map<string, readonly MotifShape[]>(STENCIL_LIBRARY.map((m) => [m.id, m.shapes]));

/**
 * One stencil motif, centred on 0,0 and about 36 units across, in the
 * stencil color `s` with cut-out lines in `c` (the band's own color).
 */
export function motifShapes(motif: StencilMotif, s: string, c: string): AvatarNode[] {
  const color = (role: MotifRole) => (role === "s" ? s : c);
  return (MOTIFS_BY_ID.get(motif) ?? []).map((shape): AvatarNode => {
    switch (shape.tag) {
      case "path":
        return {
          tag: "path",
          d: shape.d,
          fill: shape.fill === "none" ? "none" : color(shape.fill),
          ...(shape.stroke ? { stroke: color(shape.stroke), strokeWidth: shape.strokeWidth ?? 1 } : {}),
        };
      case "circle":
        return { ...shape, fill: color(shape.fill) };
      case "ellipse":
        return { ...shape, fill: color(shape.fill) };
      case "rect":
        return { ...shape, fill: color(shape.fill) };
    }
  });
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
/** Every scene: the recipe ones, and "hangout", the whole household together (Home). */
export const SCENE_KINDS = [...RECIPE_SCENES, "hangout"] as const;
export type SceneKind = (typeof SCENE_KINDS)[number];
type Prop = "stove" | "table" | "ball";

interface Actor {
  member: CastMember;
  mood: AvatarMood;
  pose: AvatarPose;
  flip: boolean;
  held?: AvatarHeld;
}

type Slot = { kind: "actor"; actor: Actor; width: number } | { kind: "prop"; prop: Prop; width: number };

/** Widths, as a share of the scene's height, that each kind of slot takes. */
const WIDTH = { adult: 0.44, kid: 0.34, pet: 0.44, stove: 0.62, table: 0.78, ball: 0.2 } as const;
/** Pets are drawn smaller than people. */
const PET_SCALE = 0.6;

/**
 * The poses and moods each part in a scene can take. Which one someone gets comes from the scene's seed (the
 * household and the day for the rooms, the recipe for a recipe's header), so the same scene looks the same all day
 * and on everyone's phones, but the rooms and recipes don't all look alike.
 */
const POSES = {
  /** The first one in: says hello, or stands ready. */
  greet: ["wave", "hips", "wave", "cross", "clap"],
  /** Anyone in the middle, helping or watching. */
  help: ["hold", "clap", "hips", "think", "shrug", "cross"],
  /** The one nearest the thing everyone's looking at. */
  show: ["point", "point", "wave", "clap", "hips"],
  kid: ["up", "clap", "up", "wave", "shrug"],
} as const satisfies Record<string, readonly AvatarPose[]>;
const MOODS = {
  grown: ["happy", "joy", "wink"],
  kid: ["joy", "wow", "happy", "wink"],
  pet: ["wow", "happy", "joy"],
  /** In the bedroom, someone is always a bit sleepy. */
  sleepy: ["sleepy", "happy", "sleepy", "wink"],
} as const satisfies Record<string, readonly AvatarMood[]>;

/** Something a person is doing: a pose, and maybe something in their hands. */
export interface Activity {
  pose: AvatarPose;
  held?: AvatarHeld;
}
const act = (pose: AvatarPose, held?: AvatarHeld): Activity => (held ? { pose, held } : { pose });

/**
 * What people get up to in each room, so a room's scene shows the room being lived in: stirring the pot in the
 * kitchen, a list and a jar in the pantry, the laundry basket in the utility room, a book and a mug on the sofa.
 * `cook` is the one at the stove. Who does what is picked by the scene's seed (the household, the room and the day),
 * so it changes from day to day but holds still all day, and nobody in a room does the same thing as someone else.
 */
export interface RoomActivities {
  grown: readonly Activity[];
  kid: readonly Activity[];
  cook?: readonly Activity[];
}
export const ROOM_ACTIVITIES: Record<RoomSceneRoom | ScenePlace, RoomActivities> = {
  kitchen: {
    cook: [act("push", "spoon"), act("push", "spoon"), act("point", "spoon"), act("hold", "bowl")],
    grown: [act("hold", "plate"), act("hold", "bowl"), act("think", "mug"), act("wave"), act("clap"), act("point"), act("hips"), act("cross")],
    kid: [act("up"), act("clap"), act("hold", "bowl"), act("wave"), act("hold", "plate")],
  },
  pantry: {
    grown: [act("point", "list"), act("up", "jar"), act("wave", "jar"), act("down", "tote"), act("think", "list"), act("hips"), act("cross")],
    kid: [act("up", "jar"), act("down", "tote"), act("point"), act("clap"), act("wave")],
  },
  utility: {
    grown: [act("hold", "basket"), act("hold", "towels"), act("push"), act("up", "duster"), act("hips"), act("shrug")],
    kid: [act("hold", "towels"), act("hold", "basket"), act("up", "duster"), act("clap"), act("wave")],
  },
  living: {
    grown: [act("hold", "book"), act("think", "mug"), act("point", "remote"), act("hold", "cushion"), act("wave"), act("cross"), act("clap")],
    kid: [act("up"), act("hold", "book"), act("hold", "cushion"), act("point", "remote"), act("clap")],
  },
  hallway: {
    grown: [act("wave"), act("down", "tote"), act("hold", "basket"), act("hips"), act("point")],
    kid: [act("wave"), act("up"), act("down", "tote"), act("clap")],
  },
  dining: {
    grown: [act("hold", "plate"), act("hold", "bowl"), act("think", "mug"), act("clap"), act("wave")],
    kid: [act("up"), act("clap"), act("hold", "plate"), act("wave")],
  },
  garden: {
    grown: [act("hold", "basket"), act("hips"), act("point"), act("think", "mug"), act("wave")],
    kid: [act("up"), act("point"), act("hold", "basket"), act("clap")],
  },
  market: {
    grown: [act("down", "tote"), act("point", "list"), act("wave", "jar"), act("think", "list"), act("hips")],
    kid: [act("down", "tote"), act("up", "jar"), act("point"), act("clap")],
  },
  study: {
    grown: [act("hold", "book"), act("think", "mug"), act("think"), act("point", "list"), act("cross")],
    kid: [act("hold", "book"), act("up"), act("think"), act("clap")],
  },
  bedroom: {
    grown: [act("hold", "book"), act("think", "mug"), act("up"), act("hold", "cushion"), act("cross")],
    kid: [act("up"), act("hold", "cushion"), act("hold", "book"), act("clap")],
  },
};

/**
 * Hands out activities from `activities` for one scene: each call picks for the next person, by the seed, and skips
 * anything someone in the scene is already doing.
 */
function activityPicker(activities: RoomActivities, seed: number | string) {
  const used = new Set<string>();
  let n = 0;
  return (role: "cook" | "grown" | "kid"): Activity => {
    const pool = role === "cook" ? (activities.cook ?? [act("hold")]) : activities[role];
    const start = mix(hash(`${role}:${n++}:${seed}`)) % pool.length;
    for (let i = 0; i < pool.length; i++) {
      const a = pool[(start + i) % pool.length]!;
      const key = `${a.pose}:${a.held ?? ""}`;
      if (!used.has(key)) {
        used.add(key);
        return a;
      }
    }
    return pool[start]!;
  };
}

/** One of `from`, picked by the seed and the part's own `salt`. */
function choose<T>(from: readonly T[], seed: number | string, salt: string): T {
  return from[mix(hash(`${salt}:${seed}`)) % from.length]!;
}

function propShapes(prop: Prop, tint: RecipeTint): AvatarNode[] {
  // Drawn on a 0..120 × 0..94 grid with the floor at y = 94.
  if (prop === "ball") {
    return [
      circle(60, 34, 60, "#E2524A"),
      p("M8 4Q60 30 112 4Q116 14 117 24Q60 52 3 24Q4 14 8 4Z", "#FFFFFF"),
      circle(38, 10, 9, "#FFFFFF"),
    ];
  }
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
 * `count` of `members`. When there are more than fit, which ones make it in
 * is down to the seed, so a big household takes turns: the same seed always
 * picks the same ones, and a different seed (another recipe, another day)
 * picks others. Those picked come back in a shuffled order too, so who
 * stands where changes as well; the layout rules (kids in the middle, and so
 * on) still apply on top.
 */
export function pickCast<T>(members: T[], count: number, seed: number): T[] {
  if (members.length <= count) return members;
  // A seeded shuffle (mulberry32 driving Fisher-Yates), then the first `count`.
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const order = members.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return order.slice(0, count).map((i) => members[i]!);
}

/** How many people and pets each scene fits. */
export const SCENE_LIMITS: Record<SceneKind, { people: number; pets: number }> = {
  stove: { people: 3, pets: 2 },
  table: { people: 3, pets: 2 },
  hangout: { people: 5, pets: 3 },
};

/**
 * Who stands where. A recipe scene fits three people and two pets. The cook
 * (the person who added the recipe) is always in it when they're in the
 * cast; when there are more people or pets than fit, the seed picks who else
 * gets a spot.
 */
function arrange(cast: CastMember[], scene: SceneKind, cookId: string | null, seed: number, activities?: RoomActivities): Slot[] {
  const limits = SCENE_LIMITS[scene];
  const people = cast.filter((m) => !isPet(m));
  const pets = pickCast(cast.filter(isPet), limits.pets, hash(`pets:${seed}`));
  const width = (m: CastMember) => (isPet(m) ? WIDTH.pet : m.avatar.kind === "kid" ? WIDTH.kid : WIDTH.adult);
  // In a room, what people are doing comes from the room; elsewhere, the scene's own poses.
  const pickActivity = activities ? activityPicker(activities, seed) : null;
  const actor = (member: CastMember, mood: AvatarMood, pose: AvatarPose, flip = false, role?: "cook" | "grown" | "kid"): Slot => {
    const doing = pickActivity && !isPet(member) ? pickActivity(role ?? (member.avatar.kind === "kid" ? "kid" : "grown")) : null;
    return {
      kind: "actor",
      actor: { member, mood, pose: doing?.pose ?? pose, flip, ...(doing?.held ? { held: doing.held } : {}) },
      width: width(member),
    };
  };
  const slots: Slot[] = [];

  if (scene === "hangout") return hangout(pickCast(people, limits.people, hash(`people:${seed}`)), pets, actor, seed);

  const cook = people.find((m) => m.id === cookId) ?? people[0];
  const others = pickCast(
    people.filter((m) => m !== cook),
    limits.people - 1,
    hash(`people:${seed}`),
  );

  if (scene === "stove") {
    // Helpers to the left, the cook at the pot, pets on the other side looking up at it.
    others.forEach((m, i) => {
      const kid = m.avatar.kind === "kid";
      slots.push(actor(m, choose(kid ? MOODS.kid : MOODS.grown, seed, `stove-mood${i}`), choose(kid ? POSES.kid : i % 2 ? POSES.show : POSES.greet, seed, `stove${i}`)));
    });
    if (cook) slots.push(actor(cook, choose(MOODS.grown, seed, "cook-mood"), "hold", false, "cook"));
    slots.push({ kind: "prop", prop: "stove", width: WIDTH.stove });
    pets.forEach((m, i) => slots.push(actor(m, choose(MOODS.pet, seed, `stove-pet${i}`), "down", true)));
  } else {
    // Round the table: the cook and one other on the left, the rest and the pets on the right.
    const left = [cook, others[0]].filter((m): m is CastMember => !!m);
    const right = others.slice(1);
    left.forEach((m, i) => {
      const kid = m.avatar.kind === "kid";
      slots.push(actor(m, choose(kid ? MOODS.kid : MOODS.grown, seed, `table-mood${i}`), choose(kid ? POSES.kid : i === 0 ? POSES.show : POSES.greet, seed, `table${i}`)));
    });
    slots.push({ kind: "prop", prop: "table", width: WIDTH.table });
    right.forEach((m, i) => {
      const kid = m.avatar.kind === "kid";
      slots.push(actor(m, choose(kid ? MOODS.kid : MOODS.grown, seed, `table-right-mood${i}`), choose(kid ? POSES.kid : POSES.greet, seed, `table-right${i}`), true));
    });
    pets.forEach((m, i) => slots.push(actor(m, choose(MOODS.pet, seed, `table-pet${i}`), "down", true)));
  }
  // A scene with only a prop says nothing.
  return slots.some((s) => s.kind === "actor") ? slots : [];
}

/**
 * The whole household together: grown-ups at the ends saying hello and
 * showing off the pets, the kids in the middle cheering, and the pets on the right, turned to face
 * everyone, playing with a ball. Up to five people and three pets, already
 * picked by the caller when there are more.
 */
function hangout(
  people: CastMember[],
  pets: CastMember[],
  actor: (member: CastMember, mood: AvatarMood, pose: AvatarPose, flip?: boolean) => Slot,
  seed: number,
): Slot[] {
  const adults = people.filter((m) => m.avatar.kind !== "kid");
  const kids = people.filter((m) => m.avatar.kind === "kid");
  const [first, ...restAdults] = adults;
  const order = [first, ...kids, ...restAdults].filter((m): m is CastMember => !!m);
  const last = order.length - 1;
  const slots = order.map((m, i) => {
    if (m.avatar.kind === "kid") return actor(m, choose(MOODS.kid, seed, `kid-mood${i}`), choose(POSES.kid, seed, `kid${i}`));
    if (i === 0) return actor(m, choose(MOODS.grown, seed, "first-mood"), choose(POSES.greet, seed, "first"));
    // The one nearest the pets shows them off; anyone between holds on, claps, has a think or shrugs.
    if (i === last) return actor(m, choose(MOODS.grown, seed, "last-mood"), choose(pets.length ? POSES.show : POSES.greet, seed, "last"));
    return actor(m, choose(MOODS.grown, seed, `mid-mood${i}`), choose(POSES.help, seed, `mid${i}`));
  });
  if (pets.length) slots.push({ kind: "prop", prop: "ball", width: WIDTH.ball });
  pets.forEach((m, i) => slots.push(actor(m, choose(MOODS.pet, seed, `pet-mood${i}`), "down", true)));
  return slots.some((s) => s.kind === "actor") ? slots : [];
}

/** A little four-point sparkle, for the Home band's wallpaper. */
const SPARKLE = "M0 -5Q1 -1 5 0Q1 1 0 5Q-1 1 -5 0Q-1 -1 0 -5Z";

/** How far the outline reaches past a figure, in avatar units (a figure is 120 across). */
const OUTLINE = 3.5;

/** Every shape grown by `w` and filled with `color`: drawn under a figure, it outlines it. */
export function outlineShapes(nodes: AvatarNode[], color: string, w = OUTLINE): AvatarNode[] {
  return nodes.map((n): AvatarNode => {
    switch (n.tag) {
      case "g":
        return { ...n, children: outlineShapes(n.children, color, w) };
      case "path":
        return { tag: "path", d: n.d, fill: n.fill === "none" ? "none" : color, stroke: color, strokeWidth: (n.stroke ? (n.strokeWidth ?? 1) : 0) + w * 2 };
      case "circle":
        return { tag: "circle", cx: n.cx, cy: n.cy, r: n.r + w, fill: color };
      case "rect":
        return { tag: "rect", x: n.x - w, y: n.y - w, width: n.width + w * 2, height: n.height + w * 2, rx: n.rx + w, fill: color };
      case "ellipse":
        return { tag: "ellipse", cx: n.cx, cy: n.cy, rx: n.rx + w, ry: n.ry + w, fill: color };
    }
  });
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
  options: { scene?: SceneKind; cookId?: string | null; seed?: string; align?: "right" | "center"; activities?: RoomActivities } = {},
): { nodes: AvatarNode[]; names: string[] } {
  const seed = hash(options.seed ?? "");
  const scene = options.scene ?? RECIPE_SCENES[seed % RECIPE_SCENES.length]!;
  const slots = arrange(cast, scene, options.cookId ?? null, seed, options.activities);
  if (slots.length === 0) return { nodes: [], names: [] };

  const total = slots.reduce((sum, s) => sum + s.width, 0);
  // An avatar is drawn in a square `size` wide; the figure stands at y = 116 of 120.
  // The hangout keeps a little headroom so the band doesn't look crowded.
  const size = Math.min(box.height * (scene === "hangout" ? 0.84 : 1.02), box.width / total);
  const ground = box.y + box.height;
  let x = options.align === "center" ? box.x + (box.width - total * size) / 2 : box.x + box.width - total * size;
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
        children: withOutline(propShapes(slot.prop, tint), tint),
      });
    } else {
      const { member, mood, pose, flip, held } = slot.actor;
      const k = (size / 120) * (isPet(member) ? PET_SCALE : 1);
      nodes.push({
        tag: "g",
        transform: `translate(${round(centre - 60 * k)} ${round(ground - 116 * k)}) scale(${round(k, 4)})`,
        children: withOutline(avatarShapes(member.avatar, { mood, pose, flip, held }), tint),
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
  sceneKind?: SceneKind;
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

function withOutline(nodes: AvatarNode[], tint: RecipeTint): AvatarNode[] {
  return tint.outline ? [...outlineShapes(nodes, tint.outline), ...nodes] : nodes;
}

function round(n: number, places = 2): number {
  const f = 10 ** places;
  return Math.round(n * f) / f;
}

// ---------------------------------------------------------------------------
// The household together, for Home

/**
 * The household hanging out together, on a soft band sprinkled with tiny
 * sparkles: the framed scene at the top of Home. Nothing in it is romantic,
 * since who ends up side by side is down to chance (housemates, a parent and
 * a teen, ...). The tint follows the
 * household id, so it stays the same, unless the caller passes its own colors
 * (the app does, so the band matches the theme and light or dark mode).
 */
export function familySceneArt(input: {
  width: number;
  height: number;
  cast: CastMember[];
  seed: string;
  tint?: RecipeTintName | RecipeTint;
  /**
   * Changes who's in it when the household is bigger than the scene (five
   * people, three pets), without changing the colors. The app passes the
   * date, so a big household takes turns day by day.
   */
  rotation?: string;
}): RecipeHeaderArt {
  const tint = typeof input.tint === "object" ? input.tint : RECIPE_TINTS[input.tint ?? recipeTint(input.seed)];
  const ground = 10;
  const nodes: AvatarNode[] = [rect(0, 0, input.width, input.height, 0, tint.background)];
  // A sparse sprinkle of sparkles and dots, like wallpaper.
  for (let y = 10, row = 0; y < input.height - ground; y += 26, row++) {
    for (let x = row % 2 ? 22 : 8; x < input.width; x += 44) {
      nodes.push(
        (x + y) % 3 === 0
          ? { tag: "g", transform: `translate(${x} ${y}) scale(0.9)`, children: [p(SPARKLE, tint.stencil)] }
          : circle(x, y, 2.2, tint.stencil),
      );
    }
  }
  nodes.push(rect(0, input.height - ground, input.width, ground, 0, tint.ground));
  const scene = sceneShapes(
    input.cast,
    { x: 8, y: 6, width: input.width - 16, height: input.height - ground - 6 },
    tint,
    { scene: "hangout", seed: input.rotation ? `${input.seed}:${input.rotation}` : input.seed, align: "center" },
  );
  nodes.push(...scene.nodes);
  return { tint, nodes, names: scene.names };
}

// ---------------------------------------------------------------------------
// The household in the app's rooms

/** The rooms of the app, as painted: each scene is drawn on a 600 × 200 grid with the floor at y = 184. */
export const ROOM_SCENE_ROOMS = ["kitchen", "pantry", "utility", "living"] as const;
export type RoomSceneRoom = (typeof ROOM_SCENE_ROOMS)[number];
export const ROOM_SCENE = { width: 600, height: 200, floor: 184 } as const;

/** How many of the household each room's scene holds: two grown-ups, a child and a pet. */
export const ROOM_SCENE_LIMITS = { adults: 2, kids: 1, pets: 1 } as const;

/**
 * The household's own people and pets in a room's scene, drawn over the painted room (which has no one in it).
 * Every room holds up to two grown-ups, one child and one pet. When the household has more, it takes turns:
 * `rotation` (the app passes the date) and the room both feed the seed, so the rooms show different people on the
 * same day and the same people all day. Nothing here is romantic: there are no hearts, and nobody is paired up.
 *
 * Everyone stands between x = 100 and 500 of the 600-wide scene, so a frame cropped to 2:1 still shows them whole.
 */
export function roomSceneArt(input: {
  /** One of the four rooms, or one of the extra places, which lay the household out like the pantry. */
  room: RoomSceneRoom | ScenePlace;
  cast: CastMember[];
  /** Usually the household id. */
  seed: string;
  rotation?: string;
  /** Small marks such as the steam over the pot. */
  ink?: string;
}): { nodes: AvatarNode[]; names: string[] } {
  const { room } = input;
  const seed = `${input.seed}:${room}${input.rotation ? `:${input.rotation}` : ""}`;
  const pick = (from: CastMember[], count: number, salt: string) => pickCast(from, count, hash(`${salt}:${seed}`));
  const adults = pick(input.cast.filter((m) => !isPet(m) && m.avatar.kind !== "kid"), ROOM_SCENE_LIMITS.adults, "adults");
  const [kid] = pick(input.cast.filter((m) => m.avatar.kind === "kid"), ROOM_SCENE_LIMITS.kids, "kids");
  const [pet] = pick(input.cast.filter(isPet), ROOM_SCENE_LIMITS.pets, "pets");
  const tint: RecipeTint = { background: "none", stencil: "none", ink: input.ink ?? "#FFFFFF", ground: "none" };
  const { floor } = ROOM_SCENE;
  const tall = floor - 8;
  const present = (...members: (CastMember | undefined)[]) => members.filter((m): m is CastMember => !!m);

  if (room === "living") {
    // Together on and in front of the sofa: grown-ups at the ends, the child between them, the pet with a ball.
    return sceneShapes(present(...adults, kid, pet), { x: 60, y: floor - tall * 0.86, width: 480, height: tall * 0.86 + 2 }, tint, {
      scene: "hangout",
      seed,
      align: "center",
      activities: ROOM_ACTIVITIES.living,
    });
  }
  if (room === "kitchen") {
    // One grown-up cooks (or the child, when there's no grown-up); the others help, and the pet watches the pot.
    const cook = adults[0] ?? kid;
    return sceneShapes(present(cook, adults[1], kid !== cook ? kid : undefined, pet), { x: 120, y: floor - tall * 0.92, width: 360, height: tall * 0.92 + 2 }, tint, {
      scene: "stove",
      cookId: cook?.id ?? null,
      seed,
      align: "center",
      activities: ROOM_ACTIVITIES.kitchen,
    });
  }

  // The pantry, the utility room and the extra places: the furniture stands right of centre, and the household in a row on the left,
  // the child between the grown-ups and the pet at the end, nearest the fridge or the washer.
  const [first, second] = adults;
  const row: { member: CastMember; mood: AvatarMood; pose: AvatarPose; flip: boolean; held?: AvatarHeld }[] = [];
  const sleepy = room === "bedroom";
  const pickActivity = activityPicker(ROOM_ACTIVITIES[room], seed);
  // What each person is doing comes from the room. Someone may turn the other way for the day, unless they're
  // pointing or reaching towards the furniture on the right.
  const person = (member: CastMember, mood: AvatarMood, salt: string) => {
    const doing = pickActivity(member.avatar.kind === "kid" ? "kid" : "grown");
    const towards = doing.pose === "point" || doing.pose === "push";
    row.push({ member, mood, pose: doing.pose, held: doing.held, flip: !towards && choose([false, false, true], seed, `${salt}-flip`) });
  };
  if (first) person(first, choose(sleepy ? MOODS.sleepy : MOODS.grown, seed, "first-mood"), "first");
  if (kid) person(kid, choose(sleepy ? MOODS.sleepy : MOODS.kid, seed, "kid-mood"), "kid");
  if (second) person(second, choose(MOODS.grown, seed, "second-mood"), "second");
  if (pet) {
    // The pet trots ahead to the furniture some days, and hangs back at the other end on others.
    // In the utility room, some days the pet has made off with a sock, and looks very pleased about it.
    const thief = room === "utility" && choose([true, false, false], seed, "pet-sock");
    const entry = {
      member: pet,
      mood: thief ? choose(["wink", "happy"] as const, seed, "pet-mood") : choose(sleepy ? MOODS.sleepy : MOODS.pet, seed, "pet-mood"),
      pose: "down" as AvatarPose,
      flip: choose([false, false, true], seed, "pet-flip"),
      ...(thief ? { held: "sock" as AvatarHeld } : {}),
    };
    if (choose([true, true, false], seed, "pet-end")) row.push(entry);
    else row.unshift({ ...entry, flip: !entry.flip });
  }
  if (!row.length) return { nodes: [], names: [] };
  const zone = { x: 112, width: 212 };
  const share = (m: CastMember) => (isPet(m) ? WIDTH.pet : m.avatar.kind === "kid" ? WIDTH.kid : WIDTH.adult);
  const total = row.reduce((sum, r) => sum + share(r.member), 0);
  const size = Math.min(tall * 0.86, zone.width / total);
  let x = zone.x + (zone.width - total * size) / 2;
  const nodes: AvatarNode[] = [];
  const names: string[] = [];
  for (const { member, mood, pose, flip, held } of row) {
    const w = share(member) * size;
    const k = (size / 120) * (isPet(member) ? PET_SCALE : 1);
    nodes.push({
      tag: "g",
      transform: `translate(${round(x + w / 2 - 60 * k)} ${round(floor - 116 * k)}) scale(${round(k, 4)})`,
      children: avatarShapes(member.avatar, { mood, pose, flip, held }),
    });
    names.push(member.name);
    x += w;
  }
  return { nodes, names };
}
