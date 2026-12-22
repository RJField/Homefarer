import type { Avatar, AvatarHeld, AvatarMood, AvatarNode, AvatarPose, TopPattern, TopStyle } from "./avatar";
import { C, CREAM, cutNode, E, G, GOLD, hash, INK, lit, luminance, mix, outlineOf, P, polygon, R, r1, radial, ribbon, S, seam, shadow, skinShadow, type Pt } from "./avatar-draw";

/**
 * People, drawn as poster colour blocks: a big simple head on a short neck, hair as one bold mass with a few cut
 * strands, and tops whose outline changes with the cut and whose pattern is large and runs off the edge. Shadows are
 * flat, hard-edged and as saturated as the colour they fall on.
 *
 * Everyone faces front on the 120 × 120 grid and stands on y = 116. The head turns about the base of the neck, (60, 47).
 */

const POP = ["#FF4F79", "#FFC53D", "#2EC4B6", "#5B6CFF", "#FF7A2F", "#B15CFF"] as const;

// Shoulders at (43, 54) and (77, 54): [left elbow, left hand, right elbow, right hand]. Scenes place pots, plates and
// spoons at these hands, so moving one means moving those too.
const ARMS: Record<AvatarPose, [Pt, Pt, Pt, Pt]> = {
  down: [[38, 69], [39, 84], [82, 69], [81, 84]],
  wave: [[38, 69], [39, 84], [90, 46], [90, 28]],
  up: [[32, 41], [33, 23], [88, 41], [87, 23]],
  hold: [[38, 71], [54, 73], [82, 71], [66, 73]],
  push: [[56, 67], [78, 61], [84, 60], [96, 55]],
  point: [[38, 69], [39, 84], [90, 54], [102, 48]],
  /** Hands on hips, elbows out. */
  hips: [[28, 65], [44, 75], [92, 65], [76, 75]],
  /** Chin in hand, the other arm down. */
  think: [[38, 69], [39, 84], [86, 70], [66, 50]],
  /** Palms up at the sides. */
  shrug: [[36, 70], [25, 56], [84, 70], [95, 56]],
  /** Hands together in front of the chest. */
  clap: [[38, 71], [57, 60], [82, 71], [63, 60]],
  /** Arms folded across the chest. */
  cross: [[40, 73], [72, 65], [80, 73], [48, 65]],
};

/** A small head tilt carries each mood. */
const TILT: Record<AvatarMood, number> = { happy: 0, joy: -6, wink: 7, wow: -2, sleepy: 9 };

// ---------------------------------------------------------------------------
// Tops

/** Each cut has its own outline, so people differ in silhouette and not just in colour. All convex, drawn clockwise. */
const ROUNDED = "M53 48H67C76 48 80.5 52 80.5 61L78 86H42L39.5 61C39.5 52 44 48 53 48Z";
const SQUARE = "M48 48H72Q80.5 48 80.5 56L80 87H40L39.5 56Q39.5 48 48 48Z";
const DOMED = "M55 47.5H65C76 47.5 82 56 82 68V80Q82 86.5 76 86.5H44Q38 86.5 38 80V68C38 56 44 47.5 55 47.5Z";
const FLARED = "M54 48H66Q75 48 77.5 57L87 100Q60 107 33 100L42.5 57Q45 48 54 48Z";
const OUTLINE: Record<TopStyle, string> = { tee: ROUNDED, hoodie: DOMED, shirt: SQUARE, sweater: DOMED, jacket: SQUARE, overalls: ROUNDED, dress: FLARED };
const FRAMES = Object.fromEntries(Object.entries(OUTLINE).map(([k, d]) => [k, outlineOf(d)])) as Record<TopStyle, Pt[]>;
/** The side turned away from the light. */
const SHADE_SIDE = outlineOf("M72 44H92V110H80C76 92 78 70 72 44Z");

type Piece = [shape: Pt[], fill: string];

const flower = (x: number, y: number, r: number, turn: number) => radial(x, y, 40, (a) => r * (0.76 + 0.24 * Math.cos(5 * a)), turn);
const disc = (x: number, y: number, r: number) => radial(x, y, 16, () => r);
const starShape = (x: number, y: number, r: number, turn: number) => radial(x, y, 10, (a) => (Math.round((a / Math.PI) * 5) % 2 ? r * 0.46 : r), turn - Math.PI / 2);
const band = (y: number, h: number): Pt[] => [[28, y], [92, y], [92, y + h], [28, y + h]];

/** A top's pattern as loose shapes, big enough to read on a phone. They get cut to the top's outline. */
function patternPieces(kind: TopPattern, top: string, accent: string): Piece[] {
  const out: Piece[] = [];
  switch (kind) {
    case "stripes":
      for (let y = 53; y < 106; y += 9) out.push([band(y, 4.4), accent]);
      break;
    case "waves":
      // Loose contour lines running down the top.
      for (let i = 0; i < 7; i++) {
        const x0 = 35 + i * 8.6;
        const line: Pt[] = [];
        for (let y = 44; y <= 108; y += 3) line.push([x0 + Math.sin(y / 7.5 + i * 0.5) * (2 + (i % 3)), y]);
        out.push([ribbon(line, 1.7), accent]);
      }
      break;
    case "flowers":
      for (const [x, y, r, t] of [[47, 57, 6.4, 0.2], [67, 63, 6.8, 0.8], [80, 51, 5.6, 0.4], [51, 77, 6.6, 0.5], [74, 81, 6.4, 0], [38, 92, 6, 0.3], [60, 95, 6.4, 0.7], [83, 98, 6, 0.1]] as const)
        out.push([flower(x, y, r, t), CREAM], [disc(x, y, r * 0.32), accent]);
      break;
    case "confetti":
      for (const [x, y, t] of [[46, 58, 0.5], [60, 63, 1.9], [73, 55, 1.1], [52, 73, 2.6], [67, 76, 0.7], [79, 70, 2.2], [43, 83, 1.4], [59, 86, 0.2], [75, 88, 1.7], [42, 98, 2.4], [66, 99, 0.9]] as const)
        out.push([radial(x, y, 4, (a) => (Math.round(a / (Math.PI / 2)) % 2 ? 2.7 : 4.2), t), accent]);
      break;
    case "dots":
      for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) out.push([disc(34 + col * 8 + (row % 2 ? 4 : 0), 53 + row * 7, 1.9), accent]);
      break;
    case "gingham": {
      const half = mix(accent, top, 0.5);
      for (let y = 50; y < 106; y += 8) out.push([band(y, 4), half]);
      for (let x = 34; x < 90; x += 8) out.push([[[x, 44], [x + 4, 44], [x + 4, 108], [x, 108]], half]);
      for (let y = 50; y < 106; y += 8) for (let x = 34; x < 90; x += 8) out.push([[[x, y], [x + 4, y], [x + 4, y + 4], [x, y + 4]], accent]);
      break;
    }
    case "stars":
      for (const [x, y, r, t] of [[47, 58, 4.4, 0.2], [62, 65, 3.4, 0.5], [75, 55, 3.6, 0], [51, 76, 3.6, 0.7], [68, 80, 4.6, 0.3], [40, 90, 3.6, 0], [57, 94, 4, 0.4], [79, 94, 3.8, 0.1]] as const) out.push([starShape(x, y, r, t), accent]);
      break;
    case "zigzag":
      for (let y = 58; y < 108; y += 11) {
        const line: Pt[] = [];
        for (let i = 0; i <= 10; i++) line.push([28 + i * 6.4, y + (i % 2 ? -3 : 3)]);
        out.push([ribbon(line, 2.8), accent]);
      }
      break;
    case "colourblock":
      out.push([band(68, 42), accent]);
      break;
  }
  return out;
}

/** What a sleeve shows of the pattern: a stripe round it, or one small motif. */
function sleeveMark(kind: TopPattern, at: Pt, dir: Pt, width: number, accent: string, dark: boolean): AvatarNode[] {
  const c = (color: string) => (dark ? shadow(color) : color);
  const [x, y] = at;
  switch (kind) {
    case "stripes":
    case "zigzag":
    case "gingham": {
      const h = width / 2 - 0.6;
      const [nx, ny] = [-dir[1] * h, dir[0] * h];
      const [tx, ty] = [dir[0] * 1.3, dir[1] * 1.3];
      return [P(polygon([[x + nx - tx, y + ny - ty], [x - nx - tx, y - ny - ty], [x - nx + tx, y - ny + ty], [x + nx + tx, y + ny + ty]]), c(accent))];
    }
    case "flowers":
      return [P(polygon(flower(x, y, 3.4, 0.4)), c(CREAM)), C(x, y, 1.1, c(accent))];
    case "dots":
    case "confetti":
      return [C(x, y, 1.6, c(accent))];
    case "stars":
      return [P(polygon(starShape(x, y, 2.8, 0.2)), c(accent))];
    default:
      return [];
  }
}

interface Look {
  a: Avatar;
  skin: string;
  hair: string;
  top: string;
  bottom: string;
  accent: string;
  style: TopStyle;
  pattern: TopPattern;
}

function torso(l: Look): AvatarNode[] {
  const { style, top, pattern, accent } = l;
  const frame = FRAMES[style];
  const pieces = pattern === "pocket" || pattern === "plain" ? [] : patternPieces(pattern, top, accent);
  const shaded = outlineOf(polygon(clipShade(frame)));
  return [
    P(OUTLINE[style], top),
    ...pieces.flatMap(([shape, fill]) => cutNode(shape, frame, fill)),
    P(polygon(shaded), shadow(top)),
    ...pieces.flatMap(([shape, fill]) => cutNode(shape, shaded, shadow(fill))),
  ];
}

const SHADED = new Map<Pt[], Pt[]>();
/** The shaded strip of a top. The frame cuts the strip, and the strip's inner edge is straightened so it can cut the pattern. */
function clipShade(frame: Pt[]): Pt[] {
  let s = SHADED.get(frame);
  if (!s) {
    const [node] = cutNode(SHADE_SIDE, frame, INK);
    s = node?.tag === "path" ? outlineOf(node.d) : [];
    SHADED.set(frame, s);
  }
  return s;
}

/** The neckline and whatever makes the cut what it is: hood and cords, collar, ribbing, lapels, bib. */
function topDetails(l: Look): AvatarNode[] {
  const { style, top, bottom, skin } = l;
  const dark = shadow(top);
  const scoop = P("M52.6 47Q60 57.4 67.4 47Z", skin);
  const line = seam(top);
  switch (style) {
    case "tee":
    case "dress":
      return [scoop, S("M52.6 47.6Q60 57.6 67.4 47.6", line, 1.5), ...(style === "dress" ? [S("M35 97.6Q60 104 85 97.6", line, 1.1)] : [])];
    case "hoodie":
      return [
        P("M50 46.5Q60 61 70 46.5L66 45.5H54Z", dark),
        P("M54 46Q60 53.6 66 46Z", skin),
        S("M56 55V63.4M64 55V63.4", CREAM, 1.3),
        P("M48 71.5H72L75 82.6H45Z", mix(top, dark, 0.55)),
        S("M48 71.5L45 82.6M72 71.5L75 82.6", line, 1),
      ];
    case "shirt":
      return [
        P("M53.4 47H66.6L60 55.6Z", skin),
        S("M60 55V86.4", line, 1),
        ...[62, 69.5, 77].map((y) => C(62.6, y, 1, line)),
        P("M53 45.6L60 54.6L54.6 60L48.4 48.6Z", lit(top, 0.42)),
        P("M67 45.6L60 54.6L65.4 60L71.6 48.6Z", mix(top, dark, 0.6)),
      ];
    case "sweater":
      return [
        P("M52.4 47L60 60L67.6 47Z", skin),
        S("M52.4 47.4L60 60L67.6 47.4", dark, 2.6),
        P("M38 79.4H82V80Q82 86.5 76 86.5H44Q38 86.5 38 80Z", dark),
        S("M44 80.6V85.4M49.4 80.6V85.4M54.8 80.6V85.4M60.2 80.6V85.4M65.6 80.6V85.4M71 80.6V85.4M76.4 80.6V85.4", seam(dark), 1),
      ];
    case "jacket":
      return [
        P("M53.6 47.6H66.4L67.4 87H52.6Z", CREAM),
        P("M63.4 47.6H66.4L67.4 87H63.4Z", shadow(CREAM)),
        P("M53.4 47Q60 57 66.6 47Z", skin),
        P("M54 46.6L48.6 49.4L49 59.4L52.4 61.4L50.6 64L54.6 71Z", lit(top, 0.34)),
        P("M66 46.6L71.4 49.4L71 59.4L67.6 61.4L69.4 64L65.4 71Z", mix(top, dark, 0.55)),
      ];
    case "overalls":
      return [
        scoop,
        S("M52.6 47.6Q60 57.6 67.4 47.6", line, 1.5),
        S("M48.4 49.6L51 64", bottom, 3.6),
        S("M71.6 49.6L69 64", shadow(bottom), 3.6),
        P("M48.6 62.6H71.4L73.4 76H79L78 87H42L41 76H46.6Z", bottom),
        P("M69 62.6H71.4L73.4 76H79L78 87H71Z", shadow(bottom)),
        R(53.6, 66.4, 12.8, 9.4, 2, mix(bottom, shadow(bottom), 0.6)),
        S("M53.8 69.4H66.2", seam(bottom), 1),
        C(51.2, 64.6, 1.6, GOLD),
        C(68.8, 64.6, 1.6, shadow(GOLD)),
      ];
  }
}

// ---------------------------------------------------------------------------
// Arms and legs

const lerp = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** Part of a curve, from its start to t (de Casteljau). */
function firstPart(s: Pt, q: Pt, e: Pt, t: number): { d: string; end: Pt; dir: Pt } {
  const q1 = lerp(s, q, t);
  const end = lerp(q1, lerp(q, e, t), t);
  const len = Math.hypot(end[0] - q1[0], end[1] - q1[1]) || 1;
  return { d: `M${r1(s[0])} ${r1(s[1])}Q${r1(q1[0])} ${r1(q1[1])} ${r1(end[0])} ${r1(end[1])}`, end, dir: [(end[0] - q1[0]) / len, (end[1] - q1[1]) / len] };
}

/** One arm. The one on the shaded side is a tone darker, and each drops a slim shadow on the body it crosses. */
function arm(l: Look, side: "left" | "right", elbow: Pt, hand: Pt): AvatarNode[] {
  const right = side === "right";
  const s: Pt = right ? [76.4, 54.6] : [43.6, 54.6];
  // Pulled out past the elbow, so the curve passes close to it.
  const mid = lerp(s, hand, 0.5);
  const q: Pt = [elbow[0] + (elbow[0] - mid[0]) * 0.65, elbow[1] + (elbow[1] - mid[1]) * 0.65];
  const top = right ? mix(l.top, shadow(l.top), 0.62) : l.top;
  const skin = right ? skinShadow(l.skin, 0.62) : l.skin;
  const short = l.style === "tee" || l.style === "dress" || l.style === "overalls";
  const width = short ? 10.4 : 9.4;
  const whole = firstPart(s, q, hand, 1);
  const sleeve = firstPart(s, q, hand, short ? 0.46 : 0.86);
  const fold = shadow(l.top, right ? 1.5 : 1);
  const under = G(right ? "translate(-1.3 0.4)" : "translate(1.3 0.4)", [...(short ? [S(whole.d, fold, 6.6)] : []), S(sleeve.d, fold, width)]);
  const marks = [0.5, 0.95].flatMap((t) => {
    const at = firstPart(s, q, hand, t * (short ? 0.46 : 0.86));
    return sleeveMark(l.pattern, at.end, at.dir, width, l.accent, right);
  });
  const cuff = P(polygon(across(sleeve.end, sleeve.dir, width + 0.4, 2.4)), seam(l.top));
  return [
    under,
    S(whole.d, skin, 6.6),
    C(hand[0], hand[1], 4.1, skin),
    S(sleeve.d, top, width),
    ...(l.pattern === "colourblock" ? [] : marks),
    ...(short ? [] : [cuff]),
  ];
}

/** A short bar across a line, for cuffs. */
function across([x, y]: Pt, dir: Pt, width: number, depth: number): Pt[] {
  const [nx, ny] = [(-dir[1] * width) / 2, (dir[0] * width) / 2];
  const [tx, ty] = [dir[0] * depth, dir[1] * depth];
  return [[x + nx + tx, y + ny + ty], [x - nx + tx, y - ny + ty], [x - nx + tx * 2.4, y - ny + ty * 2.4], [x + nx + tx * 2.4, y + ny + ty * 2.4]];
}

function legs(l: Look, shoes: string): AvatarNode[] {
  const { bottom } = l;
  const dark = shadow(bottom);
  const sole = luminance(shoes) > 0.86 ? shadow(CREAM) : CREAM;
  const shoe = (c: string) => [P("M-6.6 0V-5.4Q-6.6 -7.6 -4.4 -7.6H2.4Q3.4 -7.6 3.8 -6.6Q9 -6 9 -1.6V0Z", c), P("M-6.6 -1.7H9V-1Q9 0 8 0H-5.6Q-6.6 0 -6.6 -1Z", sole)];
  return [
    P("M43 82H60.6L59.4 111H47Z", bottom),
    P("M60 82H77L73 111H60.6Z", dark),
    P("M60.6 82H63L61.4 92Z", seam(bottom)),
    G("translate(52.4 116) scale(-1 1)", shoe(shoes)),
    G("translate(67.6 116)", shoe(shadow(shoes))),
  ];
}

// ---------------------------------------------------------------------------
// The head

const FACE = "M46.5 25Q46.5 15.5 56 15.5H64Q73.5 15.5 73.5 25V32C73.5 41 68 46 60 46C52 46 46.5 41 46.5 32Z";
/** The shaded edge of the face, a crescent that follows the cheek and jaw. */
const FACE_SHADE = "M69.4 17.2Q73.5 19.8 73.5 25V32C73.5 41 68 46 60 46C58.4 46 57 45.8 55.6 45.4C64.6 44 69.6 38.6 69.8 30Z";

const bigHair = (a: Avatar) => a.hat === "beanie" || a.hat === "cap" || a.hat === "sunhat";
const COVERS_EARS = new Set(["long", "straight", "wavy", "curly", "afro", "locs"]);

/** Locks of hair as one mass: circles along a line, joined by the shapes behind them. */
function bumps(pts: Pt[], r: number, h: string): AvatarNode[] {
  return pts.map(([x, y]) => C(x, y, r, x > 65 ? shadow(h) : h));
}
function arcPts(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n: number): Pt[] {
  return Array.from({ length: n }, (_, i) => {
    const t = ((a0 + ((a1 - a0) * i) / (n - 1)) * Math.PI) / 180;
    return [cx + Math.cos(t) * rx, cy + Math.sin(t) * ry] as Pt;
  });
}

/** Hair behind the shoulders. */
function hairBack(l: Look): AvatarNode[] {
  const h = l.hair;
  const dk = shadow(h);
  const line = seam(h);
  const flat = bigHair(l.a);
  switch (l.a.hairStyle) {
    case "long":
      return [P("M60 10.5C46 10.5 43.6 20 40 45.5Q39.8 47 41.4 47H78.6Q80.2 47 80 45.5C76.4 20 74 10.5 60 10.5Z", h), P("M66 11C74.4 13 77 23 80 45.5Q80.2 47 78.6 47H71Z", dk), S("M45.6 32L43.4 43.4M74.6 32L76.8 43.4", line, 1)];
    case "straight":
      return [P("M60 10C46 10 42 19 42 32V64Q42 66 44 66H76Q78 66 78 64V32C78 19 74 10 60 10Z", h), P("M67 11C75 13.6 78 21 78 32V64Q78 66 76 66H70Z", dk)];
    case "wavy":
      return [P("M60 10C45.6 10 42.6 20 43 30Q39.4 36 42 42Q38.4 49 42.4 56Q44 60 50 58H70Q76 60 77.6 56Q81.6 49 78 42Q80.6 36 77 30C77.4 20 74.4 10 60 10Z", h), P("M67 11C75 14 77.4 21 77 30Q80.6 36 78 42Q81.6 49 77.6 56Q76 60 70 58Z", dk)];
    case "ponytail":
      return [P("M70 15C84 11 90 21 87.6 33C86.4 40 82.6 46 78 50C79 41 79.6 31 70 24Z", dk), S("M75 17.4C83 18 84 27 82.4 36", line, 1.1)];
    case "afro":
      return flat
        ? [...bumps([[44.6, 26], [43.6, 32], [46, 37.4], [75.4, 26], [76.4, 32], [74, 37.4]], 4.6, h)]
        : [P("M60 1.4C74 1.4 83.4 9.6 83.4 22C83.4 34.4 76 41 60 41C44 41 36.6 34.4 36.6 22C36.6 9.6 46 1.4 60 1.4Z", h), P("M68 2.4C78 5.2 83.4 12.6 83.4 22C83.4 34.4 76 41 62 41C71 34 73 16 68 2.4Z", dk), S("M43 17Q44.6 10.6 50.4 7.6", line, 1.2)];
    case "curly":
      return [...bumps(arcPts(60, 28, 16.6, 16, 130, 410, 14), 5.4, h), P("M46 20H74V46H46Z", h), ...bumps([[43.4, 42], [46, 49], [76.6, 42], [74, 49]], 5, h)];
    case "locs":
      return [P("M60 11C47 11 44 20 44 30V52H76V30C76 20 73 11 60 11Z", dk)];
    default:
      return [];
  }
}

/** Hair that falls in front of the shoulders, beside the face. */
function hairOver(l: Look): AvatarNode[] {
  const h = l.hair;
  const dk = shadow(h);
  if (l.a.hat === "headscarf") {
    const c = l.accent;
    return [P("M60 9C45.6 9 41.6 19 42 31L39.4 52Q49 60.6 60 60.6Q71 60.6 80.6 52L78 31C78.4 19 74.4 9 60 9Z", c), P("M67 10C75.6 13 78.3 21 78 31L80.6 52Q74.4 57.6 67 59.8Q73.6 44 67 10Z", shadow(c)), S("M46 47.4Q53 55.4 63 55.6", seam(c), 1.1)];
  }
  switch (l.a.hairStyle) {
    case "straight":
      return [P("M47 22L42 30V62.6Q42 64.6 44 64.6H47.6Q49 64.6 49 63Z", h), P("M73 22L78 30V62.6Q78 64.6 76 64.6H72.4Q71 64.6 71 63Z", dk), S("M45.4 38V60M74.6 38V60", seam(h), 0.9)];
    case "wavy":
      return [P("M48 20Q41.6 25 43 31Q39.4 37 42.4 43Q38.8 50 43 57Q46.6 60.4 49.4 56Q46.4 50 49 44Q46.4 38 48.4 32Z", h), P("M72 20Q78.4 25 77 31Q80.6 37 77.6 43Q81.2 50 77 57Q73.4 60.4 70.6 56Q73.6 50 71 44Q73.6 38 71.6 32Z", dk)];
    case "curly":
      return bumps([[45, 27], [43.6, 34], [44.6, 41], [75, 27], [76.4, 34], [75.4, 41]], 4.6, h);
    case "locs":
      return ([[45, 57, h], [49.4, 62, h], [75, 57, dk], [70.6, 62, dk]] as [number, number, string][]).flatMap(([x, end, c]) => [
        S(`M${x} 20Q${x + (x < 60 ? -1.6 : 1.6)} 40 ${x} ${end}`, c, 4.6),
        S([26, 32, 38, 44, 50].map((y) => `M${r1(x - 1.4)} ${y}l2.8 1.4`).join(""), seam(c), 0.9),
        S(`M${r1(x - 1.6)} ${end - 1.6}h3.2`, l.accent, 1.8),
      ]);
    case "braids":
      return ([[45.4, h], [74.6, dk]] as [number, string][]).flatMap(([x, c]) => [
        ...[27, 32, 37, 42, 47, 52].map((y, i) => E(x + (i % 2 ? 0.5 : -0.5), y, 3.9, 3.4, c)),
        S([29.6, 34.6, 39.6, 44.6, 49.6].map((y) => `M${r1(x - 2.4)} ${y - 1}Q${x} ${y + 1.4} ${r1(x + 2.4)} ${y - 1}`).join(""), seam(c), 0.9),
        R(x - 2.7, 54.6, 5.4, 2.6, 1.2, l.accent),
        P(`M${r1(x - 2.2)} 57.4H${r1(x + 2.2)}L${x} 63Z`, c),
      ]);
    default:
      return [];
  }
}

/** Strands cut into a mass of hair. */
const strands = (d: string, h: string, w = 1.1) => S(d, seam(h), w);

function hairFront(l: Look): AvatarNode[] {
  const h = l.hair;
  const dk = shadow(h);
  const flat = bigHair(l.a);
  /** The darker third of a cap of hair, on the right. */
  const side = P("M67.4 12Q75.4 14.6 74.8 26L71.6 24.6Q71.4 17 67.4 12Z", dk);
  switch (l.a.hairStyle) {
    case "none":
      return [S("M50 24.6Q50.4 19.4 55 18.4", lit(l.skin, 0.5), 1.4)];
    case "buzz":
      return [P("M46.2 27V24.6C46.2 16 51 13.2 60 13.2C69 13.2 73.8 16 73.8 24.6V27L71.6 26.4C71.4 22.4 69.6 21 66.4 21H53.6C50.4 21 48.6 22.4 48.4 26.4Z", mix(h, l.skin, 0.22)), P("M68 14.4C72.4 16 73.8 19.4 73.8 24.6V27L71.6 26.4Q71.4 19 68 14.4Z", mix(dk, l.skin, 0.18))];
    case "long":
      return [P("M45.6 27.4C44.8 16 49.6 11.4 60 11.4C70.4 11.4 75.2 16 74.4 27.4Q60 24.6 45.6 27.4Z", h), P("M67.6 12.6C73.6 15 75 19.6 74.4 27.4L71 26.6Q71.4 18.6 67.6 12.6Z", dk), strands("M51.6 24.6L53 16.6M57.4 23.8L57.8 14.6M63.4 23.8L63 14.6", h)];
    case "straight":
      return [P("M46 32C44.4 16 49.6 11 60 11C70.4 11 75.6 16 74 32C73.6 25 67.4 21.4 60 17.4C52.6 21.4 46.4 25 46 32Z", h), P("M66.6 12C74 14.4 75 21 74 32C73.8 27.4 71.2 24.2 67.4 21.4Q69 16.6 66.6 12Z", dk), strands("M50.4 20.4Q53.4 15.4 58.6 14", h)];
    case "wavy":
      return [P("M46 33C43.6 17 49.6 10.8 60 10.8C70.4 10.8 76 17 74 31C72.4 26.4 69 23.4 63.6 24.2C60.4 20.4 56.6 27.4 51.4 24.4C48.6 26 46.8 29 46 33Z", h), P("M67 12C74.6 15 75.4 21.6 74 31C73.2 28.4 71.6 26.2 69.4 25Q70.4 17.6 67 12Z", dk), strands("M50.6 19.6Q55 21 58.4 16.6Q60.6 14 64 15", h)];
    case "ponytail":
      return [P("M46 31C44.4 16.4 50 11 60.4 11C71 11 75.4 16.4 74.2 29C71.6 24.6 66.4 22 60.6 21.4C54.4 21.4 48.6 25 46 31Z", h), P("M67.4 12.2C73.8 14.6 75 20 74.2 29C73 26.8 71.2 25 69 23.8Q70.2 17.6 67.4 12.2Z", dk), strands("M51 19.4Q58 14 69 17M56.6 17.8Q62 16.4 68.6 19.6", h), C(73.4, 16.6, 3, l.accent)];
    case "bun":
      return [
        ...(flat ? [] : [E(60, 6.6, 5.6, 6, h), P("M61.6 0.8C65 1.8 65.6 4.4 65.6 6.6C65.6 9.4 64 12 61.6 12.4Q64 6.6 61.6 0.8Z", dk), strands("M57.6 3.4V9.4M60.4 2.6V10", h, 0.9)]),
        P("M46.2 32.6C44.6 17 49.4 11.4 60 11.4C70.6 11.4 75.4 17 73.8 32.6Q72.8 24 68 23H52Q47.2 24 46.2 32.6Z", h),
        P("M67.6 12.8C74 15.2 75 21.4 73.8 32.6Q73 25.6 69.8 23.7Q70.8 17.8 67.6 12.8Z", dk),
        strands("M50.6 20Q52.6 15.6 57.6 14.2", h),
      ];
    case "curly":
      return flat ? [] : [P("M46 27Q46 14 60 14Q74 14 74 27Q67 20 60 20Q53 20 46 27Z", h), ...bumps([[48, 22.4], [51.4, 17], [57, 14.4], [63, 14.4], [68.6, 17], [72, 22.4]], 4.6, h), strands("M49.4 17.2a2.4 2.4 0 0 1 3.6 -1.2M56.6 13.4a2.4 2.4 0 0 1 3.4 0M46.6 23.4a2.2 2.2 0 0 1 2.4 -2", h, 1)];
    case "afro":
      return [P("M45.4 29C45 18 51 13 60 13C69 13 75 18 74.6 29C73 24 70 22.4 66 22.4H54C50 22.4 47 24 45.4 29Z", h), P("M69.4 12.6C73.8 16.6 74.9 22 74.6 29C73.8 26.4 72.6 24.8 71 23.8Q71.2 17.6 69.4 12.6Z", dk)];
    case "coils":
    case "puffs": {
      const cap = [P("M45.8 28.6C45 17.4 50.6 12.6 60 12.6C69.4 12.6 75 17.4 74.2 28.6C72.8 24 70 22.6 66 22.6H54C50 22.6 47.2 24 45.8 28.6Z", h), P("M68.4 14.6C73.4 17 74.7 21.6 74.2 28.6C73.4 26 72.2 24.6 70.8 23.8Q70.8 18.4 68.4 14.6Z", dk)];
      if (l.a.hairStyle === "coils") return [...cap, ...(flat ? [] : bumps(arcPts(60, 24, 13.6, 11.6, 196, 344, 9), 3.2, h)), strands("M52 19.4h0.1M56.4 16.6h0.1M61 18.8h0.1M65 16.2h0.1M68.6 19.6h0.1M58 21h0.1", h, 1.5)];
      const puff = (x: number, c: string) => [C(x, 11, 7, c), ...arcPts(x, 11, 6.4, 6.4, 0, 315, 8).map(([px, py]) => C(px, py, 2.9, c)), strands(x < 60 ? "M40.6 9.4Q42 5.8 45.4 5.4" : "M71 9Q72.4 5.8 75.6 5.4", c, 1)];
      return [...(flat ? [] : [...puff(44.4, h), ...puff(75.6, dk)]), ...cap, S("M60 12.8V22.4", mix(h, l.skin, 0.5), 0.9), ...(flat ? [] : [S("M48.4 16.2L51 13.8M69 13.8L71.6 16.2", l.accent, 2.4)])];
    }
    case "locs":
      return [P("M45.6 31C43.8 16.4 49.4 11 60 11C70.6 11 76.2 16.4 74.4 31C73 25 69 22.6 60 22.4C51 22.6 47 25 45.6 31Z", h), side, strands("M50.4 23.4Q51.4 16.6 56.4 13.4M56 21.8Q57.2 16.6 60.4 13.2M62.6 21.8Q64.4 17.6 66.4 15", h)];
    case "braids":
      return [P("M45.8 31C44 16.4 49.4 11.2 60 11.2C70.6 11.2 76 16.4 74.2 31C73 24.6 67.4 23 60 20C52.6 23 47 24.6 45.8 31Z", h), side, S("M60 11.6V20", mix(h, l.skin, 0.5), 1), strands("M49.6 21.4Q52 16 57 14.4", h)];
    default:
      // Short, with a side parting and a swept fringe.
      return [
        P("M45.8 31V25C44.4 15.4 50.4 10.6 60.6 10.6C71 10.6 75.6 16 74.4 25V31L72 29.4Q72 25 69.6 22.4C63 25.2 55.4 24.4 51.6 20.6Q48.6 23.4 48.4 29.4Z", h),
        P("M67.4 11.8C73.8 14 75.2 18.8 74.4 25V31L72 29.4Q72 25 69.6 22.4Q70.4 16.6 67.4 11.8Z", dk),
        strands("M52.8 16.4Q56.4 19.4 62.4 19.2", h),
      ];
  }
}

function facialHair(l: Look): AvatarNode[] {
  const h = l.hair;
  // The beard leaves the mouth bare, so the mood still shows on any beard colour; the moustache sits just above it.
  const tache = P("M54 38.4Q56.4 34.8 60 36.6Q63.6 34.8 66 38.4Q63 38.8 60 37.9Q57 38.8 54 38.4Z", h);
  if (l.a.facialHair === "beard")
    return [
      P("M46.5 28.6V33C46.5 43 52 48.4 60 48.4C68 48.4 73.5 43 73.5 33V28.6L71.4 29.4C71.2 35 69 37 66.4 37.4C67.2 41.4 64.6 44.2 60 44.2C55.4 44.2 52.8 41.4 53.6 37.4C51 37 48.8 35 48.6 29.4Z", h),
      P("M73.5 28.6V33C73.5 43 68 48.4 60 48.4C59 48.4 58 48.3 57.1 48.2C66 46.6 70.6 41 71 33.4L71.4 29.4Z", shadow(h)),
      tache,
    ];
  return l.a.facialHair === "moustache" ? [tache] : [];
}

function face(l: Look, mood: AvatarMood): AvatarNode[] {
  const { a, skin } = l;
  const bare = a.hairStyle === "none" || a.hat === "headscarf";
  const brow = bare ? skinShadow(skinShadow(skin), 1.8) : luminance(l.hair) > 0.6 ? shadow(l.hair, 1.8) : l.hair;
  // On deep skin the features take a darker ink still, and the whites of the eyes do the work.
  const lx = 54;
  const rx = 66;
  const y = 31.2;
  const out: AvatarNode[] = [];
  const cheek = mix(skin, "#FF4F5E", 0.34);
  out.push(E(50.4, 37, 2.8, 2.1, cheek), E(69.4, 37, 2.6, 2.1, mix(skinShadow(skin, 0.6), "#FF4F5E", 0.32)));
  const open = (x: number, s = 1) => out.push(E(x, y, 2.6 * s, 2.9 * s, CREAM), E(x + 0.3, y, 2.1 * s, 2.7 * s, INK), C(x + 1, y - 1.1, 0.8 * s, "#FFFFFF"));
  const shut = (x: number) => out.push(S(`M${r1(x - 2.8)} ${r1(y + 1)}Q${x} ${r1(y - 2.8)} ${r1(x + 2.8)} ${r1(y + 1)}`, INK, 1.6));
  const doze = (x: number) => out.push(S(`M${r1(x - 2.8)} ${r1(y + 0.2)}Q${x} ${r1(y + 2.8)} ${r1(x + 2.8)} ${r1(y + 0.2)}`, INK, 1.6));
  const brows = (dl: number, dr = dl, slant = 0) =>
    out.push(S(`M51 ${r1(26 - dl + slant)}Q53.6 ${r1(24.4 - dl)} 56.6 ${r1(25.2 - dl - slant)}`, brow, 1.7), S(`M63.4 ${r1(25.2 - dr - slant)}Q66.4 ${r1(24.4 - dr)} 69 ${r1(26 - dr + slant)}`, brow, 1.7));
  // A nose in one stroke of shadow.
  out.push(S("M60.4 32.6Q62.2 35.2 59.8 35.4", skinShadow(skin, 1.3), 1.3));
  const m = 39.4;
  switch (mood) {
    case "happy":
      open(lx); open(rx); brows(0);
      out.push(S(`M56 ${m}Q60 ${m + 3.6} 64 ${m}`, INK, 1.6));
      break;
    case "joy":
      shut(lx); shut(rx); brows(1.2);
      out.push(P(`M55 ${m - 1.2}H65Q65 ${m + 4.8} 60 ${m + 4.8}Q55 ${m + 4.8} 55 ${m - 1.2}Z`, INK), P(`M56.6 ${m - 1.2}H63.4V${m - 0.2}Q60 ${m + 0.6} 56.6 ${m - 0.2}Z`, "#FFFFFF"), E(60, m + 3.3, 2.6, 1.2, PINK_TONGUE));
      break;
    case "wink":
      shut(lx); open(rx); brows(-0.6, 0.8);
      out.push(S(`M56 ${m + 0.4}Q60.6 ${m + 3.6} 64.4 ${m - 1}`, INK, 1.6));
      break;
    case "wow":
      open(lx, 1.15); open(rx, 1.15); brows(2);
      out.push(E(60, m + 1.4, 2.4, 3, INK));
      break;
    case "sleepy":
      doze(lx); doze(rx); brows(-0.8, -0.8, 0.5);
      out.push(S(`M58 ${m + 0.8}H62`, INK, 1.5));
      break;
  }
  if (a.extras?.includes("freckles")) {
    const f = mix(skin, "#7A2E12", 0.42);
    for (const [x, fy] of [[49.4, 35.4], [51.6, 36.6], [49.8, 38], [54, 35.8], [70.6, 35.4], [68.4, 36.6], [70.2, 38], [66, 35.8]] as Pt[]) out.push(C(x, fy, 0.65, f));
  }
  return [...out, ...glasses(a, lx, rx, y)];
}
const PINK_TONGUE = "#F2718A";

function glasses(a: Avatar, lx: number, rx: number, y: number): AvatarNode[] {
  const kind = a.glasses === true ? "round" : a.glasses || "none";
  // Pale frames on deep skin, so they never sink into the face.
  const frame = luminance(a.colors.base) < 0.32 ? GOLD : INK;
  const arms = S(`M46.6 ${y - 0.6}H48.6M71.4 ${y - 0.6}H73.4`, frame, 1.4);
  if (kind === "round") {
    const ring = (x: number) => `M${r1(x - 5.2)} ${y}a5.2 5.2 0 1 0 10.4 0a5.2 5.2 0 1 0 -10.4 0`;
    return [S(`${ring(lx)}${ring(rx)}M59.2 ${y - 0.4}Q60 ${y - 1.2} 60.8 ${y - 0.4}`, frame, 1.5), arms];
  }
  if (kind === "square") return [S(`M48.8 26.8H59V34.6Q59 36 57.6 36H50.2Q48.8 36 48.8 34.6ZM61 26.8H71.2V34.6Q71.2 36 69.8 36H62.4Q61 36 61 34.6ZM59 30H61`, frame, 1.5), arms];
  if (kind === "sun") {
    const lens = (x: number) => P(`M${x} 27H${x + 11}V31.4Q${x + 11} 36.4 ${x + 5.5} 36.4Q${x} 36.4 ${x} 31.4Z`, INK);
    return [lens(48.2), lens(60.8), S("M57 27.6H63", INK, 1.6), S("M46.4 28H48.6M71.4 28H73.6", INK, 1.6), S("M50.8 32.6L54.2 29M63.4 32.6L66.8 29", "#8F86D8", 1.3)];
  }
  return [];
}

/** Hats and what goes on the ears, over everything. */
function headGear(l: Look): AvatarNode[] {
  const { a, accent: c } = l;
  const dk = shadow(c);
  const line = seam(c);
  const out: AvatarNode[] = [];
  if (a.extras?.includes("earrings")) out.push(C(45.6, 38.6, 1.9, GOLD), C(74.4, 38.6, 1.9, shadow(GOLD)));
  switch (a.hat) {
    case "headscarf":
      out.push(S("M46.8 34V26Q46.8 16 60 16Q73.2 16 73.2 26V34", c, 3.4), S("M49 21.6Q52 14.6 60 13.8", lit(c, 0.4), 1.2));
      break;
    case "beanie":
      out.push(P("M45.4 24C44.6 11.6 50 6.6 60 6.6C70 6.6 75.4 11.6 74.6 24Z", c), P("M67 8C73.6 10.6 75.2 15.6 74.6 24H69.4Q71 14 67 8Z", dk), R(43.8, 19.4, 32.4, 7, 3, dk), S("M49.4 20.8V25M54.7 20.8V25M60 20.8V25M65.3 20.8V25M70.6 20.8V25", line, 1), C(60, 5.4, 4, CREAM), P("M61.4 1.7A4 4 0 0 1 61.4 9.1Q63 5.4 61.4 1.7Z", shadow(CREAM)));
      break;
    case "cap":
      out.push(P("M45.8 24C45 12.4 50.4 8 60 8C69.6 8 75 12.4 74.2 24Z", c), P("M67 9.2C73.2 11.4 74.8 16 74.2 24H69Q70.6 15 67 9.2Z", dk), S("M60 8.4V22M52 10.6Q49.6 15.6 50 22", line, 0.9), P("M52 22.4Q66 18.6 79 21.4Q85.4 23 84.6 26.6Q69 22.6 52 25.4Q49.4 24 52 22.4Z", dk), C(60, 8, 1.7, lit(c, 0.4)));
      break;
    case "sunhat":
      out.push(E(60, 23.4, 25, 5, dk), E(60, 22.2, 25, 4.4, c), P("M46.4 22C46.4 10.6 50.4 7 60 7C69.6 7 73.6 10.6 73.6 22Q60 25 46.4 22Z", c), P("M67 8.4C72.2 10.6 73.6 14.6 73.6 22L69.4 22.8Q70.4 14 67 8.4Z", dk), P("M46.4 17.6Q60 20.6 73.6 17.6V22Q60 25 46.4 22Z", CREAM));
      break;
    case "headband":
      out.push(S("M46 25Q46.4 14.4 60 14.4Q73.6 14.4 74 25", c, 3.4), G("translate(69.6 16.6) rotate(34)", [P("M0 0C-2 -4.4 -7.6 -5 -7.8 -2.6V2.6C-7.6 5 -2 4.4 0 0Z", c), P("M0 0C2 -4.4 7.6 -5 7.8 -2.6V2.6C7.6 5 2 4.4 0 0Z", dk), C(0, 0, 2.2, line)]));
      break;
  }
  if (a.extras?.includes("headphones")) out.push(S("M44.4 30C43 12 48.6 8.6 60 8.6C71.4 8.6 77 12 75.6 30", "#2C2650", 3), R(40.8, 26, 7, 12, 3.2, c), R(72.2, 26, 7, 12, 3.2, dk), S("M43 29.4V34.4", lit(c, 0.5), 1.2));
  return out;
}

function head(l: Look, mood: AvatarMood): AvatarNode[] {
  const { a, skin } = l;
  const ears = !COVERS_EARS.has(a.hairStyle) && a.hat !== "headscarf";
  return [
    ...hairOver(l),
    ...(ears ? [C(45.4, 32.6, 3.8, skin), C(74.6, 32.6, 3.8, skinShadow(skin)), S("M44 31.4Q46 32.4 44.8 34.2", skinShadow(skin, 1.2), 1)] : []),
    P(FACE, skin),
    P(FACE_SHADE, skinShadow(skin)),
    ...facialHair(l),
    ...(a.hat === "headscarf" ? [] : hairFront(l)),
    ...face(l, mood),
    ...headGear(l),
  ];
}

// ---------------------------------------------------------------------------
// Held things. Each is drawn around its grip point, (0, 0), in the avatar's own units.
const TWO_HANDED: ReadonlySet<AvatarHeld> = new Set<AvatarHeld>(["book", "bowl", "plate", "basket", "towels", "cushion"]);

export function heldShapes(held: AvatarHeld, accent: string): AvatarNode[] {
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
      return [P("M-4 0Q-6 6 -6 9M4 0Q6 6 6 9", "none", shadow(accent), 1.4), P("M-9 9H9L8 24H-8Z", accent), P("M3 9H9L8 24H4Z", shadow(accent)), P("M-5 9Q-6 3 -2 2Q-1 6 -3 9Z", "#5E9A47"), P("M1 9Q2 2 5 3Q5 7 3 9Z", "#7FB561"), C(-1, 7.4, 2.6, "#E8865A")];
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
      return [R(-14, -14, 28, 22, 7, accent), R(-14, -14, 10, 22, 7, lit(accent)), C(0, -3, 1.6, shadow(accent)), P("M-10 -10l-4 -4M10 -10l4 -4M-10 4l-4 4M10 4l4 4", "none", accent, 2)];
  }
}

// ---------------------------------------------------------------------------

export function personShapes(a: Avatar, mood: AvatarMood, pose: AvatarPose, held?: AvatarHeld): AvatarNode[] {
  const { base: skin, hair, top, bottom } = a.colors;
  const kid = a.kind === "kid";
  // Someone without a picked accent gets a steady one from their colours, and shoes that never match it.
  const h = hash(top + skin);
  const accent = a.colors.accent ?? POP[h % POP.length]!;
  const shoePick = POP[(h >>> 4) % POP.length]!;
  const shoes = shoePick === accent ? POP[(h + 2) % POP.length]! : shoePick;
  const l: Look = { a, skin, hair, top, bottom, accent, style: a.top ?? "tee", pattern: a.pattern ?? "plain" };
  const [le, lh, re, rh] = ARMS[pose];
  const scarf = a.extras?.includes("scarf")
    ? [P("M62 54L70.4 52L72.6 72.4L64.6 73.4Z", shadow(accent)), S("M65.6 69.6L71.8 68.8", CREAM, 1.3), P("M47.6 47.4Q60 53.4 72.4 47.4L73 53.6Q60 62 47 53.6Z", accent), S("M52 52.6L54 57M59.6 54.4V59M67.4 52.6L65.8 57", seam(accent), 1.1)]
    : [];
  const body: AvatarNode[] = [
    ...legs(l, shoes),
    ...(l.style === "hoodie" ? [P("M45.6 51C44.6 42 50 38 60 38C70 38 75.4 42 74.4 51Z", shadow(shadow(top)))] : []),
    R(54.4, 40, 11.2, 13, 2, skin),
    ...torso(l),
    ...topDetails(l),
    // The head's shadow, a hard wedge across the neck.
    P("M54.4 42H65.6V48.4L54.4 51Z", skinShadow(skin, 1.3)),
    ...scarf,
    // Each hand comes right after its own arm, so the far hand never sits on top of the near arm.
    ...arm(l, "left", le, lh),
    ...arm(l, "right", re, rh),
  ];
  if (held) {
    // Two-handed things sit between the hands; anything else goes in the right hand. The hands go back on top to hold it.
    const two = TWO_HANDED.has(held);
    const at: Pt = two ? [r1((lh[0] + rh[0]) / 2), r1((lh[1] + rh[1]) / 2 + 2)] : rh;
    body.push(G(`translate(${at[0]} ${at[1]})`, heldShapes(held, accent)));
    if (two) body.push(C(lh[0], lh[1], 4.1, skin));
    body.push(C(rh[0], rh[1], 4.1, skinShadow(skin, 0.62)));
  }
  // A child has a smaller body and a head that's big for it. The neck point moves to where that body puts it, so the
  // head always sits on the neck. Rotations are written as translate, rotate, translate (never "rotate(a cx cy)"),
  // which every renderer, the PDF one included, reads the same.
  const tilt = TILT[mood];
  const neckY = kid ? r1(116 - (116 - 47) * KID) : 47;
  const headAt = `translate(60 ${neckY}) scale(${kid ? 0.86 : 0.92})${tilt ? ` rotate(${tilt})` : ""} translate(-60 -47)`;
  const back = a.hat === "headscarf" ? [] : hairBack(l);
  return [
    ...(back.length ? [G(headAt, back)] : []),
    G(kid ? `translate(60 116) scale(${KID}) translate(-60 -116)` : "translate(0 0)", body),
    G(headAt, head(l, mood)),
  ];
}
/** How big a child's body is next to a grown-up's. Scenes that hand a child something use the same number. */
const KID = 0.74;
