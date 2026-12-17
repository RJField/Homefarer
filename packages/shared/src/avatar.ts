import { z } from "zod";

/**
 * Family avatars, in the "Bean" style: flat shapes on a 120 × 120 grid that
 * stand on a ground line at y = 116. A person (or an adult, for their pets)
 * picks the kind, a few colors and a hair style. Mood, arm pose and facing
 * direction are not stored: the place that shows the avatar sets them.
 *
 * The drawing is plain data (`avatarShapes`), so the app can draw it with
 * react-native-svg and the server can turn it into SVG for exports.
 */

export const AVATAR_KINDS = ["adult", "kid", "dog", "cat"] as const;
export type AvatarKind = (typeof AVATAR_KINDS)[number];
export const PERSON_KINDS = ["adult", "kid"] as const satisfies readonly AvatarKind[];
export const PET_KINDS = ["dog", "cat"] as const satisfies readonly AvatarKind[];

export const HAIR_STYLES = ["short", "long", "bun", "none"] as const;
export type HairStyle = (typeof HAIR_STYLES)[number];

export const DOG_SHAPES = ["classic", "doberman"] as const;
export type DogShape = (typeof DOG_SHAPES)[number];

export const AVATAR_MOODS = ["happy", "joy", "wink", "wow", "sleepy"] as const;
export type AvatarMood = (typeof AVATAR_MOODS)[number];

export const AVATAR_POSES = ["down", "wave", "up", "hold", "push", "point"] as const;
export type AvatarPose = (typeof AVATAR_POSES)[number];

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a color like #4F7CF0");

export const avatarSchema = z.object({
  version: z.literal(1).default(1),
  kind: z.enum(AVATAR_KINDS),
  /** People: skin, hair, top, bottom. Pets: coat, markings, collar (bottom is unused). */
  colors: z.object({ base: hex, hair: hex, top: hex, bottom: hex }),
  hairStyle: z.enum(HAIR_STYLES).default("short"),
  dogShape: z.enum(DOG_SHAPES).default("classic"),
});
export type Avatar = z.infer<typeof avatarSchema>;

/** The swatches the editor offers. Any hex color is valid; these are the suggestions. */
export const AVATAR_PALETTES = {
  skin: ["#FBE3CF", "#F2C6A0", "#E0A97E", "#C98E62", "#A86F4C", "#8D5B3E", "#6B432C", "#4A2E20"],
  hair: ["#1E1A18", "#3B2A22", "#6B3F25", "#A0522D", "#D9A35B", "#EAD9A8", "#B8B8B8", "#6C8EBF"],
  top: ["#4F7CF0", "#E8865A", "#F3C84B", "#6DAA6B", "#C46BAE", "#E2524A", "#EDE6DA", "#2E3A59"],
  bottom: ["#2E3A59", "#3A3D42", "#4A6FA5", "#6B4E3D", "#1E1A18", "#7A8B6F", "#B3A79A", "#8E3B46"],
  coat: ["#F4F0E8", "#F3D9A4", "#E9A15B", "#D9A066", "#A8683B", "#6B4A33", "#7A3B22", "#26211F"],
  markings: ["#2C2F35", "#8A5A35", "#B5652A", "#FFFFFF", "#F3D9A4", "#5A4636", "#B8692E", "#E9A15B"],
} as const;

/** Which color slots a kind uses, with the label and swatches the editor shows. */
export function avatarColorSlots(kind: AvatarKind): { slot: keyof Avatar["colors"]; label: string; palette: readonly string[] }[] {
  if (kind === "dog" || kind === "cat") {
    return [
      { slot: "base", label: "Coat", palette: AVATAR_PALETTES.coat },
      { slot: "hair", label: "Markings", palette: AVATAR_PALETTES.markings },
      { slot: "top", label: "Collar", palette: AVATAR_PALETTES.top },
    ];
  }
  return [
    { slot: "base", label: "Skin", palette: AVATAR_PALETTES.skin },
    { slot: "hair", label: "Hair", palette: AVATAR_PALETTES.hair },
    { slot: "top", label: "Top", palette: AVATAR_PALETTES.top },
    { slot: "bottom", label: "Bottom", palette: AVATAR_PALETTES.bottom },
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
      colors: { base: pick(AVATAR_PALETTES.coat, 0), hair: pick(AVATAR_PALETTES.markings, 5), top: pick(AVATAR_PALETTES.top, 10), bottom: "#2E3A59" },
      hairStyle: "none",
      dogShape: "classic",
    };
  }
  return {
    version: 1,
    kind,
    colors: {
      base: pick(AVATAR_PALETTES.skin, 0),
      hair: pick(AVATAR_PALETTES.hair, 5),
      top: pick(AVATAR_PALETTES.top, 10),
      bottom: pick(AVATAR_PALETTES.bottom, 15),
    },
    hairStyle: pick(["short", "long", "bun"] as const, 20),
    dogShape: "classic",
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
  /** Face left instead of right (pets) or mirror a person. */
  flip?: boolean;
}

export const AVATAR_VIEWBOX = "0 0 120 120";
const INK = "#1B1512";
const LIGHT_INK = "#F4EFE8";

function shade(color: string, amount: number): string {
  const n = parseInt(color.slice(1), 16) || 0;
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(amount < 0 ? c * (1 + amount) : c + (255 - c) * amount)));
  return "#" + [n >> 16, (n >> 8) & 255, n & 255].map((c) => f(c).toString(16).padStart(2, "0")).join("");
}

function luminance(color: string): number {
  const n = parseInt(color.slice(1), 16) || 0;
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

type EyeStyle = "dot" | "joy" | "wow" | "sleepy";
const EYES: Record<AvatarMood, [EyeStyle, EyeStyle]> = {
  happy: ["dot", "dot"],
  joy: ["joy", "joy"],
  wink: ["joy", "dot"],
  wow: ["wow", "wow"],
  sleepy: ["sleepy", "sleepy"],
};

const dot = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
const r1 = (n: number) => Math.round(n * 10) / 10;

function eye(x: number, y: number, style: EyeStyle, ink: string): AvatarNode {
  if (style === "dot" || style === "wow") return { tag: "path", d: dot(x, y, style === "wow" ? 3.2 : 2.3), fill: ink };
  const d =
    style === "joy"
      ? `M${r1(x - 3)} ${r1(y + 1)}Q${x} ${r1(y - 3.5)} ${r1(x + 3)} ${r1(y + 1)}`
      : `M${r1(x - 3)} ${r1(y - 0.5)}Q${x} ${r1(y + 2.5)} ${r1(x + 3)} ${r1(y - 0.5)}`;
  return { tag: "path", d, fill: "none", stroke: ink, strokeWidth: 2.2 };
}

const ARMS: Record<AvatarPose, [[number, number], [number, number], [number, number], [number, number]]> = {
  down: [[39, 72], [37, 86], [81, 72], [83, 86]],
  wave: [[39, 72], [37, 86], [88, 58], [92, 38]],
  up: [[32, 56], [28, 38], [88, 56], [92, 38]],
  hold: [[36, 78], [52, 80], [84, 78], [68, 80]],
  push: [[52, 74], [80, 76], [86, 68], [97, 72]],
  point: [[39, 72], [37, 86], [86, 60], [99, 55]],
};

const MOUTHS: Record<AvatarMood, AvatarNode> = {
  happy: { tag: "path", d: "M54 43Q60 48 66 43", fill: "none", stroke: INK, strokeWidth: 2 },
  wink: { tag: "path", d: "M54 43Q60 48 66 43", fill: "none", stroke: INK, strokeWidth: 2 },
  joy: { tag: "path", d: "M53 42Q60 52 67 42Z", fill: INK, stroke: INK, strokeWidth: 1.5 },
  wow: { tag: "path", d: dot(60, 45, 3), fill: INK },
  sleepy: { tag: "path", d: "M57 45Q60 46.5 63 45", fill: "none", stroke: INK, strokeWidth: 2 },
};

const HAIR_SHORT = "M41 35A19 19 0 0 1 79 35C76 28 66 22 54 26C48 28 44 31 41 35Z";
const HAIR_BUN = "M53 12a7 7 0 1 0 14 0a7 7 0 1 0 -14 0";
const HAIR_LONG_BACK = "M40 34A20 20 0 0 1 80 34L81 60Q72 63 68 56L52 56Q48 63 39 60Z";

function person(a: Avatar, mood: AvatarMood, pose: AvatarPose): AvatarNode[] {
  const { base, hair, top, bottom } = a.colors;
  const kid = a.kind === "kid";
  const [lc, le, rc, re] = ARMS[pose];
  const arm = shade(top, -0.16);
  const [left, right] = EYES[mood];

  const body: AvatarNode[] = [
    { tag: "rect", x: 49, y: 92, width: 9, height: 24, rx: 4.5, fill: bottom },
    { tag: "rect", x: 62, y: 92, width: 9, height: 24, rx: 4.5, fill: bottom },
    { tag: "rect", x: 40, y: 52, width: 40, height: 48, rx: 18, fill: top },
    { tag: "path", d: `M45 62Q${lc[0]} ${lc[1]} ${le[0]} ${le[1]}`, fill: "none", stroke: arm, strokeWidth: 8 },
    { tag: "path", d: `M75 62Q${rc[0]} ${rc[1]} ${re[0]} ${re[1]}`, fill: "none", stroke: arm, strokeWidth: 8 },
    { tag: "circle", cx: le[0], cy: le[1], r: 4.6, fill: base },
    { tag: "circle", cx: re[0], cy: re[1], r: 4.6, fill: base },
  ];
  const head: AvatarNode[] = [];
  if (a.hairStyle === "long") head.push({ tag: "path", d: HAIR_LONG_BACK, fill: hair });
  head.push({ tag: "circle", cx: 60, cy: 34, r: 18, fill: base });
  if (a.hairStyle !== "none") head.push({ tag: "path", d: a.hairStyle === "bun" ? HAIR_SHORT + HAIR_BUN : HAIR_SHORT, fill: hair });
  head.push(
    { tag: "circle", cx: 49, cy: 42, r: 3, fill: "#FF8A80", opacity: 0.35 },
    { tag: "circle", cx: 71, cy: 42, r: 3, fill: "#FF8A80", opacity: 0.35 },
    eye(53, 36, left, INK),
    eye(67, 36, right, INK),
    MOUTHS[mood],
  );

  // A kid is the same figure with a smaller body and a relatively bigger head.
  return [
    { tag: "g", transform: kid ? "translate(60 116) scale(0.62) translate(-60 -116)" : "translate(0 0)", children: body },
    { tag: "g", transform: kid ? "translate(60 64) scale(0.82) translate(-60 -34)" : "translate(0 0)", children: head },
  ];
}

function classicDog(a: Avatar, mood: AvatarMood, ink: string): AvatarNode[] {
  const { base, hair, top } = a.colors;
  const joy = mood === "joy";
  const nodes: AvatarNode[] = [
    { tag: "path", d: joy ? "M32 72Q22 60 30 48" : "M32 76Q20 70 22 56", fill: "none", stroke: base, strokeWidth: 6 },
    { tag: "rect", x: 44, y: 90, width: 8, height: 24, rx: 4, fill: shade(base, -0.22) },
    { tag: "rect", x: 80, y: 90, width: 8, height: 24, rx: 4, fill: shade(base, -0.22) },
    { tag: "rect", x: 36, y: 92, width: 9, height: 24, rx: 4.5, fill: base },
    { tag: "rect", x: 71, y: 92, width: 9, height: 24, rx: 4.5, fill: base },
    { tag: "rect", x: 28, y: 64, width: 62, height: 34, rx: 17, fill: base },
    { tag: "circle", cx: 46, cy: 75, r: 8, fill: hair },
    { tag: "rect", x: 77, y: 60, width: 7, height: 26, rx: 3.5, fill: top },
    { tag: "circle", cx: 88, cy: 54, r: 17, fill: base },
    { tag: "ellipse", cx: 101, cy: 60, rx: 10, ry: 7.5, fill: shade(base, 0.3) },
    { tag: "ellipse", cx: 109, cy: 57, rx: 3.4, ry: 2.8, fill: INK },
    { tag: "path", d: "M80 40Q70 44 72 62Q81 60 86 44Z", fill: hair },
    eye(92, 50, EYES[mood][0], ink),
  ];
  if (joy) nodes.push({ tag: "path", d: "M101 66.5Q102.5 76 107 67Z", fill: "#F07C8A" });
  const mouth = mood === "wow" ? dot(104, 67.5, 2) : mood === "sleepy" ? "M100 67h5" : "M99 66Q103 69 107 66";
  nodes.push({ tag: "path", d: mouth, fill: mood === "wow" ? INK : "none", stroke: INK, strokeWidth: 1.8 });
  return nodes;
}

/** The Doberman / pinscher shape: one flowing silhouette, drawn a little smaller. */
function dobermanDog(a: Avatar, mood: AvatarMood, ink: string): AvatarNode[] {
  const { base, hair, top } = a.colors;
  const style = EYES[mood][0];
  const far = luminance(base) < 0.3 ? shade(base, 0.16) : shade(base, -0.22);
  const outline = (d: string, fill: string): AvatarNode => ({ tag: "path", d, fill, stroke: fill, strokeWidth: 2 });
  const nodes: AvatarNode[] = [
    { tag: "path", d: mood === "joy" ? "M28 59L25 44" : "M28 59L21 47", fill: "none", stroke: base, strokeWidth: 5 },
    outline(
      "M26 62C26 57 29 55 34 55L68 51C74 49 77 44 79 37C80 31 81 27 84 24L92 22L109 28Q113 29 112.5 32L104 36Q96 38 93 40C91 46 92 52 94 58Q96 67 90 72L90 112Q90.5 116 87 116L84 116L83 80Q72 80 62 70Q52 78 42 86L27.5 99L27.5 112Q28 116 25 116L22 116L21 100Q19 92 26 84Q22 76 24 68Q24 64 26 62Z",
      base,
    ),
    { tag: "path", d: "M84 103H90V112Q90.5 116 87 116H84Z", fill: hair },
    { tag: "path", d: "M21.2 103L27.5 103L27.5 112Q28 116 25 116H22Z", fill: hair },
    outline("M81.5 27L81 9L87 24Z", far),
    outline("M85.5 25L88 6L93 23Z", base),
    { tag: "path", d: "M87.5 21L88.6 12L91 21Z", fill: far },
    { tag: "path", d: "M98 31.5L111.5 31Q113 32 112 33L104 36Q98 37.5 95.5 35Z", fill: hair },
    { tag: "ellipse", cx: 92.5, cy: 58, rx: 2.6, ry: 4, fill: hair },
    { tag: "circle", cx: 93, cy: 24.6, r: 1.4, fill: hair },
    { tag: "path", d: "M81 41L91.5 44", fill: "none", stroke: top, strokeWidth: 3.6 },
    { tag: "circle", cx: 111.3, cy: 29.6, r: 2.1, fill: INK },
  ];
  if (mood === "joy") nodes.push({ tag: "path", d: "M100 36Q102 42 105 35Z", fill: "#F07C8A" });
  if (style === "dot" || style === "wow") {
    // A white ring keeps the eye readable on a dark coat.
    nodes.push({ tag: "circle", cx: 94.6, cy: 28.4, r: style === "wow" ? 2.6 : 2, fill: LIGHT_INK });
    nodes.push({ tag: "path", d: style === "wow" ? dot(95, 28.4, 1.4) : dot(95, 28.4, 1), fill: INK });
  } else {
    nodes.push(eye(94.6, 29, style, ink));
  }
  return [{ tag: "g", transform: "translate(62 116) scale(0.72) translate(-62 -116)", children: nodes }];
}

function cat(a: Avatar, mood: AvatarMood, ink: string): AvatarNode[] {
  const { base, hair, top } = a.colors;
  const [left, right] = EYES[mood];
  const dark = shade(base, -0.22);
  return [
    { tag: "path", d: mood === "joy" ? "M34 78Q20 60 30 44Q34 38 40 42" : "M34 80Q14 74 20 52Q23 42 32 46", fill: "none", stroke: base, strokeWidth: 5 },
    { tag: "rect", x: 46, y: 92, width: 6, height: 22, rx: 3, fill: dark },
    { tag: "rect", x: 78, y: 92, width: 6, height: 22, rx: 3, fill: dark },
    { tag: "rect", x: 38, y: 94, width: 7, height: 22, rx: 3.5, fill: base },
    { tag: "rect", x: 71, y: 94, width: 7, height: 22, rx: 3.5, fill: base },
    { tag: "rect", x: 30, y: 70, width: 56, height: 28, rx: 14, fill: base },
    { tag: "path", d: "M48 71.5v7M58 71v8M68 71.5v7", fill: "none", stroke: hair, strokeWidth: 4 },
    { tag: "rect", x: 76, y: 62, width: 6, height: 20, rx: 3, fill: top },
    { tag: "path", d: "M74 52L76 37L85 45ZM87 44L97 36L98 51Z", fill: base },
    { tag: "path", d: "M76.5 48L77.5 41L82 45ZM89.5 45L95 40.5L95.5 48Z", fill: hair },
    { tag: "circle", cx: 86, cy: 58, r: 15, fill: base },
    eye(84, 57, left, ink),
    eye(92.5, 57, right, ink),
    { tag: "circle", cx: 97.5, cy: 62, r: 1.9, fill: "#F07C8A" },
    { tag: "path", d: "M94 65.5q2 2 4 0", fill: "none", stroke: INK, strokeWidth: 1.5 },
    { tag: "path", d: "M100 62.5h8M100 65.5l7 2", fill: "none", stroke: dark, strokeWidth: 1 },
  ];
}

/** The shapes that draw an avatar, on a 120 × 120 grid (`AVATAR_VIEWBOX`). */
export function avatarShapes(a: Avatar, options: AvatarPoseOptions = {}): AvatarNode[] {
  const mood = options.mood ?? "happy";
  const pose = options.pose ?? "down";
  // Eyes on a dark coat are drawn light so they still show.
  const petInk = luminance(a.colors.base) < 0.3 ? LIGHT_INK : INK;
  const nodes =
    a.kind === "adult" || a.kind === "kid"
      ? person(a, mood, pose)
      : a.kind === "cat"
        ? cat(a, mood, petInk)
        : a.dogShape === "doberman"
          ? dobermanDog(a, mood, petInk)
          : classicDog(a, mood, petInk);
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
