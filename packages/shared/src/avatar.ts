import { z } from "zod";

import { CAT_SHAPES, COAT_PATTERNS, coatOf, DOG_SHAPES, PET_EARS, PET_HEADWEAR, PET_NECKWEAR, PET_TAILS, petShapes } from "./avatar-pets";

/**
 * Family avatars, in the "Poster" style: flat blocks of colour on a 120 × 120
 * grid that stand on a ground line at y = 116, with a hue-shifted shadow side
 * and a warm rim of light. A person (or an adult, for their pets) picks the
 * kind and a few colors; a person also picks a hair style, a top and its pattern, and accessories
 * (glasses, a hat, facial hair and a few extras that stack). Mood, arm pose and facing
 * direction are not stored: the place that shows the avatar sets them.
 *
 * The drawing is plain data (`avatarShapes`), so the app can draw it with
 * react-native-svg and the server can turn it into SVG for exports.
 */

export const AVATAR_KINDS = ["adult", "kid", "dog", "cat"] as const;
export type AvatarKind = (typeof AVATAR_KINDS)[number];
export const PERSON_KINDS = ["adult", "kid"] as const satisfies readonly AvatarKind[];
export const PET_KINDS = ["dog", "cat"] as const satisfies readonly AvatarKind[];

/** "long" is the bob and "none" is bald: the ids stay as they were so saved avatars keep their look. */
export const HAIR_STYLES = ["short", "long", "bun", "none", "straight", "ponytail", "wavy", "curly", "coils", "afro", "puffs", "braids", "locs", "buzz"] as const;
export type HairStyle = (typeof HAIR_STYLES)[number];
/** The hair styles, grouped by hair type the way the editor shows them. */
export const HAIR_GROUPS: readonly { label: string; styles: readonly HairStyle[] }[] = [
  { label: "Straight", styles: ["short", "long", "straight", "ponytail", "bun"] },
  { label: "Wavy", styles: ["wavy"] },
  { label: "Curly", styles: ["curly"] },
  { label: "Coily", styles: ["coils", "afro", "puffs"] },
  { label: "Braids & locs", styles: ["braids", "locs"] },
  { label: "Short & shaved", styles: ["buzz", "none"] },
];

/** The cut of a person's top. Missing means the T-shirt everyone wore before these existed. */
export const TOP_STYLES = ["tee", "hoodie", "shirt", "sweater", "jacket", "overalls", "dress"] as const;
export type TopStyle = (typeof TOP_STYLES)[number];
export const GLASSES = ["none", "round", "square", "sun"] as const;
export type Glasses = (typeof GLASSES)[number];
/** Headwear. The headscarf covers all the hair; the others flatten big hair (bun, afro, puffs, curls). */
export const HATS = ["none", "beanie", "cap", "sunhat", "headscarf", "headband"] as const;
export type Hat = (typeof HATS)[number];
/** Accessories that can be worn together. */
export const EXTRAS = ["earrings", "headphones", "scarf", "freckles"] as const;
export type Extra = (typeof EXTRAS)[number];
export const FACIAL_HAIR = ["none", "moustache", "beard"] as const;
export type FacialHair = (typeof FACIAL_HAIR)[number];

export {
  CAT_EARS,
  CAT_SHAPES,
  COAT_PATTERNS,
  DOG_EARS,
  DOG_SHAPES,
  PET_EARS,
  PET_HEADWEAR,
  PET_NECKWEAR,
  PET_TAILS,
  coatOf,
  petFeatures,
  type CatShape,
  type CoatPattern,
  type DogShape,
  type PetEars,
  type PetHeadwear,
  type PetNeckwear,
  type PetTail,
} from "./avatar-pets";

/**
 * What's printed on a person's top. "pocket" is no longer offered (the pocket now belongs to the dungarees and
 * hoodie) and draws as plain; it stays here so avatars saved with it still parse.
 */
export const TOP_PATTERNS = ["plain", "stripes", "waves", "flowers", "confetti", "pocket", "dots", "gingham", "stars", "zigzag", "colourblock"] as const;
export type TopPattern = (typeof TOP_PATTERNS)[number];
/** The patterns the editor offers. */
export const PICKABLE_TOP_PATTERNS = TOP_PATTERNS.filter((p) => p !== "pocket");
export const AVATAR_MOODS = ["happy", "joy", "wink", "wow", "sleepy"] as const;
export type AvatarMood = (typeof AVATAR_MOODS)[number];

export const AVATAR_POSES = ["down", "wave", "up", "hold", "push", "point", "hips", "think", "shrug", "clap", "cross"] as const;
export type AvatarPose = (typeof AVATAR_POSES)[number];

/**
 * Something a person carries, drawn at their hands so a pose reads as doing something: a mug, a book, a laundry
 * basket. Two-handed things sit between the hands (best with "hold"); one-handed things go in the right hand. A pet
 * carries it in its mouth (the sock, mostly: it's been stolen).
 */
export const AVATAR_HELD = ["mug", "book", "spoon", "bowl", "plate", "basket", "towels", "jar", "list", "remote", "tote", "cushion", "duster", "sock"] as const;
export type AvatarHeld = (typeof AVATAR_HELD)[number];

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a color like #4F7CF0");

export const avatarSchema = z.object({
  version: z.literal(1).default(1),
  kind: z.enum(AVATAR_KINDS),
  /** People: skin, hair, top, bottom and an optional accent (patterns, hats, scarves). Pets: coat, markings, accessory, and a second colour for Tricolour coats. */
  colors: z.object({ base: hex, hair: hex, top: hex, bottom: hex, accent: hex.optional() }),
  hairStyle: z.enum(HAIR_STYLES).default("short"),
  dogShape: z.enum(DOG_SHAPES).default("classic"),
  /** People only. Optional, so avatars saved before these existed still parse; drawing treats missing as plain / none. */
  pattern: z.enum(TOP_PATTERNS).optional(),
  /** `true` is from before there was a choice of frames, and means round. */
  glasses: z.union([z.boolean(), z.enum(GLASSES)]).optional(),
  top: z.enum(TOP_STYLES).optional(),
  hat: z.enum(HATS).optional(),
  extras: z.array(z.enum(EXTRAS)).optional(),
  facialHair: z.enum(FACIAL_HAIR).optional(),
  /** Pets only, all optional: a missing pick draws as the shape's own ears and tail, today's coat and a collar. */
  catShape: z.enum(CAT_SHAPES).optional(),
  ears: z.enum(PET_EARS).optional(),
  tail: z.enum(PET_TAILS).optional(),
  coat: z.enum(COAT_PATTERNS).optional(),
  neckwear: z.enum(PET_NECKWEAR).optional(),
  headwear: z.enum(PET_HEADWEAR).optional(),
});
export type Avatar = z.infer<typeof avatarSchema>;

/** The swatches the editor offers. Any hex color is valid; these are the suggestions. */
export const AVATAR_PALETTES = {
  skin: ["#FBE3CF", "#F2C6A0", "#E0A97E", "#C98E62", "#A86F4C", "#8D5B3E", "#6B432C", "#4A2E20"],
  hair: ["#1E1A18", "#3B2A22", "#6B3F25", "#A0522D", "#D9A35B", "#EAD9A8", "#B8B8B8", "#C8553D", "#F2EEE6", "#E27BA8", "#4CB5AE", "#8C6BD1", "#2E3A8C"],
  top: ["#4F7CF0", "#E8865A", "#F3C84B", "#6DAA6B", "#C46BAE", "#E2524A", "#EDE6DA", "#2E3A59", "#2EC4B6", "#B9A6F0", "#F4A6B6", "#2F6B4F", "#8E3B46", "#D9B26F", "#7FB7E6", "#1E1A18"],
  bottom: ["#2E3A59", "#3A3D42", "#4A6FA5", "#6B4E3D", "#1E1A18", "#7A8B6F", "#B3A79A", "#8E3B46", "#C9B79C", "#D98A6A", "#E6DDCF", "#2F6B4F"],
  accent: ["#FF4F79", "#FFC53D", "#2EC4B6", "#5B6CFF", "#FF7A2F", "#B15CFF", "#FFF7EA", "#1E1A18"],
  coat: ["#F4F0E8", "#F3D9A4", "#E9A15B", "#D9A066", "#A8683B", "#6B4A33", "#7A3B22", "#26211F", "#C9C3BA", "#8E949C", "#E8C99A", "#4B3027"],
  markings: ["#2C2F35", "#8A5A35", "#B5652A", "#FFFFFF", "#F3D9A4", "#5A4636", "#E9A15B", "#8E949C", "#26211F"],
  second: ["#FFFFFF", "#F3D9A4", "#E9A15B", "#B5652A", "#26211F", "#8E949C"],
} as const;

/**
 * The lists default avatars pick from. They are fixed, so growing the editor's palettes never changes the look of
 * someone who hasn't picked one yet.
 */
const DEFAULT_PICKS = {
  hair: ["#1E1A18", "#3B2A22", "#6B3F25", "#A0522D", "#D9A35B", "#EAD9A8", "#B8B8B8", "#6C8EBF"],
  top: ["#4F7CF0", "#E8865A", "#F3C84B", "#6DAA6B", "#C46BAE", "#E2524A", "#EDE6DA", "#2E3A59"],
  bottom: ["#2E3A59", "#3A3D42", "#4A6FA5", "#6B4E3D", "#1E1A18", "#7A8B6F", "#B3A79A", "#8E3B46"],
  patterns: ["plain", "stripes", "waves", "flowers", "confetti", "pocket"],
  coat: ["#F4F0E8", "#F3D9A4", "#E9A15B", "#D9A066", "#A8683B", "#6B4A33", "#7A3B22", "#26211F"],
  markings: ["#2C2F35", "#8A5A35", "#B5652A", "#FFFFFF", "#F3D9A4", "#5A4636", "#B8692E", "#E9A15B"],
} as const;

/**
 * Which color slots a kind uses, with the label and swatches the editor shows. Pass the avatar to get a pet's second
 * colour, which only shows for a Tricolour coat.
 */
export function avatarColorSlots(kind: AvatarKind, avatar?: Partial<Pick<Avatar, "dogShape" | "coat">>): { slot: keyof Avatar["colors"]; label: string; palette: readonly string[] }[] {
  if (kind === "dog" || kind === "cat") {
    const tricolour = avatar ? coatOf({ kind, dogShape: avatar.dogShape, coat: avatar.coat }) === "tricolour" : false;
    return [
      { slot: "base", label: "Coat", palette: AVATAR_PALETTES.coat },
      { slot: "hair", label: "Markings", palette: AVATAR_PALETTES.markings },
      ...(tricolour ? [{ slot: "bottom" as const, label: "Second colour", palette: AVATAR_PALETTES.second }] : []),
      { slot: "top", label: "Accessory", palette: AVATAR_PALETTES.top },
    ];
  }
  return [
    { slot: "base", label: "Skin", palette: AVATAR_PALETTES.skin },
    { slot: "hair", label: "Hair", palette: AVATAR_PALETTES.hair },
    { slot: "top", label: "Top", palette: AVATAR_PALETTES.top },
    { slot: "bottom", label: "Bottom", palette: AVATAR_PALETTES.bottom },
    { slot: "accent", label: "Accent", palette: AVATAR_PALETTES.accent },
  ];
}

function hash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * The avatar someone has before they pick one: a steady choice of colors from
 * their id, so it doesn't change between screens or devices.
 */
export function defaultAvatar(kind: AvatarKind, seed: string): Avatar {
  const h = hash(seed);
  const pick = <T>(list: readonly T[], shift: number) => list[(h >>> shift) % list.length]!;
  if (kind === "dog" || kind === "cat") {
    return {
      version: 1,
      kind,
      colors: { base: pick(DEFAULT_PICKS.coat, 0), hair: pick(DEFAULT_PICKS.markings, 5), top: pick(DEFAULT_PICKS.top, 10), bottom: "#2E3A59" },
      hairStyle: "none",
      dogShape: "classic",
    };
  }
  return {
    version: 1,
    kind,
    colors: {
      base: pick(AVATAR_PALETTES.skin, 0),
      hair: pick(DEFAULT_PICKS.hair, 5),
      top: pick(DEFAULT_PICKS.top, 10),
      bottom: pick(DEFAULT_PICKS.bottom, 15),
    },
    hairStyle: pick(["short", "long", "bun"] as const, 20),
    dogShape: "classic",
    // Picked from the original six, so defaults keep their pattern (a "pocket" pick now draws as plain).
    pattern: pick(DEFAULT_PICKS.patterns, 22),
  };
}

// ---------------------------------------------------------------------------
// Drawing

export type AvatarNode =
  | { tag: "g"; transform: string; children: AvatarNode[] }
  | { tag: "path"; d: string; fill: string; stroke?: string; strokeWidth?: number }
  | { tag: "circle"; cx: number; cy: number; r: number; fill: string; opacity?: number }
  | { tag: "rect"; x: number; y: number; width: number; height: number; rx: number; fill: string }
  | { tag: "ellipse"; cx: number; cy: number; rx: number; ry: number; fill: string };

export interface AvatarPoseOptions {
  mood?: AvatarMood;
  pose?: AvatarPose;
  /** Something in their hands. People only. */
  held?: AvatarHeld;
  /** Face left instead of right (pets) or mirror a person. */
  flip?: boolean;
}

export const AVATAR_VIEWBOX = "0 0 120 120";
const INK = "#1B1512";

function shade(color: string, amount: number): string {
  const n = parseInt(color.slice(1), 16) || 0;
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(amount < 0 ? c * (1 + amount) : c + (255 - c) * amount)));
  return "#" + [n >> 16, (n >> 8) & 255, n & 255].map((c) => f(c).toString(16).padStart(2, "0")).join("");
}

function luminance(color: string): number {
  const n = parseInt(color.slice(1), 16) || 0;
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

// ---------------------------------------------------------------------------
// People, in the "Poster" style: solid blocks of colour, a hue-shifted shadow side, a hard-edged highlight and a thin
// warm rim line, so they look printed rather than moulded and sit in the painted rooms.

type Pt = [number, number];
const NIGHT = "#3A1C7A";
const RIM = "#FFE6B0";
const POP = ["#FF4F79", "#FFC53D", "#2EC4B6", "#5B6CFF", "#FF7A2F", "#B15CFF"] as const;

function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16) || 0;
  const pb = parseInt(b.slice(1), 16) || 0;
  const ch = (s: number) => {
    const x = (pa >> s) & 255;
    const y = (pb >> s) & 255;
    return Math.round(x + (y - x) * t).toString(16).padStart(2, "0");
  };
  return "#" + ch(16) + ch(8) + ch(0);
}
const shadeOf = (c: string) => mix(c, NIGHT, 0.36);
const lightOf = (c: string) => mix(c, "#FFE08A", 0.32);
const P = (d: string, fill: string, stroke?: string, strokeWidth?: number): AvatarNode =>
  stroke ? { tag: "path", d, fill, stroke, strokeWidth } : { tag: "path", d, fill };
const C = (cx: number, cy: number, r: number, fill: string): AvatarNode => ({ tag: "circle", cx, cy, r, fill });
const E = (cx: number, cy: number, rx: number, ry: number, fill: string): AvatarNode => ({ tag: "ellipse", cx, cy, rx, ry, fill });
const R = (x: number, y: number, width: number, height: number, rx: number, fill: string): AvatarNode => ({ tag: "rect", x, y, width, height, rx, fill });
const G = (transform: string, children: AvatarNode[]): AvatarNode => ({ tag: "g", transform, children });

// Shoulders at (42, 52) and (78, 52): [left elbow, left hand, right elbow, right hand].
const ARMS: Record<AvatarPose, [Pt, Pt, Pt, Pt]> = {
  down: [[38.5, 68], [40, 84], [81.5, 68], [80, 84]],
  wave: [[38.5, 68], [40, 84], [88, 44], [89, 30]],
  up: [[36, 38], [35, 24], [84, 38], [85, 24]],
  hold: [[40, 69], [54, 73], [80, 69], [66, 73]],
  push: [[58, 64], [78, 61], [80, 57], [96, 55]],
  point: [[38.5, 68], [40, 84], [88, 52], [102, 48]],
  /** Hands on hips, elbows out. */
  hips: [[30, 63], [43, 73], [90, 63], [77, 73]],
  /** Chin in hand, the other arm down. */
  think: [[38.5, 68], [40, 84], [80, 68], [64, 46]],
  /** Palms up at the sides. */
  shrug: [[37, 66], [27, 56], [83, 66], [93, 56]],
  /** Hands together in front of the chest. */
  clap: [[41, 68], [57, 57], [79, 68], [63, 57]],
  /** Arms folded across the chest. */
  cross: [[43, 70], [73, 63], [77, 70], [47, 63]],
};
/** A small head tilt carries each mood. */
const TILT: Record<AvatarMood, number> = { happy: 0, joy: -6, wink: 7, wow: -2, sleepy: 10 };

const TORSO = "M49 46H71Q80 46 80.5 55L77 86H43L39.5 55Q40 46 49 46Z";
const TORSO_SHADE = "M70 46H71Q80 46 80.5 55L77 86H65Q70.5 68 70 46Z";
const TORSO_LIGHT = "M49 46H60Q50 50 45.6 62L40.6 64L39.5 55Q40 46 49 46Z";
const leftEdge = (y: number) => 39.5 + ((y - 55) * 3.5) / 31;
const rightEdge = (y: number) => 80.5 - ((y - 55) * 3.5) / 31;

const inside = (x: number, y: number, pad = 1.6) => y > 48.5 && y < 85 && x > leftEdge(Math.max(y, 55)) + pad && x < rightEdge(Math.max(y, 55)) - pad && !(y < 52 && (x < 45 || x > 75));

function star(x: number, y: number, r: number): string {
  let d = "";
  for (let i = 0; i < 10; i++) {
    const t = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    d += `${i ? "L" : "M"}${r1(x + Math.cos(t) * rr)} ${r1(y + Math.sin(t) * rr)}`;
  }
  return d + "Z";
}

function newPatterns(kind: TopPattern, accent: string): AvatarNode[] {
  const out: AvatarNode[] = [];
  if (kind === "dots") {
    for (let row = 0; row < 7; row++) for (let col = 0; col < 7; col++) {
      const x = 44 + col * 5.4 + (row % 2 ? 2.7 : 0);
      const y = 51.5 + row * 5.2;
      if (inside(x, y)) out.push(C(r1(x), r1(y), 1.15, accent));
    }
  }
  if (kind === "gingham") {
    const ys = [50, 56, 62, 68, 74, 80];
    const xs = [44.6, 50.6, 56.6, 62.6, 68.6, 74.6];
    for (const y of ys) out.push(P(`M${r1(leftEdge(Math.max(y, 55)) + 0.4)} ${y}H${r1(rightEdge(Math.max(y, 55)) - 0.4)}V${y + 3}H${r1(leftEdge(Math.max(y + 3, 55)) + 0.4)}Z`, mix(accent, "#FFFFFF", 0.35)));
    for (const x of xs) out.push(R(x, 48, 3, 37.6, 0, mix(accent, "#FFFFFF", 0.35)));
    for (const y of ys) for (const x of xs) out.push(R(x, y, 3, 3, 0, accent));
  }
  if (kind === "stars") {
    for (const [x, y, r] of [[47, 56, 2.4], [58, 53.4, 1.8], [69.6, 58, 2.4], [52.6, 66, 2], [64.2, 69, 2.6], [46.6, 77.4, 2], [57.6, 80, 2.4], [72, 79, 1.8]] as [number, number, number][]) out.push(P(star(x, y, r), accent));
  }
  if (kind === "zigzag") {
    for (const y of [56, 64, 72, 80]) {
      const l = leftEdge(y) + 1.2;
      const rgt = rightEdge(y) - 1.2;
      const n = 8;
      let d = `M${r1(l)} ${y}`;
      for (let i = 1; i <= n; i++) d += `L${r1(l + ((rgt - l) * i) / n)} ${i % 2 ? y - 2.4 : y}`;
      out.push(P(d, "none", accent, 1.4));
    }
  }
  return out;
}

function topPattern(kind: TopPattern, accent: string): AvatarNode[] {
  const out0 = newPatterns(kind, accent);
  if (out0.length) return out0;
  const out: AvatarNode[] = [];
  if (kind === "flowers") {
    for (const [x, y] of [[47, 58], [62, 54], [72.5, 66], [52, 73], [66, 79.5], [45.5, 82]] as Pt[]) {
      for (let i = 0; i < 5; i++) {
        const t = (i / 5) * Math.PI * 2 - Math.PI / 2;
        out.push(C(r1(x + Math.cos(t) * 2.1), r1(y + Math.sin(t) * 2.1), 1.7, "#FFF7EA"));
      }
      out.push(C(x, y, 1.2, accent));
    }
  }
  if (kind === "waves") {
    for (const y of [57, 64, 71, 78]) {
      const l = leftEdge(y) + 1.5;
      const step = (rightEdge(y) - 1.5 - l) / 4;
      let d = `M${r1(l)} ${y}`;
      for (let i = 0; i < 4; i++) d += `q${r1(step / 2)} ${i % 2 ? 2.4 : -2.4} ${r1(step)} 0`;
      out.push(P(d, "none", accent, 1.1));
    }
  }
  if (kind === "stripes") {
    for (const y of [53, 59, 65, 71, 77]) out.push(P(`M${r1(leftEdge(y) + 0.6)} ${y}H${r1(rightEdge(y) - 0.6)}V${y + 2.4}H${r1(leftEdge(y + 2.4) + 0.6)}Z`, accent));
  }
  if (kind === "confetti") {
    for (const [x, y, r] of [[47, 57, 20], [58, 61, -30], [70, 56, 45], [51, 69, -15], [65, 71, 30], [73, 78, -40], [48, 80, 10], [59, 81, 60]] as [number, number, number][]) {
      out.push(G(`translate(${x} ${y}) rotate(${r})`, [R(-1.8, -1, 3.6, 2, 0.4, accent)]));
    }
  }
  return out;
}

const hatOn = (a: Avatar) => a.hat === "beanie" || a.hat === "cap" || a.hat === "sunhat";

/** Points around a circle, from angle a0 to a1 in degrees (0 = right, 90 = down). */
function arcPts(cx: number, cy: number, r: number, a0: number, a1: number, n: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const t = ((a0 + ((a1 - a0) * i) / Math.max(1, n - 1)) * Math.PI) / 180;
    out.push([r1(cx + Math.cos(t) * r), r1(cy + Math.sin(t) * r)]);
  }
  return out;
}

/** Round curls along an arc, shaded on the right of the head. */
function curls(pts: Pt[], r: number, h: string, withShine = true): AvatarNode[] {
  const out: AvatarNode[] = [];
  for (const [x, y] of pts) out.push(C(x, y, r, x > 61 ? shadeOf(h) : h));
  if (withShine) for (const [x, y] of pts) if (x < 60) out.push(P(`M${r1(x - r * 0.55)} ${r1(y - r * 0.1)}Q${r1(x - r * 0.4)} ${r1(y - r * 0.6)} ${r1(x)} ${r1(y - r * 0.65)}`, "none", mix(h, "#FFF0D0", 0.25), 0.7));
  return out;
}

/** A wavy side panel: an outer edge that swings in and out, from yTop to yBot. */
function wavyPanel(xOut: number, xIn: number, yTop: number, yBot: number, waves: number, amp: number, fill: string): AvatarNode {
  const dir = xOut < xIn ? -1 : 1;
  let d = `M${xIn} ${yTop}L${xOut} ${yTop}`;
  const step = (yBot - yTop) / waves;
  for (let i = 0; i < waves; i++) d += `Q${r1(xOut + dir * (i % 2 ? -amp : amp))} ${r1(yTop + step * (i + 0.5))} ${r1(xOut)} ${r1(yTop + step * (i + 1))}`;
  d += `Q${r1((xOut + xIn) / 2)} ${r1(yBot + 2)} ${xIn} ${r1(yBot - 2)}Z`;
  return P(d, fill);
}

function hairBack(a: Avatar): AvatarNode[] {
  const h = a.colors.hair;
  const s = a.hairStyle;
  if (s === "long") return [P("M46.6 44V25Q46.6 11 60 11Q73.4 11 73.4 25V44Q73.4 45.5 72 45.5H48Q46.6 45.5 46.6 44Z", h), P("M66 11.8Q73.4 14 73.4 25V44Q73.4 45.5 72 45.5H68Z", shadeOf(h))];
  if (s === "straight") return [P("M46 46V25Q46 10.6 60 10.6Q74 10.6 74 25V46Z", h), P("M66 11.4Q74 14 74 25V46H68Z", shadeOf(h))];
  if (s === "ponytail") return [P("M67 13Q81 12 80.4 28Q80 38 73.6 45Q76 32 69.6 22Z", shadeOf(h)), P("M68 14Q77 15 76.6 26", "none", mix(h, "#FFF0D0", 0.2), 1.1)];
  if (s === "afro" && !hatOn(a)) return [C(60, 19, 16.6, h), P("M60 2.4A16.6 16.6 0 0 1 60 35.6Z", shadeOf(h)), ...curls(arcPts(60, 19, 16.4, 140, 400, 15), 3.5, h)];
  if (s === "curly" && !hatOn(a)) return [C(60, 21, 12.6, h), ...curls(arcPts(60, 21, 12.2, 170, 370, 9), 4.4, h)];
  if (s === "locs") return [P("M47 40V24Q47 10.6 60 10.6Q73 10.6 73 24V40Z", shadeOf(h))];
  if (s === "wavy") return [P("M46.4 44V24Q46.4 10.8 60 10.8Q73.6 10.8 73.6 24V44Z", shadeOf(h))];
  return [];
}

/** In front of the shoulders but behind the face: hair that falls over the shoulders. */
function headBehind(a: Avatar, accent: string): AvatarNode[] {
  const h = a.colors.hair;
  const s = a.hairStyle;
  if (a.hat === "headscarf") {
    const c = accent;
    return [P("M45 30Q45 8.4 60 8.4Q75 8.4 75 30L77 46Q60 54.6 43 46Z", c), P("M64 8.9Q75 11 75 30L77 46Q71 49.6 65 50.6Q70 36 64 8.9Z", shadeOf(c))];
  }
  if (s === "straight") return [P("M46.2 22Q46.2 14 52.4 12.6V54Q52.4 56 50.4 56H47.8Q45.8 56 46 54Z", h), P("M73.8 22Q73.8 14 67.6 12.6V54Q67.6 56 69.6 56H72.2Q74.2 56 74 54Z", shadeOf(h))];
  if (s === "wavy") return [wavyPanel(46.4, 53, 16, 50, 4, 1.8, h), wavyPanel(73.6, 67, 16, 50, 4, 1.8, shadeOf(h))];
  if (s === "curly") return [...curls([[47.6, 27], [46.8, 33.4], [48.2, 39.4]], 3.8, h), ...curls([[72.4, 27], [73.2, 33.4], [71.8, 39.4]], 3.8, h)];
  if (s === "locs") {
    const out: AvatarNode[] = [];
    for (const [x, len, c] of [[50.4, 53, shadeOf(h)], [69.6, 53, shadeOf(shadeOf(h))], [47.2, 50, h], [72.8, 50, shadeOf(h)]] as [number, number, string][]) {
      const sway = x < 60 ? -1.6 : 1.6;
      out.push(P(`M${x} 18Q${r1(x + sway)} ${r1(len / 2 + 9)} ${r1(x - sway * 0.3)} ${len}`, "none", c, 4));
      // Short ridges across each loc, so they read as twisted rather than as ribbons.
      for (let y = 24; y < len - 2; y += 4.2) {
        const cx = r1(x + sway * Math.sin(((y - 18) / (len - 18)) * Math.PI) * 0.75);
        out.push(P(`M${r1(cx - 1.6)} ${r1(y - 0.5)}Q${cx} ${r1(y + 0.9)} ${r1(cx + 1.6)} ${r1(y - 0.5)}`, "none", mix(c, NIGHT, 0.4), 0.6));
      }
    }
    out.push(P("M45.9 47.2h2.6M71.5 47.2h2.6", "none", accent, 1.6));
    return out;
  }
  if (s === "braids") {
    const out: AvatarNode[] = [];
    for (const [x, c] of [[48.2, h], [71.8, shadeOf(h)]] as [number, string][]) {
      for (let y = 24; y <= 50; y += 3.2) out.push(E(x + ((y / 3.2) % 2 ? 0.5 : -0.5), r1(y), 2.9, 2.1, c), P(`M${r1(x - 1.8)} ${r1(y - 0.6)}Q${x} ${r1(y + 1.2)} ${r1(x + 1.8)} ${r1(y - 0.6)}`, "none", mix(c, NIGHT, 0.35), 0.6));
      out.push(R(x - 2.2, 52, 4.4, 1.8, 0.8, accent), P(`M${r1(x - 1.6)} 54.4L${x} 58L${r1(x + 1.6)} 54.4Z`, c));
    }
    return out;
  }
  return [];
}

function hairFront(a: Avatar, accent: string): AvatarNode[] {
  const h = a.colors.hair;
  const hi = mix(h, "#FFF0D0", 0.28);
  const s = a.hairStyle;
  const hat = hatOn(a);
  if (s === "none") return [];
  if (s === "long") return [P("M49 22.5Q49 12.6 60 12.6Q71 12.6 71 22.5Z", h), P("M52 17.2Q55 13.6 60 13.4", "none", hi, 1.4)];
  if (s === "buzz") return [P("M50.8 23Q50.6 12.4 60 12.4Q69.4 12.4 69.2 23Q65 18.4 60 18.4Q55 18.4 50.8 23Z", mix(h, a.colors.base, 0.3))];
  if (s === "straight") return [P("M49 24Q49 12.2 60 12.2Q71 12.2 71 24Q68 16.8 60.6 15.6L60 15.2L59.4 15.6Q52 16.8 49 24Z", h), P("M52.4 17Q55.4 13.6 59 13.4", "none", hi, 1.3)];
  if (s === "wavy") return [P("M49 25Q48.4 12 60 11.8Q71.6 12 71 23Q68 18.4 63.6 18.4Q60.6 22.4 56.6 21Q53.2 22.4 50.4 25.6Z", h), P("M52 18.4Q54.6 14.2 59.6 13.8", "none", hi, 1.3), P("M57 16.2Q60 14.8 63 16.6", "none", shadeOf(h), 0.8)];
  if (s === "ponytail") return [P("M49.4 25Q49 11.6 60 11.4Q71 11.6 70.8 23Q66 17.6 58 17.4Q53 19.4 49.4 25Z", h), P("M52.4 17.6Q55.6 13.6 61 13.4", "none", hi, 1.3), C(69.6, 15.4, 1.9, accent)];
  if (s === "curly") return curls(hat ? [] : [[51.6, 17.4], [55.4, 14.6], [60, 13.8], [64.6, 14.6], [68.4, 17.4]], 3.4, h);
  if (s === "afro") return [P("M50 25Q50 13.4 60 13.4Q70 13.4 70 25Q66 19.8 60 19.6Q54 19.8 50 25Z", h)];
  const coilCap = (top: number) => [P(`M49.6 24.6Q49.4 ${top} 60 ${top}Q70.6 ${top} 70.4 24.6Q66 19.6 60 19.4Q54 19.6 49.6 24.6Z`, h), ...curls(arcPts(60, 22, 10.6, 195, 345, 8), 2.4, h, false), ...[[55, 15.4], [59, 14], [63.4, 14.6], [57, 17.4], [61.6, 17.2], [66, 17.6], [53.6, 18.8]].map(([x, y]) => C(x!, y!, 0.55, shadeOf(h)))];
  if (s === "coils") return coilCap(10.6);
  if (s === "puffs") return [...(hat ? [] : [C(47.4, 11, 6.8, h), ...curls(arcPts(47.4, 11, 6.4, 120, 330, 7), 2.4, h, false), C(72.6, 11, 6.8, shadeOf(h)), ...curls(arcPts(72.6, 11, 6.4, 210, 420, 7), 2.4, shadeOf(h), false)]), ...coilCap(11.4), P("M60 11.6V19.4", "none", mix(h, a.colors.base, 0.5), 0.7)];
  if (s === "locs") {
    const cap = P("M49.2 25Q49 11.4 60 11.2Q71 11.4 70.8 25Q67 19 60 18.6Q53 19 49.2 25Z", h);
    return [cap, P("M53 22.6Q55 15.4 60 13.4M58 19.4Q61 15 66.6 15.2M63.6 19.6Q67 17.8 69.4 20.8", "none", shadeOf(h), 1.1), P("M52 17.2Q54.6 13.6 58.6 12.8", "none", hi, 1.2)];
  }
  if (s === "braids") return [P("M49.4 25Q49 11.6 60 11.4Q71 11.6 70.6 25Q66 18.8 60 18.6Q54 18.8 49.4 25Z", h), P("M60 11.6V18.6", "none", mix(h, a.colors.base, 0.5), 0.7), P("M53.4 16.2Q56 13.6 58.4 13.2", "none", hi, 1.1)];
  const cap = P("M49.2 27V21.5Q49.2 11.4 60.4 11.4Q71 11.4 70.8 21L70.6 24.2Q66 20.6 58.8 20.2Q55.4 23.4 51.8 24.4L51.2 28.6Z", h);
  const shine = P("M52.4 17.4Q55.6 13.4 61 13.2", "none", hi, 1.4);
  if (s === "bun") return [...(hat ? [] : [C(60, 8.6, 5.6, h), P("M60 3A5.6 5.6 0 0 1 60 14.2Z", shadeOf(h))]), cap, shine];
  return [cap, shine];
}

function facialHair(a: Avatar): AvatarNode[] {
  const h = a.colors.hair;
  // The beard leaves the mouth bare, so the mood still shows on any beard colour; the moustache sits just above it.
  if (a.facialHair === "beard")
    return [
      P("M51.2 28Q51.6 39.6 60 39.8Q68.4 39.6 68.8 28L67.4 28Q66.8 33.2 64.4 33.4Q64.2 37.8 60 37.8Q55.8 37.8 55.6 33.4Q53.2 33.2 52.6 28Z", h),
      P("M64.4 33.4Q66.8 33.2 67.4 28H68.8Q68.4 39.6 60 39.8Q65.8 37.6 64.4 33.4Z", shadeOf(h)),
      P("M56.2 32.8Q58 31 60 32.2Q62 31 63.8 32.8Q62 33.2 60 32.7Q58 33.2 56.2 32.8Z", h),
    ];
  if (a.facialHair === "moustache") return [P("M56 33.2Q58 31 60 32.4Q62 31 64 33.2Q62 34 60 33.2Q58 34 56 33.2Z", h)];
  return [];
}

function headFront(a: Avatar, accent: string): AvatarNode[] {
  const out: AvatarNode[] = [];
  const c = accent;
  if (a.extras?.includes("earrings")) out.push(P("M51 33.6a1.6 1.6 0 1 0 0.1 0Z", "none", "#FFC53D", 0.9), P("M69 33.6a1.6 1.6 0 1 0 0.1 0Z", "none", "#E0A62E", 0.9));
  if (a.hat === "headscarf") out.push(P("M51.2 30Q50.6 14.6 60 14.4Q69.4 14.6 68.8 30Q68.4 38.4 60 39.6Q51.6 38.4 51.2 30Z", "none", c, 2.6), P("M52 20Q54.6 14.4 60 14", "none", lightOf(c), 1));
  if (a.hat === "beanie") out.push(P("M48.6 23Q48.2 8.6 60 8.6Q71.8 8.6 71.4 23Z", c), P("M65 9.2Q71.8 11 71.4 23H66.6Q67.6 14 65 9.2Z", shadeOf(c)), R(47.8, 19.6, 24.4, 5, 2, shadeOf(c)), P("M50.6 20.4v3.4M53.6 20.4v3.4M56.6 20.4v3.4M59.6 20.4v3.4M62.6 20.4v3.4M65.6 20.4v3.4M68.6 20.4v3.4", "none", mix(c, NIGHT, 0.55), 0.6), C(60, 7.4, 3, "#FFF7EA"));
  if (a.hat === "cap") out.push(P("M49.4 22Q49.4 10.2 60 10.2Q70.6 10.2 70.6 22Z", c), P("M65 10.8Q70.6 13 70.6 22H66.4Q67 15 65 10.8Z", shadeOf(c)), P("M58 20.2H75.6Q78 21.8 75 23H58Z", shadeOf(c)), C(60, 10.4, 1.2, lightOf(c)), P("M52.6 15.6Q55.4 12.2 59.6 11.8", "none", lightOf(c), 1.1));
  if (a.hat === "sunhat") out.push(E(60, 20.8, 17.6, 3.6, shadeOf(c)), E(60, 20.2, 17, 3, c), P("M50.6 20.6Q50.6 9.4 60 9.4Q69.4 9.4 69.4 20.6Z", c), P("M65 10Q69.4 12 69.4 20.6H66Q66.6 14 65 10Z", shadeOf(c)), R(50.4, 17, 19.2, 2.8, 0.6, "#FFF7EA"));
  if (a.hat === "headband") out.push(P("M49.6 22.4Q50 12.8 60 12.6Q70 12.8 70.4 22.4", "none", c, 2.4), P("M64.6 12.6L68.6 9.4L69.4 14.2ZM64.6 12.6L62.4 8.4L60.8 12.8Z", c), C(64.6, 12.6, 1.4, shadeOf(c)));
  if (a.extras?.includes("headphones")) out.push(P("M48.8 27Q48.4 9.4 60 9.4Q71.6 9.4 71.2 27", "none", "#2A2440", 2.2), R(46.2, 23.2, 4.8, 8.6, 2.2, c), R(69, 23.2, 4.8, 8.6, 2.2, shadeOf(c)));
  return out;
}

function face(a: Avatar, mood: AvatarMood): AvatarNode[] {
  const shaved = a.hairStyle === "none" || a.hat === "headscarf";
  const skin = a.colors.base;
  const brow = shaved ? shade(skin, -0.5) : luminance(a.colors.hair) > 0.6 ? shade(a.colors.hair, -0.45) : a.colors.hair;
  const L: Pt = [55.6, 27.4];
  const Rr: Pt = [64.4, 27.4];
  const out: AvatarNode[] = [];
  const open = (x: number, y: number, s = 1) => out.push(E(x, y, r1(1.35 * s), r1(1.7 * s), INK), C(r1(x + 0.45), r1(y - 0.6), r1(0.45 * s), "#FFFFFF"));
  const shut = (x: number, y: number) => out.push(P(`M${r1(x - 2)} ${r1(y + 0.7)}Q${x} ${r1(y - 1.9)} ${r1(x + 2)} ${r1(y + 0.7)}`, "none", INK, 1.35));
  const lid = (x: number, y: number) => out.push(P(`M${r1(x - 2)} ${y}H${r1(x + 2)}`, "none", INK, 1.3), E(x, r1(y + 0.9), 1.1, 0.7, INK));
  const brows = (dy: number, tilt = 0, ldy = dy) =>
    out.push(
      P(`M53.4 ${r1(23.4 - ldy + tilt)}L57.6 ${r1(22.8 - ldy - tilt)}`, "none", brow, 1.3),
      P(`M62.4 ${r1(22.8 - dy - tilt)}L66.6 ${r1(23.4 - dy + tilt)}`, "none", brow, 1.3),
    );
  const my = 33.4;
  switch (mood) {
    case "happy":
      open(...L); open(...Rr); brows(0);
      out.push(P(`M57.4 ${my}Q60 ${my + 2.4} 62.6 ${my}`, "none", INK, 1.3));
      break;
    case "joy":
      shut(...L); shut(...Rr); brows(1.2, -0.3);
      out.push(P(`M56.6 ${r1(my - 0.6)}H63.4Q63 ${r1(my + 4.4)} 60 ${r1(my + 4.4)}Q57 ${r1(my + 4.4)} 56.6 ${r1(my - 0.6)}Z`, INK), E(60, r1(my + 2.9), 1.8, 0.9, "#E9686B"));
      break;
    case "wink":
      shut(...L); open(...Rr); brows(0.2, 0, -0.6);
      out.push(P(`M57.2 ${r1(my + 0.2)}Q60.4 ${r1(my + 2.4)} 63 ${r1(my - 0.8)}`, "none", INK, 1.3));
      break;
    case "wow":
      open(L[0], L[1], 1.3); open(Rr[0], Rr[1], 1.3); brows(2.2, -0.4);
      out.push(E(60, r1(my + 1.2), 1.5, 2, INK));
      break;
    case "sleepy":
      lid(...L); lid(...Rr); brows(-0.5, 0.4);
      out.push(P(`M58.6 ${r1(my + 0.6)}H61.4`, "none", INK, 1.2));
      break;
  }
  out.push(C(53.2, 31.8, 1.7, mix(skin, "#FF5A6E", 0.32)), C(66.8, 31.8, 1.7, mix(shadeOf(skin), "#FF5A6E", 0.28)));
  if (a.extras?.includes("freckles")) {
    const fr = mix(skin, "#5A2A14", 0.42);
    for (const [x, y] of [[52.4, 30.2], [54.4, 30.8], [53.2, 32.4], [65.6, 30.8], [67.6, 30.2], [66.6, 32.4]] as Pt[]) out.push(C(x, y, 0.45, fr));
  }
  const g = a.glasses === true ? "round" : a.glasses || "none";
  const frame = "#1E1630";
  if (g === "round") {
    const ring = (x: number) => `M${r1(x - 3.4)} 27.6a3.4 3.4 0 1 0 6.8 0a3.4 3.4 0 1 0 -6.8 0`;
    out.push(P(ring(55.6) + ring(64.4) + "M59 27.2Q60 26.4 61 27.2", "none", frame, 1.1));
  }
  if (g === "square") out.push(P("M51.9 25H59V30.4H51.9ZM61 25H68.1V30.4H61ZM59 26.6H61", "none", frame, 1.1));
  if (g === "sun") {
    out.push(P("M51.6 25.2H59.2V28.6Q59.2 31.2 56.6 31.2H54.2Q51.6 31.2 51.6 28.6Z", frame), P("M60.8 25.2H68.4V28.6Q68.4 31.2 65.8 31.2H63.4Q60.8 31.2 60.8 28.6Z", frame));
    out.push(P("M59 26.2H61", "none", frame, 1.1), P("M53.4 26.8L55.4 26.6M62.6 26.8L64.6 26.6", "none", "#8F86C8", 0.8));
  }
  return out;
}

function topStyle(style: TopStyle, top: string, bottom: string, skin: string): AvatarNode[] {
  const neck = P("M54.4 46Q60 51.8 65.6 46Z", shadeOf(skin));
  switch (style) {
    case "tee":
    case "dress":
      return [neck];
    case "hoodie":
      return [neck, P("M50.4 46.2Q60 57 69.6 46.2", "none", shadeOf(top), 3.2), P("M56.6 52V59.4M63.4 52V59.4", "none", "#FFF7EA", 0.9), C(56.6, 59.8, 0.9, "#FFF7EA"), C(63.4, 59.8, 0.9, "#FFF7EA"), P("M49.6 70H70.4L72.4 81.6H47.6Z", mix(top, NIGHT, 0.2)), P("M49.6 70H70.4", "none", lightOf(top), 0.9)];
    case "shirt":
      return [neck, P("M60 50.6V86", "none", shadeOf(top), 0.8), ...[58, 65, 72, 79].map((y) => C(61.3, y, 0.85, shadeOf(top))), P("M54 45.6L60 50.8L56.6 54.6L51.6 47.6Z", lightOf(top)), P("M66 45.6L60 50.8L63.4 54.6L68.4 47.6Z", mix(top, NIGHT, 0.18))];
    case "sweater":
      return [P("M54 46L60 55.6L66 46Z", shadeOf(skin)), P("M54 46L60 55.6L66 46", "none", shadeOf(top), 1.8), P(`M${r1(leftEdge(82))} 82H${r1(rightEdge(82))}L77 86H43Z`, shadeOf(top)), P("M46 82.4v3.2M50 82.4v3.2M54 82.4v3.2M58 82.4v3.2M62 82.4v3.2M66 82.4v3.2M70 82.4v3.2M74 82.4v3.2", "none", mix(top, NIGHT, 0.5), 0.6)];
    case "jacket":
      return [P("M55.2 46.2H64.8L63.8 86H56.2Z", "#EFE7DA"), P("M61.2 46.2H64.8L63.8 86H62Z", "#D6CBBB"), neck, P("M55.2 46.2L51.6 56.4L57.4 61Z", lightOf(top)), P("M64.8 46.2L68.4 56.4L62.6 61Z", mix(top, NIGHT, 0.22)), R(46, 66, 6, 1.4, 0.6, shadeOf(top))];
    case "overalls":
      return [neck, P("M49.8 62H70.2L71 86H49Z", bottom), P("M65 62H70.2L71 86H65.6Z", shadeOf(bottom)), P("M48.8 47.4L51.4 62.4", "none", bottom, 2.6), P("M71.2 47.4L68.6 62.4", "none", shadeOf(bottom), 2.6), C(51.4, 63.6, 1.1, "#FFC53D"), C(68.6, 63.6, 1.1, "#E0A62E"), R(55.4, 67, 9.2, 7, 1.2, shadeOf(bottom)), P("M55.4 68.4H64.6", "none", mix(bottom, "#FFC53D", 0.5), 0.6)];
  }
}

// Held things. Each is drawn around its grip point, (0, 0), in the avatar's own units.
const TWO_HANDED: ReadonlySet<AvatarHeld> = new Set<AvatarHeld>(["book", "bowl", "plate", "basket", "towels", "cushion"]);

function heldShapes(held: AvatarHeld, accent: string): AvatarNode[] {
  switch (held) {
    case "mug":
      return [P("M3 -3.4Q8.4 -3.4 8.4 0.6Q8.4 4.4 3 4.2", "none", "#E9E1D4", 1.8), R(-5, -5.6, 9, 11, 2, "#FFFDF8"), R(-5, -2.4, 9, 2.4, 0, accent), P("M-2 -8Q-3.6 -10.6 -2 -13M1.4 -8.4Q-0.2 -11 1.4 -13.4", "none", "#FFFFFF", 0.9)];
    case "spoon":
      return [P("M0 0L9 22", "none", "#9C6B43", 2.6), E(10.4, 25.4, 3, 4.4, "#9C6B43")];
    case "list":
      return [G("rotate(-12)", [R(-5, -15, 11, 14, 1, "#FFFDF8"), P("M-3 -11.4h7M-3 -8h5.4M-3 -4.6h6.4", "none", "#B9B1A3", 0.9), P("M-3.6 -11.8l0.8 0.9l1.4 -1.8", "none", accent, 0.8)])];
    case "remote":
      return [G("rotate(-18)", [R(-2.6, -12, 5.2, 14, 1.8, "#2F333B"), C(0, -9, 1.1, "#E2524A"), C(0, -5.6, 0.8, "#8C93A0"), C(0, -3.2, 0.8, "#8C93A0")])];
    case "jar":
      return [R(-4.6, -15, 9.2, 13, 2.4, "#E9EEF0"), R(-3.4, -11, 6.8, 8.4, 1.4, accent), R(-5.2, -17.6, 10.4, 3.6, 1.4, "#9C6B43"), R(-3.4, -9, 6.8, 3, 0, "#FFFDF8")];
    case "tote":
      return [P("M-4 0Q-6 6 -6 9M4 0Q6 6 6 9", "none", shadeOf(accent), 1.4), P("M-9 9H9L8 24H-8Z", accent), P("M3 9H9L8 24H4Z", shadeOf(accent)), P("M-5 9Q-6 3 -2 2Q-1 6 -3 9Z", "#5E9A47"), P("M1 9Q2 2 5 3Q5 7 3 9Z", "#7FB561"), C(-1, 7.4, 2.6, "#E8865A")];
    case "duster":
      return [P("M0 0L3 -18", "none", "#9C6B43", 2), E(4, -24, 5, 7.4, "#F4A9C0"), E(2.6, -27, 3, 4.4, "#FFD3E0")];
    case "book":
      return [P("M-15 2L0 5L15 2V-11L0 -8L-15 -11Z", "#9A4513"), P("M-13 1L0 3.4V-9.4L-13 -12Z", "#FFFDF8"), P("M13 1L0 3.4V-9.4L13 -12Z", "#F4ECDD"), P("M-10 -7.6l7 1.4M-10 -4.4l7 1.4M3 -6.2l7 -1.4M3 -3l7 -1.4", "none", "#CDBFA8", 0.8)];
    case "bowl":
      return [P("M-10 -6Q0 -12 10 -6Z", "#F2C94C"), C(-3, -8, 1.6, "#5E9A47"), C(3, -8.4, 1.6, "#D9523A"), P("M-12 -6H12Q11 5 0 5Q-11 5 -12 -6Z", "#FFFFFF"), P("M4 -6H12Q11 5 0 5Q8 1 4 -6Z", "#E4DCD0")];
    case "plate":
      return [E(0, -2, 15, 3.8, "#FFFFFF"), E(0, -1.4, 10, 2.2, "#ECE5DA"), P("M-8 -3Q0 -12 8 -3Z", "#E7B34A"), P("M-5 -5Q0 -9 5 -5", "none", "#D9523A", 2.4), C(2, -8, 1.6, "#5E9A47")];
    case "basket":
      return [P("M-6 -9Q-4 -16 2 -13Q6 -16 9 -9Z", "#9EC5F0"), P("M-12 -8Q-8 -14 -3 -10L-4 -8Z", "#F4A9C0"), R(-17, -9, 34, 18, 4, "#C99A62"), R(5, -9, 12, 18, 4, "#A87A45"), P("M-15 -3H15M-15 3H15", "none", "#A87A45", 1), R(-18, -11, 36, 4, 2, "#B5854F")];
    case "towels":
      return [R(-13, -14, 26, 6, 2.6, "#9EC5F0"), R(-13, -8.4, 26, 6, 2.6, "#FFFDF8"), R(-13, -2.8, 26, 6, 2.6, accent), P("M-13 -11h26M-13 0.2h26", "none", "#FFFFFF", 0.6)];
    case "sock":
      // Hanging from where it's held, the heel and toe kicking forward.
      return [P("M-3.4 -1.6H3.4L3.8 9Q4 12 7.4 12.4L11 12.8Q14.6 13.4 14.2 17Q13.8 20.4 10.2 20.2L2 19.6Q-3.6 19 -3.6 13.6Z", "#FFFDF8"), P("M-3.5 3.2H3.6M-3.6 6.6H3.7", "none", accent, 1.8), P("M10.6 12.8Q14.6 13.4 14.2 17Q13.8 20.4 10.2 20.2Q8.6 16.4 10.6 12.8Z", accent), R(-4, -2.6, 8, 2.6, 1, "#E9E1D4")];
    case "cushion":
      return [R(-14, -14, 28, 22, 7, accent), R(-14, -14, 10, 22, 7, lightOf(accent)), C(0, -3, 1.6, shadeOf(accent)), P("M-10 -10l-4 -4M10 -10l4 -4M-10 4l-4 4M10 4l4 4", "none", accent, 2)];
  }
}

function person(a: Avatar, mood: AvatarMood, pose: AvatarPose, held?: AvatarHeld): AvatarNode[] {
  const style = a.top ?? "tee";
  const { base: skin, top, bottom } = a.colors;
  const kid = a.kind === "kid";
  const h = hash(top + skin);
  const accent = a.colors.accent ?? POP[h % POP.length]!;
  const shoes = POP[(h >>> 4) % POP.length] === accent ? POP[(h + 2) % POP.length]! : POP[(h >>> 4) % POP.length]!;
  const [le, lh, re, rh] = ARMS[pose];
  const body: AvatarNode[] = [
    R(48.6, 82, 10, 31, 1.6, bottom),
    R(61.4, 82, 10, 31, 1.6, shadeOf(bottom)),
    P("M47 116.6Q47 110.6 54 110.6Q60.4 110.6 60.4 116.6Z", shoes),
    P("M59.6 116.6Q59.6 110.6 66 110.6Q73 110.6 73 116.6Z", shadeOf(shoes)),
    ...(style === "dress" ? [P("M43.6 78H76.4L84 101Q60 105 36 101Z", top), P("M68 78H76.4L84 101Q78 102.6 71.6 103.2Z", shadeOf(top)), P("M36.6 101Q60 105 83.4 101", "none", lightOf(top), 1.2)] : []),
    ...(style === "hoodie" ? [P("M46.6 48Q46.6 37.6 60 37.6Q73.4 37.6 73.4 48Z", shadeOf(shadeOf(top)))] : []),
    R(56.6, 40, 6.8, 9, 1.6, shadeOf(skin)),
    P(TORSO, top),
    ...(a.pattern === "colourblock" ? [] : topPattern(a.pattern ?? "plain", accent)),
    P(TORSO_SHADE, shadeOf(top)),
    P(TORSO_LIGHT, lightOf(top)),
    ...(a.pattern === "colourblock" ? [P(`M${r1(leftEdge(68))} 68H${r1(rightEdge(68))}L77 86H43Z`, accent), P(`M66.6 68H${r1(rightEdge(68))}L77 86H65.4Z`, shadeOf(accent)), P(`M${r1(leftEdge(68))} 68H${r1(rightEdge(68))}`, "none", "#FFF7EA", 1)] : []),
    ...topStyle(style, top, bottom, skin),
    ...(a.extras?.includes("scarf") ? [P("M48 46.4Q60 54.6 72 46.4L72.4 51Q60 59 47.6 51Z", accent), P("M62.6 53.6L68.6 52.4L70 68L64.6 69Z", shadeOf(accent)), P("M64.4 66H69.6M64.8 69H69.9", "none", lightOf(accent), 0.9)] : []),
    // The rim of light belongs to the torso, so an arm across the chest covers it.
    P("M39.7 57Q40 46.4 49 46.2H57", "none", RIM, 1.1),
    // Each hand right after its own arm, so the far arm's hand never sits on top of the near arm.
    P(`M42 52L${le[0]} ${le[1]}L${lh[0]} ${lh[1]}`, "none", lightOf(top), 7.6),
    C(lh[0], lh[1], 3.3, skin),
    P(`M78 52L${re[0]} ${re[1]}L${rh[0]} ${rh[1]}`, "none", shadeOf(top), 7.6),
    C(rh[0], rh[1], 3.3, shadeOf(skin)),
  ];
  if (held) {
    // Two-handed things sit between the hands; anything else goes in the right hand. The hands go back on top to hold it.
    const two = TWO_HANDED.has(held);
    const at: Pt = two ? [r1((lh[0] + rh[0]) / 2), r1((lh[1] + rh[1]) / 2 + 2)] : rh;
    body.push(G(`translate(${at[0]} ${at[1]})`, heldShapes(held, accent)));
    if (two) body.push(C(lh[0], lh[1], 3.3, skin));
    body.push(C(rh[0], rh[1], 3.3, shadeOf(skin)));
  }
  const tilt = TILT[mood];
  // The head sits low on the shoulders (a short neck) and tilts with the mood, turning about the base of the neck at (60, 47).
  // A child: a smaller body and a slightly bigger head for it, so they read as a child without looking like a baby.
  // The neck point is moved to where the child's smaller body puts it, so the head always sits on the neck.
  // Rotations are written as translate, rotate, translate (never "rotate(a cx cy)"), which every renderer, the PDF one included, reads the same.
  const neckY = kid ? r1(116 - (116 - 47) * 0.74) : 47;
  const headAt = `translate(60 ${neckY})${kid ? " scale(0.84)" : ""}${tilt ? ` rotate(${tilt})` : ""} translate(-60 -47)`;
  const bodyAt = kid ? "translate(60 116) scale(0.74) translate(-60 -116)" : "translate(0 0)";
  const back = a.hat === "headscarf" ? [] : hairBack(a);
  return [
    ...(back.length ? [G(headAt, [G("translate(0 5)", back)])] : []),
    G(bodyAt, body),
    G(headAt, [
      G("translate(0 5)", [
        ...headBehind(a, accent),
        R(51, 13.6, 18, 24.4, 9, skin),
        P("M64 14.2Q69 15.6 69 24V28.6Q69 37.6 60.6 38Q65.6 34 66.2 27Q66.6 18.4 64 14.2Z", shadeOf(skin)),
        P("M51.4 30Q50.6 18 56 15", "none", RIM, 1),
        ...facialHair(a),
        ...(a.hat === "headscarf" ? [] : hairFront(a, accent)),
        ...face(a, mood),
        ...headFront(a, accent),
      ]),
    ]),
  ];
}

/** The shapes that draw an avatar, on a 120 × 120 grid (`AVATAR_VIEWBOX`). */
export function avatarShapes(a: Avatar, options: AvatarPoseOptions = {}): AvatarNode[] {
  const mood = options.mood ?? "happy";
  const pose = options.pose ?? "down";
  const nodes = a.kind === "adult" || a.kind === "kid" ? person(a, mood, pose, options.held) : petShapes(a, mood, options.held ? heldShapes(options.held, a.colors.top) : undefined);
  return [{ tag: "g", transform: options.flip ? "translate(120 0) scale(-1 1)" : "translate(0 0)", children: nodes }];
}

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);

function nodeToSvg(n: AvatarNode): string {
  switch (n.tag) {
    case "g":
      return `<g transform="${esc(n.transform)}">${n.children.map(nodeToSvg).join("")}</g>`;
    case "path":
      return `<path d="${esc(n.d)}" fill="${esc(n.fill)}"${n.stroke ? ` stroke="${esc(n.stroke)}" stroke-width="${n.strokeWidth ?? 1}"` : ""}/>`;
    case "circle":
      return `<circle cx="${n.cx}" cy="${n.cy}" r="${n.r}" fill="${esc(n.fill)}"${n.opacity !== undefined ? ` opacity="${n.opacity}"` : ""}/>`;
    case "rect":
      return `<rect x="${n.x}" y="${n.y}" width="${n.width}" height="${n.height}" rx="${n.rx}" fill="${esc(n.fill)}"/>`;
    case "ellipse":
      return `<ellipse cx="${n.cx}" cy="${n.cy}" rx="${n.rx}" ry="${n.ry}" fill="${esc(n.fill)}"/>`;
  }
}

/** A standalone SVG document, for exports and anywhere without react-native-svg. */
export function avatarSvg(a: Avatar, options: AvatarPoseOptions & { size?: number; label?: string } = {}): string {
  const size = options.size ?? 120;
  const label = options.label ? ` role="img" aria-label="${esc(options.label)}"` : ` aria-hidden="true"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${AVATAR_VIEWBOX}" width="${size}" height="${size}" stroke-linecap="round" stroke-linejoin="round"${label}>${avatarShapes(a, options).map(nodeToSvg).join("")}</svg>`;
}

/** Any shape tree (an avatar, a scene, a recipe header) as a standalone SVG document. */
export function shapesSvg(nodes: AvatarNode[], width: number, height: number, label?: string): string {
  const a11y = label ? ` role="img" aria-label="${esc(label)}"` : ` aria-hidden="true"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" stroke-linecap="round" stroke-linejoin="round"${a11y}>${nodes.map(nodeToSvg).join("")}</svg>`;
}
