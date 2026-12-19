import type { Avatar, AvatarMood, AvatarNode } from "./avatar";

/**
 * Pet avatars: cats and dogs in the same "Poster" style as people, on the same 120 × 120 grid with the ground at y = 116.
 * Every pet except the Doberman is built from one body plan (body, legs, head and tail positions), so ears, tails, coat
 * patterns and accessories work on every shape. The Doberman keeps its own one-piece outline and draws the same options
 * by hand.
 *
 * This module only imports types from `./avatar`, so the two can import each other without a load-order cycle.
 */

export const DOG_SHAPES = ["classic", "doberman", "long", "fluffy", "curly", "stocky"] as const;
export type DogShape = (typeof DOG_SHAPES)[number];
export const CAT_SHAPES = ["classic", "fluffy", "slim", "round"] as const;
export type CatShape = (typeof CAT_SHAPES)[number];
export const DOG_EARS = ["floppy", "pointy", "tipped"] as const;
export const CAT_EARS = ["pointy", "folded", "tufted"] as const;
export const PET_EARS = ["floppy", "pointy", "tipped", "folded", "tufted"] as const;
export type PetEars = (typeof PET_EARS)[number];
export const PET_TAILS = ["long", "curled", "short", "fluffy"] as const;
export type PetTail = (typeof PET_TAILS)[number];
/** Coat patterns draw in the Markings colour; Tricolour also uses the second colour (the `bottom` slot, unused by pets otherwise). */
export const COAT_PATTERNS = ["plain", "patches", "spots", "stripes", "tuxedo", "socks", "points", "saddle", "tricolour"] as const;
export type CoatPattern = (typeof COAT_PATTERNS)[number];
export const PET_NECKWEAR = ["none", "collar", "tag", "bell", "bandana", "bowtie"] as const;
export type PetNeckwear = (typeof PET_NECKWEAR)[number];
export const PET_HEADWEAR = ["none", "bow", "flower", "beanie"] as const;
export type PetHeadwear = (typeof PET_HEADWEAR)[number];

type Pt = [number, number];
const INK = "#1B1512";
const LIGHT_INK = "#F4EFE8";
const NIGHT = "#3A1C7A";
const RIM = "#FFE6B0";
const GOLD = "#F2C14E";
const PINK = "#F07C8A";

function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16) || 0;
  const pb = parseInt(b.slice(1), 16) || 0;
  const ch = (s: number) => Math.round(((pa >> s) & 255) + (((pb >> s) & 255) - ((pa >> s) & 255)) * t).toString(16).padStart(2, "0");
  return "#" + ch(16) + ch(8) + ch(0);
}
function luminance(color: string): number {
  const n = parseInt(color.slice(1), 16) || 0;
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}
/** The shadow side. A near-white coat gets a lighter shadow, so it reads as white fur rather than lilac. */
const shadeOf = (c: string) => mix(c, NIGHT, luminance(c) > 0.85 ? 0.2 : 0.36);
const lightOf = (c: string) => mix(c, "#FFF3DC", 0.3);
const r1 = (n: number) => Math.round(n * 10) / 10;
const P = (d: string, fill: string, stroke?: string, strokeWidth?: number): AvatarNode =>
  stroke ? { tag: "path", d, fill, stroke, strokeWidth } : { tag: "path", d, fill };
const C = (cx: number, cy: number, r: number, fill: string): AvatarNode => ({ tag: "circle", cx: r1(cx), cy: r1(cy), r: r1(r), fill });
const E = (cx: number, cy: number, rx: number, ry: number, fill: string): AvatarNode => ({ tag: "ellipse", cx: r1(cx), cy: r1(cy), rx: r1(rx), ry: r1(ry), fill });
const R = (x: number, y: number, width: number, height: number, rx: number, fill: string): AvatarNode => ({ tag: "rect", x: r1(x), y: r1(y), width: r1(width), height: r1(height), rx: r1(rx), fill });
const G = (transform: string, children: AvatarNode[]): AvatarNode => ({ tag: "g", transform, children });
const dot = (x: number, y: number, r: number) => `M${r1(x - r)} ${r1(y)}a${r} ${r} 0 1 0 ${r1(2 * r)} 0a${r} ${r} 0 1 0 ${r1(-2 * r)} 0`;

type EyeStyle = "dot" | "joy" | "wow" | "sleepy";
const EYES: Record<AvatarMood, [EyeStyle, EyeStyle]> = { happy: ["dot", "dot"], joy: ["joy", "joy"], wink: ["joy", "dot"], wow: ["wow", "wow"], sleepy: ["sleepy", "sleepy"] };
function eye(x: number, y: number, style: EyeStyle, ink: string): AvatarNode {
  if (style === "dot" || style === "wow") return P(dot(x, y, style === "wow" ? 3.2 : 2.3), ink);
  const d = style === "joy" ? `M${r1(x - 3)} ${r1(y + 1)}Q${x} ${r1(y - 3.5)} ${r1(x + 3)} ${r1(y + 1)}` : `M${r1(x - 3)} ${r1(y - 0.5)}Q${x} ${r1(y + 2.5)} ${r1(x + 3)} ${r1(y - 0.5)}`;
  return P(d, "none", ink, 2.2);
}

// ---------------------------------------------------------------------------
// Body plans. Everything faces right and stands on y = 116.

interface Plan {
  kind: "dog" | "cat";
  body: { x: number; y: number; w: number; h: number };
  /** Cloud outline: soft fluff or tight curls. */
  fur?: "fluff" | "curls";
  near: [number, number][]; // [x, width] of the two near legs
  far: [number, number][];
  legTop: number;
  head: { cx: number; cy: number; s: number };
  /** Dogs: length of the snout. Cats: shape of the face. */
  snout?: "normal" | "long" | "flat";
  face?: "round" | "wide" | "narrow";
  tailRoot: Pt;
  tailScale?: number;
  ruff?: boolean;
  ears: PetEars;
  tail: PetTail;
}

const DOG_PLANS: Record<Exclude<DogShape, "doberman">, Omit<Plan, "kind">> = {
  classic: { body: { x: 28, y: 64, w: 62, h: 34 }, near: [[36, 9], [71, 9]], far: [[44, 8], [80, 8]], legTop: 92, head: { cx: 88, cy: 54, s: 1 }, snout: "normal", tailRoot: [32, 76], ears: "floppy", tail: "long" },
  long: { body: { x: 18, y: 80, w: 76, h: 24 }, near: [[25, 9], [77, 9]], far: [[32, 8], [85, 8]], legTop: 98, head: { cx: 96, cy: 68, s: 0.9 }, snout: "long", tailRoot: [21, 87], tailScale: 0.85, ears: "floppy", tail: "long" },
  fluffy: { body: { x: 28, y: 62, w: 60, h: 34 }, fur: "fluff", near: [[36, 10], [70, 10]], far: [[44, 9], [79, 9]], legTop: 90, head: { cx: 88, cy: 50, s: 1 }, snout: "normal", tailRoot: [33, 70], ruff: true, ears: "pointy", tail: "curled" },
  curly: { body: { x: 30, y: 62, w: 56, h: 32 }, fur: "curls", near: [[37, 10], [69, 10]], far: [[45, 9], [77, 9]], legTop: 88, head: { cx: 86, cy: 50, s: 1 }, snout: "normal", tailRoot: [33, 68], ears: "floppy", tail: "fluffy" },
  stocky: { body: { x: 30, y: 72, w: 56, h: 30 }, near: [[36, 11], [70, 11]], far: [[44, 10], [78, 10]], legTop: 98, head: { cx: 86, cy: 62, s: 1.08 }, snout: "flat", tailRoot: [32, 80], ears: "tipped", tail: "short" },
};
const CAT_PLANS: Record<CatShape, Omit<Plan, "kind">> = {
  classic: { body: { x: 30, y: 70, w: 56, h: 28 }, near: [[38, 7], [71, 7]], far: [[46, 6], [78, 6]], legTop: 94, head: { cx: 86, cy: 58, s: 1 }, face: "round", tailRoot: [34, 80], ears: "pointy", tail: "long" },
  fluffy: { body: { x: 28, y: 68, w: 58, h: 30 }, fur: "fluff", near: [[37, 8], [70, 8]], far: [[45, 7], [78, 7]], legTop: 94, head: { cx: 86, cy: 56, s: 1.05 }, face: "wide", tailRoot: [33, 78], ruff: true, ears: "tufted", tail: "fluffy" },
  slim: { body: { x: 34, y: 66, w: 50, h: 22 }, near: [[40, 6], [73, 6]], far: [[47, 5.5], [79, 5.5]], legTop: 84, head: { cx: 86, cy: 54, s: 0.92 }, face: "narrow", tailRoot: [37, 72], ears: "pointy", tail: "long" },
  round: { body: { x: 26, y: 70, w: 62, h: 36 }, near: [[36, 8], [72, 8]], far: [[44, 7], [80, 7]], legTop: 100, head: { cx: 87, cy: 60, s: 1.12 }, face: "wide", tailRoot: [30, 86], ears: "folded", tail: "long" },
};

/** The body plan for a pet, with its own ear and tail picks applied. Ears picked for the other animal fall back to the shape's. Null for the Doberman. */
function petPlan(a: Avatar): Plan | null {
  if (a.kind === "dog") {
    const shape = a.dogShape ?? "classic";
    if (shape === "doberman") return null;
    const p = DOG_PLANS[shape];
    const ears = a.ears && (DOG_EARS as readonly string[]).includes(a.ears) ? a.ears : p.ears;
    return { ...p, kind: "dog", ears, tail: a.tail ?? p.tail };
  }
  const p = CAT_PLANS[a.catShape ?? "classic"];
  const ears = a.ears && (CAT_EARS as readonly string[]).includes(a.ears) ? a.ears : p.ears;
  return { ...p, kind: "cat", ears, tail: a.tail ?? p.tail };
}

/** A saved pet from before patterns existed keeps its look: the dog's one patch, the cat's stripes, the Doberman's tan points. */
export function coatOf(a: Pick<Avatar, "kind" | "coat"> & { dogShape?: DogShape }): CoatPattern {
  if (a.coat) return a.coat;
  if (a.kind === "cat") return "stripes";
  return a.dogShape === "doberman" ? "points" : "patches";
}

// ---------------------------------------------------------------------------

interface Ctx {
  plan: Plan;
  base: string;
  mark: string;
  second: string;
  acc: string;
  coat: CoatPattern;
  mood: AvatarMood;
  ink: string;
}

function tail(c: Ctx): AvatarNode[] {
  const [x, y] = c.plan.tailRoot;
  const k = c.plan.tailScale ?? 1;
  const joy = c.mood === "joy";
  const cat = c.plan.kind === "cat";
  const col = c.coat === "points" && cat ? c.mark : c.base;
  const w = cat ? 5 : 6;
  const s = (n: number) => r1(n * k);
  switch (c.plan.tail) {
    case "curled":
      return [P(`M${x} ${y}C${x - s(10)} ${y - s(10)} ${x - s(6)} ${y - s(24)} ${x + s(5)} ${y - s(20)}C${x + s(12)} ${y - s(17)} ${x + s(8)} ${y - s(9)} ${x + s(2)} ${y - s(11)}`, "none", col, w + 1)];
    case "short":
      return [P(`M${x} ${y}l${s(-6)} ${s(joy ? -9 : -6)}`, "none", col, w + 1)];
    case "fluffy": {
      // The long tail's curve, drawn fat with a lighter tip, reads as a plume.
      const d = cat
        ? joy ? `M${x} ${y - 2}Q${x - s(14)} ${y - s(18)} ${x - s(6)} ${y - s(32)}` : `M${x} ${y}Q${x - s(18)} ${y - s(4)} ${x - s(14)} ${y - s(26)}`
        : joy ? `M${x} ${y - 4}Q${x - s(12)} ${y - s(14)} ${x - s(4)} ${y - s(28)}` : `M${x} ${y}Q${x - s(14)} ${y - s(4)} ${x - s(13)} ${y - s(22)}`;
      return [P(d, "none", col, cat ? 10 : 11), P(d, "none", shadeOf(col), 2.2)];
    }
    default:
      if (cat) return [P(joy ? `M${x} ${y - 2}Q${x - s(14)} ${y - s(20)} ${x - s(4)} ${y - s(36)}Q${x} ${y - s(42)} ${x + s(6)} ${y - s(38)}` : `M${x} ${y}Q${x - s(20)} ${y - s(6)} ${x - s(14)} ${y - s(28)}Q${x - s(11)} ${y - s(38)} ${x - s(2)} ${y - s(34)}`, "none", col, w)];
      return [P(joy ? `M${x} ${y - 4}Q${x - s(10)} ${y - s(16)} ${x - s(2)} ${y - s(28)}` : `M${x} ${y}Q${x - s(12)} ${y - s(6)} ${x - s(10)} ${y - s(20)}`, "none", col, w)];
  }
}

/** Points around a stadium (a rect with fully round ends), for the cloud fur. */
function stadiumPoints(b: Plan["body"], step: number): Pt[] {
  const r = b.h / 2;
  const out: Pt[] = [];
  const straight = b.w - b.h;
  const per = 2 * straight + 2 * Math.PI * r;
  const n = Math.round(per / step);
  for (let i = 0; i < n; i++) {
    let t = (i / n) * per;
    if (t < straight) { out.push([b.x + r + t, b.y]); continue; }
    t -= straight;
    if (t < Math.PI * r) { const a = -Math.PI / 2 + t / r; out.push([b.x + b.w - r + Math.cos(a) * r, b.y + r + Math.sin(a) * r]); continue; }
    t -= Math.PI * r;
    if (t < straight) { out.push([b.x + b.w - r - t, b.y + b.h]); continue; }
    t -= straight;
    const a = Math.PI / 2 + t / r;
    out.push([b.x + r + Math.cos(a) * r, b.y + r + Math.sin(a) * r]);
  }
  return out;
}

function legs(c: Ctx): AvatarNode[] {
  const { plan, base } = c;
  const out: AvatarNode[] = [];
  const bottom = 116;
  const paw = (x: number, w: number, top: number, far: boolean) => {
    const h = bottom - (far ? 2 : 0) - top;
    out.push(R(x, top, w, h, w / 2, far ? shadeOf(base) : base));
    const sock = c.coat === "socks" ? 0.45 : c.coat === "tuxedo" ? 0.28 : c.coat === "points" ? (plan.kind === "cat" ? 0.7 : 0.3) : c.coat === "tricolour" && plan.kind === "dog" ? 0.3 : 0;
    if (sock) {
      const col = c.coat === "tricolour" ? c.second : c.mark;
      const sh = h * sock;
      out.push(R(x, top + h - sh, w, sh, Math.min(w / 2, sh / 2), far ? shadeOf(col) : col));
    }
    if (plan.fur === "curls") out.push(C(x + w / 2, top + h - 3, w * 0.68, far ? shadeOf(base) : base));
  };
  for (const [x, w] of plan.far) paw(x, w, plan.legTop - 2, true);
  for (const [x, w] of plan.near) paw(x, w, plan.legTop, false);
  return out;
}

function body(c: Ctx): AvatarNode[] {
  const { plan, base } = c;
  const b = plan.body;
  const r = b.h / 2;
  const out: AvatarNode[] = [];
  const dark = shadeOf(base);
  if (plan.fur) {
    const bump = plan.fur === "curls" ? 4.6 : 5.2;
    for (const [x, y] of stadiumPoints(b, plan.fur === "curls" ? 6.5 : 7.5)) out.push(C(x, y, bump, y > b.y + b.h * 0.72 ? dark : base));
  }
  out.push(R(b.x, b.y, b.w, b.h, r, base));
  const sy = b.y + b.h * 0.65;
  out.push(P(`M${r1(b.x + 1.2)} ${r1(sy)}H${r1(b.x + b.w - 1.2)}Q${r1(b.x + b.w - 4)} ${b.y + b.h} ${r1(b.x + b.w - r * 1.1)} ${b.y + b.h}H${r1(b.x + r * 1.1)}Q${r1(b.x + 4)} ${b.y + b.h} ${r1(b.x + 1.2)} ${r1(sy)}Z`, dark));
  out.push(...bodyCoat(c));
  if (plan.fur === "curls") {
    for (const [x, y] of [[0.22, 0.3], [0.42, 0.22], [0.62, 0.32], [0.32, 0.55], [0.52, 0.5], [0.74, 0.55], [0.82, 0.25]] as Pt[]) {
      out.push(P(`M${r1(b.x + b.w * x - 2.2)} ${r1(b.y + b.h * y + 1)}a2.4 2.4 0 1 1 3.6 1.6`, "none", mix(base, NIGHT, 0.22), 1.1));
    }
  }
  out.push(P(`M${r1(b.x + r * 0.7)} ${r1(b.y + 0.8)}H${r1(b.x + b.w - r * 1.4)}`, "none", RIM, 1.2));
  return out;
}

function bodyCoat(c: Ctx): AvatarNode[] {
  const { plan, mark, second, coat } = c;
  const b = plan.body;
  const out: AvatarNode[] = [];
  const at = (u: number, v: number): Pt => [b.x + b.w * u, b.y + b.h * v];
  const blob = (u: number, v: number, rr: number, col: string) => { const [x, y] = at(u, v); out.push(C(x, y, b.h * rr, col)); };
  switch (coat) {
    case "patches":
      blob(0.29, 0.32, 0.235, mark);
      if (plan.kind === "cat") blob(0.62, 0.42, 0.18, mark);
      break;
    case "spots":
      for (const [u, v, rr] of [[0.2, 0.3, 0.07], [0.33, 0.55, 0.09], [0.45, 0.25, 0.08], [0.58, 0.5, 0.07], [0.7, 0.28, 0.09], [0.8, 0.58, 0.06], [0.27, 0.15, 0.05], [0.52, 0.12, 0.05], [0.12, 0.55, 0.05]] as [number, number, number][]) blob(u, v, rr, mark);
      break;
    case "stripes": {
      const n = b.w > 60 ? 4 : 3;
      for (let i = 0; i < n; i++) {
        const x = b.x + b.w * (0.32 + (i * 0.4) / (n - 1));
        const len = b.h * (i % 2 ? 0.3 : 0.24);
        out.push(P(`M${r1(x)} ${r1(b.y + 1.5)}v${r1(len)}`, "none", mark, plan.kind === "cat" ? 4 : 3.6));
      }
      break;
    }
    case "tuxedo":
    case "points":
      if (coat === "tuxedo" || plan.kind === "dog") {
        const col = coat === "tuxedo" ? mark : mark;
        const [x, y] = [b.x + b.w - b.h * 0.42, b.y + b.h * 0.58];
        out.push(E(x, y, b.h * (coat === "tuxedo" ? 0.3 : 0.2), b.h * (coat === "tuxedo" ? 0.36 : 0.24), col));
      }
      break;
    case "saddle":
    case "tricolour":
      if (coat === "tricolour" && plan.kind === "cat") {
        blob(0.28, 0.34, 0.24, mark);
        blob(0.58, 0.28, 0.18, second);
        blob(0.48, 0.62, 0.15, mark);
        break;
      }
      {
        const r = b.h / 2;
        const x0 = b.x + r * 0.55;
        const x1 = b.x + b.w - r * 1.25;
        const d = b.h * 0.42;
        out.push(P(`M${r1(x0)} ${r1(b.y + 3.2)}Q${r1(x0 + 2)} ${b.y} ${r1(x0 + 8)} ${b.y}H${r1(x1 - 4)}Q${r1(x1 + 3)} ${b.y} ${r1(x1)} ${r1(b.y + d * 0.8)}Q${r1(x1 - 6)} ${r1(b.y + d * 1.2)} ${r1((x0 + x1) / 2)} ${r1(b.y + d)}Q${r1(x0 + 4)} ${r1(b.y + d)} ${r1(x0)} ${r1(b.y + 3.2)}Z`, mark));
        if (coat === "tricolour") out.push(E(b.x + b.w - b.h * 0.42, b.y + b.h * 0.58, b.h * 0.26, b.h * 0.32, second));
      }
      break;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Heads, drawn about (0, 0) and placed with the plan's head transform.

function headAt(p: Plan) {
  return `translate(${p.head.cx} ${p.head.cy}) scale(${p.head.s})`;
}

function earColor(c: Ctx): string {
  if (c.coat === "patches" || c.coat === "points" || (c.coat === "saddle" && c.plan.kind === "dog") || (c.coat === "tricolour" && c.plan.kind === "dog")) return c.mark;
  return mix(c.base, NIGHT, 0.12);
}

function dogEars(c: Ctx, front: boolean): AvatarNode[] {
  const col = earColor(c);
  const inner = c.coat === "points" ? shadeOf(c.mark) : mix(c.base, PINK, 0.35);
  switch (c.plan.ears) {
    case "pointy":
      if (!front) return [P("M2 -15L8 -26L13 -10Z", shadeOf(col), shadeOf(col), 1.6)];
      return [P("M-11 -9L-6 -27L4 -14Z", col, col, 1.6), P("M-7.6 -12L-5.6 -21.6L0.4 -14.6Z", inner)];
    case "tipped":
      if (!front) return [P("M1 -15L7 -26L12 -11Z", shadeOf(col), shadeOf(col), 1.6)];
      return [P("M-11 -9L-7 -25L3 -14Z", col, col, 1.6), P("M-7 -25L3 -14L4.6 -19Q0 -26 -7 -25Z", shadeOf(col), shadeOf(col), 1.4)];
    default:
      if (!front) return [];
      return [P("M-8 -14Q-18 -10 -16 8Q-7 6 -2 -10Z", col)];
  }
}

function catEars(c: Ctx, front: boolean): AvatarNode[] {
  if (!front) return [];
  const col = c.coat === "points" ? c.mark : c.base;
  const inner = c.coat === "points" ? shadeOf(c.mark) : c.coat === "stripes" || c.coat === "patches" ? c.mark : mix(c.base, PINK, 0.45);
  const narrow = c.plan.face === "narrow";
  switch (c.plan.ears) {
    case "folded":
      return [P("M-13 -7Q-13 -15 -5 -14.5L-3 -10Z", col, col, 2), P("M2 -10L4 -15Q12 -16 13 -7Z", col, col, 2), P("M-11 -8.5Q-10 -12.5 -6 -12.5", "none", shadeOf(col), 1.4), P("M5 -12.5Q9.5 -13.4 11 -9", "none", shadeOf(col), 1.4)];
    case "tufted":
      return [
        P("M-13 -5L-11 -24L-1 -13ZM1 -14L12 -25L13 -6Z", col, col, 1.2),
        P("M-10.5 -9L-9.6 -18.6L-4 -13ZM4 -13L10 -19L10.4 -9Z", inner),
        P("M-11 -24l-1.4 -4.6M12 -25l1.8 -4.2", "none", col, 1.6),
      ];
    default: {
      const s = narrow ? 1.25 : 1;
      return [
        G(`scale(${s})`, [P("M-12 -6L-10 -21L-1 -13ZM1 -14L11 -22L12 -7Z", col), P("M-9.5 -10L-8.5 -17L-4 -13ZM3.5 -13L9 -17.5L9.5 -10Z", inner)]),
      ];
    }
  }
}

function dogHead(c: Ctx): AvatarNode[] {
  const { base, mark, coat, mood, ink, plan } = c;
  const snout = plan.snout ?? "normal";
  const out: AvatarNode[] = [...dogEars(c, false)];
  if (plan.ruff) for (let i = 0; i < 8; i++) { const a = 0.2 + i * 0.36; out.push(C(Math.cos(a) * 14 - 3, Math.sin(a) * 12 + 4, 5.5, base)); }
  if (plan.fur === "curls") for (const [x, y, r] of [[-9, -13, 7], [-1, -17, 7.5], [7, -14, 6.5]] as [number, number, number][]) out.push(C(x, y, r, base));
  out.push(C(0, 0, 17, base));
  out.push(P("M-8 15Q4 16 11 8L16 10Q8 20 -8 15Z", shadeOf(base)));
  out.push(P("M-15.6 -4Q-14 -14.4 -3.4 -16.6", "none", RIM, 1.2));
  // Coat on the head.
  const muzzleCol = coat === "tuxedo" || coat === "points" ? mark : coat === "tricolour" ? c.second : lightOf(base);
  if (coat === "spots") out.push(C(-6, -8, 2, mark), C(-9, 4, 1.6, mark));
  if (coat === "stripes") out.push(P("M2 -16.5v4.5M-3 -16v4", "none", mark, 2.4));
  if (coat === "tuxedo" || coat === "tricolour") out.push(P("M6 -16.4Q9 -8 12 2L5 2Q4 -8 6 -16.4Z", coat === "tuxedo" ? mark : c.second));
  // Snout.
  let nose: Pt, mouth: Pt;
  if (snout === "flat") {
    out.push(E(12, 7, 7.5, 6.5, coat === "points" || coat === "patches" ? shadeOf(mark) : muzzleCol));
    out.push(P("M8 2Q12 0 16 3", "none", mix(base, NIGHT, 0.45), 1.2));
    nose = [16.5, 4.5];
    mouth = [12, 10];
    out.push(E(nose[0], nose[1], 3, 2.4, INK));
  } else {
    const long = snout === "long";
    out.push(E(long ? 15 : 13, 6, long ? 12 : 10, long ? 6.5 : 7.5, muzzleCol));
    nose = [long ? 25.5 : 21, 3];
    mouth = [long ? 16 : 15, 12];
    out.push(E(nose[0], nose[1], 3.4, 2.8, INK));
  }
  out.push(...dogEars(c, true));
  if (coat === "points") out.push(C(6.5, -9, 1.8, mark));
  // Eye: a light ring keeps it readable on a dark head.
  const style = EYES[mood][0];
  out.push(eye(4, -4, style, ink));
  const [mx, my] = mouth;
  if (mood === "joy") out.push(P(`M${mx - 2} ${my + 0.5}Q${mx - 0.5} ${my + 10} ${mx + 4} ${my + 1}Z`, PINK));
  const md = mood === "wow" ? dot(mx + 1, my + 1.5, 2) : mood === "sleepy" ? `M${mx - 3} ${my + 1}h5` : `M${mx - 4} ${my}Q${mx} ${my + 3} ${mx + 4} ${my}`;
  out.push(P(md, mood === "wow" ? INK : "none", INK, 1.8));
  return out;
}

function catHead(c: Ctx): AvatarNode[] {
  const { base, mark, coat, mood, ink, plan } = c;
  const [left, right] = EYES[mood];
  const face = plan.face ?? "round";
  const out: AvatarNode[] = [];
  if (plan.ruff) for (let i = 0; i < 9; i++) { const a = 0.15 + i * 0.36; out.push(C(Math.cos(a) * 13.5, Math.sin(a) * 11.5 + 3, 5.2, base)); }
  out.push(...catEars(c, true));
  if (face === "wide") out.push(E(0, 0, 17, 14.5, base));
  else if (face === "narrow") out.push(P("M-13 -6Q-12 -14 0 -14Q12 -14 13 -6Q13 6 5 13Q0 16 -5 13Q-13 6 -13 -6Z", base));
  else out.push(C(0, 0, 15, base));
  out.push(P(face === "wide" ? "M-9 12Q4 16 13 8L16 7Q9 18 -9 12Z" : "M-7 13Q4 16 11 8L14 9Q7 19 -7 13Z", shadeOf(base)));
  out.push(P(face === "wide" ? "M-16.4 -3Q-14.6 -12 -4 -14" : "M-14.4 -3Q-13 -12.4 -3.6 -14.6", "none", RIM, 1.2));
  if (coat === "stripes") out.push(P("M0 -14v4.6M-4 -13.4l0.8 3.6M4 -13.4l-0.8 3.6", "none", mark, 1.8));
  if (coat === "patches") out.push(P("M-14.8 -2Q-14 -13 -3 -14.6Q-1 -8 -6 -4Q-10 -1 -14.8 -2Z", mark));
  if (coat === "tricolour") out.push(P("M14.8 -2Q14 -13 3 -14.6Q1 -8 6 -4Q10 -1 14.8 -2Z", mark), C(-8, -8, 3.4, c.second));
  if (coat === "spots") out.push(C(-7, -8, 1.5, mark), C(-2, -11, 1.3, mark), C(7, -9, 1.5, mark));
  if (coat === "points") out.push(E(8, 6, 8, 6.5, mark));
  if (coat === "tuxedo") out.push(P("M3 -2Q8 -1 9 4Q15 5 14 10Q9 15 2 14Q-1 9 1 4Q1 0 3 -2Z", mark));
  const eyeInk = coat === "points" && luminance(mark) < 0.3 ? LIGHT_INK : ink;
  out.push(eye(-2, -1, left, coat === "patches" && luminance(mark) < 0.3 ? LIGHT_INK : ink), eye(6.5, -1, right, eyeInk));
  out.push(C(11.5, 4, 1.9, PINK));
  out.push(P(mood === "wow" ? dot(10, 9, 1.6) : "M8 7.5q2 2 4 0", mood === "wow" ? INK : "none", INK, 1.5));
  out.push(P("M14 4.5h8M14 7.5l7 2", "none", shadeOf(base), 1));
  return out;
}

// ---------------------------------------------------------------------------
// Accessories. Neckwear sits under the chin, headwear on top of the head.

function neckwear(c: Ctx, kind: PetNeckwear): AvatarNode[] {
  const acc = c.acc;
  const dog = c.plan.kind === "dog";
  // Collar line in head space: from the back of the neck round to the throat.
  const [a, q, z]: [Pt, Pt, Pt] = dog ? [[-12, 10], [-8, 20], [5, 17]] : [[-10, 11], [-2, 18], [8, 14]];
  const band = P(`M${a[0]} ${a[1]}Q${q[0]} ${q[1]} ${z[0]} ${z[1]}`, "none", acc, 4.6);
  const low: Pt = [(a[0] + 2 * q[0] + z[0]) / 4, (a[1] + 2 * q[1] + z[1]) / 4];
  switch (kind) {
    case "none":
      return [];
    case "tag":
      return [band, C(low[0] + 1, low[1] + 4.6, 3, GOLD), C(low[0] + 1, low[1] + 4.6, 1.2, mix(GOLD, "#8A5A00", 0.5))];
    case "bell":
      return [band, P(`M${low[0] - 3} ${low[1] + 7}Q${low[0] - 3} ${low[1] + 1} ${low[0] + 1} ${low[1] + 1}Q${low[0] + 5} ${low[1] + 1} ${low[0] + 5} ${low[1] + 7}Z`, GOLD), P(`M${low[0] - 2} ${low[1] + 5.6}H${low[0] + 4}`, "none", mix(GOLD, "#8A5A00", 0.5), 1)];
    case "bandana": {
      const tip: Pt = [low[0] + 2, low[1] + (dog ? 13 : 11)];
      return [
        P(`M${a[0]} ${a[1] - 1}Q${q[0]} ${q[1] - 1} ${z[0]} ${z[1] - 1}L${tip[0]} ${tip[1]}Z`, acc, acc, 2),
        P(`M${tip[0] + 2} ${tip[1] - 2}L${z[0]} ${z[1] - 1}L${tip[0]} ${tip[1]}Z`, shadeOf(acc)),
        C(low[0] - 2, low[1] + 2.4, 1, "#FFF7EA"), C(low[0] + 3, low[1] + 5, 1, "#FFF7EA"), C(low[0] + 1, low[1] - 0.5, 0.9, "#FFF7EA"),
      ];
    }
    case "bowtie": {
      const [x, y] = [low[0] + 2, low[1] + 1];
      return [P(`M${x} ${y}L${x - 6} ${y - 4}V${y + 4}ZM${x} ${y}L${x + 6} ${y - 4}V${y + 4}Z`, acc, acc, 1.4), C(x, y, 1.8, shadeOf(acc))];
    }
    default:
      return [band];
  }
}

function headwear(c: Ctx, kind: PetHeadwear): AvatarNode[] {
  const acc = c.acc;
  const dog = c.plan.kind === "dog";
  if (kind === "bow") {
    const [x, y] = dog ? [-4, -16] : [-8, -13];
    return [G(`translate(${x} ${y}) rotate(-20)`, [P("M0 0L-7 -4.5V4.5ZM0 0L7 -4.5V4.5Z", acc, acc, 1.6), C(0, 0, 2, shadeOf(acc))])];
  }
  if (kind === "flower") {
    const [x, y] = dog ? [-6, -15] : [-9, -12];
    const out: AvatarNode[] = [];
    for (let i = 0; i < 5; i++) { const t = (i / 5) * Math.PI * 2; out.push(C(x + Math.cos(t) * 2.8, y + Math.sin(t) * 2.8, 2.4, acc)); }
    out.push(C(x, y, 1.8, GOLD));
    return out;
  }
  if (kind === "beanie") {
    return [
      P(dog ? "M-14 -8Q-14 -22 0 -22Q12 -22 12 -10Z" : "M-13 -9Q-12 -22 0 -22Q12 -22 13 -9Z", acc),
      P(dog ? "M-15 -9Q0 -14 13 -10V-6Q0 -10 -15 -5Z" : "M-14 -10Q0 -13 14 -10V-6Q0 -9 -14 -6Z", shadeOf(acc)),
      C(dog ? -2 : 0, -23.5, 3.4, lightOf(acc)),
    ];
  }
  return [];
}

// ---------------------------------------------------------------------------

/** The ears and tail a pet shows: its own picks, or its shape's. */
export function petFeatures(a: Avatar): { ears: PetEars; tail: PetTail } {
  const plan = petPlan(a);
  if (!plan) return { ears: a.ears && (DOG_EARS as readonly string[]).includes(a.ears) ? a.ears : "pointy", tail: a.tail ?? "short" };
  return { ears: plan.ears as PetEars, tail: plan.tail as PetTail };
}

/** The shapes that draw a cat or dog, facing right. */
/**
 * A pet, facing right. `carry` is drawn in its mouth, its (0, 0) at the corner of the mouth: a stolen sock, say.
 */
export function petShapes(a: Avatar, mood: AvatarMood, carry?: AvatarNode[]): AvatarNode[] {
  const plan = petPlan(a);
  const { base, hair, top, bottom } = a.colors;
  const ink = luminance(base) < 0.3 ? LIGHT_INK : INK;
  const neck = a.neckwear ?? "collar";
  const head = a.headwear ?? "none";
  if (!plan) return doberman(a, mood, ink, neck, head, carry);
  const c: Ctx = { plan, base, mark: hair, second: bottom, acc: top, coat: coatOf(a), mood, ink };
  const hx = headAt(plan);
  // A collar goes under the chin; a bandana or bow tie hangs in front of it.
  const hangs = neck === "bowtie" || neck === "bandana";
  return [
    ...tail(c),
    ...legs(c),
    ...body(c),
    G(hx, hangs ? [] : neckwear(c, neck)),
    G(hx, plan.kind === "dog" ? dogHead(c) : catHead(c)),
    G(hx, [...(hangs ? neckwear(c, neck) : []), ...headwear(c, head)]),
    ...(carry ? [G(hx, [G(`translate(${mouthOf(plan).join(" ")})`, carry)])] : []),
  ];
}

/** Where the mouth is, in the head's own units (see dogHead and catHead). */
function mouthOf(p: Plan): Pt {
  if (p.kind === "cat") return [10, 8];
  if (p.snout === "flat") return [12, 10];
  return [p.snout === "long" ? 16 : 15, 12];
}

/**
 * The Doberman keeps its own one-piece outline, drawn with the same parts as the other pets: a shaded far side and belly,
 * coat patterns, the shared eyes and mouth, and swappable ears and tails.
 */
const DOBERMAN_BODY =
  "M26 62C26 57 29 55 34 55L68 51C74 49 77 44 79 37C80 31 81 27 84 24L92 22L109 28Q113 29 112.5 32L104 36Q96 38 93 40C91 46 92 52 94 58Q96 67 90 72L90 112Q90.5 116 87 116L84 116L83 80Q72 80 62 70Q52 78 42 86L27.5 99L27.5 112Q28 116 25 116L22 116L21 100Q19 92 26 84Q22 76 24 68Q24 64 26 62Z";

function doberman(a: Avatar, mood: AvatarMood, ink: string, neck: PetNeckwear, head: PetHeadwear, carry?: AvatarNode[]): AvatarNode[] {
  const { base, hair: mark, top: acc, bottom: second } = a.colors;
  const coat = coatOf(a);
  const style = EYES[mood][0];
  const dark = shadeOf(base);
  const { ears, tail: tailKind } = petFeatures(a);
  const outline = (d: string, fill: string): AvatarNode => P(d, fill, fill, 2);
  const nodes: AvatarNode[] = [];
  // Tail, from the top of the rump.
  const joy = mood === "joy";
  if (tailKind === "short") nodes.push(P(joy ? "M28 59L25 47" : "M28 59L22 49", "none", base, 5));
  else if (tailKind === "long") nodes.push(P(joy ? "M28 59Q20 46 26 32" : "M28 60Q16 62 14 46", "none", base, 4.4));
  else if (tailKind === "curled") nodes.push(P("M28 59C20 50 22 38 32 40C38 42 36 50 31 49", "none", base, 5));
  else { const d = joy ? "M28 59Q20 46 25 34" : "M28 60Q16 60 15 46"; nodes.push(P(d, "none", base, 9), P(d, "none", dark, 2)); }
  // Far legs, in shadow.
  const farLegs = ["M81 76V113", "M37 84L33 98V113"];
  for (const d of farLegs) nodes.push(P(d, "none", dark, 5.6));
  const sock = coat === "socks" ? 99 : coat === "points" ? 105 : coat === "tuxedo" || coat === "tricolour" ? 107 : 0;
  const sockCol = coat === "tricolour" ? second : mark;
  if (sock) nodes.push(P(`M81 ${sock + 1}V113M33 ${sock + 1}V113`, "none", shadeOf(sockCol), 5.6));
  // Far ear sits behind the head.
  if (ears === "pointy") nodes.push(outline("M81.5 27L81 9L87 24Z", dark));
  if (ears === "tipped") nodes.push(outline("M81.5 27L81.5 14L87 24Z", dark));
  // Body, then its shadow side along the belly.
  nodes.push(outline(DOBERMAN_BODY, base));
  nodes.push(P("M30 77Q46 78 61 65Q74 75 93.6 66Q93.6 69 90 72L90 80L83 80Q72 80 62 70Q52 78 42 86L36.6 91Q36 83 30 77Z", dark));
  nodes.push(P("M28.4 58.6C29 56.2 31 55.4 34 55.2L68 51.2C73.6 49.4 76.4 44.6 78.4 37.6", "none", RIM, 1.5));
  // Coat.
  const saddle = "M32 56.4L68 52.4Q73 51 75.4 47Q74 57 64 60Q48 64 32 63Q29 60 32 56.4Z";
  switch (coat) {
    case "patches": nodes.push(C(44, 62, 5.6, mark)); break;
    case "spots": for (const [x, y, r] of [[36, 61, 1.5], [44, 65, 1.8], [50, 58, 1.5], [57, 63, 1.7], [66, 57, 1.5], [72, 62, 1.6], [84, 50, 1.3], [41, 71, 1.3], [87, 88, 1.2], [24, 104, 1.1]] as [number, number, number][]) nodes.push(C(x, y, r, mark)); break;
    case "stripes": for (const [x, l] of [[42, 6], [50, 7], [58, 6], [66, 6]] as Pt[]) nodes.push(P(`M${x} ${r1(57.4 - (x - 34) * 0.12)}v${l}`, "none", mark, 2.6)); break;
    case "saddle": case "tricolour": nodes.push(P(saddle, mark)); break;
  }
  const chest = coat === "points" ? [92.5, 58, 2.6, 4.2] : coat === "tuxedo" || coat === "tricolour" ? [92, 60, 3.4, 8.4] : null;
  if (chest) nodes.push(E(chest[0]!, chest[1]!, chest[2]!, chest[3]!, coat === "tricolour" ? second : mark));
  if (sock) nodes.push(outline(`M84 ${sock}H90V112Q90.5 116 87 116H84Z`, sockCol), outline(`M21.2 ${sock}L27.5 ${sock}L27.5 112Q28 116 25 116H22Z`, sockCol));
  // Head: muzzle, near ear, brow.
  const muzzle = coat === "points" || coat === "tuxedo" ? mark : coat === "tricolour" ? second : lightOf(base);
  nodes.push(P("M98 31.5L111.5 31Q113 32 112 33L104 36Q98 37.5 95.5 35Z", muzzle));
  if (coat === "spots") nodes.push(C(88, 30, 1.2, mark));
  const earCol = coat === "patches" || coat === "saddle" || coat === "tricolour" ? mark : base;
  const inner = mix(earCol, PINK, 0.3);
  if (ears === "pointy") nodes.push(outline("M85.5 25L88 6L93 23Z", earCol), P("M87.5 21L88.6 12L91 21Z", luminance(earCol) < 0.3 ? mix(earCol, "#6A5AA8", 0.3) : inner));
  else if (ears === "tipped") nodes.push(outline("M85.5 25L88 12L93 23Z", earCol), outline("M88 12L93 23L94 17Q92 12 88 12Z", shadeOf(earCol)));
  else nodes.push(outline("M84 24Q80 30 82 38Q87 37 89 29L88 23Z", earCol));
  if (coat === "points") nodes.push(C(93, 24.6, 1.4, mark));
  // Collar and neckwear.
  if (neck !== "none") {
    if (neck !== "bowtie") nodes.push(P("M80.6 40.6L92 44", "none", acc, 4.4));
    if (neck === "tag") nodes.push(C(86.6, 47, 2.4, GOLD), C(86.6, 47, 1, mix(GOLD, "#8A5A00", 0.5)));
    if (neck === "bell") nodes.push(P("M84 50Q84 45 86.6 45Q89.2 45 89.2 50Z", GOLD));
    if (neck === "bandana") nodes.push(P("M80.6 40.4L92.2 43.8L85 53Z", acc, acc, 1.6), P("M88 49L92.2 43.8L85 53Z", shadeOf(acc)), C(84.6, 45.4, 0.8, "#FFF7EA"), C(87.6, 45.6, 0.8, "#FFF7EA"), C(85.4, 49, 0.8, "#FFF7EA"));
    if (neck === "bowtie") nodes.push(P("M87 44L82 40.6V47.4ZM87 44L92 40.6V47.4Z", acc, acc, 1.2), C(87, 44, 1.6, shadeOf(acc)));
  }
  if (head === "bow") nodes.push(G("translate(84 24) rotate(-15)", [P("M0 0L-5.6 -3.6V3.6ZM0 0L5.6 -3.6V3.6Z", acc, acc, 1.4), C(0, 0, 1.7, shadeOf(acc))]));
  if (head === "flower") { for (let i = 0; i < 5; i++) { const t = (i / 5) * Math.PI * 2; nodes.push(C(84 + Math.cos(t) * 2.5, 24 + Math.sin(t) * 2.5, 2.1, acc)); } nodes.push(C(84, 24, 1.5, GOLD)); }
  if (head === "beanie") nodes.push(P("M80 27Q81 16 91 17Q98 18 98 27Z", acc), P("M79 28Q89 24 99 27V30Q89 27 79 31Z", shadeOf(acc)), C(89, 15, 3, lightOf(acc)));
  // Face: the shared eye, a nose and a mouth that follow the mood.
  nodes.push(E(111, 29.6, 2.4, 2, INK));
  if (style === "dot" || style === "wow") nodes.push(P(dot(95, 28.6, style === "wow" ? 3 : 2.3), ink));
  else nodes.push(G("translate(95 29) scale(0.85) translate(-95 -29)", [eye(95, 29, style, ink)]));
  if (joy) nodes.push(P("M102 35.4Q104 42 107 34.6Z", PINK));
  const mouth = mood === "wow" ? dot(106, 36.6, 1.5) : mood === "sleepy" ? "M103 35.6h4" : "M101.6 35.2Q104.8 37.4 108 34.8";
  nodes.push(P(mouth, mood === "wow" ? INK : "none", INK, 1.5));
  if (carry) nodes.push(G("translate(104 36) scale(1.05)", carry));
  return [G("translate(62 116) scale(0.72) translate(-62 -116)", nodes)];
}
