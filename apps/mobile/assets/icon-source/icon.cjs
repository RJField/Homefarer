/**
 * The Homefarer app icon ("Retro bands"): a moss-green house against a banded
 * sunset, its lit window over the door making an H. This file draws every
 * layer as SVG; `render.cjs` turns them into the PNGs the app ships.
 *
 * The art is drawn on a 1024 grid. Android's adaptive icon layers are 108dp with
 * only the middle 72dp showing, so those layers widen the view by 256 on each
 * side and keep the art in the middle two thirds.
 */
const BANDS = ['#F3C77A', '#EDAA62', '#E28A4E', '#CF6A3E', '#B5502F'];
const SUN = '#FBE6B0';
const GROUND = '#6E2A18';
const WALLS = '#566131';
const SHADE = '#46502A';
const INK = '#26211E';
const WINDOW = '#FFD98A';
const FLOOR = 790;

const svg = (viewBox, size, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${size}" height="${size}" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

/** The sky in bands, the sun and the ground, reaching `pad` past the 1024 tile on every side. */
function backdrop(pad = 0) {
  const band = FLOOR / BANDS.length;
  let out = BANDS.map((c, i) =>
    `<rect x="${-pad}" y="${i === 0 ? -pad : i * band}" width="${1024 + 2 * pad}" height="${(i === 0 ? pad : 0) + band + 1}" fill="${c}"/>`,
  ).join('');
  out += `<circle cx="512" cy="470" r="300" fill="${SUN}"/>`;
  out += `<rect x="${-pad}" y="${FLOOR}" width="${1024 + 2 * pad}" height="${1024 - FLOOR + pad}" fill="${GROUND}"/>`;
  return out;
}

/** The house, with its window over the door spelling an H. `solid` draws it in one colour, for monochrome icons. */
function house(solid) {
  const c = (color) => solid ?? color;
  let out = `<rect x="640" y="300" width="62" height="150" rx="10" fill="${c(INK)}"/>`;
  out += `<path d="M512 270 L770 470 V790 H254 V470Z" fill="${c(WALLS)}" stroke="${c(WALLS)}" stroke-width="26"/>`;
  if (!solid) out += `<path d="M512 270 L770 470 V790 H512Z" fill="${SHADE}"/>`;
  out += `<path d="M200 500 L512 248 L824 500" stroke="${c(INK)}" stroke-width="58" fill="none"/>`;
  const windowAndDoor =
    `<rect x="437" y="420" width="150" height="124" rx="18" fill="${solid ? '#000' : WINDOW}"/>` +
    `<path d="M437 790 V620 a20 20 0 0 1 20 -20 h110 a20 20 0 0 1 20 20 V790Z" fill="${solid ? '#000' : INK}"/>`;
  if (!solid) return out + windowAndDoor;
  // Monochrome: the window and door are holes, so the system's tint shows the H.
  return `<mask id="hole"><rect x="-512" y="-512" width="2048" height="2048" fill="#fff"/>${windowAndDoor}</mask><g mask="url(#hole)">${out}</g>`;
}

const ADAPTIVE = '-256 -256 1536 1536';

module.exports = {
  /** The whole icon, square and full bleed. iPhone and the web round the corners themselves. */
  icon: (size = 1024) => svg('0 0 1024 1024', size, backdrop(0) + house()),
  /** Android adaptive icon: the sky, sun and ground. */
  androidBackground: (size = 1024) => svg(ADAPTIVE, size, backdrop(256)),
  /** Android adaptive icon: the house, on transparent. */
  androidForeground: (size = 1024) => svg(ADAPTIVE, size, house()),
  /** Android themed (monochrome) icon: the house's outline in white. */
  androidMonochrome: (size = 1024) => svg(ADAPTIVE, size, house('#FFFFFF')),
  /** Notification badge: the house in white, filling the square. */
  badge: (size = 96) => svg('160 160 704 704', size, house('#FFFFFF')),
  colors: { BANDS, SUN, GROUND, WALLS, INK, WINDOW },
};
