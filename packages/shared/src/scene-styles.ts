/**
 * The ways a room's scene can be furnished, the extra places the scenes come in, and the seasonal touches that can
 * be laid over any of them. The pictures themselves are painted by `apps/mobile/scripts/scenes`.
 */

/** How the rooms are furnished. Every style keeps the room's walls, so the page under the scene still matches. */
export const ROOM_STYLES = ["classic", "cosy", "busy", "tidy"] as const;
export type RoomStyle = (typeof ROOM_STYLES)[number];

/** The person's choice: one style everywhere, or a different one each day. */
export type RoomStyleChoice = RoomStyle | "daily";

export const ROOM_STYLE_LABELS: Record<RoomStyleChoice, { name: string; description: string }> = {
  classic: { name: "Classic", description: "The fridge, the sofa, the washing machine" },
  cosy: { name: "Cosy", description: "Lamps, plants and pictures on the walls" },
  busy: { name: "Busy", description: "Crates, bookshelves, tools and drawings" },
  tidy: { name: "Tidy", description: "Clean lines and a place for everything" },
  daily: { name: "Mix it up", description: "A different style each day" },
};

/** Places beyond the four rooms, painted the same way: the household stands on the left, the place's things on the right. */
export const SCENE_PLACES = ["hallway", "dining", "garden", "market", "study", "bedroom"] as const;
export type ScenePlace = (typeof SCENE_PLACES)[number];

/** Seasonal touches, painted on a see-through layer to lay over any scene. */
export const SCENE_MOMENTS = ["lights", "bunting", "garland", "leaves", "blossom", "snow"] as const;
export type SceneMoment = (typeof SCENE_MOMENTS)[number];

function hash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return mix(h);
}

/** Stirs a hash so its low bits depend on all of it: FNV's low bits only see the low bits of each letter. */
export function mix(h: number): number {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * The style a room shows. With "daily", each room takes a style from the day and the household, so the rooms
 * differ from each other and change at midnight, but stay put all day and match on everyone's phones.
 */
export function roomStyleFor(choice: RoomStyleChoice, room: string, day: string, seed = ""): RoomStyle {
  if (choice !== "daily") return choice;
  return ROOM_STYLES[hash(`${seed}:${room}:${day}`) % ROOM_STYLES.length]!;
}

/** Where Home's scene is set: the living room, or one of the extra places. */
export type HomeScene = "living" | ScenePlace;

/**
 * Where Home's scene is set on a day. In one style everywhere it's always the living room; when the person mixes it
 * up, it's the living room some days and, on the others, the household is out in the hallway, at the dining table, in
 * the garden, at the market, in the study or the bedroom. Like the styles, it stays put all day and matches on
 * everyone's phones.
 */
export function homeSceneFor(choice: RoomStyleChoice, day: string, seed = ""): HomeScene {
  if (choice !== "daily") return "living";
  const spots: HomeScene[] = ["living", "living", ...SCENE_PLACES];
  return spots[hash(`${seed}:home:${day}`) % spots.length]!;
}

/**
 * The seasonal touch for a day (`YYYY-MM-DD`), or null for none. Winter lights through the holidays, snow in
 * January and February, blossom in spring, leaves in autumn, and the garland for the first three weeks of December.
 * Seasons are the northern hemisphere's unless `south` is set.
 */
export function sceneMomentFor(day: string, south = false): SceneMoment | null {
  const [, m, d] = day.split("-").map(Number) as [number, number, number];
  if ((m === 12 && d >= 21) || (m === 1 && d <= 6)) return "lights";
  if (m === 12) return "garland";
  const month = south ? ((m + 5) % 12) + 1 : m;
  if (month === 1 || month === 2) return "snow";
  if (month >= 3 && month <= 5) return "blossom";
  if (month >= 9 && month <= 11) return "leaves";
  return null;
}
