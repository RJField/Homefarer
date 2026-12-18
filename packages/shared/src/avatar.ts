import { z } from "zod";

/**
 * Family avatars, in the "Poster" style: flat blocks of colour on a 120 × 120
 * grid that stand on a ground line at y = 116, with a hue-shifted shadow side
 * and a warm rim of light. A person (or an adult, for their pets) picks the
 * kind, a few colors, a hair style, a pattern for their top and glasses. Mood, arm pose and facing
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

/** What's printed on a person's top. */
export const TOP_PATTERNS = ["plain", "stripes", "waves", "flowers", "confetti", "pocket"] as const;
export type TopPattern = (typeof TOP_PATTERNS)[number];
export const AVATAR_MOODS = ["happy", "joy", "wink", "wow", "sleepy"] as const;
export type AvatarMood = (typeof AVATAR_MOODS)[number];

export const AVATAR_POSES = ["down", "wave", "up", "hold", "push", "point", "hips", "think", "shrug", "clap", "cross"] as const;
export type AvatarPose = (typeof AVATAR_POSES)[number];

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a color like #4F7CF0");

export const avatarSchema = z.object({
  version: z.literal(1).default(1),
  kind: z.enum(AVATAR_KINDS),
  /** People: skin, hair, top, bottom. Pets: coat, markings, collar (bottom is unused). */
  colors: z.object({ base: hex, hair: hex, top: hex, bottom: hex }),
  hairStyle: z.enum(HAIR_STYLES).default("short"),
  dogShape: z.enum(DOG_SHAPES).default("classic"),
  /** People only. Optional, so avatars saved before these existed still parse; drawing treats missing as plain / none. */
  pattern: z.enum(TOP_PATTERNS).optional(),
  glasses: z.boolean().optional(),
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
    pattern: pick(TOP_PATTERNS, 22),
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

function topPattern(kind: TopPattern, accent: string): AvatarNode[] {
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
  if (kind === "pocket") out.push(R(64, 60, 7, 8, 1, accent), R(64, 60, 7, 1.6, 0.6, shadeOf(accent)));
  return out;
}

function hairBack(a: Avatar): AvatarNode[] {
  if (a.hairStyle !== "long") return [];
  const h = a.colors.hair;
  // A blunt bob, square at the jaw. It's drawn behind the body, so the shoulders cover its ends instead of the hair covering the top.
  return [P("M46.6 44V25Q46.6 11 60 11Q73.4 11 73.4 25V44Q73.4 45.5 72 45.5H48Q46.6 45.5 46.6 44Z", h), P("M66 11.8Q73.4 14 73.4 25V44Q73.4 45.5 72 45.5H68Z", shadeOf(h))];
}

function hairFront(a: Avatar): AvatarNode[] {
  const h = a.colors.hair;
  const hi = mix(h, "#FFF0D0", 0.28);
  if (a.hairStyle === "none") return [];
  if (a.hairStyle === "long") return [P("M49 22.5Q49 12.6 60 12.6Q71 12.6 71 22.5Z", h), P("M52 17.2Q55 13.6 60 13.4", "none", hi, 1.4)];
  const cap = P("M49.2 27V21.5Q49.2 11.4 60.4 11.4Q71 11.4 70.8 21L70.6 24.2Q66 20.6 58.8 20.2Q55.4 23.4 51.8 24.4L51.2 28.6Z", h);
  const shine = P("M52.4 17.4Q55.6 13.4 61 13.2", "none", hi, 1.4);
  if (a.hairStyle === "bun") return [C(60, 8.6, 5.6, h), P("M60 3A5.6 5.6 0 0 1 60 14.2Z", shadeOf(h)), cap, shine];
  return [cap, shine];
}

function face(a: Avatar, mood: AvatarMood): AvatarNode[] {
  const skin = a.colors.base;
  const brow = a.hairStyle === "none" ? shade(skin, -0.5) : luminance(a.colors.hair) > 0.6 ? shade(a.colors.hair, -0.45) : a.colors.hair;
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
  if (a.glasses) {
    const ring = (x: number) => `M${r1(x - 3.4)} 27.6a3.4 3.4 0 1 0 6.8 0a3.4 3.4 0 1 0 -6.8 0`;
    out.push(P(ring(55.6) + ring(64.4) + "M59 27.2Q60 26.4 61 27.2", "none", "#1E1630", 1.1));
  }
  out.push(C(53.2, 31.8, 1.7, mix(skin, "#FF5A6E", 0.32)), C(66.8, 31.8, 1.7, mix(shadeOf(skin), "#FF5A6E", 0.28)));
  return out;
}

function person(a: Avatar, mood: AvatarMood, pose: AvatarPose): AvatarNode[] {
  const { base: skin, top, bottom } = a.colors;
  const kid = a.kind === "kid";
  const h = hash(top + skin);
  const accent = POP[h % POP.length]!;
  const shoes = POP[(h >>> 4) % POP.length] === accent ? POP[(h + 2) % POP.length]! : POP[(h >>> 4) % POP.length]!;
  const [le, lh, re, rh] = ARMS[pose];
  const body: AvatarNode[] = [
    R(48.6, 82, 10, 31, 1.6, bottom),
    R(61.4, 82, 10, 31, 1.6, shadeOf(bottom)),
    P("M47 116.6Q47 110.6 54 110.6Q60.4 110.6 60.4 116.6Z", shoes),
    P("M59.6 116.6Q59.6 110.6 66 110.6Q73 110.6 73 116.6Z", shadeOf(shoes)),
    R(56.6, 40, 6.8, 9, 1.6, shadeOf(skin)),
    P(TORSO, top),
    ...topPattern(a.pattern ?? "plain", accent),
    P(TORSO_SHADE, shadeOf(top)),
    P(TORSO_LIGHT, lightOf(top)),
    P("M54.4 46Q60 51.8 65.6 46Z", shadeOf(skin)),
    // The rim of light belongs to the torso, so an arm across the chest covers it.
    P("M39.7 57Q40 46.4 49 46.2H57", "none", RIM, 1.1),
    // Each hand right after its own arm, so the far arm's hand never sits on top of the near arm.
    P(`M42 52L${le[0]} ${le[1]}L${lh[0]} ${lh[1]}`, "none", lightOf(top), 7.6),
    C(lh[0], lh[1], 3.3, skin),
    P(`M78 52L${re[0]} ${re[1]}L${rh[0]} ${rh[1]}`, "none", shadeOf(top), 7.6),
    C(rh[0], rh[1], 3.3, shadeOf(skin)),
  ];
  const tilt = TILT[mood];
  // The head sits low on the shoulders (a short neck) and tilts with the mood, turning about the base of the neck at (60, 47).
  // A child: a smaller body and a slightly bigger head for it, so they read as a child without looking like a baby.
  // The neck point is moved to where the child's smaller body puts it, so the head always sits on the neck.
  // Rotations are written as translate, rotate, translate (never "rotate(a cx cy)"), which every renderer, the PDF one included, reads the same.
  const neckY = kid ? r1(116 - (116 - 47) * 0.74) : 47;
  const headAt = `translate(60 ${neckY})${kid ? " scale(0.84)" : ""}${tilt ? ` rotate(${tilt})` : ""} translate(-60 -47)`;
  const bodyAt = kid ? "translate(60 116) scale(0.74) translate(-60 -116)" : "translate(0 0)";
  const back = hairBack(a);
  return [
    ...(back.length ? [G(headAt, [G("translate(0 5)", back)])] : []),
    G(bodyAt, body),
    G(headAt, [
      G("translate(0 5)", [
        R(51, 13.6, 18, 24.4, 9, skin),
        P("M64 14.2Q69 15.6 69 24V28.6Q69 37.6 60.6 38Q65.6 34 66.2 27Q66.6 18.4 64 14.2Z", shadeOf(skin)),
        P("M51.4 30Q50.6 18 56 15", "none", RIM, 1),
        ...hairFront(a),
        ...face(a, mood),
      ]),
    ]),
  ];
}

function classicDog(a: Avatar, mood: AvatarMood, ink: string): AvatarNode[] {
  const { base, hair, top } = a.colors;
  const joy = mood === "joy";
  const nodes: AvatarNode[] = [
    { tag: "path", d: joy ? "M32 72Q22 60 30 48" : "M32 76Q20 70 22 56", fill: "none", stroke: base, strokeWidth: 6 },
    { tag: "rect", x: 44, y: 90, width: 8, height: 24, rx: 4, fill: shadeOf(base) },
    { tag: "rect", x: 80, y: 90, width: 8, height: 24, rx: 4, fill: shadeOf(base) },
    { tag: "rect", x: 36, y: 92, width: 9, height: 24, rx: 4.5, fill: base },
    { tag: "rect", x: 71, y: 92, width: 9, height: 24, rx: 4.5, fill: base },
    { tag: "rect", x: 28, y: 64, width: 62, height: 34, rx: 17, fill: base },
    P("M29.2 86H88.8Q86 98 73 98H45Q32 98 29.2 86Z", shadeOf(base)),
    { tag: "circle", cx: 46, cy: 75, r: 8, fill: hair },
    P("M38 64.8H72", "none", RIM, 1.2),
    { tag: "rect", x: 77, y: 60, width: 7, height: 26, rx: 3.5, fill: top },
    { tag: "circle", cx: 88, cy: 54, r: 17, fill: base },
    P("M80 69Q92 70 99 62L104 64Q96 74 80 69Z", shadeOf(base)),
    P("M72.4 50Q74 39.6 84.6 37.4", "none", RIM, 1.2),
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
  const far = luminance(base) < 0.3 ? mix(base, "#6A5AA8", 0.22) : shadeOf(base);
  const outline = (d: string, fill: string): AvatarNode => ({ tag: "path", d, fill, stroke: fill, strokeWidth: 2 });
  const nodes: AvatarNode[] = [
    { tag: "path", d: mood === "joy" ? "M28 59L25 44" : "M28 59L21 47", fill: "none", stroke: base, strokeWidth: 5 },
    outline(
      "M26 62C26 57 29 55 34 55L68 51C74 49 77 44 79 37C80 31 81 27 84 24L92 22L109 28Q113 29 112.5 32L104 36Q96 38 93 40C91 46 92 52 94 58Q96 67 90 72L90 112Q90.5 116 87 116L84 116L83 80Q72 80 62 70Q52 78 42 86L27.5 99L27.5 112Q28 116 25 116L22 116L21 100Q19 92 26 84Q22 76 24 68Q24 64 26 62Z",
      base,
    ),
    { tag: "path", d: "M28.4 58.6C29 56.2 31 55.4 34 55.2L68 51.2C73.6 49.4 76.4 44.6 78.4 37.6", fill: "none", stroke: RIM, strokeWidth: 1.5 },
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
  const dark = shadeOf(base);
  return [
    { tag: "path", d: mood === "joy" ? "M34 78Q20 60 30 44Q34 38 40 42" : "M34 80Q14 74 20 52Q23 42 32 46", fill: "none", stroke: base, strokeWidth: 5 },
    { tag: "rect", x: 46, y: 92, width: 6, height: 22, rx: 3, fill: dark },
    { tag: "rect", x: 78, y: 92, width: 6, height: 22, rx: 3, fill: dark },
    { tag: "rect", x: 38, y: 94, width: 7, height: 22, rx: 3.5, fill: base },
    { tag: "rect", x: 71, y: 94, width: 7, height: 22, rx: 3.5, fill: base },
    { tag: "rect", x: 30, y: 70, width: 56, height: 28, rx: 14, fill: base },
    P("M31 88H85Q82 98 72 98H44Q34 98 31 88Z", dark),
    { tag: "path", d: "M48 71.5v7M58 71v8M68 71.5v7", fill: "none", stroke: hair, strokeWidth: 4 },
    P("M40 70.8H72", "none", RIM, 1.2),
    { tag: "rect", x: 76, y: 62, width: 6, height: 20, rx: 3, fill: top },
    { tag: "path", d: "M74 52L76 37L85 45ZM87 44L97 36L98 51Z", fill: base },
    { tag: "path", d: "M76.5 48L77.5 41L82 45ZM89.5 45L95 40.5L95.5 48Z", fill: hair },
    { tag: "circle", cx: 86, cy: 58, r: 15, fill: base },
    P("M79 71Q90 74 97 66L100 67Q93 77 79 71Z", dark),
    P("M71.6 55Q73 45.6 82.4 43.4", "none", RIM, 1.2),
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
