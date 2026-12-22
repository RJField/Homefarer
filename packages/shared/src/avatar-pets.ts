import type { Avatar, AvatarMood, AvatarNode } from "./avatar";
import { C, CREAM, cut, cutNode, E, G, GOLD, INK, LIGHT_INK, lit, luminance, mix, outlineOf, P, PINK, polygon, r1, radial, ribbon, S, seam, shadow, type Pt } from "./avatar-draw";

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
  long: { body: { x: 18, y: 80, w: 76, h: 24 }, near: [[25, 9], [77, 9]], far: [[32, 8], [85, 8]], legTop: 98, head: { cx: 88, cy: 67, s: 0.9 }, snout: "long", tailRoot: [21, 87], tailScale: 0.7, ears: "floppy", tail: "long" },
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
  /** The body's outline as points, for cutting shadows and markings to it. */
  frame: Pt[];
}

const EYE: Record<AvatarMood, ["open" | "joy" | "wow" | "sleepy", "open" | "joy" | "wow" | "sleepy"]> = {
  happy: ["open", "open"],
  joy: ["joy", "joy"],
  wink: ["joy", "open"],
  wow: ["wow", "wow"],
  sleepy: ["sleepy", "sleepy"],
};

/** One eye. On a dark coat it's a light ring with a dark pupil, so it never sinks into the fur. */
function eye(x: number, y: number, style: "open" | "joy" | "wow" | "sleepy", on: string, ring = LIGHT_INK): AvatarNode[] {
  const dark = luminance(on) < 0.34;
  if (style === "open" || style === "wow") {
    const k = style === "wow" ? 1.25 : 1;
    return [...(dark ? [E(x, y, 3.3 * k, 3.6 * k, ring)] : []), E(x + (dark ? 0.4 : 0), y, 2.3 * k, 2.9 * k, INK), C(x + 0.9, y - 1.1, 0.85 * k, "#FFFFFF")];
  }
  const d = style === "joy" ? `M${r1(x - 3.2)} ${r1(y + 1.2)}Q${x} ${r1(y - 3.6)} ${r1(x + 3.2)} ${r1(y + 1.2)}` : `M${r1(x - 3.2)} ${r1(y - 0.4)}Q${x} ${r1(y + 2.8)} ${r1(x + 3.2)} ${r1(y - 0.4)}`;
  return [S(d, dark ? LIGHT_INK : INK, 1.9)];
}

/** Points along a cubic curve. */
function curve([x0, y0]: Pt, [x1, y1]: Pt, [x2, y2]: Pt, [x3, y3]: Pt, n = 14): Pt[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const u = 1 - t;
    return [u ** 3 * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t ** 3 * x3, u ** 3 * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t ** 3 * y3] as Pt;
  });
}

/** A tail along a curve from its root, thinning (or, for a plume, swelling) towards the tip, with the tip in the markings colour on coats that have one. */
function tailShapes(kind: PetTail, root: Pt, k: number, w: number, joy: boolean, col: string, tip: string | null, cat: boolean): AvatarNode[] {
  const at = (x: number, y: number): Pt => [root[0] + x * k, root[1] + y * k];
  const up = joy ? -7 : 0;
  let line: Pt[];
  let width: (t: number) => number = (t) => w * (1.15 - 0.4 * t);
  switch (kind) {
    case "short":
      line = curve(at(4, 2), at(-1, -1), at(-4, -4), at(-6, -9 + up / 2), 6);
      break;
    case "curled":
      line = curve(at(3, 2), at(-22, -8), at(-14, -36), at(4, -25), 10).concat(curve(at(4, -25), at(11, -20), at(5, -10), at(-2, -15), 8).slice(1));
      break;
    case "fluffy":
      line = curve(at(4, 1), at(-16, 2), at(-22, -12), at(-14, -32 + up));
      width = (t) => w * (0.9 + 2 * Math.sin(Math.PI * Math.min(1, t * 0.94)) ** 0.8);
      break;
    default:
      line = cat ? curve(at(4, 1), at(-22, 0), at(-22, -26), at(-6, -38 + up)) : curve(at(4, 2), at(-12, 0), at(-16, -12), at(-13, -26 + up));
  }
  const end = line[line.length - 1]!;
  const cap = width(1);
  const out = [P(polygon(ribbon(line, width)), col), C(end[0], end[1], cap / 2, col)];
  if (tip) {
    const from = Math.floor(line.length * 0.7);
    out.push(P(polygon(ribbon(line.slice(from), (t) => width((from + t * (line.length - 1 - from)) / (line.length - 1)))), tip), C(end[0], end[1], cap / 2, tip));
  }
  if (kind === "fluffy") {
    const mid = line.slice(3, -3);
    out.push(S(`M${mid.map(([x, y]) => `${r1(x + 1.5)} ${r1(y)}`).join("L")}`, shadow(col), 1.6));
  }
  return out;
}

/** The body as one shape: a rounded rump, a level back and a chest that sits deeper than the belly. Convex, clockwise. */
function bodyPath({ x, y, w, h }: Plan["body"], cat: boolean): string {
  const right = x + w + 1;
  const low = y + h * (cat ? 1 : 1.06);
  const p = (...n: number[]) => n.map(r1).join(" ");
  return `M${p(x, y + h * 0.48)}Q${p(x, y)} ${p(x + w * 0.28, y)}H${r1(x + w * 0.76)}Q${p(right, y)} ${p(right, y + h * 0.52)}Q${p(right, low)} ${p(x + w * 0.76, low)}L${p(x + w * 0.24, y + h * 0.96)}Q${p(x, y + h * 0.94)} ${p(x, y + h * 0.48)}Z`;
}

/** Fur along an outline: pointed tufts, or tight round curls. */
function furEdge(frame: Pt[], cy: number, fur: "fluff" | "curls", base: string): AvatarNode[] {
  // Even steps round the outline.
  const step = fur === "curls" ? 7 : 5;
  const pts: Pt[] = [];
  let carry = 0;
  frame.forEach((a, i) => {
    const b = frame[(i + 1) % frame.length]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let d = carry;
    for (; d < len; d += step) pts.push([a[0] + ((b[0] - a[0]) * d) / len, a[1] + ((b[1] - a[1]) * d) / len]);
    carry = d - len;
  });
  if (fur === "curls") return pts.map(([x, y]) => C(x, y, 5, y > cy + 8 ? shadow(base) : base));
  const cx = pts.reduce((n, p) => n + p[0], 0) / pts.length;
  const spiky = pts.map(([x, y], i): Pt => {
    const len = Math.hypot(x - cx, y - cy) || 1;
    // Fur lies flat along the back and hangs in points below it.
    const out = i % 2 ? (y > cy - 4 ? 5 : 1.6) : 0;
    return [x + ((x - cx) / len) * out - (i % 2 ? 1.5 : 0), y + ((y - cy) / len) * out];
  });
  return [P(polygon(spiky), base, base, 1.6)];
}

function legs(c: Ctx, far: boolean): AvatarNode[] {
  const { plan, base, coat } = c;
  const cat = plan.kind === "cat";
  const out: AvatarNode[] = [];
  const tone = (col: string) => (far ? shadow(col) : col);
  const sock = coat === "socks" ? 0.5 : coat === "tuxedo" ? 0.3 : coat === "points" ? (cat ? 0.62 : 0.36) : coat === "tricolour" && !cat ? 0.36 : 0;
  const sockCol = tone(coat === "tricolour" ? c.second : c.mark);
  const list = far ? plan.far : plan.near;
  const bottom = far ? 114.6 : 116;
  list.forEach(([x, w], i) => {
    const hind = i === 0;
    // Tapered to the ankle, with a paw that points forward. The hind leg starts as a round thigh and bends at the hock;
    // near legs start up on the body, so they lie over its shaded belly.
    const b = plan.body;
    const top = far ? plan.legTop - 8 : b.y + b.h * (hind ? 0.5 : 0.56);
    const back = hind ? x - 1.4 : x + 0.6;
    const hock = Math.max(plan.legTop + 4, bottom - 13);
    const wide = far ? 2 : hind ? w * 0.62 : 1.6;
    const rear = Math.max(b.x + 0.4, x - wide);
    const leg = outlineOf(
      `M${r1(x + w / 2)} ${r1(top)}Q${r1(x + w + wide)} ${r1(top)} ${r1(x + w + wide)} ${r1(top + (hock - top) * 0.42)}Q${r1(x + w + wide * 0.6)} ${r1(top + (hock - top) * 0.8)} ${r1(x + w * 0.94)} ${r1(hock)}L${r1(x + w * 0.92)} ${bottom - 5}Q${r1(x + w + 3.4)} ${bottom - 5} ${r1(x + w + 3.4)} ${bottom - 1.2}Q${r1(x + w + 3.4)} ${bottom} ${r1(x + w + 2)} ${bottom}H${r1(x + 1)}Q${r1(back)} ${bottom} ${r1(back)} ${bottom - 2}L${r1(back - (hind ? 0.6 : 0))} ${r1(hock)}Q${r1(rear)} ${r1(top + (hock - top) * 0.7)} ${r1(rear)} ${r1(top + (hock - top) * 0.42)}Q${r1(rear)} ${r1(top)} ${r1(x + w / 2)} ${r1(top)}Z`,
      6,
    );
    out.push(P(polygon(leg), tone(base)));
    if (sock) {
      const y = r1(bottom - (bottom - plan.legTop + 4) * sock);
      // Sliced by hand, since the leg's own outline isn't convex: everything below y.
      out.push(...cutNode(leg, [[0, y], [130, y], [130, 120], [0, 120]], sockCol));
    }
    if (plan.fur === "curls") out.push(C(x + w / 2 + 0.4, bottom - 6.4, w * 0.74, tone(base)));
    if (!far) out.push(S(`M${r1(x + w + 0.4)} ${bottom - 2.6}V${bottom - 1.2}`, seam(sock ? sockCol : base), 0.9));
  });
  return out;
}

function body(c: Ctx): AvatarNode[] {
  const { plan, base, frame } = c;
  const b = plan.body;
  const out: AvatarNode[] = [];
  if (plan.fur) out.push(...furEdge(frame, b.y + b.h / 2, plan.fur, base));
  out.push(P(bodyPath(b, plan.kind === "cat"), base));
  const marks = bodyCoat(c);
  out.push(...marks.flatMap(([shape, fill]) => cutNode(shape, frame, fill)));
  // The belly's shadow, a slim hard-edged band that the markings carry on into.
  const y = b.y + b.h * 0.7;
  const belly: Pt[] = [[b.x - 8, y], [b.x + b.w + 8, y], [b.x + b.w + 8, y + 40], [b.x - 8, y + 40]];
  if (plan.fur !== "fluff") {
    const strip = cut(belly, frame);
    out.push(P(polygon(strip), shadow(base)), ...marks.flatMap(([shape, fill]) => cutNode(shape, strip, shadow(fill))));
  } else out.push(S(tufts(b.x + b.w * 0.26, b.x + b.w * 0.74, b.y + b.h * 0.62), shadow(base), 1.8));
  if (plan.fur === "curls")
    for (const [u, v] of [[0.2, 0.3], [0.42, 0.2], [0.64, 0.3], [0.32, 0.54], [0.54, 0.5], [0.76, 0.56]] as Pt[]) out.push(S(`M${r1(b.x + b.w * u - 2.4)} ${r1(b.y + b.h * v + 1)}a2.6 2.6 0 1 1 4 1.8`, seam(base), 1.2));
  return out;
}

const tufts = (x0: number, x1: number, y: number) => {
  let d = "";
  for (let x = x0; x < x1; x += 9) d += `M${r1(x)} ${r1(y)}L${r1(x + 3.4)} ${r1(y + 4.4)}L${r1(x + 5)} ${r1(y + 0.4)}`;
  return d;
};

/** The coat's markings on the body, as loose shapes that get cut to its outline. */
function bodyCoat(c: Ctx): [Pt[], string][] {
  const { plan, mark, second, coat } = c;
  const b = plan.body;
  const cat = plan.kind === "cat";
  const blob = (u: number, v: number, k: number, col: string, turn = 0): [Pt[], string] => [radial(b.x + b.w * u, b.y + b.h * v, 22, (a) => b.h * k * (1 + 0.16 * Math.cos(2 * a) + 0.1 * Math.cos(3 * a + 1)), turn), col];
  switch (coat) {
    case "patches":
      return [blob(0.26, 0.2, 0.4, mark, 0.3), ...(cat ? [blob(0.66, 0.12, 0.3, mark, 1.2)] : [])];
    case "spots":
      return ([[0.1, 0.34, 0.07], [0.2, 0.14, 0.09], [0.3, 0.44, 0.08], [0.4, 0.16, 0.07], [0.5, 0.42, 0.1], [0.6, 0.14, 0.09], [0.7, 0.46, 0.07], [0.8, 0.2, 0.08], [0.9, 0.5, 0.07], [0.18, 0.66, 0.06], [0.6, 0.68, 0.06]] as const).map(([u, v, k], i) => blob(u, v, k * (cat ? 1.15 : 1), mark, i));
    case "stripes": {
      const n = b.w > 60 ? 6 : 5;
      return Array.from({ length: n }, (_, i): [Pt[], string] => {
        const x = b.x + b.w * (0.14 + (i * 0.66) / (n - 1));
        const len = b.h * (i % 2 ? 0.56 : 0.42);
        // Tapered to a point, like a tabby's.
        return [[[x - 2.6, b.y - 1], [x + 2.6, b.y - 1], [x + 0.4, b.y + len], [x - 1, b.y + len]], mark];
      });
    }
    case "tuxedo":
      return [[radial(b.x + b.w + 1, b.y + b.h * 0.66, 24, () => b.h * 0.46), mark]];
    case "points":
      return cat ? [] : [[radial(b.x + b.w - 1, b.y + b.h * 0.6, 20, () => b.h * 0.2), mark]];
    case "saddle":
    case "tricolour":
      if (coat === "tricolour" && cat) return [blob(0.2, 0.16, 0.42, mark, 0.4), blob(0.56, 0.1, 0.36, second, 1), blob(0.42, 0.7, 0.2, mark, 2)];
      return [
        [outlineOf(`M${b.x + b.w * 0.06} ${b.y - 2}H${b.x + b.w * 0.8}Q${b.x + b.w * 0.76} ${b.y + b.h * 0.56} ${b.x + b.w * 0.42} ${b.y + b.h * 0.5}Q${b.x + b.w * 0.1} ${b.y + b.h * 0.5} ${b.x + b.w * 0.06} ${b.y - 2}Z`), mark],
        ...(coat === "tricolour" ? [[radial(b.x + b.w + 1, b.y + b.h * 0.66, 24, () => b.h * 0.42), second] as [Pt[], string]] : []),
      ];
    default:
      return [];
  }
}

// ---------------------------------------------------------------------------
// Heads, drawn about (0, 0) and placed with the plan's head transform.

function headAt(p: Plan) {
  return `translate(${p.head.cx} ${p.head.cy}) scale(${p.head.s})`;
}

function earColor(c: Ctx): string {
  const dog = c.plan.kind === "dog";
  if (c.coat === "patches" || c.coat === "points" || (dog && (c.coat === "saddle" || c.coat === "tricolour"))) return c.mark;
  return dog ? mix(c.base, shadow(c.base), 0.7) : c.base;
}

function dogEars(c: Ctx, front: boolean): AvatarNode[] {
  const col = earColor(c);
  const back = shadow(col);
  const inner = mix(col, PINK, 0.42);
  switch (c.plan.ears) {
    case "pointy":
      if (!front) return [P("M1 -14Q3 -24 9.6 -29Q13 -20 11 -10Z", back)];
      return [P("M-13 -9Q-13 -22 -7.4 -30.4Q1 -24 4 -13Z", col), P("M-8.8 -12Q-9 -20 -6.8 -25Q-2 -20 -0.6 -13.6Z", inner)];
    case "tipped":
      if (!front) return [P("M2 -13Q4 -22 8 -23.4Q14.6 -21 14 -14L11 -9Z", back)];
      return [P("M-13.6 -7Q-14 -17 -10.4 -24.6Q-2.6 -21 2.6 -12.4Z", col), P("M-10.4 -24.6Q-3 -27.4 2 -22Q5.6 -17.6 5.6 -11Q-3.4 -13.6 -10.4 -24.6Z", mix(col, back, 0.8))];
    default:
      if (!front) return [];
      return [P("M-5 -15C-12 -16.6 -19 -9 -19.4 1C-19.8 9.4 -15 14 -10.4 11.4C-5.4 8.6 -2 -2 -1.4 -9.4Q-1.4 -14 -5 -15Z", col), S("M-13.4 6.6Q-9 2 -7 -4.6", seam(col), 1)];
  }
}

/** The thick fur round a fluffy pet's neck. It lies under the collar. */
function ruff(c: Ctx): AvatarNode[] {
  if (!c.plan.ruff) return [];
  const d = c.plan.kind === "cat" ? "M-15 -4L-22 3L-17 5L-20 12L-13 12L-13 19L-6 16L-1 23L4 16L11 19L12 12L19 12L16.4 5L21 3L15 -4Z" : "M-14 -6L-21 0L-15.6 3L-20 10L-13 11L-14.4 19L-6.4 16.4L-3 24L2 17L9 20L9.4 8Z";
  return [P(d, c.base, c.base, 1.6)];
}

function dogHead(c: Ctx): AvatarNode[] {
  const { base, mark, coat, mood, plan } = c;
  const snout = plan.snout ?? "normal";
  const out: AvatarNode[] = [...dogEars(c, false)];
  const flat = snout === "flat";
  const long = snout === "long";
  // Skull, brow and muzzle in one outline.
  const skull = flat
    ? "M-16 0C-16 -12 -8 -16.6 1 -16.6C10 -16.6 15.4 -10.6 16.4 -3Q20.4 0 20 6C19.6 13 13 16 3 16C-8.6 16 -16 11 -16 0Z"
    : long
      ? "M-14.6 0C-14.6 -11 -7.4 -15.4 0 -15.4C6.6 -15.4 10.6 -11.6 13 -6.4L28 -1.6Q32 0 31.4 4.4Q30.6 9 25 9.6L10 12.8C-4 16.6 -14.6 12 -14.6 0Z"
      : "M-15.6 0C-15.6 -11.6 -8 -16.4 0 -16.4C7.4 -16.4 11.6 -12 13.4 -6L22.6 -3.4Q26.6 -2 26.4 3Q26 9.6 20 11.4L9 14.4C-5 18 -15.6 12.4 -15.6 0Z";
  if (plan.fur === "curls") for (const [x, y, r] of [[-9, -13, 7], [-1, -18, 7.6], [7.4, -14, 6.4], [-13, -5, 6]] as [number, number, number][]) out.push(C(x, y, r, base));
  out.push(P(skull, base));
  // Under the jaw.
  const jaw = flat ? "M-12.6 9.4C-8 14 8 14 19 9.6C16.6 14.6 10.4 16 3 16C-4 16 -9.6 14 -12.6 9.4Z" : long ? "M-11 8.4C-2 12.6 12 9.4 30.6 6.6Q29.4 9.2 25 9.6L10 12.8C0 15.4 -7.6 13.6 -11 8.4Z" : "M-12 9C-3 13.6 12 11 25.4 6.8Q24 10.2 20 11.4L9 14.4C-1 17 -8.6 15 -12 9Z";
  const muzzleCol = coat === "tuxedo" || coat === "points" ? mark : coat === "tricolour" ? c.second : flat && coat === "patches" ? mark : lit(base, 0.42);
  // Coat on the head.
  if (coat === "spots") out.push(C(-6, -9, 2, mark), C(-10, 3, 1.7, mark), C(3, 9, 1.5, mark));
  if (coat === "stripes") out.push(P("M-3.6 -16.2L-0.8 -16.4L-1.2 -9ZM2.4 -16.4L5.4 -15.4L3 -9.4Z", mark));
  if (coat === "tuxedo" || coat === "tricolour") out.push(P("M2.6 -16.2Q6.4 -15.8 9 -13.6Q12.4 -9 14 -1L6.6 1Q6.4 -9 2.6 -16.2Z", coat === "tuxedo" ? mark : c.second));
  out.push(
    P(flat ? "M4 5C4 -0.6 9.4 -3.4 16.2 -3.4Q20.4 0 20 6C19.6 11.4 15.4 14.4 9.6 14.4C6 13 4 9.4 4 5Z" : long ? "M11 1C14.4 -2.4 21.4 -3.6 28 -1.6Q32 0 31.4 4.4Q30.6 9 25 9.6L12.6 12.2C9 9.4 8.4 4 11 1Z" : "M7.6 4C8.6 -1.4 15 -5 22.6 -3.4Q26.6 -2 26.4 3Q26 9.6 20 11.4L11.4 13.8C8 11.6 6.8 8 7.6 4Z", muzzleCol),
    P(jaw, shadow(base)),
  );
  out.push(...dogEars(c, true));
  if (coat === "points") out.push(E(5.4, -10, 2.2, 1.6, mark));
  // Nose, mouth and eye.
  const nose: Pt = flat ? [17.6, 0] : long ? [29, -0.4] : [23.6, -2];
  if (flat) out.push(S("M8 -1.4Q10.4 -4 13.4 -3.2", seam(base), 1.2));
  const [mx, my] = flat ? [11, 7.4] : long ? [19, 6] : [15.4, 6.4];
  if (mood === "joy") out.push(P(`M${mx - 1} ${my + 0.6}Q${mx} ${my + 11} ${mx + 4.4} ${my + 9.4}Q${mx + 7} ${my + 7} ${mx + 5.6} ${my}Z`, PINK));
  // On a dark muzzle the mouth is drawn light.
  const line = luminance(muzzleCol) < 0.3 ? seam(muzzleCol) : INK;
  if (mood === "wow") out.push(E(mx + 3, my + 2, 2.4, 2.8, luminance(muzzleCol) < 0.3 ? PINK : INK));
  else out.push(S(mood === "sleepy" ? `M${mx} ${my + 1}h5.6` : `M${mx - 3.4} ${my - 1}Q${mx - 1} ${my + 3} ${mx + 7} ${my - 0.6}`, line, 1.6));
  out.push(E(nose[0], nose[1], flat ? 3.2 : 3.8, flat ? 2.6 : 3.2, INK), S(`M${nose[0] - 1} ${nose[1] - 1.4}h1.6`, "#8A80B8", 1));
  out.push(...eye(flat ? 2.6 : 3.4, flat ? -4.6 : -4.4, EYE[mood][0], base));
  return out;
}

function catEars(c: Ctx): AvatarNode[] {
  const col = c.coat === "points" ? c.mark : c.base;
  const right = c.coat === "tricolour" ? c.mark : col;
  const left = c.coat === "patches" ? c.mark : c.coat === "tricolour" ? c.second : col;
  const inner = (e: string) => mix(e, PINK, luminance(e) < 0.3 ? 0.4 : 0.6);
  switch (c.plan.ears) {
    case "folded":
      return [P("M-14 -5Q-14.4 -16 -8.6 -16.6Q-3.4 -16 -2.4 -11Z", left), P("M14 -5Q14.4 -16 8.6 -16.6Q3.4 -16 2.4 -11Z", right), P("M-13.4 -9Q-9 -7 -3 -12Q-7 -17.6 -11 -15.4Q-13.4 -13.4 -13.4 -9Z", shadow(left, 0.7)), P("M13.4 -9Q9 -7 3 -12Q7 -17.6 11 -15.4Q13.4 -13.4 13.4 -9Z", shadow(right, 0.7))];
    case "tufted":
      return [
        S("M-12.6 -24L-14.6 -30M12.6 -24L14.6 -30", c.coat === "points" ? c.mark : seam(col), 1.5),
        P("M-15 -3L-13 -26Q-4.6 -21 -1 -12Z", left), P("M15 -3L13 -26Q4.6 -21 1 -12Z", right),
        P("M-12.4 -9L-11.4 -20Q-6.4 -16.6 -4.6 -12.4Z", inner(left)), P("M12.4 -9L11.4 -20Q6.4 -16.6 4.6 -12.4Z", inner(right)),
      ];
    default: {
      const big = c.plan.face === "narrow";
      const tip = big ? -27 : -22.6;
      const x = big ? 14.6 : 12.4;
      return [
        P(`M-14.8 -3L${-x} ${tip}Q-4.6 ${tip + 4} -0.6 -12Z`, left), P(`M14.8 -3L${x} ${tip}Q4.6 ${tip + 4} 0.6 -12Z`, right),
        P(`M-12.4 -8.6L${r1(-x + 1.4)} ${tip + 5}Q-6 ${tip + 7.6} -4 -12.4Z`, inner(left)), P(`M12.4 -8.6L${r1(x - 1.4)} ${tip + 5}Q6 ${tip + 7.6} 4 -12.4Z`, inner(right)),
      ];
    }
  }
}

const CAT_FACES = {
  round: "M-15.4 -3C-15.4 -11 -9 -14.4 0 -14.4C9 -14.4 15.4 -11 15.4 -3C15.4 7 9 12.6 0 12.6C-9 12.6 -15.4 7 -15.4 -3Z",
  wide: "M-17.6 -1C-17.6 -10.6 -10 -14.4 0 -14.4C10 -14.4 17.6 -10.6 17.6 -1C17.6 8 11 13 0 13C-11 13 -17.6 8 -17.6 -1Z",
  narrow: "M-14.8 -6C-14.4 -12.4 -8 -14.4 0 -14.4C8 -14.4 14.4 -12.4 14.8 -6C14.4 2 8.4 9 4 12.6Q0 15 -4 12.6C-8.4 9 -14.4 2 -14.8 -6Z",
} as const;

function catHead(c: Ctx): AvatarNode[] {
  const { base, mark, coat, mood, plan } = c;
  const kind = plan.face ?? "round";
  const frame = outlineOf(CAT_FACES[kind]);
  const out: AvatarNode[] = [];
  out.push(...catEars(c), P(CAT_FACES[kind], base));
  const on = (shape: Pt[], fill: string) => out.push(...cutNode(shape, frame, fill));
  // The markings, cut to the face.
  if (coat === "stripes") {
    on([[-1.8, -16], [1.8, -16], [0.3, -8], [-0.3, -8]], mark);
    on([[-7, -16], [-3.8, -16], [-3.4, -9.4], [-4, -9.4]], mark);
    on([[7, -16], [3.8, -16], [3.4, -9.4], [4, -9.4]], mark);
    on([[-20, 0], [-10.4, 2], [-20, 3.4]], mark);
    on([[20, 0], [12, 2], [20, 3.4]], mark);
  }
  if (coat === "patches") on(outlineOf("M-20 -20H-0.6Q1 -8 -2 -1Q-8 5 -20 2Z"), mark);
  if (coat === "tricolour") {
    on(outlineOf("M0.6 -20H20V2Q8 5 3 -1Q-0.6 -8 0.6 -20Z"), mark);
    on(outlineOf("M-20 -20H-4Q-3 -11 -8 -8Q-13 -6 -20 -7Z"), c.second);
  }
  if (coat === "spots") for (const [x, y, r] of [[-8, -9.4, 1.7], [-2.6, -12, 1.4], [3.4, -11.4, 1.6], [9, -9, 1.6], [-13, 1, 1.4], [13.6, 1, 1.3]] as const) on(radial(x, y, 10, () => r), mark);
  if (coat === "points") on(radial(2, 4, 24, () => 9.6), mark);
  if (coat === "tuxedo") on(outlineOf("M2 -9Q4 -1 10.6 3Q14 9 9 20H-6Q-10 9 -6.4 3Q0 -1 2 -9Z"), mark);
  on(outlineOf("M-20 9Q2 13 18 -2H30V30H-20Z"), shadow(coat === "tuxedo" ? mix(base, mark, 0.75) : coat === "points" ? mix(base, mark, 0.3) : base));
  const muzzle = coat === "points" ? lit(mark, 0.16) : coat === "tuxedo" ? mark : lit(base, luminance(base) < 0.2 ? 0.3 : 0.5);
  out.push(E(-0.8, 5.6, 4.4, 3.6, muzzle), E(5.2, 5.6, 4.4, 3.6, muzzle));
  // Under each eye: which colour it sits on, so it can be drawn to stand out. Dark cats get golden eyes.
  const leftOn = coat === "patches" ? mark : base;
  const rightOn = coat === "tricolour" ? mark : base;
  const ring = "#FFD36B";
  out.push(...eye(-5.6, -1.4, EYE[mood][0], coat === "points" ? mark : leftOn, ring), ...eye(9, -1.4, EYE[mood][1], coat === "points" ? mark : rightOn, ring));
  out.push(P("M0.2 2.4H4.4Q4.8 3.4 2.3 5.2Q-0.2 3.4 0.2 2.4Z", PINK, PINK, 0.8));
  const line = luminance(muzzle) < 0.34 ? LIGHT_INK : INK;
  if (mood === "wow") out.push(E(2.3, 8.2, 1.7, 2, line));
  else if (mood === "joy") out.push(P("M-0.8 6.8H5.4Q5 11 2.3 11Q-0.4 11 -0.8 6.8Z", INK), E(2.3, 9.6, 1.5, 0.9, PINK));
  else out.push(S(mood === "sleepy" ? "M0.6 7.4H4" : "M-1 6.6Q0.8 8.6 2.3 6.4Q3.8 8.6 5.6 6.6", line, 1.2));
  out.push(S("M12 5L20 3.6M12 7.4L19.4 8.8M-8 5L-16 3.6M-8 7.4L-15.4 8.8", mix(seam(base), base, 0.2), 0.9));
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
        P(`M${tip[0] + 2} ${tip[1] - 2}L${z[0]} ${z[1] - 1}L${tip[0]} ${tip[1]}Z`, shadow(acc)),
        C(low[0] - 2, low[1] + 2.4, 1, CREAM), C(low[0] + 3, low[1] + 5, 1, CREAM), C(low[0] + 1, low[1] - 0.5, 0.9, CREAM),
      ];
    }
    case "bowtie": {
      const [x, y] = [low[0] + 2, low[1] + 1];
      return [P(`M${x} ${y}L${x - 6} ${y - 4}V${y + 4}ZM${x} ${y}L${x + 6} ${y - 4}V${y + 4}Z`, acc, acc, 1.4), C(x, y, 1.8, shadow(acc))];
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
    return [G(`translate(${x} ${y}) rotate(-20)`, [P("M0 0L-7 -4.5V4.5ZM0 0L7 -4.5V4.5Z", acc, acc, 1.6), C(0, 0, 2, shadow(acc))])];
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
      P(dog ? "M-15 -9Q0 -14 13 -10V-6Q0 -10 -15 -5Z" : "M-14 -10Q0 -13 14 -10V-6Q0 -9 -14 -6Z", shadow(acc)),
      C(dog ? -2 : 0, -23.5, 3.4, lit(acc)),
    ];
  }
  return [];
}

/** The ears and tail a pet shows: its own picks, or its shape's. */
export function petFeatures(a: Avatar): { ears: PetEars; tail: PetTail } {
  const plan = petPlan(a);
  if (!plan) return { ears: a.ears && (DOG_EARS as readonly string[]).includes(a.ears) ? a.ears : "pointy", tail: a.tail ?? "short" };
  return { ears: plan.ears as PetEars, tail: plan.tail as PetTail };
}

/**
 * A pet, facing right. `carry` is drawn in its mouth, its (0, 0) at the corner of the mouth: a stolen sock, say.
 */
export function petShapes(a: Avatar, mood: AvatarMood, carry?: AvatarNode[]): AvatarNode[] {
  const plan = petPlan(a);
  const { base, hair, top, bottom } = a.colors;
  const neck = a.neckwear ?? "collar";
  const head = a.headwear ?? "none";
  if (!plan) return doberman(a, mood, neck, head, carry);
  const cat = plan.kind === "cat";
  const c: Ctx = { plan, base, mark: hair, second: bottom, acc: top, coat: coatOf(a), mood, frame: outlineOf(bodyPath(plan.body, cat)) };
  const hx = headAt(plan);
  const b = plan.body;
  const tailCol = c.coat === "points" && cat ? hair : base;
  const tip = c.coat === "tuxedo" || c.coat === "socks" ? hair : c.coat === "tricolour" ? bottom : null;
  // From the shoulders up into the back of the head.
  const neckLine = P(polygon(ribbon([[b.x + b.w - b.h * 0.34, b.y + b.h * 0.42], [plan.head.cx - 1, plan.head.cy + 4]], (t) => (cat ? 21 - 3 * t : 25 - 3 * t) * plan.head.s)), base);
  // A collar goes under the chin; a bandana or bow tie hangs in front of it.
  const hangs = neck === "bowtie" || neck === "bandana";
  return [
    ...tailShapes(plan.tail, plan.tailRoot, plan.tailScale ?? 1, cat ? 5.4 : 6.4, mood === "joy", tailCol, tip, cat),
    ...legs(c, true),
    neckLine,
    ...body(c),
    ...legs(c, false),
    G(hx, [...ruff(c), ...(hangs ? [] : neckwear(c, neck))]),
    G(hx, cat ? catHead(c) : dogHead(c)),
    G(hx, [...(hangs ? neckwear(c, neck) : []), ...headwear(c, head)]),
    ...(carry ? [G(hx, [G(`translate(${mouthOf(plan).join(" ")})`, carry)])] : []),
  ];
}

/** Where the mouth is, in the head's own units (see dogHead and catHead). */
function mouthOf(p: Plan): Pt {
  if (p.kind === "cat") return [2.3, 9];
  if (p.snout === "flat") return [13, 9];
  return p.snout === "long" ? [21, 8] : [17, 8.6];
}

// ---------------------------------------------------------------------------

/**
 * The Doberman, one continuous outline in the show stance: a tall arched neck, a long wedge of a head, a deep chest, a
 * tucked belly, straight forelegs and hind legs set back with a clear hock. It has its own drawing, at 120 units tall
 * and then shrunk to stand about as high as the cat.
 */
const DOBERMAN =
  "M30 56C40 52 56 52.6 68 49.4C75 47.4 78 40 80 33C81 28.4 82 25 85 22.8C89 20.4 94 21 97 23.6L110.6 26.8C113.6 27.6 114.2 30.6 112 32.2C108 35 103 35.8 99 36.8C95.8 38.8 95.2 43 95.8 48C99.4 54 100 63 96.4 69C94 72.6 92.2 75 91.8 79L90.8 108Q90.9 110.6 93.2 111.6Q95.8 112.8 95.4 116H85L83.6 82C76 80.8 64 77 57 69.8C55 77 50.6 82 45.8 87L37.6 98L36.6 108.4Q36.8 110.6 39.2 111.6Q41.8 112.8 41.4 116H31L29.4 99.8C28.6 95.6 31.8 90.6 32.8 86C24.4 79 21.6 65 30 56Z";

function doberman(a: Avatar, mood: AvatarMood, neck: PetNeckwear, head: PetHeadwear, carry?: AvatarNode[]): AvatarNode[] {
  const { base, hair: mark, top: acc, bottom: second } = a.colors;
  const coat = coatOf(a);
  const dark = shadow(base);
  const { ears, tail } = petFeatures(a);
  const out: AvatarNode[] = [];
  const joy = mood === "joy";
  out.push(...tailShapes(tail, tail === "short" ? [31, 58] : [32, 59], tail === "short" ? 1.1 : 0.9, 5.4, joy, base, coat === "tuxedo" || coat === "socks" ? mark : coat === "tricolour" ? second : null, false));
  // The far legs, set a step ahead of the near ones.
  out.push(P("M74 74H85L82.4 108Q82.6 110.6 84.6 111.4Q86.8 112.4 86.6 114.8H76.6Z", dark), P("M46 66H62C61 82 55 88 50.6 97.4L49.8 107.6Q50 109.8 52.2 110.6Q54.6 111.8 54.2 114.8H44.4L43 98Z", dark));
  const sock = coat === "socks" ? 98 : coat === "points" ? 100 : coat === "tuxedo" || coat === "tricolour" ? 105 : 0;
  const sockCol = coat === "tricolour" ? second : mark;
  if (sock) {
    const farSock = shadow(sockCol);
    out.push(P(`M${r1(74 + (sock - 74) * 0.064)} ${sock}H${r1(85 - (sock - 74) * 0.076)}L82.4 108Q82.6 110.6 84.6 111.4Q86.8 112.4 86.6 114.8H76.6Z`, farSock), P(`M${r1(43 + (sock - 98) * 0.083)} ${sock}H${r1(50.6 - (sock - 97.4) * 0.078)}L49.8 107.6Q50 109.8 52.2 110.6Q54.6 111.8 54.2 114.8H44.4Z`, farSock));
  }
  const earCol = coat === "patches" || coat === "saddle" || coat === "tricolour" ? mark : base;
  if (ears === "pointy") out.push(P("M90 24Q91 11 95.6 4.4Q98.6 13 97 24.6Z", shadow(earCol)));
  if (ears === "tipped") out.push(P("M90 24L93.4 11L100.4 17.4L97 24.6Z", shadow(earCol)));
  out.push(P(DOBERMAN, base));
  // Shadow under the chest and belly, and down the back of each near leg.
  out.push(P("M31 78C40 77 50 71 57 64C66 71 82 74.6 97.6 66Q97.2 67.8 96.4 69C94 72.6 92.2 75 91.8 79L91.7 81.4L83.6 82C76 80.8 64 77 57 69.8C55 77 50.6 82 45.8 87L41.6 92.6Q38 84 31 78Z", dark));
  switch (coat) {
    case "patches": out.push(P("M38 53.6Q49 52.4 55 52.2Q58 61 49 64.4Q38 66 36 59.4Q35.6 55.6 38 53.6Z", mark)); break;
    case "spots": for (const [x, y, r] of [[34, 62, 1.8], [41, 58, 1.6], [47, 65, 2], [54, 57.4, 1.7], [61, 62, 1.9], [69, 56, 1.7], [76, 62, 1.9], [85, 54, 1.6], [84, 42, 1.4], [90, 63, 1.6], [87.6, 90, 1.4], [35, 72, 1.6]] as [number, number, number][]) out.push(C(x, y, r, mark)); break;
    case "stripes": for (const [x, y, l] of [[38, 53.8, 9], [46, 52.8, 12], [54, 52.2, 9], [62, 51, 12], [70, 48.8, 9]] as [number, number, number][]) out.push(P(`M${x - 1.7} ${y}H${x + 1.7}L${x + 0.4} ${y + l}H${x - 0.4}Z`, mark)); break;
    case "saddle": case "tricolour": out.push(P("M30 56C40 52 56 52.6 68 49.4Q74 47.8 76.8 42.6Q80 58 66 61.4Q48 65.6 28.4 66Q26.6 60 30 56Z", mark)); break;
  }
  const chestCol = coat === "tricolour" ? second : mark;
  if (coat === "points") out.push(P("M97.3 51.4C99.4 56 99.6 62.6 97 67.8Q92.6 64 93.4 57.4Q94.4 53 97.3 51.4Z", chestCol));
  if (coat === "tuxedo" || coat === "tricolour") out.push(P("M95.8 47C99.4 54 100 63 96.4 69L94 72.4Q87.6 66 89 56Q91 49.6 95.8 47Z", chestCol));
  if (sock)
    out.push(
      P(`M${r1(83.6 + (sock - 82) * 0.041)} ${sock}H${r1(91.8 - (sock - 79) * 0.034)}L90.8 108Q90.9 110.6 93.2 111.6Q95.8 112.8 95.4 116H85Z`, sockCol),
      P(`M${r1(29.4 + (sock - 99.8) * 0.099)} ${sock}H${r1(37.6 - (sock - 98) * 0.096)}L36.6 108.4Q36.8 110.6 39.2 111.6Q41.8 112.8 41.4 116H31Z`, sockCol),
    );
  // A line of light along the back and up the neck, so a black dog stands out in a dark room.
  out.push(S("M33 56.2C42 53.4 56 53.8 68.4 50.6C76 48.6 79.4 41 81.2 33.6", lit(mix(base, dark, 0.3), 0.5), 1.4));
  out.push(S("M58 66Q56.4 74 50 80", seam(base), 1.1), S("M84 66Q82.4 72 84 78", seam(base), 1.1));
  // Head: tan muzzle, ear, brow.
  const muzzle = coat === "points" || coat === "tuxedo" ? mark : coat === "tricolour" ? second : lit(base, 0.36);
  out.push(P("M99 30.4Q105 31.4 112.8 30.6Q112.8 31.6 112 32.2C108 35 103 35.8 99 36.8Q96.8 38.2 96 40.6Q92.6 38 93.6 34Q95 30.6 99 30.4Z", muzzle));
  const inner = mix(earCol, PINK, 0.4);
  if (ears === "pointy") out.push(P("M83.6 25.4Q83.6 11 88.4 2.4Q93.6 12 93.4 24.4Z", earCol), P("M86.6 21.6Q86.6 13.4 88.6 8.4Q91 14.4 90.8 21.4Z", inner));
  else if (ears === "tipped") out.push(P("M83.6 25.4L87 10L93.4 24.4Z", earCol), P("M87 10Q94 10 96 18.6Q92 20 90.6 18Z", shadow(earCol)));
  else out.push(P("M85.4 22.6C80 23 78.4 31 79.6 37Q80.6 41.6 84 39.4C88 36.4 90 30 90.4 25.4Q89 22.2 85.4 22.6Z", earCol === base ? mix(base, dark, 0.8) : earCol));
  if (coat === "points") out.push(E(97, 25.6, 1.8, 1.3, mark));
  if (coat === "spots") out.push(C(91, 33, 1.3, mark));
  if (neck !== "none") {
    if (neck !== "bowtie") out.push(S("M80.6 39.4Q87 45.4 95 44.4", acc, 4.4));
    if (neck === "tag") out.push(C(92, 49, 2.8, GOLD), C(92, 49, 1.1, shadow(GOLD, 1.6)));
    if (neck === "bell") out.push(P("M88.6 52Q88.6 46 91.6 46Q94.6 46 94.6 52Z", GOLD), S("M89.6 50.4H93.6", shadow(GOLD, 1.6), 0.9));
    if (neck === "bandana") out.push(P("M80.6 38.8Q87 44.8 95.2 43.8L91.6 56.6Z", acc, acc, 1.8), P("M91.6 56.6L95.2 43.8L90 44Z", shadow(acc)), C(86.4, 45.2, 1, CREAM), C(90.4, 50.6, 1, CREAM), C(91.6, 46, 0.9, CREAM));
    if (neck === "bowtie") out.push(P("M93 45.4L87 41.2V49.6ZM93 45.4L99 41.2V49.6Z", acc, acc, 1.4), C(93, 45.4, 1.8, shadow(acc)));
  }
  if (head === "bow") out.push(G("translate(86 21) rotate(-18)", [P("M0 0L-6 -4V4ZM0 0L6 -4V4Z", acc, acc, 1.6), C(0, 0, 1.9, shadow(acc))]));
  if (head === "flower") out.push(P(polygon(radial(86, 21, 40, (t) => 5.4 * (0.76 + 0.24 * Math.cos(5 * t)))), acc), C(86, 21, 1.7, GOLD));
  if (head === "beanie") out.push(P("M82 26Q81 13 91 13Q100 14 100.4 25.4Z", acc), P("M80.6 25.6Q91 21.4 101.6 24.6V28.4Q91 25.6 80.6 29.8Z", shadow(acc)), C(90, 11.6, 3.2, lit(acc, 0.5)));
  // Face.
  if (joy) out.push(P("M102.6 34.8Q103 42.4 106 41.8Q109 41 108 33.4Z", PINK));
  const line = luminance(muzzle) < 0.3 ? seam(muzzle) : INK;
  if (mood === "wow") out.push(E(105, 35, 1.9, 2.2, INK));
  else out.push(S(mood === "sleepy" ? "M102 34.4L107 33.8" : "M100.4 33Q104 35.8 109.4 32.6", line, 1.4));
  out.push(E(111.4, 28.4, 2.7, 2.2, INK));
  out.push(G("translate(95.4 28.6) scale(0.78)", eye(0, 0, EYE[mood][0], base)));
  if (carry) out.push(G("translate(104 34.6) scale(1.05)", carry));
  return [G("translate(62 116) scale(0.74) translate(-62 -116)", out)];
}
