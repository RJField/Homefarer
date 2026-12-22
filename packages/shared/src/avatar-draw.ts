import type { AvatarNode } from "./avatar";

/**
 * The drawing kit the people and the pets share: colour, shape helpers, and cutting one shape to fit inside another.
 *
 * This module only imports types from `./avatar`, so nothing here depends on load order.
 */

export type Pt = [number, number];

export const INK = "#1D1730";
export const LIGHT_INK = "#F4EFE8";
export const CREAM = "#FFF7EA";
export const GOLD = "#FFC53D";
export const PINK = "#F2718A";

export const r1 = (n: number) => Math.round(n * 10) / 10;

/** A steady number from a string, for picks that must not change between screens. */
export function hash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return h >>> 0;
}

// ---------------------------------------------------------------------------
// Colour

function channels(color: string): [number, number, number] {
  const n = parseInt(color.slice(1), 16) || 0;
  return [n >> 16, (n >> 8) & 255, n & 255];
}
const toHex = (rgb: number[]) => "#" + rgb.map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, "0")).join("");

export function mix(a: string, b: string, t: number): string {
  const pa = channels(a);
  const pb = channels(b);
  return toHex(pa.map((c, i) => c + (pb[i]! - c) * t));
}

export function luminance(color: string): number {
  const [r, g, b] = channels(color);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

function toHsl(color: string): [number, number, number] {
  const [r, g, b] = channels(color).map((c) => c / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

function fromHsl(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255;
  };
  return toHex([f(0), f(8), f(4)]);
}

/**
 * The shadow of a colour: deeper but still a clean colour, with the hue sliding the way it does in a poster (yellow to
 * orange, red to crimson, green to teal, blue to violet) rather than going grey. A colour that is nearly black can't
 * get darker, so its shadow side is a violet sheen; a near-white one gets a light lilac.
 */
export function shadow(color: string, depth = 1): string {
  const [h, s, l] = toHsl(color);
  if (l < 0.16) return mix(color, "#5A48B0", 0.2 * depth);
  if (l > 0.86) return mix(color, "#8E7CC8", 0.26 * depth);
  if (s < 0.12) return mix(color, "#3B2F7A", 0.3 * depth);
  const shift = (h < 75 ? -13 : h < 250 ? 14 : -8) * depth;
  // Blues go electric when they only get darker, so they give up some strength.
  const calm = h > 195 && h < 290 ? 0.2 : 0.1;
  return fromHsl((h + shift + 360) % 360, s * (1 - calm * depth), l * (1 - 0.23 * depth));
}

/** The shadow on skin: softer and rosier than cloth, on every skin tone. */
export function skinShadow(color: string, depth = 1): string {
  const [h, s, l] = toHsl(color);
  return fromHsl((h - 9 * depth + 360) % 360, s * (l > 0.6 ? 1 - 0.28 * depth : 1), l * (1 - (l > 0.6 ? 0.15 : 0.22) * depth));
}

/** The lit version of a colour, for a hard-edged highlight. */
export function lit(color: string, amount = 0.3): string {
  return mix(color, "#FFF0CF", luminance(color) < 0.2 ? amount * 0.7 : amount);
}

/** A colour's contrast line, for strands, seams and stitches: darker on a light colour, lighter on a dark one. */
export const seam = (color: string) => (luminance(color) < 0.22 ? mix(color, "#B9A8F0", 0.34) : shadow(color, 1.35));

// ---------------------------------------------------------------------------
// Nodes

export const P = (d: string, fill: string, stroke?: string, strokeWidth?: number): AvatarNode =>
  stroke ? { tag: "path", d, fill, stroke, strokeWidth } : { tag: "path", d, fill };
/** An open line with round ends. */
export const S = (d: string, stroke: string, strokeWidth: number): AvatarNode => ({ tag: "path", d, fill: "none", stroke, strokeWidth: r1(strokeWidth) });
export const C = (cx: number, cy: number, r: number, fill: string): AvatarNode => ({ tag: "circle", cx: r1(cx), cy: r1(cy), r: r1(r), fill });
export const E = (cx: number, cy: number, rx: number, ry: number, fill: string): AvatarNode => ({ tag: "ellipse", cx: r1(cx), cy: r1(cy), rx: r1(rx), ry: r1(ry), fill });
export const R = (x: number, y: number, width: number, height: number, rx: number, fill: string): AvatarNode => ({ tag: "rect", x: r1(x), y: r1(y), width: r1(width), height: r1(height), rx: r1(rx), fill });
export const G = (transform: string, children: AvatarNode[]): AvatarNode => ({ tag: "g", transform, children });

// ---------------------------------------------------------------------------
// Cutting shapes to fit. Patterns run off the edge of a top and shadows follow its outline, and doing that here, on
// points, means every renderer (the app, exports, the PDF) gets plain paths and none of them needs clipping support.

/** The points along a closed path written with absolute M, L, H, V, Q, C and Z. */
export function outlineOf(d: string, steps = 8): Pt[] {
  const out: Pt[] = [];
  let x = 0;
  let y = 0;
  for (const [, op, args] of d.matchAll(/([MLHVQCZ])([^MLHVQCZ]*)/g)) {
    const v = (args!.match(/-?\d*\.?\d+/g) ?? []).map(Number);
    const size = op === "H" || op === "V" ? 1 : op === "Q" ? 4 : op === "C" ? 6 : 2;
    for (let i = 0; op !== "Z" && i + size <= v.length; i += size) {
      const [x0, y0] = [x, y];
      const a = v.slice(i, i + size);
      if (op === "H") x = a[0]!;
      else if (op === "V") y = a[0]!;
      else [x, y] = [a[size - 2]!, a[size - 1]!];
      if (op === "Q" || op === "C")
        for (let k = 1; k < steps; k++) {
          const t = k / steps;
          const u = 1 - t;
          out.push(
            op === "Q"
              ? [u * u * x0 + 2 * u * t * a[0]! + t * t * x, u * u * y0 + 2 * u * t * a[1]! + t * t * y]
              : [u ** 3 * x0 + 3 * u * u * t * a[0]! + 3 * u * t * t * a[2]! + t ** 3 * x, u ** 3 * y0 + 3 * u * u * t * a[1]! + 3 * u * t * t * a[3]! + t ** 3 * y],
          );
        }
      out.push([x, y]);
    }
  }
  return out;
}

/** The part of `shape` inside `frame`. The frame has to be convex and drawn clockwise; the shape can be anything. */
export function cut(shape: Pt[], frame: Pt[]): Pt[] {
  let out = shape;
  for (let i = 0; i < frame.length && out.length; i++) {
    const [ax, ay] = frame[i]!;
    const [bx, by] = frame[(i + 1) % frame.length]!;
    const side = ([px, py]: Pt) => (bx - ax) * (py - ay) - (by - ay) * (px - ax);
    const next: Pt[] = [];
    for (let k = 0; k < out.length; k++) {
      const p = out[k]!;
      const q = out[(k + 1) % out.length]!;
      const sp = side(p);
      const sq = side(q);
      if (sp >= 0) next.push(p);
      if (sp >= 0 !== sq >= 0) {
        const t = sp / (sp - sq);
        next.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    }
    out = next;
  }
  return out;
}

export function polygon(pts: Pt[]): string {
  return pts.length < 3 ? "" : `M${pts.map(([x, y]) => `${r1(x)} ${r1(y)}`).join("L")}Z`;
}

/** `shape` cut to `frame` as a node, or nothing when they don't meet. */
export function cutNode(shape: Pt[], frame: Pt[], fill: string): AvatarNode[] {
  const d = polygon(cut(shape, frame));
  return d ? [P(d, fill)] : [];
}

/** A shape whose radius changes with the angle, for flowers, stars and blobs. */
export function radial(cx: number, cy: number, n: number, radius: (angle: number) => number, turn = 0): Pt[] {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [cx + Math.cos(a + turn) * radius(a), cy + Math.sin(a + turn) * radius(a)] as Pt;
  });
}

/** A line as a shape with a width (which can change along it, t from 0 to 1), so it can be cut like any other. */
export function ribbon(line: Pt[], width: number | ((t: number) => number)): Pt[] {
  const left: Pt[] = [];
  const right: Pt[] = [];
  line.forEach((p, i) => {
    const a = line[Math.max(0, i - 1)]!;
    const b = line[Math.min(line.length - 1, i + 1)]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const w = typeof width === "number" ? width : width(i / (line.length - 1));
    const nx = (-(b[1] - a[1]) / len) * (w / 2);
    const ny = ((b[0] - a[0]) / len) * (w / 2);
    left.push([p[0] + nx, p[1] + ny]);
    right.push([p[0] - nx, p[1] - ny]);
  });
  return [...left, ...right.reverse()];
}
