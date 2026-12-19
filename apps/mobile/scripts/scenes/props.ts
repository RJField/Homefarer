/**
 * The furniture and things the room scenes are furnished with, as SVG strings on the scenes' 600 × 200 grid.
 * Everything solid is drawn through the `lit` bevel (a dark lower-right edge and a light upper-left one), the same
 * as the avatars and the first scenes, so new things sit in the same rooms.
 */

export const r = (x: number, y: number, w: number, h: number, rx: number, f: string, extra = "") =>
  `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${n(rx)}" fill="${f}" ${extra}></rect>`;
export const c = (x: number, y: number, rr: number, f: string, extra = "") => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(rr)}" fill="${f}" ${extra}></circle>`;
export const el = (x: number, y: number, rx: number, ry: number, f: string, extra = "") =>
  `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(rx)}" ry="${n(ry)}" fill="${f}" ${extra}></ellipse>`;
export const pth = (d: string, f: string, extra = "") => `<path d="${d}" fill="${f}" ${extra}></path>`;
export const ln = (d: string, stroke: string, w: number, extra = "") => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" ${extra}></path>`;
export const g = (t: string, s: string) => `<g transform="${t}">${s}</g>`;
export const lit = (svg: string) => `<g filter="url(#kz)">${svg}</g>`;
const n = (v: number) => Math.round(v * 100) / 100;

/** The bright colours the household's things come in, the same few as the first scenes. */
export const A = {
  orange: "#E8865A",
  yellow: "#F0B43C",
  green: "#6FA86B",
  red: "#D8553F",
  blue: "#4F7CF0",
  purple: "#9B7BC8",
  gold: "#FFC93C",
  teal: "#2FC59E",
  leaf: "#5E9E5A",
  leafDark: "#3F7D46",
  pot: "#C8643C",
  paper: "#FFF8EC",
  steel: "#5A6B86",
  ink: "#3B414C",
};

/** Things made of wood, cloth and paint, which change a little with the theme. */
export interface Stuff {
  wood: string;
  wood2: string;
  sofa: [string, string];
  cabinet: string;
  cabinetSh: string;
  rug: string;
  dark: boolean;
}

export const hx = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const mixc = (a: string, b: string, t: number) =>
  "#" + hx(a).map((v, i) => Math.round(v + (hx(b)[i]! - v) * t).toString(16).padStart(2, "0")).join("");

/** A soft round glow, for lamps that are on after dark. */
export const glowAt = (x: number, y: number, rr: number, color: string, id: string) =>
  `<defs><radialGradient id="${id}" cx="${n(x)}" cy="${n(y)}" r="${n(rr)}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${color}" stop-opacity=".55"></stop><stop offset=".5" stop-color="${color}" stop-opacity=".16"></stop><stop offset="1" stop-color="${color}" stop-opacity="0"></stop></radialGradient></defs>` +
  c(x, y, rr, `url(#${id})`);

// ---------------------------------------------------------------------------
// Plants

/** A potted plant standing on `y`, `h` tall, with leaves in a fan. */
export function plant(x: number, y: number, h: number, kind: "leafy" | "tall" | "round" = "leafy", pot = A.pot) {
  const pw = h * 0.34;
  const ph = h * 0.3;
  let leaves = "";
  if (kind === "tall") {
    // A snake plant: upright blades.
    for (let i = 0; i < 6; i++) {
      const lx = x - pw * 0.32 + i * pw * 0.13;
      const top = y - ph - h * (0.5 + ((i * 37) % 5) * 0.06);
      leaves += pth(`M${n(lx - 4)} ${n(y - ph)}Q${n(lx - 6)} ${n(top + 20)} ${n(lx + (i % 2 ? 3 : -2))} ${n(top)}Q${n(lx + 7)} ${n(top + 24)} ${n(lx + 4)} ${n(y - ph)}Z`, i % 2 ? A.leafDark : A.leaf);
    }
  } else if (kind === "round") {
    leaves += c(x, y - ph - h * 0.3, h * 0.32, A.leafDark) + c(x - h * 0.12, y - ph - h * 0.38, h * 0.2, A.leaf) + c(x + h * 0.14, y - ph - h * 0.22, h * 0.16, A.leaf);
  } else {
    const fan = [-58, -34, -12, 10, 32, 56];
    fan.forEach((deg, i) => {
      const len = h * (0.42 + (i % 3) * 0.08);
      leaves += g(`translate(${n(x)} ${n(y - ph + 2)}) rotate(${deg})`, el(0, -len / 2, len * 0.16, len / 2, i % 2 ? A.leafDark : A.leaf));
    });
  }
  return lit(leaves) + lit(pth(`M${n(x - pw / 2)} ${n(y - ph)}H${n(x + pw / 2)}L${n(x + pw * 0.38)} ${n(y)}H${n(x - pw * 0.38)}Z`, pot)) + r(x - pw / 2 - 2, y - ph - 2, pw + 4, 6, 2, mixc(pot, "#000000", 0.15));
}

/** Hanging pot on a cord from the ceiling, leaves trailing down. */
export function hangingPlant(x: number, cord: number, size: number) {
  let s = ln(`M${x} 0V${cord}`, "#6B5A4A", 1.6);
  s += lit(pth(`M${n(x - size * 0.5)} ${cord}H${n(x + size * 0.5)}Q${n(x + size * 0.45)} ${n(cord + size * 0.5)} ${x} ${n(cord + size * 0.5)}Q${n(x - size * 0.45)} ${n(cord + size * 0.5)} ${n(x - size * 0.5)} ${cord}Z`, "#E9E2D3"));
  for (let i = 0; i < 4; i++) {
    const lx = x - size * 0.4 + i * size * 0.27;
    const len = size * (0.8 + (i % 2) * 0.5);
    s += ln(`M${n(lx)} ${n(cord + size * 0.2)}Q${n(lx + (i % 2 ? 6 : -6))} ${n(cord + len * 0.6)} ${n(lx)} ${n(cord + len)}`, A.leafDark, 2.2);
    for (let k = 1; k < 4; k++) s += el(lx + (k % 2 ? 4 : -4), cord + (len * k) / 3.2, 4, 2.6, A.leaf);
  }
  return s;
}

// ---------------------------------------------------------------------------
// Lamps and light

/** A pendant lamp on a cord from the ceiling; lit after dark. */
export function pendant(x: number, cord: number, w: number, shade: string, dark: boolean, id: string) {
  let s = "";
  if (dark) s += glowAt(x, cord + w * 0.35, w * 2.4, "#FFD58A", id);
  s += ln(`M${x} 0V${cord}`, "#4A4038", 1.6);
  s += lit(pth(`M${n(x - w / 2)} ${n(cord + w * 0.42)}Q${n(x - w * 0.42)} ${cord} ${x} ${cord}Q${n(x + w * 0.42)} ${cord} ${n(x + w / 2)} ${n(cord + w * 0.42)}Z`, shade));
  s += el(x, cord + w * 0.42, w * 0.2, w * 0.08, dark ? "#FFF1C2" : "#FFF8E6");
  return s;
}

/** A floor lamp standing on `y`: a pole, a base and a drum shade. */
export function floorLamp(x: number, y: number, h: number, shade: string, dark: boolean, id: string) {
  const sw = h * 0.32;
  let s = "";
  if (dark) s += glowAt(x, y - h + sw * 0.3, h * 0.9, "#FFD58A", id);
  s += r(x - 2, y - h + sw * 0.5, 4, h - sw * 0.5, 2, "#4A4038") + lit(el(x, y - 2, sw * 0.34, 4, "#4A4038"));
  s += lit(pth(`M${n(x - sw * 0.36)} ${n(y - h)}H${n(x + sw * 0.36)}L${n(x + sw / 2)} ${n(y - h + sw * 0.62)}H${n(x - sw / 2)}Z`, shade));
  if (dark) s += r(x - sw / 2, y - h + sw * 0.58, sw, 3, 1.5, "#FFF1C2", `opacity=".8"`);
  return s;
}

/** An arched reading lamp, the shade hanging out over the sofa. */
export function arcLamp(x: number, y: number, h: number, reach: number, dark: boolean, id: string) {
  const tipX = x - reach;
  const tipY = y - h * 0.62;
  let s = "";
  if (dark) s += glowAt(tipX, tipY + 18, h * 0.7, "#FFD58A", id);
  s += ln(`M${x} ${y}V${n(y - h * 0.7)}Q${x} ${n(y - h)} ${n(x - reach * 0.5)} ${n(y - h)}Q${n(tipX)} ${n(y - h)} ${n(tipX)} ${n(tipY)}`, "#2F3540", 3.2);
  s += lit(pth(`M${n(tipX - 14)} ${n(tipY + 16)}Q${n(tipX - 12)} ${n(tipY)} ${n(tipX)} ${n(tipY)}Q${n(tipX + 12)} ${n(tipY)} ${n(tipX + 14)} ${n(tipY + 16)}Z`, "#2F3540"));
  s += el(tipX, tipY + 16, 7, 2.6, dark ? "#FFF1C2" : "#FFF8E6");
  s += lit(el(x, y - 3, 16, 5, "#2F3540"));
  return s;
}

// ---------------------------------------------------------------------------
// Walls

/** A window: frame, sky (day or dusk), a hill and the sun or the moon, and a sill. */
export function windowArt(x: number, y: number, w: number, h: number, dark: boolean, id: string, frame = "#FFFFFF", sill = "#B9683E") {
  const sky = dark ? ["#3A3F6B", "#0E1430"] : ["#F7D3A8", "#8FB2E3"];
  let s = `<defs><linearGradient id="${id}" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${sky[0]}"></stop><stop offset="1" stop-color="${sky[1]}"></stop></linearGradient></defs>`;
  s += lit(r(x - 6, y - 6, w + 12, h + 12, 10, dark ? "#3A4766" : frame));
  s += r(x, y, w, h, 6, `url(#${id})`);
  if (dark) {
    s += c(x + w * 0.7, y + h * 0.3, Math.min(w, h) * 0.11, "#FFF1C2") + c(x + w * 0.74, y + h * 0.27, Math.min(w, h) * 0.1, "#2A3158");
    for (let i = 0; i < 5; i++) s += c(x + w * (0.12 + i * 0.19), y + h * (0.2 + ((i * 7) % 4) * 0.1), 1.2, "#FFFFFF", `opacity=".8"`);
  } else s += c(x + w * 0.68, y + h * 0.55, Math.min(w, h) * 0.12, "#FFE3A3");
  s += pth(`M${x} ${n(y + h * 0.78)}Q${n(x + w * 0.3)} ${n(y + h * 0.6)} ${n(x + w * 0.55)} ${n(y + h * 0.76)}T${x + w} ${n(y + h * 0.7)}V${y + h}H${x}Z`, dark ? "#2B3555" : "#9DBE8A", `opacity=".9"`);
  s += r(x + w / 2 - 2.5, y, 5, h, 2, dark ? "#3A4766" : frame) + r(x, y + h * 0.45 - 2.5, w, 5, 2, dark ? "#3A4766" : frame);
  s += lit(r(x - 12, y + h + 5, w + 24, 9, 4, sill));
  return s;
}

/** A framed picture: a little landscape, a sun, or blocks of colour. */
export function picture(x: number, y: number, w: number, h: number, kind: "hills" | "sun" | "blocks" | "kid", frame: string, rot = 0) {
  let inner = r(x, y, w, h, 3, frame) + r(x + 4, y + 4, w - 8, h - 8, 2, "#FFF8EC");
  const ix = x + 4;
  const iy = y + 4;
  const iw = w - 8;
  const ih = h - 8;
  if (kind === "hills") {
    inner += r(ix, iy, iw, ih, 2, "#BFD7EE") + pth(`M${ix} ${n(iy + ih * 0.7)}Q${n(ix + iw * 0.35)} ${n(iy + ih * 0.4)} ${n(ix + iw * 0.6)} ${n(iy + ih * 0.65)}T${ix + iw} ${n(iy + ih * 0.55)}V${iy + ih}H${ix}Z`, "#7FB07A") + c(ix + iw * 0.25, iy + ih * 0.3, ih * 0.12, "#FFC93C");
  } else if (kind === "sun") {
    inner += r(ix, iy, iw, ih, 2, "#F6D9B5") + c(ix + iw / 2, iy + ih * 0.62, Math.min(iw, ih) * 0.3, A.orange) + r(ix, iy + ih * 0.72, iw, ih * 0.28, 0, "#5C7FA8");
  } else if (kind === "blocks") {
    inner += r(ix + iw * 0.1, iy + ih * 0.12, iw * 0.45, ih * 0.5, 2, A.blue) + c(ix + iw * 0.66, iy + ih * 0.6, Math.min(iw, ih) * 0.24, A.yellow) + r(ix + iw * 0.2, iy + ih * 0.7, iw * 0.3, ih * 0.16, 2, A.red);
  } else {
    // A child's drawing: a house and a sun, taped up.
    inner = r(x, y, w, h, 2, "#FFFFFF") + pth(`M${n(x + w * 0.2)} ${n(y + h * 0.5)}L${n(x + w * 0.42)} ${n(y + h * 0.28)}L${n(x + w * 0.64)} ${n(y + h * 0.5)}V${n(y + h * 0.82)}H${n(x + w * 0.2)}Z`, A.red) + r(x + w * 0.36, y + h * 0.6, w * 0.1, h * 0.22, 1, A.yellow) + c(x + w * 0.8, y + h * 0.22, h * 0.1, A.gold) + r(x + w * 0.05, y + h * 0.86, w * 0.9, 2.5, 1, A.green) + r(x + w * 0.4, y - 4, w * 0.2, 8, 1, "rgba(255,255,255,.7)");
  }
  return lit(rot ? g(`rotate(${rot} ${n(x + w / 2)} ${n(y + h / 2)})`, inner) : inner);
}

/** A round wall clock. */
export function clock(x: number, y: number, rr: number, rim = "#2F3540") {
  return lit(c(x, y, rr, rim) + c(x, y, rr * 0.84, "#FFF8EC")) + ln(`M${x} ${n(y - rr * 0.55)}V${y}L${n(x + rr * 0.4)} ${n(y + rr * 0.18)}`, rim, Math.max(1.4, rr * 0.12)) + c(x, y, rr * 0.08, rim);
}

/** A big round mirror, with the light caught in it. */
export function mirror(x: number, y: number, rr: number, rim: string) {
  return lit(c(x, y, rr, rim) + c(x, y, rr * 0.9, "#DCE7EE")) + pth(`M${n(x - rr * 0.5)} ${n(y + rr * 0.2)}L${n(x + rr * 0.1)} ${n(y - rr * 0.55)}L${n(x + rr * 0.35)} ${n(y - rr * 0.42)}L${n(x - rr * 0.3)} ${n(y + rr * 0.4)}Z`, "#FFFFFF", `opacity=".6"`);
}

/** A cork board with notes pinned on it. */
export function pinboard(x: number, y: number, w: number, h: number, frame: string) {
  let s = lit(r(x, y, w, h, 4, frame) + r(x + 4, y + 4, w - 8, h - 8, 2, "#D9B07A"));
  const notes = [A.paper, "#FFF1A8", "#CFE8FF", "#FFD6C2", A.paper];
  notes.forEach((col, i) => {
    const nx = x + 8 + (i % 3) * (w - 16) / 3;
    const ny = y + 8 + Math.floor(i / 3) * (h - 14) / 2;
    const nw = (w - 16) / 3 - 4;
    const nh = (h - 14) / 2 - 4;
    s += g(`rotate(${((i * 23) % 9) - 4} ${n(nx + nw / 2)} ${n(ny)})`, r(nx, ny, nw, nh, 1.5, col) + r(nx + 4, ny + nh * 0.4, nw * 0.7, 2, 1, "#8A7A6A") + r(nx + 4, ny + nh * 0.62, nw * 0.5, 2, 1, "#8A7A6A") + c(nx + nw / 2, ny + 2, 2.4, [A.red, A.blue, A.green][i % 3]!));
  });
  return s;
}

/** A row of hooks with coats, a scarf and a bag. */
export function coatHooks(x: number, y: number, w: number, wood: string) {
  let s = lit(r(x, y, w, 8, 3, wood));
  const coats: [string, number][] = [[A.blue, 0.16], [A.yellow, 0.42], [A.red, 0.7]];
  for (const [col, at] of coats) {
    const cx = x + w * at;
    s += c(cx, y + 4, 2.4, "#4A4038");
    s += lit(pth(`M${n(cx - 4)} ${y + 6}Q${n(cx - 16)} ${y + 14} ${n(cx - 17)} ${y + 58}H${n(cx + 17)}Q${n(cx + 16)} ${y + 14} ${n(cx + 4)} ${y + 6}Z`, col));
    s += pth(`M${n(cx)} ${y + 10}V${y + 56}`, "none", `stroke="rgba(0,0,0,.18)" stroke-width="1.5"`);
  }
  // A striped scarf on the last hook.
  const sx = x + w * 0.9;
  s += c(sx, y + 4, 2.4, "#4A4038") + lit(r(sx - 5, y + 6, 10, 46, 4, A.green)) + r(sx - 5, y + 20, 10, 4, 0, "#FFFFFF", `opacity=".7"`) + r(sx - 5, y + 34, 10, 4, 0, "#FFFFFF", `opacity=".7"`);
  return s;
}

/** A front door with a little window, a handle and a mat. */
export function frontDoor(x: number, y: number, w: number, h: number, door: string, frame: string, floorY: number) {
  return (
    lit(r(x - 7, y - 7, w + 14, h + 7, 6, frame)) +
    lit(r(x, y, w, h, 4, door)) +
    r(x + w * 0.2, y + h * 0.1, w * 0.6, h * 0.22, 3, "#CFE4F7") +
    r(x + w * 0.14, y + h * 0.42, w * 0.72, h * 0.22, 3, "rgba(255,255,255,.14)") +
    r(x + w * 0.14, y + h * 0.7, w * 0.72, h * 0.22, 3, "rgba(255,255,255,.14)") +
    lit(c(x + w * 0.84, y + h * 0.55, Math.max(3, w * 0.05), A.gold)) +
    lit(r(x - 4, floorY - 4, w + 8, 6, 3, "#8E6F52"))
  );
}

// ---------------------------------------------------------------------------
// Shelves, cupboards and storage

/** A wall shelf with jars of four colours, the same as the pantry's first shelves. */
export function jarShelf(x: number, y: number, w: number, wood: string, wood2: string, jars = [A.orange, A.yellow, A.green, A.red]) {
  let s = r(x, y, w, 8, 3, wood);
  jars.forEach((col, i) => {
    const jx = x + 10 + (i * (w - 20)) / jars.length;
    const jw = 22;
    s += r(jx, y - 30, jw, 30, 5, A.paper) + r(jx + 3, y - 20, jw - 6, 16, 3, col) + r(jx - 1, y - 34, jw + 2, 6, 2, wood2);
  });
  return lit(s);
}

/** A wall shelf of books, a pot plant at one end. */
export function bookShelf(x: number, y: number, w: number, wood: string, withPlant = true) {
  let s = lit(r(x, y, w, 7, 3, wood));
  const cols = [A.blue, A.red, A.yellow, A.green, A.purple, A.orange, A.teal];
  let bx = x + 6;
  let i = 0;
  const end = x + w - (withPlant ? 30 : 6);
  while (bx < end - 6) {
    const bw = 6 + ((i * 7) % 5);
    const bh = 22 + ((i * 11) % 12);
    if (i % 6 === 5) {
      // One leaning over.
      s += lit(g(`rotate(18 ${n(bx)} ${y})`, r(bx, y - bh, bw, bh, 1.5, cols[i % cols.length]!)));
      bx += bw + 8;
    } else {
      s += lit(r(bx, y - bh, bw, bh, 1.5, cols[i % cols.length]!));
      bx += bw + 1;
    }
    i++;
  }
  if (withPlant) s += plant(x + w - 16, y, 34, "round");
  return s;
}

/** A tall bookcase standing on the floor, full of books, games and a plant. */
export function bookcase(x: number, floorY: number, w: number, h: number, wood: string, wood2: string) {
  let s = lit(r(x, floorY - h, w, h, 5, wood2));
  s += r(x + 5, floorY - h + 5, w - 10, h - 10, 3, mixc(wood2, "#000000", 0.25));
  const rows = 4;
  const rowH = (h - 10) / rows;
  const cols = [A.blue, A.red, A.yellow, A.green, A.purple, A.orange, A.teal, A.paper];
  for (let row = 0; row < rows; row++) {
    const y = floorY - h + 5 + rowH * (row + 1);
    s += r(x + 5, y - 3, w - 10, 4, 1, wood);
    let bx = x + 8;
    let i = row * 3;
    if (row === 1) {
      // A stack of board games, lying flat.
      for (let k = 0; k < 3; k++) s += lit(r(x + 8, y - 3 - (k + 1) * 7, w * 0.55 - k * 4, 7, 1.5, [A.red, A.blue, A.yellow][k]!));
      s += plant(x + w - 16, y - 3, 22, "round");
      continue;
    }
    while (bx < x + w - 12) {
      const bw = 5 + ((i * 7) % 4);
      const bh = rowH * (0.6 + ((i * 13) % 4) * 0.08);
      s += lit(r(bx, y - 3 - bh, bw, bh, 1, cols[i % cols.length]!));
      bx += bw + 1;
      i++;
    }
  }
  return s;
}

/** A wooden larder cupboard with its doors open, shelves of jars and tins inside. */
export function larder(x: number, floorY: number, w: number, h: number, wood: string, wood2: string) {
  const y = floorY - h;
  let s = lit(r(x, y, w, h, 6, wood));
  s += r(x + 6, y + 6, w - 12, h - 12, 3, mixc(wood2, "#000000", 0.3));
  const rows = 3;
  for (let row = 0; row < rows; row++) {
    const sy = y + 6 + ((h - 12) * (row + 1)) / rows;
    s += r(x + 6, sy - 3, w - 12, 4, 1, wood);
    const items = [A.orange, A.yellow, A.red, A.green, A.paper, A.purple];
    for (let k = 0; k < 4; k++) {
      const jx = x + 10 + (k * (w - 20)) / 4;
      const jw = (w - 20) / 4 - 3;
      const jh = (h - 12) / rows - 12;
      const col = items[(k + row * 2) % items.length]!;
      s += (k + row) % 3 === 0
        ? lit(r(jx, sy - 3 - jh * 0.8, jw, jh * 0.8, 2, "#B9BFCC")) + r(jx, sy - 3 - jh * 0.55, jw, jh * 0.3, 0, col)
        : lit(r(jx, sy - 3 - jh, jw, jh, 4, A.paper)) + r(jx + 2, sy - 3 - jh * 0.65, jw - 4, jh * 0.45, 2, col) + r(jx - 1, sy - 3 - jh - 3, jw + 2, 5, 2, wood2);
    }
  }
  // The open doors, seen side on.
  s += lit(pth(`M${x} ${y + 4}L${x - w * 0.22} ${y + 14}V${floorY - 14}L${x} ${floorY - 4}Z`, mixc(wood, "#FFFFFF", 0.12)));
  s += lit(pth(`M${x + w} ${y + 4}L${x + w + w * 0.22} ${y + 14}V${floorY - 14}L${x + w} ${floorY - 4}Z`, mixc(wood, "#FFFFFF", 0.12)));
  return s;
}

/** A tall, plain cupboard with a long handle. */
export function tallCabinet(x: number, floorY: number, w: number, h: number, face: string, edge: string, doors = 1) {
  let s = lit(r(x, floorY - h, w, h, 6, face));
  for (let i = 1; i < doors; i++) s += r(x + (w * i) / doors - 1, floorY - h + 4, 2, h - 8, 1, edge);
  for (let i = 0; i < doors; i++) s += r(x + (w * (i + 1)) / doors - 10, floorY - h * 0.62, 4, h * 0.22, 2, edge);
  return s;
}

/** A floating shelf with matching, neatly lined-up canisters. */
export function canisterShelf(x: number, y: number, w: number, shelf: string, count = 4, lid = "#C9A27A") {
  let s = lit(r(x, y, w, 6, 2, shelf));
  const cw = Math.min(24, (w - 10) / count - 6);
  for (let i = 0; i < count; i++) {
    const cx = x + 8 + (i * (w - 16)) / count;
    const ch = 28 - (i % 2) * 6;
    s += lit(r(cx, y - ch, cw, ch, 4, "rgba(255,255,255,.85)")) + r(cx + 3, y - ch * 0.62, cw - 6, ch * 0.58, 2, [A.paper, "#E3C48A", "#F3E3B0", "#D9A86A"][i % 4]!) + r(cx - 1, y - ch - 4, cw + 2, 6, 3, lid);
  }
  return s;
}

/** A wooden crate of fruit or vegetables. */
export function crate(x: number, y: number, w: number, h: number, wood: string, produce: "apples" | "carrots" | "leeks" | "lemons" | "potatoes" | "tomatoes") {
  let s = "";
  const top = y - h;
  // What's in it, heaped over the top.
  const heap = (col: string, rr: number, leaf?: string) => {
    let out = "";
    const count = Math.floor((w - 6) / (rr * 1.7));
    for (let i = 0; i < count; i++) {
      const px = x + 4 + rr + i * ((w - 8 - rr * 2) / Math.max(1, count - 1));
      out += c(px, top + 2 - (i % 2) * rr * 0.6, rr, col);
      if (leaf) out += el(px + 2, top + 2 - (i % 2) * rr * 0.6 - rr, 2.4, 1.4, leaf);
    }
    return out;
  };
  if (produce === "apples") s += heap(A.red, 7, A.leaf);
  if (produce === "lemons") s += heap(A.gold, 6.5);
  if (produce === "tomatoes") s += heap("#E2483A", 6.5, A.leafDark);
  if (produce === "potatoes") s += heap("#C9A06A", 7);
  if (produce === "carrots") for (let i = 0; i < 6; i++) {
    const px = x + 8 + i * ((w - 16) / 5);
    s += pth(`M${n(px - 4)} ${top + 4}L${n(px + 2)} ${top - 18}L${n(px + 5)} ${top + 4}Z`, A.orange) + ln(`M${n(px + 2)} ${top - 18}l-4 -8M${n(px + 2)} ${top - 18}l4 -9`, A.leaf, 2);
  }
  if (produce === "leeks") for (let i = 0; i < 5; i++) {
    const px = x + 8 + i * ((w - 16) / 4);
    s += r(px - 3, top - 26, 6, 30, 3, "#F1EEDC") + pth(`M${n(px - 3)} ${top - 22}L${n(px - 8)} ${top - 40}L${n(px)} ${top - 26}L${n(px + 7)} ${top - 42}L${n(px + 3)} ${top - 22}Z`, A.leaf);
  }
  s = lit(s);
  s += lit(r(x, top, w, h, 3, wood));
  s += r(x + 3, top + h * 0.33, w - 6, 2, 1, "rgba(0,0,0,.18)") + r(x + 3, top + h * 0.66, w - 6, 2, 1, "rgba(0,0,0,.18)");
  return s;
}

/** A sack, tied at the top: flour, rice or potatoes. */
export function sack(x: number, floorY: number, w: number, h: number, color = "#E9DCC0") {
  return lit(pth(`M${n(x + w * 0.2)} ${n(floorY - h)}Q${n(x - w * 0.05)} ${n(floorY - h * 0.4)} ${n(x + w * 0.06)} ${floorY}H${n(x + w * 0.94)}Q${n(x + w * 1.05)} ${n(floorY - h * 0.4)} ${n(x + w * 0.8)} ${n(floorY - h)}Q${n(x + w * 0.5)} ${n(floorY - h * 1.12)} ${n(x + w * 0.2)} ${n(floorY - h)}Z`, color)) + r(x + w * 0.22, floorY - h * 0.92, w * 0.56, 4, 2, "#A88A6B") + r(x + w * 0.3, floorY - h * 0.55, w * 0.4, h * 0.22, 2, "rgba(0,0,0,.08)");
}

/** A woven basket, with something in it. */
export function basket(x: number, floorY: number, w: number, h: number, color = "#C8955A", fill: string[] = [A.green, A.blue]) {
  let s = "";
  fill.forEach((col, i) => (s += r(x + w * 0.12 + i * w * 0.36, floorY - h - 8, w * 0.32, 12, 4, col)));
  s = lit(s);
  s += lit(pth(`M${x} ${floorY - h}H${x + w}L${n(x + w * 0.9)} ${floorY}H${n(x + w * 0.1)}Z`, color));
  for (let i = 1; i < 3; i++) s += r(x + w * 0.04 * i, floorY - h + (h * i) / 3, w - w * 0.08 * i, 1.6, 0.8, "rgba(0,0,0,.18)");
  return s;
}

/** Strings of garlic or herbs hanging from a hook. */
export function hangingHerbs(x: number, y: number, len: number) {
  let s = ln(`M${x} ${y}V${y + len}`, "#A88A6B", 1.6);
  for (let i = 0; i < 4; i++) s += lit(c(x + (i % 2 ? 4 : -4), y + 10 + i * (len - 10) / 4, 5.5, "#F3ECDD")) + ln(`M${x + (i % 2 ? 4 : -4)} ${n(y + 4 + i * (len - 10) / 4)}v-3`, "#A88A6B", 1.2);
  return s;
}

// ---------------------------------------------------------------------------
// Kitchen things

/** A rail with ladle, whisk, spatula and a pan hanging from it. */
export function utensilRail(x: number, y: number, w: number) {
  let s = lit(r(x, y, w, 5, 2.5, "#9AA3B0"));
  const at = (i: number) => x + 10 + (i * (w - 20)) / 3;
  s += ln(`M${at(0)} ${y + 4}V${y + 34}`, "#5A6472", 2.4) + lit(el(at(0), y + 38, 6, 4.5, "#5A6472"));
  s += ln(`M${at(1)} ${y + 4}V${y + 18}`, "#5A6472", 2.2) + lit(el(at(1), y + 30, 5, 12, "none", `stroke="#9AA3B0" stroke-width="2"`));
  s += ln(`M${at(2)} ${y + 4}V${y + 26}`, "#8E4A2A", 3) + lit(r(at(2) - 5, y + 26, 10, 14, 3, "#3B414C"));
  s += ln(`M${at(3)} ${y + 4}V${y + 12}`, "#3B414C", 2.4) + lit(c(at(3), y + 26, 13, "#3B414C") + c(at(3), y + 26, 10, "#4A5160"));
  return s;
}

/** A long high shelf of the kitchen's things: pots, bowls, jars and cookbooks. */
export function kitchenShelf(x: number, y: number, w: number, wood: string, wood2: string) {
  let s = lit(r(x, y, w, 7, 3, wood));
  let at = x + 8;
  const things = ["pot", "jars", "books", "bowls", "plant", "jars", "pot", "books", "bowls"];
  for (const t of things) {
    if (at > x + w - 40) break;
    if (t === "pot") {
      s += lit(r(at, y - 18, 30, 18, 5, A.red) + r(at - 3, y - 21, 36, 5, 2, mixc(A.red, "#000000", 0.2)) + r(at + 11, y - 25, 8, 5, 2, A.ink));
      at += 44;
    } else if (t === "jars") {
      for (let i = 0; i < 3; i++) s += lit(r(at + i * 14, y - 22 + (i % 2) * 4, 11, 22 - (i % 2) * 4, 3, A.paper)) + r(at + i * 14 + 2, y - 14, 7, 10, 2, [A.orange, A.green, A.yellow][i]!);
      at += 50;
    } else if (t === "books") {
      for (let i = 0; i < 4; i++) s += lit(r(at + i * 8, y - 26 + (i % 2) * 3, 7, 26 - (i % 2) * 3, 1.5, [A.blue, A.yellow, A.purple, A.teal][i]!));
      at += 42;
    } else if (t === "bowls") {
      for (let i = 0; i < 3; i++) s += lit(pth(`M${at} ${y - i * 6}H${at + 30}Q${at + 28} ${y - i * 6 - 8} ${at + 15} ${y - i * 6 - 8}Q${at + 2} ${y - i * 6 - 8} ${at} ${y - i * 6}Z`, [A.paper, A.blue, A.paper][i]!));
      at += 42;
    } else {
      s += plant(at + 12, y, 26, "leafy");
      at += 34;
    }
  }
  return s;
}

/** A short open shelf on brackets, with mugs hanging under it. */
export function mugShelf(x: number, y: number, w: number, wood: string) {
  let s = lit(r(x, y, w, 6, 2, wood)) + r(x + 6, y + 6, 4, 10, 1, wood) + r(x + w - 10, y + 6, 4, 10, 1, wood);
  const cols = [A.blue, A.paper, A.yellow];
  cols.forEach((col, i) => {
    const mx = x + 14 + (i * (w - 28)) / 2;
    s += lit(r(mx - 7, y + 10, 14, 13, 3, col)) + ln(`M${mx + 7} ${y + 13}q5 0 5 4q0 4 -5 4`, col, 2) + ln(`M${mx} ${y + 6}v4`, "#8A8F98", 1.2);
  });
  // A teapot on top.
  s += lit(el(x + w / 2, y - 9, 13, 10, A.teal) + r(x + w / 2 - 4, y - 21, 8, 4, 2, A.teal)) + ln(`M${x + w / 2 + 12} ${y - 10}l7 -6`, A.teal, 3);
  return s;
}

/** Tiles behind the worktop, drawn faintly so the household in front still reads. */
export function tiles(x: number, y: number, w: number, h: number, color: string, size = 16) {
  let s = "";
  for (let ty = y; ty < y + h; ty += size) for (let tx = x + (((ty - y) / size) % 2 ? size / 2 : 0); tx < x + w - 2; tx += size) s += r(tx + 1, ty + 1, Math.min(size - 2, x + w - tx - 1), size - 2, 2, color);
  return s;
}

// ---------------------------------------------------------------------------
// The living room

/** The sofa, in the same place and size as the first one (the household sits on it), in one of three shapes. */
export function sofa(x: number, y: number, w: number, h: number, col: string, dark: string, shape: "classic" | "round" | "square", legs = "#3A2340") {
  if (shape === "round") {
    return (
      lit(r(x, y - h * 0.04, w, h * 0.6, h * 0.3, col)) +
      lit(r(x - w * 0.05, y + h * 0.24, w * 0.16, h * 0.58, h * 0.28, dark)) +
      lit(r(x + w * 0.89, y + h * 0.24, w * 0.16, h * 0.58, h * 0.28, dark)) +
      lit(r(x + w * 0.07, y + h * 0.42, w * 0.86, h * 0.36, h * 0.14, dark)) +
      el(x + w * 0.08, y + h * 0.84, 5, 3, legs) + el(x + w * 0.92, y + h * 0.84, 5, 3, legs) +
      r(x + w * 0.06, y + h * 0.8, 9, h * 0.2, 4, legs) + r(x + w * 0.92, y + h * 0.8, 9, h * 0.2, 4, legs)
    );
  }
  if (shape === "square") {
    return (
      lit(r(x + w * 0.02, y, w * 0.96, h * 0.52, 4, col)) +
      lit(r(x - w * 0.02, y + h * 0.26, w * 0.1, h * 0.5, 4, dark)) +
      lit(r(x + w * 0.92, y + h * 0.26, w * 0.1, h * 0.5, 4, dark)) +
      lit(r(x + w * 0.08, y + h * 0.44, w * 0.84, h * 0.32, 4, dark)) +
      r(x + w * 0.46, y + h * 0.44, 2, h * 0.32, 1, "rgba(0,0,0,.15)") +
      pth(`M${x + w * 0.04} ${y + h * 0.76}l-4 ${h * 0.24}h5l5 -${h * 0.24}Z`, legs) +
      pth(`M${x + w * 0.96} ${y + h * 0.76}l4 ${h * 0.24}h-5l-5 -${h * 0.24}Z`, legs)
    );
  }
  return (
    lit(r(x, y, w, h * 0.55, h * 0.18, col)) +
    lit(r(x - w * 0.04, y + h * 0.3, w * 0.14, h * 0.55, h * 0.1, dark)) +
    lit(r(x + w * 0.9, y + h * 0.3, w * 0.14, h * 0.55, h * 0.1, dark)) +
    lit(r(x + w * 0.06, y + h * 0.42, w * 0.88, h * 0.36, h * 0.08, dark)) +
    r(x + w * 0.05, y + h * 0.78, 8, h * 0.22, 3, legs) +
    r(x + w * 0.9, y + h * 0.78, 8, h * 0.22, 3, legs)
  );
}

/** Two cushions at the ends of the sofa's seat back, and a throw over one arm. */
export function cushions(x: number, y: number, w: number, h: number, a: string, b: string, throwCol?: string) {
  let s = lit(g(`rotate(-8 ${n(x + w * 0.12)} ${n(y + h * 0.3)})`, r(x + w * 0.05, y + h * 0.08, h * 0.42, h * 0.38, 7, a)));
  s += lit(g(`rotate(8 ${n(x + w * 0.88)} ${n(y + h * 0.3)})`, r(x + w * 0.95 - h * 0.42, y + h * 0.08, h * 0.42, h * 0.38, 7, b)));
  if (throwCol) s += lit(pth(`M${n(x + w * 0.86)} ${n(y + h * 0.28)}H${n(x + w * 1.02)}V${n(y + h * 0.8)}L${n(x + w * 0.97)} ${n(y + h * 0.86)}L${n(x + w * 0.92)} ${n(y + h * 0.8)}L${n(x + w * 0.87)} ${n(y + h * 0.86)}Z`, throwCol)) + r(x + w * 0.86, y + h * 0.4, w * 0.16, 3, 1, "rgba(255,255,255,.5)") + r(x + w * 0.86, y + h * 0.55, w * 0.16, 3, 1, "rgba(255,255,255,.5)");
  return s;
}

/** A flat rug on the floor, seen from the side. */
export function rug(cx: number, floorY: number, w: number, color: string, stripe: string) {
  return el(cx, floorY + 6, w / 2, 7, color) + el(cx, floorY + 6, w / 2 - 14, 4, "none", `stroke="${stripe}" stroke-width="2"`);
}

/** A little side table with a mug and a stack of books. */
export function sideTable(x: number, floorY: number, w: number, h: number, wood: string) {
  return (
    lit(r(x, floorY - h, w, 6, 3, wood)) +
    r(x + 4, floorY - h + 6, 4, h - 6, 2, wood) +
    r(x + w - 8, floorY - h + 6, 4, h - 6, 2, wood) +
    lit(r(x + 6, floorY - h - 7, w * 0.5, 7, 1.5, A.blue) + r(x + 8, floorY - h - 13, w * 0.44, 6, 1.5, A.yellow)) +
    lit(r(x + w * 0.66, floorY - h - 12, 10, 12, 3, A.red)) +
    ln(`M${n(x + w * 0.66 + 10)} ${floorY - h - 9}q4 0 4 3q0 3 -4 3`, A.red, 1.8)
  );
}

/** A low sideboard with three doors. */
export function sideboard(x: number, floorY: number, w: number, h: number, face: string, legs: string) {
  let s = lit(r(x, floorY - h, w, h - 8, 4, face));
  for (let i = 1; i < 3; i++) s += r(x + (w * i) / 3 - 1, floorY - h + 4, 2, h - 16, 1, "rgba(0,0,0,.15)");
  for (let i = 0; i < 3; i++) s += r(x + (w * (i + 0.5)) / 3 - 6, floorY - h + 8, 12, 3, 1.5, legs);
  s += r(x + 8, floorY - 8, 4, 8, 1, legs) + r(x + w - 12, floorY - 8, 4, 8, 1, legs);
  return s;
}

/** A basket of toys: a ball, blocks and a bear's ear. */
export function toyBasket(x: number, floorY: number, w: number) {
  const h = w * 0.55;
  let s = lit(c(x + w * 0.3, floorY - h - 4, w * 0.18, A.blue) + r(x + w * 0.5, floorY - h - 12, w * 0.22, w * 0.22, 2, A.yellow) + r(x + w * 0.62, floorY - h - 20, w * 0.18, w * 0.18, 2, A.red));
  s += lit(pth(`M${x} ${floorY - h}H${x + w}L${n(x + w * 0.92)} ${floorY}H${n(x + w * 0.08)}Z`, "#C8955A"));
  s += r(x + 3, floorY - h * 0.55, w - 6, 2, 1, "rgba(0,0,0,.18)");
  return s;
}

// ---------------------------------------------------------------------------
// The utility room

/** The washing machine, as in the first utility room. */
export function washer(x: number, floorY: number, h: number, dark: boolean) {
  const w = h * 0.9;
  return (
    lit(r(x, floorY - h, w, h, h * 0.1, dark ? "#DDE6F2" : "#F6F9FF")) +
    r(x, floorY - h, w, h * 0.18, h * 0.08, dark ? "#C3CEDD" : "#DCE4F0") +
    c(x + w * 0.75, floorY - h * 0.91, h * 0.035, "#2FC59E") +
    c(x + w * 0.6, floorY - h * 0.91, h * 0.035, "#FFC93C") +
    c(x + w / 2, floorY - h * 0.42, h * 0.27, "#5A6B86") +
    c(x + w / 2, floorY - h * 0.42, h * 0.21, dark ? "#4FA3FF" : "#7FC1FF") +
    `<circle cx="${n(x + w * 0.42)}" cy="${n(floorY - h * 0.5)}" r="${n(h * 0.06)}" fill="#fff" opacity=".55"></circle>`
  );
}

/** A clothes-horse with washing drying on it. */
export function dryingRack(x: number, floorY: number, w: number, h: number) {
  let s = ln(`M${x} ${floorY}L${n(x + w * 0.5)} ${floorY - h}L${x + w} ${floorY}`, "#9AA3B0", 3);
  for (let i = 0; i < 3; i++) s += ln(`M${n(x + w * (0.12 + i * 0.12))} ${n(floorY - h * (0.25 + i * 0.25))}H${n(x + w * (0.88 - i * 0.12))}`, "#9AA3B0", 2);
  // Washing over the bars.
  const items: [number, number, number, string][] = [
    [0.14, 0.25, 0.3, A.blue],
    [0.5, 0.25, 0.34, A.paper],
    [0.26, 0.5, 0.22, A.yellow],
    [0.52, 0.5, 0.22, A.red],
    [0.38, 0.75, 0.24, A.green],
  ];
  for (const [fx, fy, fw, col] of items) {
    const ix = x + w * fx;
    const iy = floorY - h * fy;
    s += lit(pth(`M${n(ix)} ${n(iy)}H${n(ix + w * fw)}V${n(iy + h * 0.2)}L${n(ix + w * fw * 0.8)} ${n(iy + h * 0.24)}L${n(ix + w * fw * 0.5)} ${n(iy + h * 0.2)}L${n(ix + w * fw * 0.2)} ${n(iy + h * 0.24)}L${n(ix)} ${n(iy + h * 0.2)}Z`, col));
  }
  return s;
}

/** A pegboard of tools above a little bench with a toolbox. */
export function pegboard(x: number, y: number, w: number, h: number, board: string) {
  let s = lit(r(x, y, w, h, 4, board));
  for (let py = y + 8; py < y + h - 4; py += 10) for (let px = x + 8; px < x + w - 4; px += 10) s += c(px, py, 1.2, "rgba(0,0,0,.18)");
  // Hammer, spanner, screwdriver, tape and scissors.
  s += lit(r(x + 14, y + 12, 5, 34, 2, "#8E4A2A") + r(x + 7, y + 10, 19, 8, 2, "#5A6472"));
  s += lit(r(x + 38, y + 12, 5, 36, 2, "#9AA3B0") + c(x + 40.5, y + 12, 6, "#9AA3B0") + c(x + 40.5, y + 10, 3, board));
  s += lit(r(x + 58, y + 10, 8, 16, 3, A.red) + r(x + 60.5, y + 26, 3, 20, 1, "#9AA3B0"));
  s += lit(c(x + 86, y + 22, 11, A.yellow) + c(x + 86, y + 22, 5, board));
  if (w > 110) s += lit(c(x + 110, y + 18, 5, "none", `stroke="${A.blue}" stroke-width="3"`) + c(x + 120, y + 18, 5, "none", `stroke="${A.blue}" stroke-width="3"`) + pth(`M${x + 112} ${y + 22}L${x + 122} ${y + 44}L${x + 118} ${y + 22}Z`, "#9AA3B0"));
  return s;
}

/** A sturdy little workbench with a toolbox on it. */
export function workbench(x: number, floorY: number, w: number, h: number, wood: string, wood2: string) {
  return (
    lit(r(x, floorY - h, w, 8, 3, wood)) +
    r(x + 6, floorY - h + 8, 6, h - 8, 2, wood2) +
    r(x + w - 12, floorY - h + 8, 6, h - 8, 2, wood2) +
    r(x + 6, floorY - h * 0.35, w - 12, 5, 2, wood2) +
    lit(r(x + w * 0.2, floorY - h - 20, w * 0.42, 20, 3, A.red) + r(x + w * 0.32, floorY - h - 26, w * 0.18, 6, 3, "none", `stroke="${A.ink}" stroke-width="2.5"`)) +
    lit(r(x + w * 0.7, floorY - h - 14, 12, 14, 2, A.blue))
  );
}

/** A bucket with a mop in it. */
export function mopBucket(x: number, floorY: number, h: number) {
  return (
    lit(r(x + h * 0.18, floorY - h * 1.1, 5, h * 0.9, 2, "#8E4A2A")) +
    lit(pth(`M${x} ${n(floorY - h * 0.38)}H${n(x + h * 0.44)}L${n(x + h * 0.4)} ${floorY}H${n(x + h * 0.04)}Z`, A.blue)) +
    r(x - 2, floorY - h * 0.38 - 3, h * 0.48, 4, 2, "#3B5AAE") +
    ln(`M${n(x + h * 0.04)} ${n(floorY - h * 0.38)}Q${n(x + h * 0.22)} ${n(floorY - h * 0.6)} ${n(x + h * 0.4)} ${n(floorY - h * 0.38)}`, "#9AA3B0", 1.6)
  );
}

/** Three recycling bins: green, blue and yellow, with a little sign of what goes in each. */
export function recyclingBins(x: number, floorY: number, bw: number, bh: number) {
  let s = "";
  [A.green, A.blue, A.yellow].forEach((col, i) => {
    const bx = x + i * (bw + 4);
    s += lit(r(bx, floorY - bh, bw, bh, 4, col)) + lit(r(bx - 2, floorY - bh - 6, bw + 4, 7, 3, mixc(col, "#000000", 0.2)));
    // A bottle, a box, a can.
    s += i === 0
      ? r(bx + bw / 2 - 3, floorY - bh * 0.7, 6, bh * 0.4, 2, "rgba(255,255,255,.55)") + r(bx + bw / 2 - 1.5, floorY - bh * 0.78, 3, 5, 1, "rgba(255,255,255,.55)")
      : i === 1
        ? r(bx + bw / 2 - 7, floorY - bh * 0.62, 14, bh * 0.3, 1, "rgba(255,255,255,.55)")
        : r(bx + bw / 2 - 5, floorY - bh * 0.66, 10, bh * 0.36, 3, "rgba(255,255,255,.55)");
  });
  return s;
}

/** A washer with a dryer stacked on top. */
export function stackedLaundry(x: number, floorY: number, w: number, dark: boolean) {
  const h = w;
  const body = dark ? "#DDE6F2" : "#F6F9FF";
  const top = dark ? "#C3CEDD" : "#DCE4F0";
  let s = "";
  for (const k of [0, 1]) {
    const y = floorY - h * (k + 1) - k * 3;
    s += lit(r(x, y, w, h, 8, body)) + r(x, y, w, h * 0.16, 7, top) + c(x + w * 0.8, y + h * 0.08, 2.4, k ? A.gold : A.teal);
    s += c(x + w / 2, y + h * 0.56, h * 0.3, "#5A6B86") + c(x + w / 2, y + h * 0.56, h * 0.23, k ? "#3B414C" : dark ? "#4FA3FF" : "#7FC1FF");
    s += c(x + w * 0.4, y + h * 0.48, h * 0.05, "#FFFFFF", `opacity=".5"`);
  }
  return s;
}

/** Wellies by the wall and a watering can. */
export function boots(x: number, floorY: number, col = A.yellow) {
  return (
    lit(pth(`M${x} ${floorY - 30}H${x + 11}V${floorY - 6}H${x + 20}V${floorY}H${x}Z`, col)) +
    lit(pth(`M${x + 16} ${floorY - 28}H${x + 27}V${floorY - 6}H${x + 36}V${floorY}H${x + 16}Z`, mixc(col, "#000000", 0.12)))
  );
}

export function wateringCan(x: number, floorY: number, col = A.teal) {
  return lit(r(x, floorY - 24, 28, 24, 5, col)) + lit(pth(`M${x + 26} ${floorY - 16}L${x + 44} ${floorY - 32}L${x + 46} ${floorY - 29}L${x + 28} ${floorY - 9}Z`, col)) + ln(`M${x + 4} ${floorY - 24}Q${x + 14} ${floorY - 40} ${x + 24} ${floorY - 24}`, mixc(col, "#000000", 0.25), 3);
}

/** An ironing board, folded and leaning on the wall. */
export function ironingBoard(x: number, floorY: number, h: number) {
  return lit(g(`rotate(-8 ${x} ${floorY})`, r(x - 9, floorY - h, 18, h, 9, "#9AA3B0") + r(x - 7, floorY - h + 4, 14, h - 24, 7, A.blue) + r(x - 5, floorY - h + 30, 10, 4, 0, "rgba(255,255,255,.5)") + r(x - 5, floorY - h + 50, 10, 4, 0, "rgba(255,255,255,.5)")));
}

/** Hooks with tote bags on them. */
export function toteHooks(x: number, y: number, w: number, rail: string) {
  let s = lit(r(x, y, w, 6, 3, rail));
  [A.paper, A.green, "#E9DCC0"].forEach((col, i) => {
    const bx = x + 10 + (i * (w - 20)) / 3;
    const bw = (w - 20) / 3 - 4;
    s += c(bx + bw / 2, y + 3, 2.2, "#4A4038") + ln(`M${n(bx + bw * 0.25)} ${y + 22}Q${n(bx + bw / 2)} ${y + 2} ${n(bx + bw * 0.75)} ${y + 22}`, mixc(col, "#000000", 0.3), 2) + lit(r(bx, y + 20, bw, 34, 3, col));
  });
  return s;
}

// ---------------------------------------------------------------------------
// Other places

/** A dining table set for a meal: plates, a jug, a bowl of fruit and two chairs. */
export function diningTable(x: number, floorY: number, w: number, h: number, wood: string, wood2: string, chair: string) {
  let s = "";
  // Chairs behind, their backs showing above the top.
  for (const cx of [x + w * 0.22, x + w * 0.78]) {
    s += lit(r(cx - 13, floorY - h - 30, 26, 40, 6, chair)) + r(cx - 7, floorY - h - 24, 14, 4, 2, "rgba(255,255,255,.25)");
    // Its seat and legs, under the table.
    s += r(cx - 15, floorY - h * 0.5, 30, 6, 3, mixc(chair, "#000000", 0.2)) + r(cx - 13, floorY - h * 0.5 + 6, 4, h * 0.5 - 6, 2, mixc(chair, "#000000", 0.3)) + r(cx + 9, floorY - h * 0.5 + 6, 4, h * 0.5 - 6, 2, mixc(chair, "#000000", 0.3));
  }
  s += lit(r(x, floorY - h, w, 9, 4, wood)) + r(x + 8, floorY - h + 9, 7, h - 9, 2, wood2) + r(x + w - 15, floorY - h + 9, 7, h - 9, 2, wood2);
  s += r(x + w * 0.05, floorY - h + 9, w * 0.9, 6, 0, "rgba(0,0,0,.12)");
  // On the table.
  const top = floorY - h;
  s += lit(el(x + w * 0.2, top - 2, 15, 3.5, A.paper)) + lit(el(x + w * 0.8, top - 2, 15, 3.5, A.paper));
  s += lit(pth(`M${n(x + w * 0.42)} ${top}H${n(x + w * 0.58)}Q${n(x + w * 0.57)} ${top - 14} ${n(x + w * 0.5)} ${top - 14}Q${n(x + w * 0.43)} ${top - 14} ${n(x + w * 0.42)} ${top}Z`, A.blue));
  s += lit(c(x + w * 0.46, top - 16, 5.5, A.red) + c(x + w * 0.52, top - 18, 5.5, A.gold) + c(x + w * 0.56, top - 14, 5, A.green));
  s += lit(r(x + w * 0.3, top - 22, 13, 22, 4, "#CFE4F7")) + r(x + w * 0.3 + 2, top - 12, 9, 10, 2, "#FFFFFF", `opacity=".5"`);
  return s;
}

/** A desk with a laptop, a lamp, a mug and a chair. */
export function desk(x: number, floorY: number, w: number, h: number, wood: string, wood2: string, dark: boolean, id: string) {
  const top = floorY - h;
  let s = "";
  if (dark) s += glowAt(x + w * 0.84, top - 30, 90, "#FFD58A", id);
  s += lit(r(x, top, w, 8, 3, wood)) + r(x + 6, top + 8, 6, h - 8, 2, wood2) + lit(r(x + w * 0.62, top + 8, w * 0.32, h - 8, 3, wood2));
  for (let i = 1; i < 3; i++) s += r(x + w * 0.66, top + 8 + ((h - 8) * i) / 3, w * 0.24, 3, 1.5, "rgba(255,255,255,.3)");
  // Laptop, open.
  s += lit(pth(`M${n(x + w * 0.2)} ${top}L${n(x + w * 0.24)} ${top - 30}H${n(x + w * 0.5)}L${n(x + w * 0.5)} ${top}Z`, "#3B414C")) + r(x + w * 0.24, top - 27, w * 0.24, 22, 2, dark ? "#7FB0F0" : "#BFD7EE") + lit(r(x + w * 0.15, top - 3, w * 0.4, 3, 1.5, "#9AA3B0"));
  // Lamp.
  s += ln(`M${n(x + w * 0.88)} ${top}V${top - 26}L${n(x + w * 0.8)} ${top - 42}`, "#2F3540", 3) + lit(pth(`M${n(x + w * 0.72)} ${top - 36}L${n(x + w * 0.84)} ${top - 50}L${n(x + w * 0.9)} ${top - 40}Z`, A.yellow)) + lit(el(x + w * 0.88, top - 1, 9, 3, "#2F3540"));
  s += lit(r(x + w * 0.58, top - 11, 9, 11, 2.5, A.red));
  return s;
}

/** An office chair, turned towards us. */
export function chair(x: number, floorY: number, col: string) {
  return lit(r(x - 16, floorY - 62, 32, 32, 8, col)) + lit(r(x - 18, floorY - 30, 36, 9, 4, mixc(col, "#000000", 0.15))) + r(x - 2, floorY - 21, 4, 14, 1, "#3B414C") + ln(`M${x - 14} ${floorY - 2}L${x} ${floorY - 8}L${x + 14} ${floorY - 2}`, "#3B414C", 3);
}

/** A raised garden bed of vegetables, a little fence behind. */
export function gardenBed(x: number, floorY: number, w: number, h: number, wood: string) {
  let s = "";
  // Fence behind.
  for (let fx = x - 10; fx < x + w + 10; fx += 18) s += lit(pth(`M${fx} ${floorY}V${floorY - 66}L${fx + 6} ${floorY - 74}L${fx + 12} ${floorY - 66}V${floorY}Z`, "#F3ECDD"));
  s += r(x - 10, floorY - 54, w + 20, 6, 2, "#E3D9C6") + r(x - 10, floorY - 24, w + 20, 6, 2, "#E3D9C6");
  // Plants in the bed.
  const top = floorY - h;
  for (let i = 0; i < 5; i++) {
    const px = x + 14 + (i * (w - 28)) / 4;
    if (i % 2) s += lit(c(px, top - 10, 11, A.leafDark) + c(px - 5, top - 14, 7, A.leaf)) + lit(c(px + 5, top - 6, 4.5, "#E2483A") + c(px - 6, top - 4, 4, "#E2483A"));
    else s += lit(pth(`M${px} ${top}Q${px - 12} ${top - 18} ${px - 4} ${top - 30}Q${px} ${top - 14} ${px} ${top}Z`, A.leaf) + pth(`M${px} ${top}Q${px + 12} ${top - 18} ${px + 4} ${top - 32}Q${px} ${top - 14} ${px} ${top}Z`, A.leafDark));
  }
  s += lit(r(x, top, w, h, 3, wood)) + r(x + 3, top + h * 0.45, w - 6, 2, 1, "rgba(0,0,0,.18)");
  return s;
}

/** A little round tree in a big pot. */
export function tree(x: number, floorY: number, h: number) {
  return lit(r(x - 3, floorY - h * 0.6, 6, h * 0.45, 2, "#8E6F52")) + lit(c(x, floorY - h * 0.72, h * 0.26, A.leafDark) + c(x - h * 0.14, floorY - h * 0.78, h * 0.16, A.leaf) + c(x + h * 0.12, floorY - h * 0.64, h * 0.14, A.leaf)) + lit(c(x + h * 0.08, floorY - h * 0.8, 4, A.gold) + c(x - h * 0.1, floorY - h * 0.66, 4, A.gold)) + lit(pth(`M${x - h * 0.16} ${floorY - h * 0.16}H${x + h * 0.16}L${x + h * 0.12} ${floorY}H${x - h * 0.12}Z`, A.pot));
}

/** A market stall: a striped awning on poles, crates of produce on the counter, and a set of scales. */
export function marketStall(x: number, floorY: number, w: number, h: number, stripe: string, wood: string) {
  let s = "";
  s += r(x + 6, floorY - h, 6, h, 2, wood) + r(x + w - 12, floorY - h, 6, h, 2, wood);
  // The awning: stripes, with a scalloped edge.
  const ay = floorY - h;
  const stripes = 7;
  for (let i = 0; i < stripes; i++) {
    const sx = x - 6 + (i * (w + 12)) / stripes;
    const sw = (w + 12) / stripes;
    s += lit(pth(`M${n(sx)} ${ay}H${n(sx + sw)}V${ay + 22}Q${n(sx + sw / 2)} ${ay + 32} ${n(sx)} ${ay + 22}Z`, i % 2 ? "#FFF8EC" : stripe));
  }
  // Counter with crates.
  const ct = floorY - h * 0.42;
  s += lit(r(x, ct, w, floorY - ct, 3, wood)) + r(x + 4, ct + 10, w - 8, 3, 1, "rgba(0,0,0,.15)");
  s += crate(x + 8, ct, w * 0.28, 18, mixc(wood, "#FFFFFF", 0.2), "apples") + crate(x + w * 0.38, ct, w * 0.26, 18, mixc(wood, "#FFFFFF", 0.2), "carrots") + crate(x + w * 0.68, ct, w * 0.26, 18, mixc(wood, "#FFFFFF", 0.2), "lemons");
  return s;
}

/** A bed seen from the side: headboard, pillow and a folded-back blanket. */
export function bed(x: number, floorY: number, w: number, wood: string, blanket: string) {
  return (
    lit(r(x, floorY - 86, 16, 86, 6, wood)) +
    lit(r(x + 12, floorY - 40, w - 12, 24, 6, "#F3F0EA")) +
    lit(r(x + 18, floorY - 52, 40, 16, 8, "#FFFFFF")) +
    lit(r(x + 60, floorY - 46, w - 60, 30, 8, blanket)) +
    r(x + 60, floorY - 46, 14, 30, 6, mixc(blanket, "#FFFFFF", 0.3)) +
    r(x + 12, floorY - 16, w - 12, 8, 3, wood) +
    r(x + w - 10, floorY - 50, 10, 50, 4, wood) +
    r(x + 16, floorY - 8, 6, 8, 1, wood)
  );
}

/** A nightstand with a little lamp, on after dark. */
export function nightstand(x: number, floorY: number, wood: string, dark: boolean, id: string) {
  let s = "";
  if (dark) s += glowAt(x + 16, floorY - 62, 70, "#FFD58A", id);
  s += lit(r(x, floorY - 40, 32, 40, 4, wood)) + r(x + 12, floorY - 24, 8, 3, 1.5, "rgba(0,0,0,.25)");
  s += r(x + 14, floorY - 56, 4, 16, 2, "#4A4038") + lit(pth(`M${x + 6} ${floorY - 56}L${x + 10} ${floorY - 72}H${x + 22}L${x + 26} ${floorY - 56}Z`, dark ? "#FFE3A3" : A.paper));
  return s;
}

// ---------------------------------------------------------------------------
// The dressing room, behind the avatar editor

/** An open wardrobe: a rail of hanging clothes, folded jumpers on a shelf below, and doors standing open. */
export function wardrobe(x: number, floorY: number, w: number, h: number, wood: string, wood2: string, dark: boolean) {
  const top = floorY - h;
  const inside = dark ? "#2A2230" : "#5A4636";
  let s = lit(r(x, top, w, h, 6, wood));
  s += r(x + 6, top + 8, w - 12, h - 22, 3, inside);
  // The doors, swung open at each side.
  s += lit(pth(`M${x} ${top + 4}L${x - 14} ${top + 12}V${floorY - 14}L${x} ${floorY - 8}Z`, wood2));
  s += lit(pth(`M${x + w} ${top + 4}L${x + w + 14} ${top + 12}V${floorY - 14}L${x + w} ${floorY - 8}Z`, wood2));
  s += c(x - 9, top + h * 0.5, 1.8, "#E9D9B8") + c(x + w + 9, top + h * 0.5, 1.8, "#E9D9B8");
  // The rail and what hangs on it: shirts, a dress and a jacket.
  const railY = top + 18;
  s += r(x + 10, railY, w - 20, 3, 1.5, "#C9B08A");
  const clothes: [string, number, number][] = [[A.red, 0.2, 46], [A.yellow, 0.4, 58], [A.blue, 0.6, 44], [A.purple, 0.8, 62]];
  for (const [col, at, len] of clothes) {
    const cx = x + w * at;
    const hw = (w - 20) / 10 + 3;
    s += ln(`M${n(cx - 4)} ${railY + 9}L${n(cx)} ${railY + 4}L${n(cx + 4)} ${railY + 9}`, "#8A7A6A", 1.4);
    s += lit(pth(`M${n(cx - 4)} ${railY + 8}L${n(cx - hw)} ${railY + 13}L${n(cx - hw + 2)} ${railY + len}H${n(cx + hw - 2)}L${n(cx + hw)} ${railY + 13}L${n(cx + 4)} ${railY + 8}Z`, col));
  }
  // A shelf of folded jumpers.
  const shelfY = floorY - 30;
  s += r(x + 6, shelfY, w - 12, 4, 1, wood2);
  const folds = [A.orange, A.teal, A.green];
  folds.forEach((col, i) => (s += lit(r(x + 12 + i * ((w - 24) / 3), shelfY - 12, (w - 24) / 3 - 4, 12, 3, col))));
  s += lit(r(x - 4, top - 6, w + 8, 8, 3, wood2));
  s += r(x + 8, floorY - 6, 6, 6, 1, wood2) + r(x + w - 14, floorY - 6, 6, 6, 1, wood2);
  return s;
}

/** A tall mirror on a stand, ringed with little bulbs that light up after dark. */
export function dressingMirror(x: number, floorY: number, w: number, h: number, frame: string, dark: boolean, id: string) {
  const top = floorY - h;
  const cx = x + w / 2;
  let s = "";
  if (dark) s += glowAt(cx, top + h * 0.4, w * 1.4, "#FFE3A3", id);
  // The stand: two legs splayed on the floor.
  s += lit(pth(`M${n(cx - 4)} ${floorY - 30}L${n(x + 2)} ${floorY}H${n(x + 10)}L${n(cx)} ${floorY - 22}L${n(x + w - 10)} ${floorY}H${n(x + w - 2)}L${n(cx + 4)} ${floorY - 30}Z`, frame));
  const mh = h - 26;
  s += lit(r(x, top, w, mh, w / 2, frame));
  s += r(x + 6, top + 6, w - 12, mh - 12, (w - 12) / 2, dark ? "#7C8DA8" : "#DCE7EE");
  s += pth(`M${n(x + w * 0.28)} ${n(top + mh * 0.42)}L${n(x + w * 0.62)} ${n(top + mh * 0.16)}L${n(x + w * 0.72)} ${n(top + mh * 0.24)}L${n(x + w * 0.36)} ${n(top + mh * 0.52)}Z`, "#FFFFFF", `opacity="${dark ? 0.3 : 0.6}"`);
  // Bulbs round the frame: up each side and over the top.
  const bulb = (bx: number, by: number) => c(bx, by, 2.6, dark ? "#FFF1C2" : "#FFF8EC");
  const rr = w / 2 - 3;
  for (let i = 0; i < 4; i++) {
    const by = top + w / 2 + ((mh - w) * i) / 3;
    s += bulb(x + 3, by) + bulb(x + w - 3, by);
  }
  for (let i = 1; i < 4; i++) s += bulb(cx - Math.cos((Math.PI * i) / 4) * rr, top + w / 2 - Math.sin((Math.PI * i) / 4) * rr);
  return s;
}

/** A hat stand with a hat on top and a scarf hung on its side. */
export function hatStand(x: number, floorY: number, h: number, wood: string) {
  const top = floorY - h;
  let s = lit(r(x - 2.5, top, 5, h, 2.5, wood)) + lit(el(x, floorY - 2, 14, 4, wood));
  s += ln(`M${x} ${top + 14}L${x - 12} ${top + 6}M${x} ${top + 14}L${x + 12} ${top + 6}`, wood, 3);
  s += lit(pth(`M${x - 11} ${top + 2}Q${x} ${top - 22} ${x + 11} ${top + 2}Z`, A.orange) + r(x - 16, top, 32, 5, 2.5, mixc(A.orange, "#000000", 0.15)));
  s += lit(pth(`M${x + 10} ${top + 8}Q${x + 18} ${top + 30} ${x + 12} ${top + 58}H${x + 4}Q${x + 10} ${top + 30} ${x + 4} ${top + 12}Z`, A.teal));
  s += r(x + 5, top + 40, 9, 3, 1, "#FFFFFF", `opacity=".6"`) + r(x + 5, top + 48, 9, 3, 1, "#FFFFFF", `opacity=".6"`);
  return s;
}

/** A low bench with shoes on top and underneath. */
export function shoeBench(x: number, floorY: number, w: number, wood: string) {
  let s = lit(r(x, floorY - 26, w, 7, 3, wood)) + r(x + 4, floorY - 19, 5, 19, 1, wood) + r(x + w - 9, floorY - 19, 5, 19, 1, wood);
  const shoe = (sx: number, sy: number, col: string) => lit(pth(`M${sx} ${sy}V${sy - 8}Q${sx + 4} ${sy - 10} ${sx + 8} ${sy - 6}L${sx + 16} ${sy - 3}Q${sx + 18} ${sy} ${sx + 16} ${sy}Z`, col));
  s += shoe(x + 8, floorY - 26, A.red) + shoe(x + 26, floorY - 26, A.red);
  s += shoe(x + 12, floorY, A.blue) + shoe(x + w - 32, floorY, A.ink);
  return s;
}
