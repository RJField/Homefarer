import { avatarShapes, type AvatarMood, type AvatarNode, type AvatarPose } from "./avatar";
import { COOKBOOK_PALETTE_INFO, type CookbookCover, type CookbookPalette, type CookbookPaletteName } from "./cookbook";
import { motifShapes, outlineShapes, recipeMotifs, sceneShapes, type CastMember, type RecipeTint, type SceneKind } from "./recipe-art";
import type { StencilMotif } from "./stencil-motifs";

/**
 * Cookbook art: the cover, the chapter openers and the back cover, drawn
 * like the app's rooms. A wall shading from top to bottom, stencilled with
 * the book's own ingredients and lit by a lamp, a floor, a piece of furniture,
 * and the household standing in it.
 *
 * Like the recipe headers it is plain shape data, so the server draws it into
 * the PDF and the app draws the same thing as a preview while you choose.
 * Text is left to the caller: the art says where the title goes.
 */

/** An A4 page, in PDF points. */
export const COOKBOOK_PAGE = { width: 595.28, height: 841.89 } as const;

// ---------------------------------------------------------------------------
// Little helpers

const rect = (x: number, y: number, width: number, height: number, rx: number, fill: string): AvatarNode => ({
  tag: "rect", x: r2(x), y: r2(y), width: r2(width), height: r2(height), rx, fill,
});
const circle = (cx: number, cy: number, r: number, fill: string, opacity?: number): AvatarNode => ({
  tag: "circle", cx: r2(cx), cy: r2(cy), r: r2(r), fill, ...(opacity === undefined ? {} : { opacity: r2(opacity, 3) }),
});
const ellipse = (cx: number, cy: number, rx: number, ry: number, fill: string): AvatarNode => ({
  tag: "ellipse", cx: r2(cx), cy: r2(cy), rx: r2(rx), ry: r2(ry), fill,
});
const path = (d: string, fill: string): AvatarNode => ({ tag: "path", d, fill });
const stroke = (d: string, color: string, width: number): AvatarNode => ({ tag: "path", d, fill: "none", stroke: color, strokeWidth: width });
const group = (transform: string, children: AvatarNode[]): AvatarNode => ({ tag: "g", transform, children });

function r2(n: number, places = 2): number {
  const f = 10 ** places;
  return Math.round(n * f) / f;
}

function hash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return h >>> 0;
}

function parseHex(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

/** `a` blended towards `b` by `t` (0 to 1). */
export function mixHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = parseHex(a);
  const [br, bg, bb] = parseHex(b);
  const ch = (x: number, y: number) => Math.round(x + (y - x) * t).toString(16).padStart(2, "0");
  return `#${ch(ar, br)}${ch(ag, bg)}${ch(ab, bb)}`.toUpperCase();
}

const isPet = (m: CastMember) => m.avatar.kind === "dog" || m.avatar.kind === "cat";

export function cookbookPalette(name: CookbookPaletteName | CookbookPalette): CookbookPalette {
  return typeof name === "string" ? COOKBOOK_PALETTE_INFO[name] : name;
}

// ---------------------------------------------------------------------------
// The wall

/** The wall's color at height `y` of `height`. */
function wallAt(p: CookbookPalette, y: number, height: number): string {
  return mixHex(p.wallTop, p.wallBottom, Math.max(0, Math.min(1, y / height)));
}

/** The stencil's color on the wall at that height: a lighter print on a light wall, a faint one on a dark wall. */
function stencilAt(p: CookbookPalette, wall: string): string {
  return p.dark ? mixHex(wall, "#FFFFFF", 0.07) : mixHex(wall, "#FFFFFF", 0.3);
}

export interface WallOptions {
  width: number;
  height: number;
  /** Where the floor starts; null for a wall all the way down. */
  floorY: number | null;
  motifs: StencilMotif[];
  seed: string;
  /** Centre of the lamp's glow. */
  glow?: { x: number; y: number; r: number } | null;
  /** How big the stencil motifs are drawn (1 is about 36 points across). */
  motifScale?: number;
  /** Leave the stencil off inside these boxes, so a title reads cleanly. */
  clear?: { x: number; y: number; width: number; height: number }[];
}

/**
 * A wall like the rooms': shaded top to bottom, with a stencil of motifs, a
 * dusting of light and a lamp's soft glow, standing on a floor.
 */
export function wallShapes(p: CookbookPalette, o: WallOptions): AvatarNode[] {
  const { width, height } = o;
  const wallBottom = o.floorY ?? height;
  const nodes: AvatarNode[] = [];

  // The shading, in thin bands with no seam between them.
  const bands = 48;
  const step = wallBottom / bands;
  for (let i = 0; i < bands; i++) nodes.push(rect(-1, i * step - 0.5, width + 2, step + 1, 0, wallAt(p, (i + 0.5) * step, wallBottom)));

  // The lamp, as rings of light that fade outwards.
  if (o.glow) {
    const rings = 14;
    for (let i = 0; i < rings; i++) {
      const t = 1 - i / rings;
      nodes.push(circle(o.glow.x, o.glow.y, o.glow.r * t, p.glow, (p.glowStrength / rings) * (0.6 + 0.4 * (1 - t))));
    }
  }

  // The stencil, in staggered rows, each motif turned a little.
  const scale = o.motifScale ?? 1.15;
  const dx = 76 * scale;
  const dy = 64 * scale;
  const shift = hash(o.seed) % 7;
  const motifs = o.motifs.length ? o.motifs : (["leaf", "citrus"] as StencilMotif[]);
  for (let row = 0, y = dy * 0.55; y < wallBottom - 18 * scale; row++, y += dy) {
    const wall = wallAt(p, y, wallBottom);
    const ink = stencilAt(p, wall);
    for (let col = -1, x = row % 2 ? dx / 2 : 0; x < width + dx; col++, x += dx) {
      if (o.clear?.some((b) => x > b.x - 20 * scale && x < b.x + b.width + 20 * scale && y > b.y - 18 * scale && y < b.y + b.height + 18 * scale)) continue;
      const motif = motifs[(col * 3 + row * 5 + shift + 70) % motifs.length]!;
      const rot = (((col + 9) * 37 + row * 53 + shift * 11) % 64) - 32;
      nodes.push(group(`translate(${r2(x)} ${r2(y)}) rotate(${rot}) scale(${scale})`, motifShapes(motif, ink, wall)));
    }
  }

  // Dust in the lamplight.
  const rng = seeded(hash(`dust:${o.seed}`));
  const dust = p.dark ? "#FFFFFF" : p.glow;
  for (let i = 0; i < 46; i++) {
    const x = rng() * width;
    const y = rng() * (wallBottom - 20);
    nodes.push(circle(x, y, 0.8 + rng() * 2.2, dust, p.dark ? 0.18 + rng() * 0.3 : 0.5 + rng() * 0.4));
  }

  if (o.floorY !== null) {
    nodes.push(rect(-1, o.floorY, width + 2, height - o.floorY + 1, 0, p.floor));
    nodes.push(rect(-1, o.floorY, width + 2, 4, 0, mixHex(p.floor, "#FFFFFF", p.dark ? 0.08 : 0.18)));
    // A soft dark fade at the very bottom, so the page has weight.
    const fade = Math.min(80, height - o.floorY);
    for (let i = 0; i < 8; i++) nodes.push(rect(-1, height - fade + (fade / 8) * i, width + 2, fade / 8 + 0.5, 0, mixHex(p.floor, p.floorEdge, (i + 1) / 8)));
  }
  return nodes;
}

/** A small seeded random number source, so the same book always gets the same art. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The motifs of a whole book: its most used ingredients first, up to `max`. */
export function bookMotifs(ingredientLists: string[][], max = 8): StencilMotif[] {
  const counts = new Map<StencilMotif, number>();
  for (const list of ingredientLists) {
    for (const m of new Set(recipeMotifs(list))) counts.set(m, (counts.get(m) ?? 0) + 1);
  }
  const ranked = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([m]) => m);
  return ranked.length ? ranked.slice(0, max) : ["leaf", "citrus"];
}

// ---------------------------------------------------------------------------
// Furniture and things on the wall

function shadow(p: CookbookPalette, cx: number, y: number, rx: number): AvatarNode {
  return ellipse(cx, y, rx, Math.max(3, rx * 0.06), mixHex(p.floor, "#000000", p.dark ? 0.35 : 0.22));
}

/** A shelf with jars, the way the pantry has them. */
function shelf(p: CookbookPalette, x: number, y: number, width: number, seed: number): AvatarNode[] {
  const jarColors = ["#E8865A", "#F0B43C", "#6FA86B", "#D8553F", "#9B7BC8", "#4F9FC0"];
  const paper = p.dark ? "#E9E2D3" : "#FFFDF7";
  const nodes: AvatarNode[] = [rect(x + 4, y + 8, width, 8, 3, mixHex(p.wallBottom, "#000000", 0.12)), rect(x, y, width, 9, 3, p.wood)];
  nodes.push(rect(x + 14, y + 9, 5, 16, 2, p.woodDark), rect(x + width - 19, y + 9, 5, 16, 2, p.woodDark));
  const count = Math.max(2, Math.floor((width - 16) / 34));
  for (let i = 0; i < count; i++) {
    const jx = x + 10 + i * ((width - 20) / count);
    const h = 26 + ((seed + i * 7) % 3) * 6;
    const color = jarColors[(seed + i) % jarColors.length]!;
    nodes.push(rect(jx, y - h, 24, h, 6, paper), rect(jx + 3, y - h * 0.68, 18, h * 0.56, 4, color), rect(jx - 1, y - h - 5, 26, 7, 3, p.woodDark));
    nodes.push(rect(jx + 6, y - h * 0.52, 12, 5, 2, paper));
  }
  return nodes;
}

/** Spoon, whisk and ladle on a rail. */
function utensils(p: CookbookPalette, x: number, y: number): AvatarNode[] {
  const metal = p.dark ? "#C9CED8" : "#8D96A3";
  const handle = p.woodDark;
  const nodes: AvatarNode[] = [rect(x, y, 112, 6, 3, metal)];
  // Hooks and three tools.
  [18, 56, 94].forEach((hx) => nodes.push(stroke(`M${x + hx} ${y + 3}v8`, metal, 2.4)));
  // Spoon
  nodes.push(rect(x + 15, y + 10, 6, 44, 3, handle), ellipse(x + 18, y + 62, 10, 13, p.wood));
  // Whisk
  nodes.push(rect(x + 53, y + 10, 6, 30, 3, handle));
  nodes.push(stroke(`M${x + 56} ${y + 38}C${x + 40} ${y + 60} ${x + 46} ${y + 80} ${x + 56} ${y + 80}C${x + 66} ${y + 80} ${x + 72} ${y + 60} ${x + 56} ${y + 38}`, metal, 2));
  nodes.push(stroke(`M${x + 56} ${y + 38}C${x + 49} ${y + 60} ${x + 51} ${y + 78} ${x + 56} ${y + 80}C${x + 61} ${y + 78} ${x + 63} ${y + 60} ${x + 56} ${y + 38}`, metal, 1.6));
  // Ladle
  nodes.push(rect(x + 91, y + 10, 6, 50, 3, metal), path(`M${x + 80} ${y + 60}H${x + 108}Q${x + 108} ${y + 78} ${x + 94} ${y + 78}Q${x + 80} ${y + 78} ${x + 80} ${y + 60}Z`, metal));
  return nodes;
}

/** A plant in a pot, for the end of a sideboard or a floor. */
function plant(p: CookbookPalette, cx: number, ground: number, size: number): AvatarNode[] {
  const leaf = p.dark ? "#5E9E6A" : "#5F9A5B";
  const leafDark = p.dark ? "#3F7A4C" : "#45803F";
  const k = size / 100;
  const at = (dx: number, dy: number) => `${r2(cx + dx * k)} ${r2(ground + dy * k)}`;
  return [
    path(`M${at(0, -40)}Q${at(-46, -70)} ${at(-38, -112)}Q${at(-10, -84)} ${at(0, -40)}Z`, leafDark),
    path(`M${at(0, -40)}Q${at(44, -78)} ${at(30, -122)}Q${at(6, -90)} ${at(0, -40)}Z`, leaf),
    path(`M${at(0, -38)}Q${at(-20, -96)} ${at(2, -136)}Q${at(16, -96)} ${at(0, -38)}Z`, leaf),
    path(`M${at(0, -40)}Q${at(-56, -40)} ${at(-62, -66)}Q${at(-24, -62)} ${at(0, -40)}Z`, leaf),
    path(`M${at(-24, -42)}L${at(24, -42)}L${at(18, 0)}L${at(-18, 0)}Z`, "#C9673F"),
    rect(cx - 27 * k, ground - 46 * k, 54 * k, 9 * k, 3, "#B55A36"),
  ];
}

// ---------------------------------------------------------------------------
// The household

/** Drawn under each figure: an outline in the wall's color, like a sticker, so dark hair still shows. */
function figure(m: CastMember, x: number, ground: number, size: number, mood: AvatarMood, pose: AvatarPose, flip: boolean, outline: string): AvatarNode {
  const k = (size / 120) * (isPet(m) ? 0.6 : 1);
  const shapes = avatarShapes(m.avatar, { mood, pose, flip });
  return group(`translate(${r2(x - 60 * k)} ${r2(ground - 116 * k)}) scale(${r2(k, 4)})`, [...outlineShapes(shapes, outline, 3), ...shapes]);
}

/** How wide each kind stands, as a share of a person's height. */
const SLOT = { adult: 0.46, kid: 0.38, pet: 0.46 } as const;
const slot = (m: CastMember) => (isPet(m) ? SLOT.pet : m.avatar.kind === "kid" ? SLOT.kid : SLOT.adult);

/**
 * Everyone, people first and pets at the end, in a row standing on `ground`,
 * centred in `width` from `x`. Grown-ups wave or hold on, children cheer, the
 * pets look back at the people. Shrinks to fit a big household.
 */
function lineup(cast: CastMember[], x: number, width: number, ground: number, maxSize: number, outline: string, seed: number) {
  const people = cast.filter((m) => !isPet(m));
  const pets = cast.filter(isPet);
  // Children between the grown-ups, so the row has a shape.
  const adults = people.filter((m) => m.avatar.kind !== "kid");
  const kids = people.filter((m) => m.avatar.kind === "kid");
  const half = Math.ceil(adults.length / 2);
  const order = [...adults.slice(0, half), ...kids, ...adults.slice(half), ...pets];
  const total = order.reduce((sum, m) => sum + slot(m), 0);
  const size = Math.min(maxSize, width / Math.max(total, 0.01));
  let at = x + (width - total * size) / 2;
  const nodes: AvatarNode[] = [];
  const moods: AvatarMood[] = ["happy", "joy", "wink", "happy", "joy"];
  order.forEach((m, i) => {
    const w = slot(m) * size;
    const pet = isPet(m);
    const pose: AvatarPose = pet
      ? "down"
      : m.avatar.kind === "kid"
        ? (["up", "clap", "up", "wave"] as const)[(seed + i) % 4]!
        : i === 0
          ? (["wave", "hips", "wave", "cross"] as const)[seed % 4]!
          : i === order.length - 1 - pets.length
            ? (["point", "point", "clap"] as const)[seed % 3]!
            : (["hold", "clap", "hips", "think", "shrug"] as const)[(seed + i) % 5]!;
    nodes.push(figure(m, at + w / 2, ground, size, pet ? "joy" : moods[(seed + i) % moods.length]!, pose, pet, outline));
    at += w;
  });
  return { nodes, names: order.map((m) => m.name), size, left: x + (width - total * size) / 2, right: x + (width + total * size) / 2 };
}

// ---------------------------------------------------------------------------
// Covers

export interface CoverInput {
  cover: CookbookCover;
  palette: CookbookPaletteName | CookbookPalette;
  cast: CastMember[];
  /** Ingredient names of every recipe in the book, one list per recipe, for the stencil. */
  ingredients: string[][];
  /** Usually the household id: keeps the cover the same from one export to the next. */
  seed: string;
  width?: number;
  height?: number;
}

/** Where the caller sets text on the art. */
export interface TextBox {
  x: number;
  y: number;
  width: number;
}

export interface CoverArt {
  palette: CookbookPalette;
  nodes: AvatarNode[];
  /** Everyone drawn, for the PDF's description and a screen reader. */
  names: string[];
  /** The title block: kicker, title and subtitle, centred in this box from its top. */
  title: TextBox;
  /** Optional: a plaque for the household's names, centred, one line. */
  plaque: (TextBox & { height: number }) | null;
  /** The small "made with" line at the foot of the page. */
  foot: TextBox;
}

/** The floor line on a cover, as a share of its height. */
const FLOOR = 0.815;

export function cookbookCoverArt(input: CoverInput): CoverArt {
  const width = input.width ?? COOKBOOK_PAGE.width;
  const height = input.height ?? COOKBOOK_PAGE.height;
  const p = cookbookPalette(input.palette);
  const seed = hash(input.seed);
  const motifs = bookMotifs(input.ingredients);
  const floorY = Math.round(height * FLOOR);
  const cx = width / 2;
  // The title sits in the top quarter; the stencil stays off it so it reads.
  const title: TextBox = { x: 56, y: height * 0.105, width: width - 112 };
  const titleClear = { x: title.x + 30, y: title.y - 6, width: title.width - 60, height: height * 0.2 };
  const foot: TextBox = { x: 40, y: height - 30, width: width - 80 };
  const tint: RecipeTint = { background: "none", stencil: "none", ink: p.softInk, ground: "none", outline: p.outline };
  const base = (glow: WallOptions["glow"], floor: number | null = floorY, extra: Partial<WallOptions> = {}) =>
    wallShapes(p, { width, height, floorY: floor, motifs, seed: input.seed, glow, clear: [titleClear], ...extra });

  if (input.cover === "stove") {
    const nodes = base({ x: cx + 20, y: floorY - 190, r: 330 });
    nodes.push(...shelf(p, 46, floorY - 300, 150, seed));
    nodes.push(...utensils(p, width - 176, floorY - 330));
    nodes.push(shadow(p, cx, floorY + 6, width * 0.36));
    const scene = sceneShapes(input.cast, { x: 34, y: floorY - 300, width: width - 68, height: 302 }, tint, { scene: "stove", seed: input.seed, align: "center" });
    nodes.push(...scene.nodes);
    return { palette: p, nodes, names: scene.names, title, plaque: null, foot };
  }

  if (input.cover === "table") return tableCover(input.cast, p, width, height, floorY, base, title, foot, seed);

  if (input.cover === "portrait") {
    const nodes = base({ x: cx, y: floorY - 260, r: 340 });
    // The frame, hung from a nail by a cord.
    const fw = width * 0.7;
    const fh = height * 0.34;
    const fx = cx - fw / 2;
    const fy = floorY - fh - 92;
    const nailY = fy - 40;
    nodes.push(stroke(`M${r2(fx + 50)} ${r2(fy + 4)}L${r2(cx)} ${r2(nailY)}L${r2(fx + fw - 50)} ${r2(fy + 4)}`, p.woodDark, 1.6), circle(cx, nailY, 3.5, p.woodDark));
    nodes.push(rect(fx + 4, fy + 7, fw, fh, 8, mixHex(p.wallBottom, "#000000", p.dark ? 0.3 : 0.1)));
    nodes.push(rect(fx, fy, fw, fh, 8, p.wood), rect(fx + 5, fy + 5, fw - 10, fh - 10, 5, mixHex(p.wood, "#FFFFFF", 0.15)));
    // Inside: a pale mount with the household standing on a strip of floor.
    const ix = fx + 14;
    const iy = fy + 14;
    const iw = fw - 28;
    const ih = fh - 28;
    const inside = p.dark ? mixHex(p.wallBottom, p.glow, 0.25) : mixHex(p.wallBottom, "#FFFFFF", 0.55);
    nodes.push(rect(ix, iy, iw, ih, 2, inside));
    for (let i = 0; i < 6; i++) nodes.push(circle(cx, iy + ih * 0.6, (iw * 0.55 * (6 - i)) / 6, "#FFFFFF", p.dark ? 0.035 : 0.07));
    nodes.push(rect(ix, iy + ih - 18, iw, 18, 0, mixHex(inside, p.floor, 0.4)));
    const row = lineup(input.cast, ix + 12, iw - 24, iy + ih - 10, ih * 0.92, inside, seed);
    nodes.push(...row.nodes);
    // A brass plaque with their names under the picture, and a plant either side on the floor.
    const plaque = { x: cx - 140, y: fy + fh + 16, width: 280, height: 24 };
    nodes.push(rect(plaque.x + 2, plaque.y + 3, plaque.width, plaque.height, 4, mixHex(p.wallBottom, "#000000", p.dark ? 0.3 : 0.1)));
    nodes.push(rect(plaque.x, plaque.y, plaque.width, plaque.height, 4, p.dark ? "#C9A55A" : "#D8B46A"));
    nodes.push(rect(plaque.x + 3, plaque.y + 3, plaque.width - 6, plaque.height - 6, 3, p.dark ? "#B48F45" : "#E2C27C"));
    nodes.push(shadow(p, 70, floorY + 4, 40), shadow(p, width - 70, floorY + 4, 40));
    nodes.push(...plant(p, 70, floorY + 2, 92), ...plant(p, width - 70, floorY + 2, 78));
    return { palette: p, nodes, names: row.names, title, plaque, foot };
  }

  // The wreath: the book's own ingredients in a ring, the title in the middle. No floor, no people.
  const ringY = height * 0.53;
  const ringR = width * 0.33;
  const wreathTitle: TextBox = { x: cx - ringR * 0.74, y: ringY - 72, width: ringR * 1.48 };
  const nodes = wallShapes(p, {
    width, height, floorY: null, motifs, seed: input.seed, glow: { x: cx, y: ringY, r: ringR * 1.7 }, motifScale: 0.9,
    clear: [{ x: cx - ringR * 1.35, y: ringY - ringR * 1.35, width: ringR * 2.7, height: ringR * 2.7 }],
  });
  // A plate behind the ring.
  nodes.push(circle(cx + 6, ringY + 10, ringR * 1.02, "#000000", p.dark ? 0.25 : 0.07));
  nodes.push(circle(cx, ringY, ringR * 1.02, p.dark ? mixHex(p.wallBottom, "#FFFFFF", 0.08) : "#FFFDF8"));
  nodes.push(circle(cx, ringY, ringR * 0.97, p.dark ? mixHex(p.wallBottom, "#FFFFFF", 0.05) : mixHex("#FFFDF8", p.wallTop, 0.18)));
  nodes.push(circle(cx, ringY, ringR * 0.9, p.dark ? mixHex(p.wallBottom, "#FFFFFF", 0.08) : "#FFFDF8"));
  // Motifs round the rim, in the palette's own colors, turned to follow the ring, with leaves between.
  const ring = motifs.length >= 3 ? motifs : [...motifs, "leaf" as StencilMotif, "citrus" as StencilMotif];
  const count = 16;
  // On a dark plate the motifs are lamplit; on a pale one, inked in the palette's accent.
  const tones = p.dark ? [p.softInk, p.glow, mixHex(p.softInk, p.accent, 0.4)] : [p.accent, mixHex(p.accent, p.wallTop, 0.4), mixHex(p.ink, p.accent, 0.35)];
  const plateColor = p.dark ? mixHex(p.wallBottom, "#FFFFFF", 0.08) : "#FFFDF8";
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 - Math.PI / 2;
    const x = cx + Math.cos(a) * ringR * 1.02;
    const y = ringY + Math.sin(a) * ringR * 1.02;
    const deg = (a * 180) / Math.PI + 90;
    const motif = i % 2 ? ("leaf" as StencilMotif) : ring[(i / 2) % ring.length]!;
    const s = i % 2 ? 0.95 : 1.45;
    nodes.push(group(`translate(${r2(x)} ${r2(y)}) rotate(${r2(deg + (i % 2 ? 40 : 0))}) scale(${s})`, motifShapes(motif, tones[i % tones.length]!, plateColor)));
  }
  // A thin ring inside, like the rim of a plate.
  nodes.push(stroke(circlePath(cx, ringY, ringR * 0.78), mixHex(plateColor, p.accent, 0.35), 1.2));
  return { palette: p, nodes, names: [], title: wreathTitle, plaque: null, foot };
}

function circlePath(cx: number, cy: number, r: number): string {
  return `M${r2(cx - r)} ${r2(cy)}A${r2(r)} ${r2(r)} 0 1 0 ${r2(cx + r)} ${r2(cy)}A${r2(r)} ${r2(r)} 0 1 0 ${r2(cx - r)} ${r2(cy)}Z`;
}

/** A layer cake on a stand. */
function cake(cx: number, top: number): AvatarNode[] {
  return [
    rect(cx - 30, top - 6, 60, 6, 3, "#E9E2D3"),
    rect(cx - 4, top - 14, 8, 10, 2, "#D9D1C0"),
    rect(cx - 24, top - 42, 48, 28, 6, "#F6E3C8"),
    rect(cx - 24, top - 30, 48, 5, 2, "#E2524A"),
    path(`M${cx - 24} ${top - 36}Q${cx - 18} ${top - 30} ${cx - 12} ${top - 36}Q${cx - 6} ${top - 30} ${cx} ${top - 36}Q${cx + 6} ${top - 30} ${cx + 12} ${top - 36}Q${cx + 18} ${top - 30} ${cx + 24} ${top - 36}V${top - 42}H${cx - 24}Z`, "#FFFFFF"),
    circle(cx, top - 47, 5, "#E2524A"),
  ];
}

/**
 * Everyone behind one long table, the dishes on it and the pets in front.
 * Children stand on a chair (hidden by the table), so their heads clear it.
 */
function tableCover(
  cast: CastMember[],
  p: CookbookPalette,
  width: number,
  height: number,
  floorY: number,
  base: (glow: WallOptions["glow"]) => AvatarNode[],
  title: TextBox,
  foot: TextBox,
  seed: number,
): CoverArt {
  const cx = width / 2;
  const nodes = base({ x: cx, y: floorY - 200, r: 340 });
  const people = cast.filter((m) => !isPet(m));
  const pets = cast.filter(isPet);
  const adults = people.filter((m) => m.avatar.kind !== "kid");
  const kids = people.filter((m) => m.avatar.kind === "kid");
  const half = Math.ceil(adults.length / 2);
  const order = [...adults.slice(0, half), ...kids, ...adults.slice(half)];
  const total = order.reduce((s, m) => s + slot(m) * 1.08, 0);
  const span = width - 120;
  const size = Math.min(290, span / Math.max(total, 1.2));
  const tableTop = floorY - size * 0.4;
  const rowWidth = total * size;
  const tableWidth = Math.min(width - 50, Math.max(rowWidth + 70, width * 0.62));
  const tx = cx - tableWidth / 2;

  // The household, behind the table.
  let at = cx - rowWidth / 2;
  const moods: AvatarMood[] = ["joy", "happy", "wink", "joy", "happy"];
  order.forEach((m, i) => {
    const w = slot(m) * 1.08 * size;
    const kid = m.avatar.kind === "kid";
    const pose: AvatarPose = kid
      ? (["up", "clap", "up", "wave"] as const)[(seed + i) % 4]!
      : i === 0
        ? (["wave", "hips", "wave", "clap"] as const)[seed % 4]!
        : i === order.length - 1
          ? (["point", "wave", "clap"] as const)[seed % 3]!
          : (["hold", "wave", "clap", "hips", "think", "shrug"] as const)[(seed + i) % 6]!;
    nodes.push(figure(m, at + w / 2, kid ? floorY - size * 0.16 : floorY, size, moods[(seed + i) % moods.length]!, pose, false, p.outline));
    at += w;
  });

  // The table: a cloth over it, legs at the ends, and dinner on top.
  nodes.push(shadow(p, cx, floorY + 6, tableWidth * 0.56));
  nodes.push(rect(tx + 16, tableTop + 10, 12, floorY - tableTop - 8, 3, p.woodDark), rect(tx + tableWidth - 28, tableTop + 10, 12, floorY - tableTop - 8, 3, p.woodDark));
  const cloth = p.dark ? "#E9E2D3" : "#FFFDF8";
  const clothShade = mixHex(cloth, p.wallTop, 0.35);
  nodes.push(rect(tx, tableTop, tableWidth, 14, 5, p.wood));
  nodes.push(path(`M${r2(tx + 6)} ${r2(tableTop + 6)}H${r2(tx + tableWidth - 6)}L${r2(tx + tableWidth - 14)} ${r2(tableTop + 64)}Q${r2(cx)} ${r2(tableTop + 76)} ${r2(tx + 14)} ${r2(tableTop + 64)}Z`, cloth));
  // A checked band along the cloth's hem.
  const band = tableTop + 50;
  for (let x = tx + 16, i = 0; x < tx + tableWidth - 22; x += 12, i++) nodes.push(rect(x, band, 10, 8, 1, i % 2 ? p.accent : clothShade));
  // Dinner, set between the people so nobody is hidden: the pot nearest the middle, then bread,
  // a salad bowl and jugs, and a glass at each end.
  const top = tableTop + 2;
  const gaps: number[] = [];
  {
    let edge = cx - rowWidth / 2;
    order.forEach((m, i) => {
      edge += slot(m) * 1.08 * size;
      if (i < order.length - 1) gaps.push(edge);
    });
  }
  if (gaps.length === 0) gaps.push(cx + size * 0.36);
  const byMiddle = [...gaps].sort((a, b) => Math.abs(a - cx) - Math.abs(b - cx));
  const k = Math.max(0.6, Math.min(1, size / 240));
  const dishes = [
    (x: number) => [rect(x - 30 * k, top - 30 * k, 60 * k, 30 * k, 9 * k, "#3B414C"), rect(x - 36 * k, top - 34 * k, 72 * k, 7 * k, 3, "#2A2F37"), circle(x, top - 38 * k, 3.5 * k, "#2A2F37"), stroke(`M${r2(x - 9 * k)} ${r2(top - 44 * k)}q-5 -8 0 -16M${r2(x + 8 * k)} ${r2(top - 46 * k)}q-5 -8 0 -16`, p.softInk, 2.2)],
    (x: number) => [ellipse(x, top - 10 * k, 30 * k, 12 * k, "#D9A35B"), stroke(`M${r2(x - 18 * k)} ${r2(top - 14 * k)}q5 -5 10 0M${r2(x - 4 * k)} ${r2(top - 16 * k)}q5 -5 10 0M${r2(x + 10 * k)} ${r2(top - 14 * k)}q5 -5 10 0`, "#B9813F", 2)],
    (x: number) => [circle(x - 12 * k, top - 22 * k, 8 * k, "#6FA86B"), circle(x + 2 * k, top - 25 * k, 9 * k, "#5F9A5B"), circle(x + 14 * k, top - 21 * k, 7 * k, "#E2524A"), path(`M${r2(x - 30 * k)} ${r2(top - 20 * k)}H${r2(x + 30 * k)}Q${r2(x + 26 * k)} ${r2(top)} ${r2(x)} ${r2(top)}Q${r2(x - 26 * k)} ${r2(top)} ${r2(x - 30 * k)} ${r2(top - 20 * k)}Z`, "#E8865A")],
    (x: number) => [rect(x - 11 * k, top - 34 * k, 22 * k, 34 * k, 6 * k, cloth), rect(x - 7 * k, top - 26 * k, 14 * k, 18 * k, 4 * k, "#F0B43C")],
  ];
  byMiddle.forEach((x, i) => nodes.push(...dishes[i % dishes.length]!(x)));
  // A glass at each end of the table.
  for (const x of [tx + 40, tx + tableWidth - 40]) nodes.push(rect(x - 8 * k, top - 26 * k, 16 * k, 26 * k, 4 * k, cloth), rect(x - 5 * k, top - 16 * k, 10 * k, 10 * k, 3, "#D8553F"));

  // Pets in front, at the ends of the table.
  const petSize = Math.min(size, 240);
  pets.slice(0, 4).forEach((m, i) => {
    const left = i % 2 === 0;
    const k = Math.floor(i / 2);
    const x = left ? tx + 22 + k * petSize * 0.32 : tx + tableWidth - 22 - k * petSize * 0.32;
    nodes.push(figure(m, x, floorY + 10, petSize, i === 0 ? "wow" : "joy", "down", !left, p.outline));
  });
  // More pets than fit at the ends wait their turn: the same household always shows the same ones.
  const names = [...order.map((m) => m.name), ...pets.slice(0, 4).map((m) => m.name)];
  return { palette: p, nodes, names, title, plaque: null, foot };
}

// ---------------------------------------------------------------------------
// Chapter openers and the back cover

/**
 * The band at the top of a chapter's first page: the wall stencilled with the
 * chapter's own ingredients, and the household in a small scene that changes
 * from chapter to chapter.
 */
export function chapterBandArt(input: {
  palette: CookbookPaletteName | CookbookPalette;
  width: number;
  height: number;
  cast: CastMember[];
  ingredients: string[][];
  seed: string;
  index: number;
}): { nodes: AvatarNode[]; names: string[]; palette: CookbookPalette; textBox: TextBox } {
  const p = cookbookPalette(input.palette);
  const floorY = input.height - 26;
  const textBox: TextBox = { x: 48, y: 72, width: input.width * 0.5 };
  const nodes = wallShapes(p, {
    width: input.width,
    height: input.height,
    floorY,
    motifs: bookMotifs(input.ingredients, 6),
    seed: `${input.seed}:${input.index}`,
    glow: { x: input.width * 0.74, y: floorY - 90, r: 230 },
    motifScale: 0.95,
    clear: [{ x: textBox.x - 10, y: textBox.y - 20, width: textBox.width, height: floorY - textBox.y }],
  });
  const kinds: SceneKind[] = ["stove", "table", "hangout"];
  const tint: RecipeTint = { background: "none", stencil: "none", ink: p.softInk, ground: "none", outline: p.outline };
  const sceneHeight = Math.min(250, input.height * 0.56);
  const box = { x: input.width * 0.36, y: floorY - sceneHeight, width: input.width * 0.64 - 24, height: sceneHeight + 2 };
  nodes.push(shadow(p, box.x + box.width / 2, floorY + 4, box.width * 0.42));
  const scene = sceneShapes(input.cast, box, tint, { scene: kinds[input.index % kinds.length], seed: `${input.seed}:chapter:${input.index}`, align: "center" });
  nodes.push(...scene.nodes);
  return { nodes, names: scene.names, palette: p, textBox };
}

/** The back cover: the wall, and everyone in a row on the floor, waving goodbye. */
export function backCoverArt(input: {
  palette: CookbookPaletteName | CookbookPalette;
  cast: CastMember[];
  ingredients: string[][];
  seed: string;
  width?: number;
  height?: number;
}): { nodes: AvatarNode[]; names: string[]; palette: CookbookPalette; text: TextBox } {
  const width = input.width ?? COOKBOOK_PAGE.width;
  const height = input.height ?? COOKBOOK_PAGE.height;
  const p = cookbookPalette(input.palette);
  const floorY = Math.round(height * 0.78);
  const text: TextBox = { x: 70, y: height * 0.22, width: width - 140 };
  const nodes = wallShapes(p, {
    width, height, floorY, motifs: bookMotifs(input.ingredients), seed: `${input.seed}:back`,
    glow: { x: width / 2, y: floorY - 120, r: 300 },
    clear: [{ x: text.x, y: text.y - 10, width: text.width, height: 150 }],
  });
  nodes.push(shadow(p, width / 2, floorY + 6, width * 0.34));
  // Everyone, even in a big household: the back cover is where nobody misses out.
  const row = lineup(input.cast, 60, width - 120, floorY + 4, 190, p.outline, hash(input.seed));
  nodes.push(...row.nodes);
  return { nodes, names: row.names, palette: p, text };
}

/** Who a cover can show, as the app lists them: people first, then pets. */
export function coverCast(cast: CastMember[], ids?: string[] | null): CastMember[] {
  if (!ids?.length) return cast;
  const wanted = new Set(ids);
  const picked = cast.filter((m) => wanted.has(m.id));
  return picked.length ? picked : cast;
}
