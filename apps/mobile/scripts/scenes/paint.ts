/**
 * Paints the room scenes as SVG: every room in every theme, light and dark, in each furnishing style; the extra
 * places; and the seasonal overlays. `render.ts` turns them into the app's WebP images.
 *
 *   pnpm scenes            (from the repository root)
 *
 * Each scene is 600 × 200 with the floor at y = 184, and has no one in it: the app draws the household over it
 * (see `roomSceneArt`). So the furniture keeps out of where people stand:
 *   - kitchen: the household and the stove fill x 120 to 480 below y 35, so things go at the sides and up high;
 *   - living room: the sofa stays where it is (the household sits on it), everything else goes round it;
 *   - pantry, utility room and the extra places: the household stands at x 112 to 324, the things at x 330 and on.
 * Every style of a room keeps that room's wall, stencil, glow and floor, so the page under the scene (see
 * `ROOM_WALLS` and `ROOM_STENCILS`) still matches whichever one is showing.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { recipeMotifs, shapesSvg, stencilShapes, type AvatarNode } from "@homefarer/shared";
import * as P from "./props";

const { r, c, pth, g, lit, mixc } = P;

export const W = 600;
export const H = 200;
const floorY = H - 16;
const sh = floorY - 8;
const cx = W / 2;
const BEVEL = 4;

export const THEMES = ["heather", "field", "inkClay", "workshop", "lantern"] as const;
export const ROOMS = ["kitchen", "pantry", "utility", "living"] as const;
export const STYLES = ["classic", "cosy", "busy", "tidy"] as const;
export const PLACES = ["hallway", "dining", "garden", "market", "study", "bedroom"] as const;
export const MOMENTS = ["lights", "bunting", "garland", "leaves", "blossom", "snow"] as const;
type Theme = (typeof THEMES)[number];
type Room = (typeof ROOMS)[number];
type Style = (typeof STYLES)[number];
type Place = (typeof PLACES)[number];
type Moment = (typeof MOMENTS)[number];

// ---------------------------------------------------------------------------
// Walls: the first scenes' colours, unchanged (they match ROOM_WALLS in the app)

type K = { top: string; bot: string; glow: string; floor: string; floor2: string; sten: string; dots: string };
const KZ: Record<string, [K, K]> = {
  kitchen: [{ top: "#F59A6A", bot: "#FFD29C", glow: "#FFF1C2", floor: "#D9744E", floor2: "#C25E3E", sten: "rgba(255,255,255,.22)", dots: "#FFFFFF" }, { top: "#24123A", bot: "#5A2146", glow: "#FF8A3D", floor: "#1A0C2A", floor2: "#130820", sten: "rgba(255,255,255,.05)", dots: "#FFD9A8" }],
  pantry: [{ top: "#4FC2A6", bot: "#B5EFD6", glow: "#F2FFF6", floor: "#2F9A82", floor2: "#23826C", sten: "rgba(255,255,255,.22)", dots: "#FFFFFF" }, { top: "#0B2233", bot: "#124A4C", glow: "#4FE0BC", floor: "#081822", floor2: "#05111A", sten: "rgba(255,255,255,.05)", dots: "#B8FFE9" }],
  living: [{ top: "#6E97F0", bot: "#C4D7FF", glow: "#F4F8FF", floor: "#4A6CC4", floor2: "#3B5AAE", sten: "rgba(255,255,255,.22)", dots: "#FFFFFF" }, { top: "#0F1640", bot: "#26387E", glow: "#7FA8FF", floor: "#0A0F2E", floor2: "#070B22", sten: "rgba(255,255,255,.05)", dots: "#CFE0FF" }],
  utility: [{ top: "#E9A93A", bot: "#FFE2A0", glow: "#FFF6D8", floor: "#C9861E", floor2: "#B07216", sten: "rgba(255,255,255,.22)", dots: "#FFFFFF" }, { top: "#21160A", bot: "#4E3412", glow: "#FFC24A", floor: "#170F06", floor2: "#100A04", sten: "rgba(255,255,255,.05)", dots: "#FFE2A8" }],
};
/** Warm cream walls, a dusky brown night and an amber lamp: what makes a theme's rooms feel like autumn indoors. */
type Warmth = { day: string; night: string; lamp?: string; deep?: boolean };
const HEARTH: Warmth = { day: "#FFF1DE", night: "#140C08", lamp: "#F2B25C" };
/** Field's: rosé-tinted cream by day, and a deeper, wine-dark night. */
const CELLAR: Warmth = { day: "#FBE6E2", night: "#0C0305", lamp: "#E8A050", deep: true };
/** A room's light and dark walls, floor and glow, from its colour. */
function fromRoom(light: string, dark: string, warmth: Warmth = { day: "#FFFFFF", night: "#000000" }): [K, K] {
  const { day, night } = warmth;
  // A deep night sinks the walls further into the dark.
  const [nightTop, nightBottom] = warmth.deep ? [0.9, 0.79] : [0.86, 0.7];
  const glow = warmth.lamp ? mixc(dark, warmth.lamp, 0.4) : dark;
  return [
    { top: mixc(light, day, 0.68), bot: mixc(light, day, 0.86), glow: mixc(light, day, 0.95), floor: mixc(light, day, 0.42), floor2: mixc(light, day, 0.3), sten: "rgba(255,255,255,.3)", dots: "#FFFFFF" },
    { top: mixc(dark, night, nightTop), bot: mixc(dark, night, nightBottom), glow, floor: mixc(dark, night, 0.9), floor2: mixc(dark, night, 0.92), sten: "rgba(255,255,255,.05)", dots: glow },
  ];
}
export const WALLS: Record<Theme, Record<string, [K, K]>> = {
  lantern: KZ,
  // Heather's walls are washed with warm cream rather than white, and its lamps burn amber: autumn evenings.
  heather: {
    kitchen: fromRoom("#9A4513", "#F2A066", HEARTH),
    pantry: fromRoom("#4F5E1F", "#BFCB7A", HEARTH),
    utility: fromRoom("#2E5B58", "#82C2BA", HEARTH),
    living: fromRoom("#5A4180", "#C2A8E8", HEARTH),
  },
  field: {
    kitchen: fromRoom("#9A3A24", "#E8907A", CELLAR),
    pantry: fromRoom("#4A5A24", "#B5C27A", CELLAR),
    utility: fromRoom("#4E4670", "#ADA6D6", CELLAR),
    living: fromRoom("#834F12", "#E2AE5C", CELLAR),
  },
  inkClay: {
    kitchen: fromRoom("#A3393B", "#F08591"),
    living: fromRoom("#6E4567", "#C99BC0"),
    utility: [{ top: "#E3CC9C", bot: "#F3E8CF", glow: "#FFF8E6", floor: "#BFA16A", floor2: "#9C8456", sten: "rgba(255,255,255,.3)", dots: "#FFFFFF" }, fromRoom("#7D5A1E", "#E6A85C")[1]],
    pantry: [{ top: "#B9CAD0", bot: "#E3EBEC", glow: "#F6FAFB", floor: "#8099A3", floor2: "#687D85", sten: "rgba(255,255,255,.3)", dots: "#FFFFFF" }, { top: "#141E24", bot: "#25404A", glow: "#7FB5C2", floor: "#0E1519", floor2: "#0B1114", sten: "rgba(255,255,255,.05)", dots: "#7FB5C2" }],
  },
  workshop: {
    kitchen: fromRoom("#9E2F4A", "#EE86A8"),
    pantry: fromRoom("#2F6A55", "#7DC4A4"),
    utility: fromRoom("#4D5F78", "#A9B9CC"),
    living: fromRoom("#6B4664", "#D2A6C6"),
  },
};

/** The extra places' walls: bright in Lantern, like its rooms, and soft in the other themes. */
function lanternK(light: [string, string], dark: [string, string], glow: string): [K, K] {
  return [
    { top: light[0], bot: light[1], glow: mixc(light[1], "#FFFFFF", 0.7), floor: mixc(light[0], "#000000", 0.14), floor2: mixc(light[0], "#000000", 0.24), sten: "rgba(255,255,255,.22)", dots: "#FFFFFF" },
    { top: dark[0], bot: dark[1], glow, floor: mixc(dark[0], "#000000", 0.3), floor2: mixc(dark[0], "#000000", 0.45), sten: "rgba(255,255,255,.05)", dots: mixc(glow, "#FFFFFF", 0.5) },
  ];
}
const PLACE_COLOURS: Record<Place | "dressing", { soft: [string, string]; lantern: [K, K] }> = {
  hallway: { soft: ["#5B6B3A", "#B5C98A"], lantern: lanternK(["#9CC25A", "#DDF2A8"], ["#14240E", "#2F4A1C"], "#C8F27A") },
  dining: { soft: ["#8A4F2A", "#E9A070"], lantern: lanternK(["#F0886A", "#FFD0B0"], ["#2A0F14", "#5E2430"], "#FF9A6A") },
  garden: { soft: ["#3F7A3A", "#8FD08A"], lantern: lanternK(["#5CC86A", "#C8F5C0"], ["#0A2412", "#164A26"], "#7AF2A0") },
  market: { soft: ["#8A6A1F", "#E8C25A"], lantern: lanternK(["#F2C23A", "#FFEBA8"], ["#261C06", "#574012"], "#FFD25A") },
  study: { soft: ["#3B4F7A", "#8FA8E0"], lantern: lanternK(["#5A8AF0", "#BFD4FF"], ["#0E1638", "#22357A"], "#8AB0FF") },
  bedroom: { soft: ["#4A3B6E", "#A99BE0"], lantern: lanternK(["#9A7AF0", "#DCCFFF"], ["#140C33", "#33206E"], "#B89BFF") },
  // Not a place a household can be shown in: it's only behind the avatar editor.
  dressing: { soft: ["#7A3F5C", "#E3A0BE"], lantern: lanternK(["#F07AAE", "#FFD0E4"], ["#2A0C20", "#5E214A"], "#FF9AC8") },
};
/** Each soft theme leans the extra places a little towards its own colour. */
const THEME_LEAN: Record<Exclude<Theme, "lantern">, string> = { heather: "#8A4A2E", field: "#6A1A2C", inkClay: "#6E4567", workshop: "#4D5F78" };
export function placeWall(theme: Theme, place: Place | "dressing", dark: boolean): K {
  const p = PLACE_COLOURS[place];
  if (theme === "lantern") return p.lantern[dark ? 1 : 0];
  const lean = THEME_LEAN[theme];
  return fromRoom(mixc(p.soft[0], lean, 0.18), mixc(p.soft[1], lean, 0.12), theme === "heather" ? HEARTH : theme === "field" ? CELLAR : undefined)[dark ? 1 : 0];
}

/** Wood, cloth and paint for each theme. */
function stuff(theme: Theme, dark: boolean): P.Stuff {
  const sofa: Record<Theme, [string, string]> = { lantern: ["#F06AA8", "#D24E8E"], heather: ["#9A2E5E", "#7C2249"], field: ["#6A1A2C", "#50121F"], inkClay: ["#4F6C9A", "#3D5680"], workshop: ["#8A6F5E", "#6F584A"] };
  const cabinet: Record<Theme, [string, string]> = { lantern: ["#FFF4E6", "#E8C9A8"], heather: ["#F4E9DA", "#D9C4AA"], field: ["#F6E8E2", "#D9BFB4"], inkClay: ["#EDE6EA", "#CDBFC8"], workshop: ["#E6E8EC", "#C4CAD3"] };
  const rug: Record<Theme, string> = { lantern: "#FFC93C", heather: "#C07A3A", field: "#C99A3A", inkClay: "#8FA8C8", workshop: "#B8A898" };
  return { wood: dark ? "#C77A4A" : "#B9683E", wood2: "#8E4A2A", sofa: sofa[theme], cabinet: cabinet[theme][0], cabinetSh: cabinet[theme][1], rug: rug[theme], dark };
}

// ---------------------------------------------------------------------------
// The wall, glow, dust and floor every scene starts from

const ING: Record<string, string[]> = {
  kitchen: ["spaghetti", "garlic", "canned tomatoes", "onion", "basil", "chili"],
  pantry: ["flour", "eggs", "bread", "cheese", "rice", "carrot", "milk"],
  garden: ["basil", "peas", "lemon", "carrot"],
  market: ["lemon", "carrot", "bread", "cheese"],
};
const SPARKLE = "M0 -5Q1 -1 5 0Q1 1 0 5Q-1 1 -5 0Q-1 -1 0 -5Z";
const inner = (nodes: AvatarNode[]) => shapesSvg(nodes, 10, 10).replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "");

function defs(t: K, gx: number, gy: number, rr: number) {
  const e = BEVEL;
  return `<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t.top}"></stop><stop offset="1" stop-color="${t.bot}"></stop></linearGradient>
<radialGradient id="gl" cx="${gx}" cy="${gy}" r="${rr}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${t.glow}" stop-opacity=".75"></stop><stop offset=".45" stop-color="${t.glow}" stop-opacity=".22"></stop><stop offset="1" stop-color="${t.glow}" stop-opacity="0"></stop></radialGradient>
<linearGradient id="fl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t.floor}"></stop><stop offset="1" stop-color="${t.floor2}"></stop></linearGradient>
<filter id="kz" x="-20%" y="-20%" width="140%" height="140%" color-interpolation-filters="sRGB">
<feOffset in="SourceAlpha" dx="${-e}" dy="${-e}" result="o1"></feOffset><feComposite in="SourceAlpha" in2="o1" operator="out" result="br"></feComposite>
<feFlood flood-color="#120826" flood-opacity=".32"></feFlood><feComposite in2="br" operator="in" result="sh"></feComposite>
<feOffset in="SourceAlpha" dx="${e * 0.8}" dy="${e * 0.8}" result="o2"></feOffset><feComposite in="SourceAlpha" in2="o2" operator="out" result="tl"></feComposite>
<feFlood flood-color="#FFFFFF" flood-opacity=".34"></feFlood><feComposite in2="tl" operator="in" result="hi"></feComposite>
<feMerge><feMergeNode in="SourceGraphic"></feMergeNode><feMergeNode in="sh"></feMergeNode><feMergeNode in="hi"></feMergeNode></feMerge></filter></defs>`;
}

/** The empty room: the same for every style of it, so the dust falls in the same places too. */
function base(kind: string, t: K, dark: boolean) {
  let rng = 7 + kind.length * 31 + W;
  const rand = () => (rng = (rng * 16807) % 2147483647) / 2147483647;
  let s = defs(t, cx, floorY - sh * 0.45, Math.max(sh * 1.1, W * 0.32)) + `<rect width="${W}" height="${H}" fill="url(#bg)"></rect>`;
  if (ING[kind]) s += inner(stencilShapes(recipeMotifs(ING[kind]!), W, floorY, { background: "none", stencil: t.sten, ink: "#fff", ground: "#000" }, kind));
  else for (let y = 12, row = 0; y < floorY - 8; y += 26, row++) for (let x = row % 2 ? 22 : 8; x < W; x += 44) s += (x + y) % 3 === 0 ? g(`translate(${x} ${y}) scale(.9)`, pth(SPARKLE, t.sten)) : c(x, y, 2.2, t.sten);
  s += `<rect width="${W}" height="${H}" fill="url(#gl)"></rect>`;
  for (let i = 0; i < W / 9; i++) s += c(rand() * W, rand() * floorY * 0.85, 0.6 + rand() * (dark ? 1.8 : 1.4), t.dots, `opacity="${(0.15 + rand() * 0.5).toFixed(2)}"`);
  s += `<rect y="${floorY}" width="${W}" height="${H - floorY}" fill="url(#fl)"></rect>` + r(0, floorY, W, 2, 0, "rgba(255,255,255,.12)");
  return s;
}

/** A soft shadow on the floor under something. */
const ground = (x: number, w: number) => `<ellipse cx="${x}" cy="${floorY + 2}" rx="${w / 2}" ry="${Math.max(3, (H - floorY) * 0.35)}" fill="#0A0420" opacity=".22"></ellipse>`;
const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

// ---------------------------------------------------------------------------
// The four rooms, in each style

// The first pantry's fridge, as it was.
function fridge(x: number, y: number, w: number, h: number, body: string, edge: string) {
  let s = r(x, y, w, h, 16, body);
  s += r(x, y + h * 0.36, w, 4, 0, edge);
  s += r(x + w - 18, y + h * 0.12, 6, h * 0.16, 3, edge) + r(x + w - 18, y + h * 0.44, 6, h * 0.22, 3, edge);
  const nx = x + w * 0.14, ny = y + h * 0.42, nw = w * 0.56, nh = h * 0.34;
  s += g(`rotate(-3 ${nx + nw / 2} ${ny})`, r(nx, ny, nw, nh, 3, "#FFF6C8") + Array.from({ length: 5 }, (_, i) => r(nx + 10, ny + 18 + (i * (nh - 26)) / 5, nw * (i % 2 ? 0.55 : 0.72), 3.5, 1.5, i < 1 ? "#C9B88A" : "#8A7A4A")).join("") + c(nx + nw / 2, ny + 4, 6, "#E2524A"));
  const dx = x + w * 0.16, dy = y + h * 0.06, dw = w * 0.5, dh = h * 0.22;
  s += g(`rotate(4 ${dx + dw / 2} ${dy})`, r(dx, dy, dw, dh, 3, "#FFFFFF") + c(dx + dw * 0.3, dy + dh * 0.45, dh * 0.18, "#F0B43C") + pth(`M${dx + 6} ${dy + dh - 6}L${dx + dw * 0.45} ${dy + dh * 0.5}L${dx + dw - 6} ${dy + dh - 6}Z`, "#6FA86B") + c(dx + dw / 2, dy + 3, 5, "#4F7CF0"));
  s += c(x + w * 0.78, y + h * 0.82, 7, "#9B7BC8") + r(x + w * 0.2, y + h * 0.84, 16, 12, 3, "#6FA86B");
  return s;
}

function kitchen(style: Style, s: P.Stuff, id: string) {
  const bw = Math.min(W * 0.9, sh * 1.25);
  let out = ground(cx, bw * 0.95);
  // The stove's warm glow after dark, where the household cooks.
  if (s.dark) out += `<circle cx="${cx + bw * 0.22}" cy="${floorY - sh * 0.55}" r="${sh * 0.35}" fill="url(#gl)"></circle>`;
  if (style === "cosy") {
    out += P.windowArt(22, 42, 76, 74, s.dark, `${id}w`, "#FFFFFF", s.wood) + P.plant(42, 128, 24, "round") + P.plant(78, 128, 28, "leafy");
    out += P.pendant(205, 8, 34, P.A.orange, s.dark, `${id}p1`) + P.pendant(395, 8, 34, P.A.orange, s.dark, `${id}p2`);
    out += P.hangingHerbs(150, 0, 34) + P.hangingHerbs(452, 0, 30);
    out += P.mugShelf(500, 70, 84, s.wood) + ground(540, 60) + P.plant(540, floorY, 62, "leafy");
  } else if (style === "busy") {
    out += P.kitchenShelf(16, 34, W - 32, s.wood, s.wood2);
    out += P.utensilRail(18, 58, 86);
    out += ground(540, 90) + P.crate(498, floorY, 80, 30, s.wood, "potatoes") + P.crate(504, floorY - 32, 70, 26, mixc(s.wood, "#FFFFFF", 0.15), "tomatoes");
    out += P.picture(514, 46, 40, 48, "kid", "#FFFFFF", 5) + P.clock(40, 148, 14);
  } else if (style === "tidy") {
    out += P.tiles(115, 56, 370, 96, s.dark ? "rgba(255,255,255,.035)" : "rgba(255,255,255,.16)");
    out += ground(66, 90) + P.tallCabinet(26, floorY, 80, 150, s.cabinet, s.cabinetSh, 2);
    out += P.clock(300, 22, 14);
    out += P.canisterShelf(496, 92, 88, s.cabinetSh, 3) + P.canisterShelf(496, 132, 88, s.cabinetSh, 3, P.A.ink);
    out += ground(546, 40) + P.plant(546, floorY, 40, "tall", s.cabinet);
  }
  return out;
}

function living(style: Style, theme: Theme, s: P.Stuff, id: string) {
  const sw2 = Math.min(W * 0.8, sh * 1.9);
  const shh = sh * 0.5;
  const sx = cx - sw2 / 2;
  const sy = floorY - shh;
  let out = "";
  if (style === "classic") return ground(cx, sw2 * 1.05) + P.sofa(sx, sy, sw2, shh, s.sofa[0], s.sofa[1], "classic");
  if (style === "cosy") {
    out += P.rug(cx, floorY, sw2 * 1.2, mixc(s.rug, "#000000", s.dark ? 0.35 : 0.05), mixc(s.rug, "#FFFFFF", 0.4));
    out += P.picture(196, 22, 52, 40, "hills", s.wood) + P.picture(266, 14, 68, 50, "sun", s.wood) + P.picture(352, 22, 52, 40, "blocks", s.wood);
    out += ground(cx, sw2 * 1.05) + P.sofa(sx, sy, sw2, shh, s.sofa[0], s.sofa[1], "round") + P.cushions(sx, sy, sw2, shh, P.A.yellow, P.A.teal, mixc(s.sofa[0], "#FFFFFF", 0.35));
    out += ground(80, 50) + P.floorLamp(80, floorY, 128, P.A.paper, s.dark, `${id}l`);
    out += ground(530, 60) + P.plant(530, floorY, 84, "leafy") + P.hangingPlant(560, 30, 24);
  } else if (style === "busy") {
    out += ground(68, 110) + P.bookcase(16, floorY, 104, 168, s.wood, s.wood2);
    out += P.picture(170, 18, 40, 44, "kid", "#FFFFFF", -6) + P.clock(300, 34, 16) + P.picture(400, 20, 44, 40, "kid", "#FFFFFF", 4);
    out += ground(cx, sw2 * 1.05) + P.sofa(sx, sy, sw2, shh, s.sofa[0], s.sofa[1], "classic") + P.cushions(sx, sy, sw2, shh, P.A.red, P.A.blue, P.A.green);
    out += ground(510, 50) + P.sideTable(486, floorY, 48, 48, s.wood) + ground(560, 50) + P.toyBasket(540, floorY, 44);
  } else {
    out += P.mirror(300, 52, 36, s.dark ? "#C9A27A" : "#B98A5A");
    out += ground(cx, sw2 * 1.05) + P.sofa(sx, sy, sw2, shh, mixc(s.sofa[0], "#7A7F88", 0.45), mixc(s.sofa[1], "#5A5F68", 0.45), "square");
    out += P.cushions(sx, sy, sw2, shh, mixc(s.sofa[0], "#FFFFFF", 0.3), mixc(s.sofa[0], "#FFFFFF", 0.3));
    out += ground(70, 50) + P.plant(70, floorY, 74, "tall", s.cabinet);
    out += P.arcLamp(560, floorY, 150, 56, s.dark, `${id}a`);
  }
  return out;
}

function pantry(style: Style, s: P.Stuff, dark: boolean) {
  let out = ground(210, 230);
  if (style === "classic") {
    const fh = sh * 0.88, fw = fh * 0.46, fx = 330, sx = fx + fw + 14, sw = 80;
    out += ground(fx + fw / 2, fw * 1.4) + ground(sx + sw / 2, sw * 1.2);
    out += lit(fridge(fx, floorY - fh, fw, fh, dark ? "#D6E6F5" : "#F4F8FF", "#AFC3D8"));
    out += P.jarShelf(sx, floorY - fh * 0.55, sw, s.wood, s.wood2) + P.jarShelf(sx, floorY - fh * 0.12, sw, s.wood, s.wood2);
  } else if (style === "cosy") {
    out += ground(392, 120) + P.larder(352, floorY, 84, 150, s.wood, s.wood2);
    out += P.hangingHerbs(470, 20, 50) + P.hangingHerbs(490, 20, 40);
    out += P.jarShelf(500, 92, 84, s.wood, s.wood2, [P.A.red, P.A.purple, P.A.orange]);
    out += ground(530, 90) + P.basket(486, floorY, 40, 24, "#C8955A", ["#C9A06A", "#C9A06A"]) + P.sack(532, floorY, 46, 50);
  } else if (style === "busy") {
    out += P.pinboard(340, 30, 84, 56, s.wood);
    out += ground(460, 260);
    out += P.crate(336, floorY, 74, 30, s.wood, "apples") + P.crate(342, floorY - 32, 64, 26, mixc(s.wood, "#FFFFFF", 0.15), "leeks");
    out += P.crate(416, floorY, 74, 30, s.wood, "carrots") + P.sack(496, floorY, 44, 56) + P.sack(536, floorY, 40, 46, "#F3ECDD");
    out += P.jarShelf(440, 96, 150, s.wood, s.wood2, [P.A.orange, P.A.yellow, P.A.green, P.A.red, P.A.purple, P.A.yellow]);
  } else {
    out += ground(380, 100) + P.tallCabinet(338, floorY, 86, 160, s.cabinet, s.cabinetSh, 2);
    out += P.canisterShelf(440, 66, 136, s.cabinetSh, 5) + P.canisterShelf(440, 110, 136, s.cabinetSh, 5, P.A.ink);
    out += ground(500, 130) + P.basket(446, floorY, 56, 26, "#C8955A", [P.A.red, P.A.gold]) + P.plant(550, floorY, 50, "round", s.cabinet);
  }
  return out;
}

function utility(style: Style, s: P.Stuff, dark: boolean) {
  let out = ground(210, 230);
  if (style === "classic") {
    const wh = sh * 0.6, ww = wh * 0.9, wx = 330;
    out += ground(420, 200) + P.washer(wx, floorY, wh, dark);
    const bx = wx + ww + 8, bw2 = sh * 0.34, bh = sh * 0.24;
    out += lit(pth(`M${bx} ${floorY - bh}H${bx + bw2}L${bx + bw2 * 0.9} ${floorY}H${bx + bw2 * 0.1}Z`, "#E8865A")) + r(bx + bw2 * 0.15, floorY - bh - 8, bw2 * 0.3, 10, 4, "#6FA86B") + r(bx + bw2 * 0.5, floorY - bh - 10, bw2 * 0.32, 12, 4, "#4F7CF0");
    out += lit(r(bx + bw2 + 16, floorY - sh * 0.95, 6, sh * 0.8, 3, "#8E4A2A")) + lit(pth(`M${bx + bw2 + 6} ${floorY}L${bx + bw2 + 12} ${floorY - sh * 0.17}H${bx + bw2 + 32}L${bx + bw2 + 38} ${floorY}Z`, "#FFC93C"));
  } else if (style === "cosy") {
    out += P.windowArt(456, 30, 90, 58, dark, "uw", "#FFFFFF", s.wood) + P.plant(476, 102, 22, "round") + P.plant(526, 102, 24, "leafy");
    out += ground(400, 130) + P.dryingRack(340, floorY, 116, 110);
    out += ground(520, 120) + P.basket(470, floorY, 56, 34, "#C8955A", [P.A.paper, P.A.blue]) + P.boots(536, floorY);
  } else if (style === "busy") {
    out += P.pegboard(340, 28, 130, 62, s.dark ? "#3A3A44" : "#E3D9C6");
    out += ground(400, 130) + P.workbench(338, floorY, 130, 54, s.wood, s.wood2);
    out += ground(540, 120) + P.mopBucket(474, floorY, 62) + P.recyclingBins(508, floorY, 26, 44);
  } else {
    out += ground(380, 90) + P.stackedLaundry(344, floorY, 70, dark);
    out += P.toteHooks(436, 40, 120, s.cabinetSh);
    out += ground(500, 120) + P.tallCabinet(440, floorY, 92, 76, s.cabinet, s.cabinetSh, 3) + P.ironingBoard(560, floorY, 120);
  }
  return out;
}

// ---------------------------------------------------------------------------
// The extra places: the household on the left (x 112 to 324), the place's things from x 330

function place(kind: Place, theme: Theme, s: P.Stuff, dark: boolean, id: string) {
  let out = ground(210, 230);
  if (kind === "hallway") {
    out += ground(390, 120) + P.frontDoor(350, 34, 74, floorY - 34, theme === "lantern" ? "#3D6FE0" : "#4F6C9A", dark ? "#33427E" : "#F3ECDD", floorY);
    out += P.coatHooks(446, 56, 120, s.wood) + P.pinboard(452, 16, 70, 34, s.wood);
    out += ground(500, 110) + P.boots(450, floorY, P.A.red) + P.boots(494, floorY, P.A.yellow) + lit(r(548, floorY - 70, 8, 70, 4, P.A.blue)) + lit(pth(`M540 ${floorY - 74}Q552 ${floorY - 92} 564 ${floorY - 74}Z`, P.A.blue));
  } else if (kind === "dining") {
    out += P.pendant(460, 10, 40, P.A.yellow, dark, `${id}p`);
    out += P.picture(354, 30, 50, 40, "hills", s.wood) + P.picture(522, 30, 50, 40, "sun", s.wood);
    out += ground(460, 240) + P.diningTable(350, floorY, 220, 60, s.wood, s.wood2, s.sofa[0]);
  } else if (kind === "garden") {
    out += ground(440, 210) + P.gardenBed(350, floorY, 170, 32, s.wood) + P.tree(560, floorY, 120) + P.wateringCan(520, floorY, P.A.teal);
  } else if (kind === "market") {
    out += ground(450, 240) + P.marketStall(346, floorY, 200, 150, P.A.red, s.wood) + P.sack(552, floorY, 40, 44);
  } else if (kind === "study") {
    out += P.bookShelf(350, 44, 120, s.wood) + P.pinboard(486, 18, 96, 60, s.wood);
    out += ground(460, 240) + P.desk(350, floorY, 220, 66, s.wood, s.wood2, dark, `${id}d`) + P.chair(420, floorY, P.A.blue);
  } else {
    out += P.windowArt(370, 24, 84, 62, true, `${id}w`, "#FFFFFF", s.wood);
    out += ground(470, 250) + P.bed(350, floorY, 196, s.wood, s.sofa[0]) + P.nightstand(552, floorY, s.wood, dark, `${id}n`);
  }
  return out;
}

// ---------------------------------------------------------------------------
// The dressing room, behind the avatar editor. One person or pet stands in the middle (x 250 to 350), with the
// wardrobe and the mirror either side of them, inside the middle 360 a phone shows (x 120 to 480); the shoe bench
// and the plant only show on wider screens.

function dressing(theme: Theme, s: P.Stuff, dark: boolean, id: string) {
  let out = P.picture(40, 40, 46, 38, "sun", s.wood, -3) + P.picture(526, 34, 40, 50, "hills", s.wood, 2);
  out += ground(68, 70) + P.shoeBench(36, floorY, 64, s.wood);
  out += ground(186, 110) + P.wardrobe(140, floorY, 92, 150, s.wood, s.wood2, dark);
  out += ground(392, 60) + P.dressingMirror(364, floorY, 56, 150, theme === "lantern" ? P.A.gold : "#C9A25A", dark, `${id}m`);
  out += ground(452, 30) + P.hatStand(452, floorY, 120, s.wood);
  out += ground(520, 40) + P.plant(520, floorY, 60, "tall");
  out += P.rug(cx, floorY, 150, s.sofa[0], mixc(s.sofa[0], "#FFFFFF", 0.4));
  return out;
}

// ---------------------------------------------------------------------------
// Seasonal overlays, drawn over any scene: light and dark, see-through everywhere else

function moment(kind: Moment, dark: boolean) {
  let out = "";
  const swag = (y0: number, sag: number, n = 4) => {
    const pts: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      const x0 = (i * W) / n;
      const x1 = ((i + 1) * W) / n;
      for (let k = 0; k <= 10; k++) {
        const t = k / 10;
        pts.push([x0 + (x1 - x0) * t, y0 + sag * 4 * t * (1 - t)]);
      }
    }
    return pts;
  };
  const path = (pts: [number, number][]) => "M" + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L");
  if (kind === "lights") {
    const pts = swag(4, 22, 5);
    out += P.ln(path(pts), dark ? "#556070" : "#3B414C", 1.4);
    const cols = [P.A.red, P.A.gold, P.A.teal, P.A.blue, P.A.orange];
    pts.forEach(([x, y], i) => {
      if (i % 3) return;
      const col = cols[(i / 3) % cols.length]!;
      if (dark) out += P.glowAt(x, y + 9, 16, col, `m${i}`);
      out += r(x - 2, y, 4, 4, 1, "#3B414C") + `<ellipse cx="${x.toFixed(1)}" cy="${(y + 9).toFixed(1)}" rx="3.6" ry="5.4" fill="${col}"></ellipse>`;
    });
  } else if (kind === "bunting") {
    const pts = swag(4, 18, 3);
    out += P.ln(path(pts), "#8A7A6A", 1.4);
    const cols = [P.A.red, P.A.yellow, P.A.blue, P.A.green, P.A.purple, P.A.orange];
    pts.forEach(([x, y], i) => {
      if (i % 2 || i % 11 === 10) return;
      out += lit(pth(`M${(x - 7).toFixed(1)} ${y.toFixed(1)}H${(x + 7).toFixed(1)}L${x.toFixed(1)} ${(y + 17).toFixed(1)}Z`, cols[(i / 2) % cols.length]!));
    });
  } else if (kind === "garland") {
    // A full fir garland in four swags, tied up with a bow at each of the three points between them. The points sit at
    // x 150, 300 and 450, so a phone's narrower crop (the middle 400) still shows them evenly. Each swag is a rope of
    // needles laid along its curve, with holly, berries and a bauble tucked in at its lowest point, kept short so it clears the tallest furniture.
    const SWAGS = 4;
    const top = 10;
    const sag = 15;
    const at = (i: number, t: number): [number, number] => [((i + t) * W) / SWAGS, top + sag * 4 * t * (1 - t)];
    const greens = ["#1F5A35", "#2F6B3F", "#3E8550", P.A.leafDark];
    let rng = 4242;
    const rand = () => (rng = (rng * 16807) % 2147483647) / 2147483647;
    let rope = "";
    let needles = "";
    let trims = "";
    for (let i = 0; i < SWAGS; i++) {
      rope += P.ln(path(Array.from({ length: 21 }, (_, k) => at(i, k / 20))), "#24502F", 7);
      for (let k = 0; k <= 36; k++) {
        const t = k / 36;
        const [x, y] = at(i, t);
        // Along the curve: its slope, so the needles lie with it and sweep away from the bows.
        const slope = (Math.atan2(sag * 4 * (1 - 2 * t), W / SWAGS) * 180) / Math.PI;
        const sweep = t < 0.5 ? 180 : 0;
        for (const side of [-1, 1]) {
          const angle = slope + sweep + side * (38 + rand() * 18);
          const len = 5 + rand() * 2.5;
          needles += g(`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${angle.toFixed(0)})`, P.el(len, 0, len, 1.9, greens[Math.floor(rand() * greens.length)]!));
        }
      }
      // Holly, berries and a bauble at the bottom of the swag.
      const [mx, my] = at(i, 0.5);
      const bauble = [P.A.red, P.A.gold, P.A.blue, P.A.gold][i]!;
      trims += lit(c(mx, my + 7, 4.2, bauble)) + c(mx - 1.5, my + 5.5, 1.2, "#FFFFFF", 'opacity=".7"');
      for (const [dx, rot] of [[-6, -25], [6, 25]] as const)
        trims += lit(g(`translate(${(mx + dx).toFixed(1)} ${(my + 1).toFixed(1)}) rotate(${rot})`, pth("M-6 0Q-4 -3 -2 -1Q0 -4 2 -1Q4 -3 6 0Q4 3 2 1Q0 4 -2 1Q-4 3 -6 0Z", "#2C7A43")));
      trims += lit(c(mx - 2.2, my + 1.5, 2.2, "#D8343F") + c(mx + 2.2, my + 1.5, 2.2, "#D8343F") + c(mx, my - 1.2, 2.2, "#E0444E"));
      // A few berries along the rest of the rope.
      for (const t of [0.22, 0.78]) {
        const [bx, by] = at(i, t);
        trims += c(bx, by + 2.5, 1.8, "#D8343F");
      }
    }
    out += rope + lit(needles) + trims;
    // The bows: two loops, a knot and two tails, where the swags meet.
    for (let i = 1; i < SWAGS; i++) {
      const x = (i * W) / SWAGS;
      const y = top;
      const red = P.A.red;
      const bow =
        pth(`M${x - 1.5} ${y + 1}L${x - 7} ${y + 15}L${x - 3.5} ${y + 13.5}L${x - 2} ${y + 17}L${x + 1.5} ${y + 1}Z`, "#B8323A") +
        pth(`M${x + 1.5} ${y + 1}L${x + 7} ${y + 15}L${x + 3.5} ${y + 13.5}L${x + 2} ${y + 17}L${x - 1.5} ${y + 1}Z`, "#B8323A") +
        pth(`M${x} ${y}C${x - 6} ${y - 9} ${x - 15} ${y - 6} ${x - 13} ${y + 1}C${x - 11} ${y + 6} ${x - 4} ${y + 3} ${x} ${y}Z`, red) +
        pth(`M${x} ${y}C${x + 6} ${y - 9} ${x + 15} ${y - 6} ${x + 13} ${y + 1}C${x + 11} ${y + 6} ${x + 4} ${y + 3} ${x} ${y}Z`, red) +
        P.el(x, y, 3.4, 3, "#C93A44");
      out += lit(bow);
    }
  } else if (kind === "leaves" || kind === "blossom" || kind === "snow") {
    let rng = kind.length * 977;
    const rand = () => (rng = (rng * 16807) % 2147483647) / 2147483647;
    const count = kind === "snow" ? 70 : 26;
    for (let i = 0; i < count; i++) {
      const x = rand() * W;
      const y = rand() * (kind === "snow" ? floorY - 4 : 120);
      const rot = rand() * 360;
      if (kind === "snow") out += c(x, y, 0.9 + rand() * 2, "#FFFFFF", `opacity="${(0.5 + rand() * 0.45).toFixed(2)}"`);
      else if (kind === "leaves") out += lit(g(`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${rot.toFixed(0)})`, pth("M0 -7Q6 -2 0 7Q-6 -2 0 -7Z", [P.A.orange, P.A.red, P.A.yellow, "#B5652A"][i % 4]!) + P.ln("M0 -6V7", "rgba(0,0,0,.2)", 0.8)));
      else out += g(`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${rot.toFixed(0)})`, [0, 72, 144, 216, 288].map((a) => g(`rotate(${a})`, P.el(0, -3.4, 2.4, 3.4, i % 3 ? "#FFC6D9" : "#FFFFFF"))).join("") + c(0, 0, 1.4, P.A.gold));
    }
    if (kind === "blossom") {
      // Branches reaching in from the top corners.
      for (const [x0, dir] of [[0, 1], [W, -1]] as const) {
        out += P.ln(`M${x0} 6Q${x0 + dir * 60} 10 ${x0 + dir * 110} 34M${x0 + dir * 50} 10Q${x0 + dir * 70} 24 ${x0 + dir * 72} 44`, "#6B4A3A", 3);
        for (let k = 0; k < 7; k++) out += g(`translate(${x0 + dir * (20 + k * 14)} ${8 + k * 4 + (k % 2) * 6})`, [0, 72, 144, 216, 288].map((a) => g(`rotate(${a})`, P.el(0, -4, 3, 4, k % 2 ? "#FFC6D9" : "#FFFFFF"))).join("") + c(0, 0, 1.6, P.A.gold));
      }
    }
    if (kind === "snow") out += r(0, floorY - 3, W, 5, 2.5, "#FFFFFF", `opacity="${dark ? 0.35 : 0.7}"`);
  }
  return out;
}

// ---------------------------------------------------------------------------

export function paintAll(outDir: string) {
  const files: string[] = [];
  const write = (name: string, body: string) => {
    const file = join(outDir, `${name}.svg`);
    mkdirSync(join(file, ".."), { recursive: true });
    writeFileSync(file, svg(body));
    files.push(name);
  };
  for (const theme of THEMES)
    for (const dark of [false, true]) {
      const mode = dark ? "dark" : "light";
      const s = stuff(theme, dark);
      for (const room of ROOMS) {
        const t = WALLS[theme][room]![dark ? 1 : 0];
        for (const style of STYLES) {
          const id = `${theme}${room}${style}${mode}`;
          const furniture =
            room === "kitchen" ? kitchen(style, s, id) : room === "living" ? living(style, theme, s, id) : room === "pantry" ? pantry(style, s, dark) : utility(style, s, dark);
          const name = style === "classic" ? `rooms/${theme}-${room}-${mode}` : `rooms/${style}/${theme}-${room}-${mode}`;
          write(name, base(room, t, dark) + furniture);
        }
      }
      for (const p of PLACES) write(`places/${theme}-${p}-${mode}`, base(p, placeWall(theme, p, dark), dark) + place(p, theme, s, dark, `${theme}${p}${mode}`));
      write(`dressing/${theme}-${mode}`, base("dressing", placeWall(theme, "dressing", dark), dark) + dressing(theme, s, dark, `${theme}dressing${mode}`));
    }
  for (const m of MOMENTS) for (const dark of [false, true]) write(`moments/${m}-${dark ? "dark" : "light"}`, defs(WALLS.lantern.living![dark ? 1 : 0], cx, 100, 200) + moment(m, dark));
  return files;
}
