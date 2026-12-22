import { avatarShapes, type Avatar, type AvatarMood, type AvatarNode, type AvatarPose } from "./avatar";
import type { CookScene } from "./cook-mode";
import { outlineShapes, pickCast, type CastMember } from "./recipe-art";

/**
 * The kitchen scenes in cook mode, drawn in the same poster style as the
 * recipe headers and the rooms. Whoever is cooking is always the one doing
 * the cooking: gathering, chopping, stirring, minding the timer, bringing
 * the plates. The rest of the household helps, watches or cheers, and the
 * pets do what pets do.
 *
 * Every scene is drawn on a 360 × 150 grid with the floor at y = 142.
 */

export const COOK_SCENE = { width: 360, height: 150 } as const;
const W = COOK_SCENE.width;
const H = COOK_SCENE.height;
const F = 142;
/** Counters are this tall, so a grown-up's hands rest on them. */
const COUNTER = 46;
const TOP = F - COUNTER;

/** The scene's colours, from the theme: it sits on the page like any other card. */
export interface CookSceneTint {
  wall: string;
  /** The tiles behind the counters, a little darker than the wall. */
  tile: string;
  ground: string;
  /** A soft line round each figure, so dark hair stays visible in dark mode. */
  outline: string;
  /** Steam and small marks. */
  ink: string;
  /** Out of the window: an evening glow, or the night in dark mode. */
  night: boolean;
}

/** Who's in the scenes. `cook` does the cooking; the rest are in `others`, `floorPet` and `perchPet`. */
export interface CookCast {
  cook: Avatar;
  others: Avatar[];
  /** A pet on the floor: the first dog, or a second cat. */
  floorPet: Avatar | null;
  /** A pet up on the counter or the windowsill: the first cat. */
  perchPet: Avatar | null;
  /** Everyone in the scenes, for a screen reader. */
  names: string[];
}

const isPet = (a: Avatar) => a.kind === "dog" || a.kind === "cat";

/**
 * The cast from the household: the cook, then the others in an order that's steady for the recipe, and a pet or two.
 * A household of one gets a scene with just them (and their pets).
 */
export function cookCast(cast: readonly CastMember[], cookId: string, seed: string): CookCast | null {
  const cook = cast.find((m) => m.id === cookId && !isPet(m.avatar));
  if (!cook) return null;
  const people = cast.filter((m) => m !== cook && !isPet(m.avatar));
  const others = pickCast(people, people.length, seedOf(seed));
  const cats = cast.filter((m) => m.avatar.kind === "cat");
  const dogs = cast.filter((m) => m.avatar.kind === "dog");
  const perch = cats[0] ?? null;
  const floor = dogs[0] ?? cats[1] ?? null;
  return {
    cook: cook.avatar,
    others: others.map((m) => m.avatar),
    floorPet: floor?.avatar ?? null,
    perchPet: perch?.avatar ?? null,
    names: [cook, ...others.slice(0, 2), ...[floor, perch].filter((m): m is CastMember => !!m)].map((m) => m.name),
  };
}

function seedOf(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return h >>> 0;
}

// ---------------------------------------------------------------------------
// Shapes

const p = (d: string, fill: string): AvatarNode => ({ tag: "path", d, fill });
const line = (d: string, stroke: string, strokeWidth: number): AvatarNode => ({ tag: "path", d, fill: "none", stroke, strokeWidth });
const rect = (x: number, y: number, width: number, height: number, rx: number, fill: string): AvatarNode => ({ tag: "rect", x, y, width, height, rx, fill });
const circle = (cx: number, cy: number, r: number, fill: string, opacity?: number): AvatarNode =>
  opacity === undefined ? { tag: "circle", cx, cy, r, fill } : { tag: "circle", cx, cy, r, fill, opacity };
const ellipse = (cx: number, cy: number, rx: number, ry: number, fill: string): AvatarNode => ({ tag: "ellipse", cx, cy, rx, ry, fill });
const g = (transform: string, children: AvatarNode[]): AvatarNode => ({ tag: "g", transform, children });

const WOOD = "#B99B7C";
const CUPBOARD = "#DCC9B3";
const CUPBOARD_LINE = "#C7B096";
const HANDLE = "#A88A6B";
const IRON = "#3B414C";
const IRON_DARK = "#2A2F37";
const BROWN = "#9C6B43";
const TOMATO = "#C8402F";
const BASIL = "#5E9A47";
const GARLIC = "#F4ECDD";
const CHEESE = "#F2C94C";
const WHITE = "#FFFFFF";

/** A cast member standing on `floor` (the scene's floor unless said), centred on x. */
function figure(
  t: CookSceneTint,
  a: Avatar,
  x: number,
  o: { pose?: AvatarPose; mood?: AvatarMood; flip?: boolean; floor?: number; held?: AvatarNode[]; behind?: boolean } = {},
): AvatarNode {
  const k = isPet(a) ? 0.6 : 1;
  const kid = a.kind === "kid";
  // Behind a counter, grown-ups stand a touch back and kids are on a step stool, so they can reach.
  const floor = o.floor ?? (o.behind ? (kid ? F - 24 : F - 4) : F);
  const shapes = avatarShapes(a, { pose: o.pose ?? "down", mood: o.mood ?? "happy", flip: o.flip });
  let held = o.held ?? [];
  // Held things are drawn for a grown-up facing right; a kid's body is shrunk round the feet, and a flip mirrors them.
  if (held.length && kid) held = [g("translate(60 116) scale(0.74) translate(-60 -116)", held)];
  if (held.length && o.flip && !isPet(a)) held = [g("translate(120 0) scale(-1 1)", held)];
  return g(`translate(${r(x - 60 * k)} ${r(floor - 116 * k)}) scale(${k})`, [...outlineShapes(shapes, t.outline), ...shapes, ...held]);
}

const r = (n: number) => Math.round(n * 100) / 100;
const kidMood = (a: Avatar, grown: AvatarMood): AvatarMood => (a.kind === "kid" ? "joy" : grown);

// Things to hold, on the avatar's 120 grid. Hands are at (54, 73) and (66, 73) holding, and (96, 55) pushing.
const HELD = {
  tin: () => [g("translate(53 60)", tin(0, 18))],
  knife: () => [g("rotate(25 96 55)", [rect(90, 53, 10, 4, 1.5, "#3B2A22"), p("M100 53h18q-2 5 -18 4z", "#C9CED6")])],
  spoon: () => [line("M96 55L112 92", BROWN, 3.2), g("rotate(-25 113 95)", [ellipse(113, 95, 3.5, 5, BROWN)])],
  bowl: () => [g("translate(60 78)", bowl(0, 0, BASIL, 22))],
  plate: () => [g("translate(60 72)", plate(0, 0))],
  book: () => [
    g("translate(60 74)", [
      p("M-15 -4l15 3l15 -3v-14l-15 3l-15 -3z", "#9A4513"),
      p("M-13 -5l13 2.5v-13l-13 -2.5z", "#FFFDF8"),
      p("M13 -5l-13 2.5v-13l13 -2.5z", GARLIC),
    ]),
  ],
};

function backdrop(t: CookSceneTint, o: { window?: number; rail?: number; tiles?: [number, number]; lights?: boolean } = {}): AvatarNode[] {
  const out: AvatarNode[] = [rect(0, 0, W, H, 0, t.wall)];
  if (o.tiles) {
    const [x0, x1] = o.tiles;
    out.push(rect(x0, 62, x1 - x0, F - 62, 0, t.tile));
    const grout: string[] = [];
    for (let y = 72; y < F; y += 10) grout.push(`M${x0} ${y}H${x1}`);
    for (let x = x0 + 14; x < x1; x += 14) for (let y = 62; y < F; y += 20) grout.push(`M${x} ${y}v10M${x - 7} ${y + 10}v10`);
    out.push(line(grout.join(""), t.wall, 1.4));
  }
  if (o.window !== undefined) {
    const x = o.window;
    out.push(
      rect(x, 14, 64, 52, 6, "#C9A884"),
      rect(x + 4, 18, 56, 44, 3, t.night ? "#3A2E58" : "#F6C28B"),
      circle(x + 42, 34, 8, "#FFE2A8"),
      p(`M${x + 4} 54Q${x + 20} 44 ${x + 34} 52T${x + 60} 48V62H${x + 4}Z`, t.night ? "#4F5E3A" : "#93A86C"),
      rect(x + 30.5, 18, 3, 44, 0, "#C9A884"),
      rect(x - 3, 64, 70, 5, 2, WOOD),
    );
  }
  if (o.rail !== undefined) {
    const x = o.rail;
    out.push(
      rect(x, 22, 70, 3, 1.5, "#8C7660"),
      line(`M${x + 10} 25v10M${x + 42} 25v6`, "#8C7660", 1.5),
      ellipse(x + 10, 42, 5, 7, BROWN),
      line(`M${x + 26} 25v24`, "#5B6270", 2),
      rect(x + 21, 46, 10, 9, 2, "#5B6270"),
      circle(x + 42, 42, 11, "#C66A3A"),
      circle(x + 42, 42, 7.5, "#A9552C"),
      line(`M${x + 60} 25v22`, BROWN, 2.4),
      ellipse(x + 60, 50, 4, 5, BROWN),
    );
  }
  if (o.lights) {
    const bulbs = ["#FFC53D", "#FF7A2F", "#FFE6B0"];
    for (let i = 0; i < 9; i++) out.push(circle(20 + i * 40, 12 + (i % 2) * 4, 3.5, bulbs[i % 3]!));
  }
  out.push(rect(0, F, W, H - F, 0, t.ground));
  return out;
}

function counter(x: number, w: number): AvatarNode[] {
  const out: AvatarNode[] = [rect(x + 4, TOP + 6, w - 8, COUNTER - 6, 0, CUPBOARD), rect(x + 4, TOP + 6, w - 8, 5, 0, "#CFBCA6")];
  for (let i = 0; i < Math.floor((w - 8) / 40); i++) {
    const dx = x + 10 + i * 40;
    out.push(line(`M${dx} ${TOP + 14}h34v${COUNTER - 20}h-34z`, CUPBOARD_LINE, 1.5), rect(dx + 12, TOP + 18, 10, 2.5, 1.2, HANDLE));
  }
  out.push(rect(x, TOP, w, 7, 3, WOOD));
  return out;
}

function stove(x: number): AvatarNode[] {
  return [
    ...counter(x, 90),
    rect(x + 10, TOP + 12, 70, COUNTER - 16, 3, IRON_DARK),
    rect(x + 16, TOP + 20, 58, 16, 2, "#4A515E"),
    ...[0, 1, 2, 3].map((i) => circle(x + 20 + i * 17, TOP + 40, 2.6, WOOD)),
  ];
}

const board = (x: number, y: number) => [rect(x, y - 5, 46, 6, 3, "#C99A62"), circle(x + 41, y - 2, 1.6, "#A87A45")];
const garlic = (x: number, y: number) => [
  p(`M${x - 6} ${y}q0 -10 6 -12q6 2 6 12z`, GARLIC),
  line(`M${x} ${y - 12}v-4`, "#D9C9AE", 1.5),
  line(`M${x - 2} ${y}q-1 -7 2 -11`, "#DCCDB4", 1),
];
const slices = (x: number, y: number) => [0, 5, 10].map((d) => ellipse(x + d, y - 1.2, 2.4, 1.3, GARLIC));
const leaf = (x: number, y: number, turn: number) => g(`rotate(${turn} ${x} ${y})`, [p(`M${x - 5} ${y}q5 -5 10 0q-5 4 -10 0z`, BASIL)]);
function bowl(x: number, y: number, fill: string, w = 18): AvatarNode[] {
  return [
    p(`M${x - w / 2 + 1} ${y - 7}q${w / 2 - 1} -5 ${w - 2} 0z`, fill),
    p(`M${x - w / 2} ${y - 7}h${w}q-1 7 -${w / 2} 7q-${w / 2 - 1} 0 -${w / 2} -7z`, WHITE),
    rect(x - w / 2, y - 7.5, w, 1.6, 0.8, "#E4DCD0"),
  ];
}
const tin = (x: number, y: number) => [
  rect(x, y - 18, 13, 18, 2, TOMATO),
  rect(x, y - 13, 13, 8, 0, "#F3E3C4"),
  circle(x + 6.5, y - 9, 2.6, "#D9523A"),
  rect(x, y - 18, 13, 2, 1, "#AEB4BC"),
];
const pasta = (x: number, y: number) => [
  rect(x, y - 28, 14, 28, 1.5, "#2F5BA8"),
  rect(x + 2, y - 22, 10, 10, 1, "#F5E3A6"),
  line(`M${x + 4} ${y - 20}v6M${x + 7} ${y - 20}v6M${x + 10} ${y - 20}v6`, "#E2BE5A", 1),
];
const oil = (x: number, y: number) => [
  p(`M${x} ${y}v-20q0 -5 4 -7v-6h4v6q4 2 4 7v20z`, "#B7C46A"),
  rect(x + 4, y - 36, 4, 4, 1, "#3B2A22"),
  rect(x + 1, y - 15, 10, 8, 1, "#F7EBCF"),
];
function pot(x: number, y: number, steam: string): AvatarNode[] {
  return [
    line(`M${x - 6} ${y - 52}q-5 -7 0 -14M${x + 6} ${y - 54}q-5 -7 0 -14`, steam, 2),
    rect(x - 22, y - 30, 44, 30, 6, IRON),
    rect(x - 26, y - 34, 52, 6, 3, IRON_DARK),
    rect(x - 31, y - 26, 8, 4, 2, IRON_DARK),
    rect(x + 23, y - 26, 8, 4, 2, IRON_DARK),
    circle(x, y - 36, 3, IRON_DARK),
  ];
}
const pan = (x: number, y: number) => [
  p(`M${x - 24} ${y - 12}h48q-2 12 -24 12q-22 0 -24 -12z`, IRON_DARK),
  rect(x + 22, y - 11, 26, 4, 2, "#3B2A22"),
  p(`M${x - 20} ${y - 12}q20 -6 40 0`, "#D9523A"),
];
const fridge = (x: number) => [
  rect(x, 22, 58, F - 22, 7, "#E7E1D6"),
  rect(x, 64, 58, 2.5, 0, "#CFC6B7"),
  rect(x + 48, 34, 3.5, 20, 1.7, "#A8A091"),
  rect(x + 48, 74, 3.5, 26, 1.7, "#A8A091"),
  rect(x + 8, 30, 12, 8, 2, "#FFC53D"),
  rect(x + 22, 28, 10, 12, 2, "#2EC4B6"),
  rect(x + 10, 44, 22, 12, 1, WHITE),
  line(`M${x + 13} 48h16M${x + 13} 52h10`, "#B9B1A3", 1.2),
];
const jar = (x: number, y: number, fill: string, h = 14) => [
  rect(x, y - h, 11, h, 2.5, "#E9EEF0"),
  rect(x + 1.5, y - h + 5, 8, h - 6, 1.5, fill),
  rect(x - 0.5, y - h - 3, 12, 4, 1.5, BROWN),
];
function clock(x: number, y: number, size: number, frac: number): AvatarNode[] {
  const out = [rect(x - 3, y - size - 5, 6, 5, 1.5, IRON), circle(x, y, size + 2.5, IRON), circle(x, y, size, "#FFFDF8")];
  if (frac > 0) {
    const a = -Math.PI / 2 + frac * 2 * Math.PI;
    const reach = size * 0.78;
    out.push(p(`M${x} ${y}L${x} ${r(y - reach)}A${r(reach)} ${r(reach)} 0 ${frac > 0.5 ? 1 : 0} 1 ${r(x + reach * Math.cos(a))} ${r(y + reach * Math.sin(a))}Z`, "#B4572A"));
  }
  out.push(circle(x, y, 2, IRON));
  return out;
}
const sparkle = (x: number, y: number, s: number, c: string) => g(`translate(${x} ${y}) scale(${s})`, [p("M0 -5Q1 -1 5 0Q1 1 0 5Q-1 1 -5 0Q-1 -1 0 -5Z", c)]);
const plate = (x: number, y: number) => [
  ellipse(x, y - 2, 15, 3.5, WHITE),
  p(`M${x - 10} ${y - 4}q10 -10 20 0z`, "#E7B34A"),
  line(`M${x - 7} ${y - 6}q7 -6 14 0`, "#D9523A", 3),
  circle(x + 2, y - 9, 1.8, BASIL),
];
const table = (x: number, w: number) => [rect(x + 6, F - 40, 6, 40, 2, HANDLE), rect(x + w - 12, F - 40, 6, 40, 2, HANDLE), rect(x, F - 44, w, 7, 3, WOOD)];
const candle = (x: number, y: number) => [
  circle(x, y - 18, 10, "#FFC53D", 0.18),
  rect(x - 2.5, y - 14, 5, 14, 1, "#FFF3DC"),
  p(`M${x} ${y - 22}q4 4 0 7q-4 -3 0 -7z`, "#FFC53D"),
];
const stool = (x: number) => [rect(x - 16, F - 14, 32, 4, 2, BROWN), rect(x - 13, F - 11, 4, 11, 0, BROWN), rect(x + 9, F - 11, 4, 11, 0, BROWN)];

// ---------------------------------------------------------------------------
// The scenes

type Draw = (t: CookSceneTint, c: CookCast) => AvatarNode[];
const maybe = (a: Avatar | null | undefined, draw: (a: Avatar) => AvatarNode) => (a ? [draw(a)] : []);
const other = (c: CookCast, i: number) => c.others[i];

const SCENES: Record<CookScene, Draw> = {
  // Getting everything out: the cook at the fridge with a tin, someone pointing at what's missing, the cat inspecting.
  gather: (t, c) => [
    ...backdrop(t, { tiles: [90, 300] }),
    rect(110, 40, 130, 4, 2, WOOD),
    ...jar(118, 40, "#E7B34A"), ...jar(134, 40, TOMATO, 18), ...jar(150, 40, GARLIC, 12), ...jar(210, 40, "#7E9A5B"), ...jar(226, 40, "#3B2A22", 16),
    ...fridge(14),
    figure(t, c.cook, 102, { pose: "hold", held: HELD.tin() }),
    ...counter(140, 150),
    ...pasta(152, TOP), ...tin(172, TOP), ...tin(187, TOP), ...oil(206, TOP), ...garlic(229, TOP),
    ...maybe(c.perchPet, (a) => figure(t, a, 262, { floor: TOP + 1, mood: "wow", flip: true })),
    ...maybe(other(c, 0), (a) => figure(t, a, 322, { pose: "point", mood: "wow", flip: true })),
  ],
  // Mise en place: the cook chopping behind the counter, a helper with the herb bowl, the dog hoping something drops.
  chop: (t, c) => [
    ...backdrop(t, { window: 150, tiles: [110, 300] }),
    figure(t, c.cook, 196, { pose: "push", behind: true, held: HELD.knife() }),
    ...counter(110, 190),
    ...board(196, TOP), ...slices(206, TOP - 5), ...garlic(130, TOP), ...garlic(144, TOP),
    ...bowl(238, TOP, CHEESE), ...bowl(262, TOP, GARLIC), leaf(285, TOP - 1, 20), leaf(292, TOP - 1, -30),
    ...maybe(other(c, 0), (a) => figure(t, a, 330, { pose: "hold", mood: kidMood(a, "happy"), held: HELD.bowl() })),
    ...maybe(c.floorPet, (a) => figure(t, a, 60, { mood: "wow" })),
    sparkle(95, 70, 0.8, "#FFC53D"),
  ],
  // Prep done: everything in its bowl, the cook pleased behind the counter, everyone else cheering.
  prepped: (t, c) => [
    ...backdrop(t, { lights: true, tiles: [60, 300] }),
    figure(t, c.cook, 104, { pose: "hips", mood: "joy", behind: true }),
    ...maybe(other(c, 1), (a) => figure(t, a, 276, { pose: "up", mood: "joy", behind: true })),
    ...counter(60, 240),
    ...bowl(148, TOP, GARLIC), ...bowl(172, TOP, BASIL), ...bowl(196, TOP, CHEESE), ...bowl(220, TOP, TOMATO), ...pasta(238, TOP),
    ...maybe(other(c, 0), (a) => figure(t, a, 330, { pose: "clap", mood: "joy" })),
    ...maybe(c.perchPet ?? c.floorPet, (a) => figure(t, a, 26, { mood: "joy" })),
    sparkle(160, 36, 1.2, "#FFC53D"), sparkle(200, 22, 0.8, "#FF7A2F"), sparkle(120, 26, 0.9, "#2EC4B6"),
  ],
  // At the hob: the cook stirring (a kid on a stool), someone pointing at the clock, the cat asleep on the sill.
  simmer: (t, c) => [
    ...backdrop(t, { window: 236, tiles: [100, 300] }),
    ...clock(150, 36, 13, 0),
    ...(c.cook.kind === "kid" ? stool(96) : []),
    figure(t, c.cook, 96, { pose: "push", held: HELD.spoon(), floor: c.cook.kind === "kid" ? F - 14 : F }),
    ...stove(110), ...pan(158, TOP + 1), ...pot(184, TOP + 1, t.ink),
    ...counter(200, 100), ...tin(214, TOP), ...bowl(244, TOP, BASIL),
    ...maybe(c.perchPet, (a) => figure(t, a, 268, { floor: 70, mood: "sleepy", flip: true })),
    ...maybe(other(c, 0), (a) => figure(t, a, 324, { pose: "point", mood: "wow", flip: true })),
  ],
  // Waiting on a timer: the clock big on the wall, the cook keeping an eye on the pot, the dog asleep.
  waiting: (t, c) => [
    ...backdrop(t, { rail: 40, tiles: [120, 290] }),
    ...clock(210, 34, 18, 0.22),
    ...stove(130), ...pot(175, TOP + 1, t.ink), ...counter(220, 70),
    figure(t, c.cook, 262, { pose: "think" }),
    ...maybe(other(c, 0), (a) => figure(t, a, 318, { pose: a.kind === "kid" ? "up" : "cross", mood: kidMood(a, "wink") })),
    ...maybe(c.floorPet, (a) => figure(t, a, 64, { mood: "sleepy" })),
  ],
  // The whole recipe: the cook with the book, someone thinking it over.
  reading: (t, c) => [
    ...backdrop(t, { window: 30, tiles: [0, 360] }),
    figure(t, c.cook, 150, { pose: "hold", held: HELD.book() }),
    ...maybe(other(c, 0), (a) => figure(t, a, 210, { pose: "think" })),
    ...maybe(c.perchPet ?? c.floorPet, (a) => figure(t, a, 270, { flip: true })),
  ],
  // Stopping partway: the cook shrugs at the pot, someone waves.
  leaving: (t, c) => [
    ...backdrop(t, { rail: 160, tiles: [100, 300] }),
    ...maybe(other(c, 0), (a) => figure(t, a, 86, { pose: "wave" })),
    ...stove(130), ...pot(175, TOP + 1, t.ink),
    figure(t, c.cook, 262, { pose: "shrug", mood: "wow" }),
    ...maybe(c.floorPet, (a) => figure(t, a, 320, { mood: "wow", flip: true })),
  ],
  // The meal: the cook brings the plates, everyone else at the table.
  dinner: (t, c) => [
    ...backdrop(t, { window: 18, lights: true }),
    figure(t, c.cook, 110, { pose: "hold", mood: "joy", held: HELD.plate() }),
    ...table(140, 120), ...plate(166, F - 44), ...plate(234, F - 44),
    ellipse(200, F - 46, 18, 4, WHITE), p(`M184 ${F - 48}q16 -16 32 0z`, "#E7B34A"), line(`M190 ${F - 51}q10 -8 20 0`, "#D9523A", 3.5),
    ...candle(200, F - 64),
    ...maybe(other(c, 0), (a) => figure(t, a, 290, { pose: a.kind === "kid" ? "up" : "clap", mood: "joy", flip: true })),
    ...maybe(other(c, 1), (a) => figure(t, a, 330, { pose: a.kind === "kid" ? "up" : "clap", mood: "joy", flip: true })),
    ...maybe(c.floorPet, (a) => figure(t, a, 46, { mood: "joy" })),
    ...maybe(c.perchPet, (a) => figure(t, a, 255, { flip: true })),
  ],
};

/** A cook mode scene's shapes, on the COOK_SCENE grid. */
export function cookSceneShapes(scene: CookScene, cast: CookCast, tint: CookSceneTint): AvatarNode[] {
  return SCENES[scene](tint, cast);
}

// ---------------------------------------------------------------------------
// Guessing what someone wants to eat ("Let's build a recipe")

/** How close the cook is to knowing: puzzled at first, then warmer with each answer, until it comes to them. */
export const GUESS_STAGES = ["puzzled", "warmer", "close", "got_it"] as const;
export type GuessStage = (typeof GUESS_STAGES)[number];

const CLOUD = "#FFFDF8";
const cloud = (outline: string): AvatarNode[] => {
  const puffs: [number, number, number][] = [[-34, 4, 17], [-16, -12, 19], [8, -15, 21], [31, -5, 18], [30, 11, 14], [6, 13, 18], [-18, 14, 16]];
  return [...puffs.map(([x, y, s]) => circle(x, y, s + 1.4, outline)), ...puffs.map(([x, y, s]) => circle(x, y, s, CLOUD))];
};
const question = (x: number, y: number, s: number, c: string) =>
  g(`translate(${x} ${y}) scale(${s})`, [line("M-6 -7q0 -7 6.5 -7q6.5 0 6.5 6.5q0 4.5 -6.5 7.5v4", c, 3.6), circle(0.5, 10.5, 2.3, c)]);
/** A dish on its plate, bigger than the ones at dinner: still a guess (a pale shape), or the real thing. */
function dish(sure: boolean): AvatarNode[] {
  const pale = "#CDBFAA";
  return [
    ellipse(0, 12, 34, 7, sure ? "#E4DCD0" : "#EFE8DC"),
    ellipse(0, 10.5, 34, 7, sure ? "#F7F1E8" : "#F5EFE5"),
    p("M-23 9q23 -26 46 0q-23 7 -46 0z", sure ? "#E7B34A" : pale),
    ...(sure
      ? [line("M-15 5q15 -14 30 0", TOMATO, 5), circle(-8, 1, 2.6, "#F4ECDD"), circle(9, 2.5, 2.4, "#F4ECDD"), leaf(0, -4, -20), leaf(6, -3, 25)]
      : [question(0, 0, 0.62, "#7D6B55")]),
  ];
}

/** What the cook is thinking of, drawn round (0, 0): question marks, then a shape of a dish, then the dish. */
const THOUGHTS: Record<GuessStage, (t: CookSceneTint) => AvatarNode[]> = {
  puzzled: (t) => [...cloud(t.outline), question(0, 0, 1.5, "#9A4513"), question(-27, 3, 0.8, "#C9A884"), question(27, 1, 0.8, "#C9A884")],
  warmer: (t) => [...cloud(t.outline), ...jar(-31, 14, "#E7B34A", 16), ...garlic(-8, 14), ...tin(5, 14), question(30, 2, 0.95, "#9A4513")],
  close: (t) => [...cloud(t.outline), ...dish(false)],
  got_it: () => [
    ...Array.from({ length: 12 }, (_, i) => g(`rotate(${i * 30})`, [p("M-3.5 -34L0 -45L3.5 -34z", i % 2 ? "#FF9A3D" : "#FFC53D")])),
    circle(0, 0, 37, "#FFE9A8"),
    ...dish(true),
    line("M-9 -14q-4 -5 0 -10M3 -16q-4 -5 0 -10M14 -13q-4 -5 0 -10", "#C9A884", 1.8),
  ],
};

/** Where the thought floats on the scene, for the app to move it a little. */
export const GUESS_THOUGHT = { x: 222, y: 48 } as const;

const GUESS_CAST: Record<GuessStage, { cook: AvatarPose; mood: AvatarMood; helper: AvatarPose; helperMood: AvatarMood; pet: AvatarMood }> = {
  puzzled: { cook: "shrug", mood: "wow", helper: "think", helperMood: "happy", pet: "sleepy" },
  warmer: { cook: "think", mood: "happy", helper: "down", helperMood: "happy", pet: "happy" },
  close: { cook: "point", mood: "wink", helper: "hips", helperMood: "wow", pet: "wow" },
  got_it: { cook: "up", mood: "joy", helper: "clap", helperMood: "joy", pet: "joy" },
};

/**
 * The cook guessing what you'd like to eat. `scene` is the kitchen and everyone in it; `thought` is what's on the
 * cook's mind, on the same grid, apart so it can float. The counter fills up as the guess gets warmer.
 */
export function guessSceneShapes(stage: GuessStage, c: CookCast, t: CookSceneTint): { scene: AvatarNode[]; thought: AvatarNode[] } {
  const at = GUESS_STAGES.indexOf(stage);
  const how = GUESS_CAST[stage];
  const scene: AvatarNode[] = [
    ...backdrop(t, { window: 18, tiles: [70, 310], lights: stage === "got_it" }),
    figure(t, c.cook, 130, { pose: how.cook, mood: how.mood, behind: true }),
    ...counter(80, 210),
    ...board(178, TOP),
    ...(at >= 1 ? [...garlic(188, TOP - 5), ...oil(277, TOP)] : []),
    ...(at >= 2 ? [...tin(260, TOP), ...bowl(244, TOP, BASIL), ...slices(202, TOP - 5)] : []),
    ...(at >= 3 ? [...bowl(96, TOP, CHEESE), leaf(214, TOP - 6, 20)] : []),
    ...maybe(other(c, 0), (a) => figure(t, a, 326, { pose: a.kind === "kid" && at === 3 ? "up" : how.helper, mood: how.helperMood, flip: true })),
    ...maybe(c.floorPet ?? c.perchPet, (a) => figure(t, a, 42, { mood: how.pet })),
    ...(at === 3 ? [sparkle(290, 34, 1.3, "#FFC53D"), sparkle(168, 26, 1, "#2EC4B6"), sparkle(96, 30, 1.1, "#FF7A2F")] : []),
  ];
  const thought: AvatarNode[] = [
    ...(at < 3 ? [[158, 56, 3.2], [167, 52, 4.6]].flatMap(([x, y, s]) => [circle(x!, y!, s! + 1, t.outline), circle(x!, y!, s!, CLOUD)]) : []),
    g(`translate(${GUESS_THOUGHT.x} ${GUESS_THOUGHT.y})`, THOUGHTS[stage](t)),
  ];
  return { scene, thought };
}
