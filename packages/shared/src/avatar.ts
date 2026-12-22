import { z } from "zod";

import { CAT_SHAPES, COAT_PATTERNS, coatOf, DOG_SHAPES, PET_EARS, PET_HEADWEAR, PET_NECKWEAR, PET_TAILS, petShapes } from "./avatar-pets";
import { hash } from "./avatar-draw";
import { heldShapes, personShapes } from "./avatar-people";

/**
 * Family avatars, in the "Poster" style: flat blocks of colour on a 120 × 120
 * grid that stand on a ground line at y = 116, with a hue-shifted, hard-edged
 * shadow side and big patterns that run off the edge of the clothes. The drawing
 * lives in `avatar-people` and `avatar-pets`, on the shared kit in `avatar-draw`. A person (or an adult, for their pets) picks the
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

/** The shapes that draw an avatar, on a 120 × 120 grid (`AVATAR_VIEWBOX`). */
export function avatarShapes(a: Avatar, options: AvatarPoseOptions = {}): AvatarNode[] {
  const mood = options.mood ?? "happy";
  const pose = options.pose ?? "down";
  const nodes = a.kind === "adult" || a.kind === "kid" ? personShapes(a, mood, pose, options.held) : petShapes(a, mood, options.held ? heldShapes(options.held, a.colors.top) : undefined);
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
