import { describe, expect, it } from "vitest";

import { AVATAR_POSES, avatarShapes, type Avatar, type AvatarNode, CAT_SHAPES, DOG_SHAPES, HAIR_STYLES, HATS, PET_EARS, PET_TAILS, TOP_PATTERNS, TOP_STYLES } from "../src/avatar";
import { cut, luminance, outlineOf, type Pt, shadow } from "../src/avatar-draw";

type Move = (p: Pt) => Pt;

/** Reads the transforms the drawing uses: translate, scale and rotate about the origin. */
function moveOf(transform = ""): Move {
  const steps = [...transform.matchAll(/(\w+)\(([^)]*)\)/g)].map(([, name, args]): Move => {
    const [a = 0, b] = args!.trim().split(/[\s,]+/).map(Number);
    if (name === "translate") return ([x, y]) => [x + a, y + (b ?? 0)];
    if (name === "scale") return ([x, y]) => [x * a, y * (b ?? a)];
    if (name !== "rotate" || b !== undefined) throw new Error(`Unexpected transform ${transform}`);
    const t = (a * Math.PI) / 180;
    return ([x, y]) => [x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)];
  });
  return (p) => steps.reduceRight((q, step) => step(q), p);
}

/** The points a drawing reaches, without stroke widths. */
function points(nodes: AvatarNode[], move: Move = (p) => p): Pt[] {
  return nodes.flatMap((n): Pt[] => {
    if (n.tag === "g") {
      const inner = moveOf(n.transform);
      return points(n.children, (p) => move(inner(p)));
    }
    // The kit reads absolute paths; a few small details are drawn with relative ones, so only their start counts.
    if (n.tag === "path") return outlineOf(/[a-y]/.test(n.d) ? n.d.replace(/[a-y].*$/, "") : n.d).map(move);
    if (n.tag === "rect") return ([[n.x, n.y], [n.x + n.width, n.y], [n.x, n.y + n.height], [n.x + n.width, n.y + n.height]] as Pt[]).map(move);
    const [rx, ry] = n.tag === "circle" ? [n.r, n.r] : [n.rx, n.ry];
    return ([[n.cx - rx, n.cy], [n.cx + rx, n.cy], [n.cx, n.cy - ry], [n.cx, n.cy + ry]] as Pt[]).map(move);
  });
}

function expectInside(nodes: AvatarNode[], what: string) {
  const all = points(nodes);
  const xs = all.map((p) => p[0]);
  const ys = all.map((p) => p[1]);
  expect(all.flat().every(Number.isFinite), what).toBe(true);
  expect(Math.min(...xs), `${what}: left`).toBeGreaterThanOrEqual(0);
  expect(Math.max(...xs), `${what}: right`).toBeLessThanOrEqual(120);
  expect(Math.min(...ys), `${what}: top`).toBeGreaterThanOrEqual(0);
  // Everyone stands on the ground line, so scenes can put them on a floor.
  expect(Math.max(...ys), `${what}: ground`).toBeGreaterThan(115);
  expect(Math.max(...ys), `${what}: ground`).toBeLessThanOrEqual(117);
}

const colors = { base: "#A86F4C", hair: "#3B2A22", top: "#4F7CF0", bottom: "#2E3A59" };
const look = (a: Partial<Avatar>): Avatar => ({ version: 1, kind: "adult", colors, hairStyle: "short", dogShape: "classic", ...a });

describe("the drawing stays in its 120 × 120 frame", () => {
  it("for every hair style, hat, top, pattern and pose", () => {
    for (const kind of ["adult", "kid"] as const) {
      for (const hairStyle of HAIR_STYLES) for (const hat of HATS) expectInside(avatarShapes(look({ kind, hairStyle, hat })), `${kind} ${hairStyle} ${hat}`);
      for (const top of TOP_STYLES) for (const pattern of TOP_PATTERNS) for (const pose of AVATAR_POSES) expectInside(avatarShapes(look({ kind, top, pattern }), { pose }), `${kind} ${top} ${pattern} ${pose}`);
    }
  });

  it("for every pet shape, with any ears and tail", () => {
    for (const [kind, shapes] of [["dog", DOG_SHAPES], ["cat", CAT_SHAPES]] as const)
      for (const shape of shapes)
        for (const ears of [undefined, ...PET_EARS]) for (const tail of [undefined, ...PET_TAILS]) expectInside(avatarShapes(look({ kind, dogShape: shape as Avatar["dogShape"], catShape: shape as Avatar["catShape"], ears, tail })), `${kind} ${shape} ${ears} ${tail}`);
  });
});

describe("drawing kit", () => {
  it("cuts a pattern to its frame", () => {
    const frame: Pt[] = [[0, 0], [10, 0], [10, 10], [0, 10]];
    const piece = cut([[5, 5], [20, 5], [20, 20], [5, 20]], frame);
    expect(piece.length).toBeGreaterThan(2);
    for (const [x, y] of piece) expect(x >= 0 && x <= 10 && y >= 0 && y <= 10).toBe(true);
    expect(cut([[20, 20], [30, 20], [30, 30]], frame)).toHaveLength(0);
  });

  it("shades a colour darker, and lifts near-black to a sheen so it still shows", () => {
    for (const c of ["#E2524A", "#4F7CF0", "#F3C84B", "#FFFFFF"]) expect(luminance(shadow(c))).toBeLessThan(luminance(c));
    expect(luminance(shadow("#121212"))).toBeGreaterThan(luminance("#121212"));
  });
});
