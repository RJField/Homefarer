import { z } from "zod";

/**
 * A person's diet and health goals, in the Kitchen. Everything here is
 * private to them unless they choose to share it with their household, so
 * whoever cooks can see "Sam is cutting down on salt".
 *
 * - Daily targets: energy, protein, fibre, salt, sugar, saturated fat and
 *   portions of fruit and veg. Each is optional.
 * - Weekly aims: plant variety, fish, meat-free days, beans and lentils.
 * - Limits: how many meals a week may have red meat, sweet things, fried food
 *   and so on.
 * - Cheat days and treats: days of the week, and a number of meals, where
 *   limits (and, if they like, targets) take a break. Guilt-free by design.
 *
 * Nothing here is medical advice. The presets lean on public guidance
 * (reference intakes on UK food labels, "5 a day", "30 plants a week").
 */

export const DAILY_TARGETS = ["kcal", "protein", "fibre", "vegPortions", "salt", "sugar", "satFat"] as const;
export type DailyTarget = (typeof DAILY_TARGETS)[number];

export const WEEKLY_AIMS = ["plants", "fishMeals", "meatFreeDays", "legumeMeals"] as const;
export type WeeklyAim = (typeof WEEKLY_AIMS)[number];

export const LIMIT_KEYS = ["red-meat", "processed-meat", "sweet", "fried", "white-carbs", "eaten-out", "alcohol"] as const;
export type LimitKey = (typeof LIMIT_KEYS)[number];

export interface GoalInfo {
  label: string;
  /** "min": more is better, up to the target. "max": stay under it. */
  direction: "min" | "max";
  unit: string;
  /** Allowed range in the editor. */
  range: [number, number];
  step: number;
  emoji: string;
  /** One line on why it matters. */
  why: string;
}

export const DAILY_TARGET_INFO: Record<DailyTarget, GoalInfo> = {
  kcal: { label: "Energy", direction: "max", unit: "kcal", range: [1000, 4000], step: 50, emoji: "🔥", why: "A day's food energy. Planned meals only, so snacks aren't in it." },
  protein: { label: "Protein", direction: "min", unit: "g", range: [20, 250], step: 5, emoji: "💪", why: "Keeps you full and helps muscles recover." },
  fibre: { label: "Fibre", direction: "min", unit: "g", range: [10, 60], step: 1, emoji: "🌾", why: "Most people eat about 20 g; 30 g is the usual aim." },
  vegPortions: { label: "Fruit and veg", direction: "min", unit: "portions", range: [1, 12], step: 1, emoji: "🥕", why: "80 g is a portion. Beans and lentils count once a day." },
  salt: { label: "Salt", direction: "max", unit: "g", range: [1, 10], step: 0.5, emoji: "🧂", why: "6 g a day is the usual upper limit for adults." },
  sugar: { label: "Sugar", direction: "max", unit: "g", range: [10, 150], step: 5, emoji: "🍬", why: "All sugars, fruit and milk included. 90 g is the label reference." },
  satFat: { label: "Saturated fat", direction: "max", unit: "g", range: [5, 50], step: 1, emoji: "🧈", why: "Butter, cheese, cream and fatty meat. 20 g is the label reference." },
};

export const WEEKLY_AIM_INFO: Record<WeeklyAim, GoalInfo> = {
  plants: { label: "Different plants", direction: "min", unit: "plants", range: [5, 60], step: 1, emoji: "🌈", why: "Veg, fruit, grains, beans, nuts and seeds. Herbs and spices count a quarter." },
  fishMeals: { label: "Fish meals", direction: "min", unit: "meals", range: [1, 14], step: 1, emoji: "🐟", why: "Two a week, one of them oily, is the usual advice." },
  meatFreeDays: { label: "Meat-free days", direction: "min", unit: "days", range: [1, 7], step: 1, emoji: "🌱", why: "Days with no meat or fish in any planned meal." },
  legumeMeals: { label: "Beans and lentils", direction: "min", unit: "meals", range: [1, 14], step: 1, emoji: "🫘", why: "Cheap protein and lots of fibre." },
};

export const LIMIT_INFO: Record<LimitKey, Omit<GoalInfo, "direction" | "unit"> & { conflict: string }> = {
  "red-meat": { label: "Red meat", conflict: "red meat", range: [0, 14], step: 1, emoji: "🥩", why: "Beef, lamb and pork. Many guides say three meals a week at most." },
  "processed-meat": { label: "Processed meat", conflict: "bacon, ham or sausage", range: [0, 14], step: 1, emoji: "🥓", why: "Bacon, ham, sausages and salami." },
  sweet: { label: "Sweet treats", conflict: "something sweet", range: [0, 21], step: 1, emoji: "🍰", why: "Meals with sugar, syrup, chocolate or cake in them." },
  fried: { label: "Fried food", conflict: "fried food", range: [0, 14], step: 1, emoji: "🍟", why: "Read from the meal's name and tags: fried, chips, tempura, schnitzel." },
  "white-carbs": { label: "White carbs", conflict: "white pasta, rice or bread", range: [0, 21], step: 1, emoji: "🍝", why: "White pasta, rice and bread, so wholegrain gets a turn." },
  "eaten-out": { label: "Takeaways and eating out", conflict: "a takeaway", range: [0, 14], step: 1, emoji: "🥡", why: "Meals planned as a takeaway or a meal out." },
  alcohol: { label: "Cooking with alcohol", conflict: "wine, beer or spirits", range: [0, 14], step: 1, emoji: "🍷", why: "Recipes with wine, beer or spirits in them." },
};

const target = (key: DailyTarget | WeeklyAim, info: GoalInfo) =>
  z.number().min(info.range[0]).max(info.range[1]).nullable().describe(key);

export const dietGoalsSchema = z.object({
  /** The preset it started from, or null once changed by hand. */
  preset: z.string().max(32).nullable(),
  daily: z.object(Object.fromEntries(DAILY_TARGETS.map((k) => [k, target(k, DAILY_TARGET_INFO[k])])) as Record<DailyTarget, z.ZodNullable<z.ZodNumber>>),
  weekly: z.object(Object.fromEntries(WEEKLY_AIMS.map((k) => [k, target(k, WEEKLY_AIM_INFO[k])])) as Record<WeeklyAim, z.ZodNullable<z.ZodNumber>>),
  /** Meals a week, at most, for each limit set. */
  limits: z.partialRecord(z.enum(LIMIT_KEYS), z.number().int().min(0).max(21)),
  cheat: z.object({
    /** Weekdays, Monday 1 to Sunday 7, that are cheat days. At most two. */
    days: z.array(z.number().int().min(1).max(7)).max(2),
    /** Meals a week that can be marked a treat, on any day. */
    treats: z.number().int().min(0).max(7),
    /** On cheat days and treats, daily targets don't count either, not just limits. */
    skipTargets: z.boolean(),
  }),
  /** Who sees these goals: just you, or your household too. */
  share: z.enum(["private", "household"]),
});
export type DietGoals = z.infer<typeof dietGoalsSchema>;

const NO_DAILY: DietGoals["daily"] = { kcal: null, protein: null, fibre: null, vegPortions: null, salt: null, sugar: null, satFat: null };
const NO_WEEKLY: DietGoals["weekly"] = { plants: null, fishMeals: null, meatFreeDays: null, legumeMeals: null };

export const NO_DIET_GOALS: DietGoals = {
  preset: null,
  daily: NO_DAILY,
  weekly: NO_WEEKLY,
  limits: {},
  cheat: { days: [], treats: 0, skipTargets: false },
  share: "private",
};

export function hasDietGoals(g: DietGoals | null | undefined): g is DietGoals {
  if (!g) return false;
  return Object.values(g.daily).some((v) => v !== null) || Object.values(g.weekly).some((v) => v !== null) || Object.keys(g.limits).length > 0;
}

export interface DietPreset {
  key: string;
  label: string;
  emoji: string;
  blurb: string;
  goals: Pick<DietGoals, "daily" | "weekly" | "limits">;
}

/** Ready-made starting points. Picking one fills in the goals; everything can be changed after. */
export const DIET_PRESETS: DietPreset[] = [
  {
    key: "balanced",
    label: "Balanced",
    emoji: "⚖️",
    blurb: "The label reference intakes, 5 a day and fish twice a week.",
    goals: {
      daily: { ...NO_DAILY, kcal: 2000, fibre: 30, vegPortions: 5, salt: 6, sugar: 90, satFat: 20 },
      weekly: { ...NO_WEEKLY, fishMeals: 2, plants: 20 },
      limits: { "red-meat": 3, "processed-meat": 1 },
    },
  },
  {
    key: "plants",
    label: "More plants",
    emoji: "🌱",
    blurb: "30 plants a week, three meat-free days and beans twice.",
    goals: {
      daily: { ...NO_DAILY, fibre: 35, vegPortions: 7 },
      weekly: { ...NO_WEEKLY, plants: 30, meatFreeDays: 3, legumeMeals: 2 },
      limits: { "red-meat": 1, "processed-meat": 0 },
    },
  },
  {
    key: "heart",
    label: "Heart-friendly",
    emoji: "❤️",
    blurb: "Less salt and saturated fat, oily fish, and plenty of fibre.",
    goals: {
      daily: { ...NO_DAILY, salt: 5, satFat: 15, fibre: 30, vegPortions: 5 },
      weekly: { ...NO_WEEKLY, fishMeals: 2, legumeMeals: 2 },
      limits: { "red-meat": 2, "processed-meat": 0, fried: 1 },
    },
  },
  {
    key: "protein",
    label: "Strong and active",
    emoji: "💪",
    blurb: "More protein and energy for training days, without the junk.",
    goals: {
      daily: { ...NO_DAILY, kcal: 2600, protein: 130, fibre: 30, vegPortions: 5 },
      weekly: { ...NO_WEEKLY, fishMeals: 2 },
      limits: { fried: 1, sweet: 3 },
    },
  },
  {
    key: "lighter",
    label: "Lighter",
    emoji: "🪶",
    blurb: "A gentle energy cap, more veg, and fewer takeaways and fried food.",
    goals: {
      daily: { ...NO_DAILY, kcal: 1700, protein: 90, vegPortions: 6, sugar: 70 },
      weekly: { ...NO_WEEKLY, plants: 20 },
      limits: { fried: 1, "eaten-out": 1, sweet: 2, "white-carbs": 4 },
    },
  },
  {
    key: "sugar",
    label: "Less sugar",
    emoji: "🍬",
    blurb: "Fewer sweet meals and a lower sugar line, with wholegrain swaps.",
    goals: {
      daily: { ...NO_DAILY, sugar: 60, fibre: 30 },
      weekly: { ...NO_WEEKLY },
      limits: { sweet: 2, "white-carbs": 4 },
    },
  },
];

/** Goals from a preset, keeping the person's own cheat days and sharing. */
export function applyPreset(current: DietGoals, key: string): DietGoals {
  const p = DIET_PRESETS.find((x) => x.key === key);
  if (!p) return current;
  return { ...current, preset: p.key, daily: { ...p.goals.daily }, weekly: { ...p.goals.weekly }, limits: { ...p.goals.limits } };
}

export const markMealSchema = z.object({ mark: z.enum(["treat", "skipped"]).nullable() });
export type MealMark = "treat" | "skipped";
