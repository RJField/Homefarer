import {
  DAILY_TARGET_INFO, DAILY_TARGETS, LIMIT_INFO, LIMIT_KEYS, WEEKLY_AIM_INFO, WEEKLY_AIMS,
  type DailyTarget, type DietGoals, type LimitKey, type MealMark, type WeeklyAim,
} from "./diet-goals";
import { weekDayOf } from "./meal-times";
import {
  addNutrients, looksEatenOut, looksFried, NO_NUTRIENTS, plantPoints, roundNutrients, titleGroups,
  type RecipeNutrition,
} from "./nutrition";
import type { FoodGroup, Nutrients } from "./nutrition-data";
import type { MealSlot } from "./schemas";

/**
 * A person's week of planned meals, measured against their goals. Plain code
 * on top of the nutrition estimates, so the phone could do it as well as the
 * server. It only knows the planned meals: snacks, drinks and second helpings
 * aren't in it, which is why daily targets are scaled to the meals planned.
 */

export interface DietMeal {
  id: string;
  day: string;
  slot: MealSlot;
  title: string;
  tags: string[];
  /** One serving of the recipe, or null for a meal without one the person can read. */
  nutrition: RecipeNutrition | null;
  /** The person's own mark: a treat (limits don't count it) or skipped (they're not eating it). */
  mark: MealMark | null;
}

/** How much of a day's food each meal is, roughly, for scaling daily targets to the meals planned. */
export const SLOT_SHARE: Record<MealSlot, number> = { breakfast: 0.25, lunch: 0.35, dinner: 0.4 };

export type GoalStatus = "met" | "close" | "under" | "over" | "none";

export interface GoalProgress {
  key: DailyTarget | WeeklyAim;
  kind: "daily" | "weekly";
  label: string;
  emoji: string;
  unit: string;
  direction: "min" | "max";
  /** The person's goal: a full day's for daily targets, the week's for weekly aims. */
  goal: number;
  /** For daily targets, the goal scaled to the meals planned, on average. */
  target: number;
  value: number;
  status: GoalStatus;
}

export interface LimitUse {
  key: LimitKey;
  label: string;
  emoji: string;
  max: number;
  used: number;
  /** Meals that would have counted but were on a cheat day or a treat. */
  excused: number;
  status: "ok" | "at" | "over";
  /** The meals that count, by title, for "which ones?". */
  meals: string[];
}

export interface DietMealFacts {
  id: string;
  slot: MealSlot;
  title: string;
  mark: MealMark | null;
  estimated: boolean;
  kcal: number | null;
  vegPortions: number | null;
  limits: LimitKey[];
  fish: boolean;
  meat: boolean;
  legume: boolean;
  /** Not counted in limits: a cheat day or a treat. */
  excused: boolean;
}

export interface DietDay {
  day: string;
  weekday: number;
  cheat: boolean;
  meals: DietMealFacts[];
  /** What the meals the person eats add up to. */
  nutrients: Nutrients;
  vegPortions: number;
  /** The share of a day the meals cover, 0 to 1, from their slots. */
  share: number;
  meatFree: boolean | null;
}

export type PlateGroup = "veg" | "grains" | "protein" | "dairy" | "extras";

export interface DietWeek {
  from: string;
  to: string;
  days: DietDay[];
  goals: GoalProgress[];
  limits: LimitUse[];
  treats: { allowed: number; used: number };
  plants: { points: number; names: string[] };
  /** Where the week's food comes from by weight, as shares that add up to 1. Empty with nothing estimated. */
  plate: Partial<Record<PlateGroup, number>>;
  /** Per day, on average, over days with estimated meals. */
  average: Nutrients;
  coverage: { meals: number; estimated: number; skipped: number; ingredientsRead: number; ingredients: number };
  score: { met: number; of: number };
  notes: string[];
}

export const PLATE_OF: Record<FoodGroup, PlateGroup | null> = {
  veg: "veg", fruit: "veg", potato: "grains", grain: "grains", wholegrain: "grains", legume: "protein",
  "plant-protein": "protein", "nuts-seeds": "protein", egg: "protein", fish: "protein", poultry: "protein",
  "red-meat": "protein", "processed-meat": "protein", dairy: "dairy", "fat-oil": "extras", sweet: "extras",
  alcohol: "extras", sauce: "extras", "herb-spice": null, other: null,
};

export const PLATE_LABEL: Record<PlateGroup, string> = {
  veg: "Veg and fruit", grains: "Grains and potatoes", protein: "Protein", dairy: "Dairy", extras: "Oils, sauces and sweets",
};

const SWEET_TITLE = ["cake", "dessert", "pudding", "pancake", "waffle", "brownie", "cookie", "crumble", "tart", "ice cream", "doughnut", "muffin", "pie"];

/** The facts of one meal: which limits it touches, and whether it's fish, meat or beans. */
export function mealFacts(meal: DietMeal): Omit<DietMealFacts, "excused"> {
  const n = meal.nutrition;
  const g = (group: FoodGroup) => (n ? (n.groups[group] ?? 0) : 0);
  const fromTitle = new Set(titleGroups(`${meal.title} ${meal.tags.join(" ")}`));
  // Enough of it by weight, or in it without an amount, or (with no recipe) in the meal's name.
  const has = (group: FoodGroup, grams: number) =>
    g(group) >= grams || (n ? (n.unweighed ?? []).includes(group) : fromTitle.has(group));
  const lower = ` ${meal.title.toLowerCase()} ${meal.tags.join(" ").toLowerCase()} `;

  const limits: LimitKey[] = [];
  if (has("red-meat", 20)) limits.push("red-meat");
  if (has("processed-meat", 10)) limits.push("processed-meat");
  if (has("sweet", 15) || SWEET_TITLE.some((w) => lower.includes(` ${w}`))) limits.push("sweet");
  if (looksFried(meal.title, meal.tags)) limits.push("fried");
  if ((g("grain") >= 40 && g("grain") > g("wholegrain")) || (n && g("grain") === 0 && (n.unweighed ?? []).includes("grain"))) limits.push("white-carbs");
  else if (!n && fromTitle.has("grain") && !fromTitle.has("wholegrain")) limits.push("white-carbs");
  if (looksEatenOut(meal.title, meal.tags)) limits.push("eaten-out");
  if (has("alcohol", 5)) limits.push("alcohol");

  return {
    id: meal.id,
    slot: meal.slot,
    title: meal.title,
    mark: meal.mark,
    estimated: n !== null,
    kcal: n ? n.perServing.kcal : null,
    vegPortions: n ? n.vegPortions : null,
    limits: LIMIT_KEYS.filter((k) => limits.includes(k)),
    fish: has("fish", 30),
    meat: has("red-meat", 20) || has("processed-meat", 10) || has("poultry", 30),
    legume: has("legume", 30),
  };
}

function nextDay(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const round1 = (n: number) => Math.round(n * 10) / 10;

function statusOf(direction: "min" | "max", value: number, target: number): GoalStatus {
  if (direction === "min") return value >= target ? "met" : value >= target * 0.8 ? "close" : "under";
  return value <= target ? "met" : value <= target * 1.15 ? "close" : "over";
}

/**
 * The person's 7 days from `from`, against their goals. Meals they marked
 * skipped are left out; treats and cheat days don't count towards limits,
 * and with `skipTargets` not towards daily targets either.
 */
export function dietWeek(from: string, meals: DietMeal[], goals: DietGoals): DietWeek {
  const days = Array.from({ length: 7 }, (_, i) => nextDay(from, i));
  const cheatDays = new Set(goals.cheat.days);
  const skipTargets = goals.cheat.skipTargets;

  let ingredientsRead = 0;
  let ingredients = 0;
  const plantNames = new Set<string>();
  const plateGrams: Partial<Record<PlateGroup, number>> = {};
  const limitMeals = new Map<LimitKey, { used: string[]; excused: number }>();
  let fishMeals = 0;
  let legumeMeals = 0;
  let treatsUsed = 0;
  let estimated = 0;
  let skipped = 0;
  let eaten = 0;

  const out: DietDay[] = days.map((day) => {
    const weekday = weekDayOf(day);
    const cheat = cheatDays.has(weekday);
    const todays = meals.filter((m) => m.day === day);
    let nutrients = { ...NO_NUTRIENTS };
    let veg = 0;
    let share = 0;
    let anyMeat = false;
    let anyMeal = false;
    const facts: DietMealFacts[] = [];

    for (const m of todays) {
      const f = mealFacts(m);
      const excused = cheat || m.mark === "treat";
      facts.push({ ...f, excused });
      if (m.mark === "treat") treatsUsed++;
      if (m.mark === "skipped") {
        skipped++;
        continue;
      }
      eaten++;
      anyMeal = true;
      if (f.meat || f.fish) anyMeat = true;
      if (f.fish) fishMeals++;
      if (f.legume) legumeMeals++;
      for (const k of f.limits) {
        const e = limitMeals.get(k) ?? { used: [], excused: 0 };
        if (excused) e.excused++;
        else e.used.push(m.title);
        limitMeals.set(k, e);
      }
      const n = m.nutrition;
      if (!n) continue;
      estimated++;
      ingredientsRead += n.coverage.read;
      ingredients += n.coverage.of;
      for (const p of n.plants) plantNames.add(p);
      for (const [group, grams] of Object.entries(n.groups) as [FoodGroup, number][]) {
        const plate = PLATE_OF[group];
        if (plate) plateGrams[plate] = (plateGrams[plate] ?? 0) + grams;
      }
      // A treat with skipTargets on, or anything on such a cheat day, stays out of the day's numbers.
      if (skipTargets && excused) continue;
      nutrients = addNutrients(nutrients, n.perServing);
      veg += n.vegPortions;
      share += SLOT_SHARE[m.slot];
    }
    return {
      day, weekday, cheat, meals: facts, nutrients: roundNutrients(nutrients), vegPortions: round1(veg),
      share: Math.min(1, round1(share * 100) / 100), meatFree: anyMeal ? !anyMeat : null,
    };
  });

  // Daily targets: the average day against the target scaled to that day's meals.
  const counted = out.filter((d) => d.share > 0);
  const goalsOut: GoalProgress[] = [];
  for (const key of DAILY_TARGETS) {
    const goal = goals.daily[key];
    if (goal === null) continue;
    const info = DAILY_TARGET_INFO[key];
    if (!counted.length) {
      goalsOut.push({ key, kind: "daily", label: info.label, emoji: info.emoji, unit: info.unit, direction: info.direction, goal, target: 0, value: 0, status: "none" });
      continue;
    }
    const value = counted.reduce((s, d) => s + (key === "vegPortions" ? d.vegPortions : d.nutrients[key]), 0) / counted.length;
    const target = (goal * counted.reduce((s, d) => s + d.share, 0)) / counted.length;
    goalsOut.push({
      key, kind: "daily", label: info.label, emoji: info.emoji, unit: info.unit, direction: info.direction, goal,
      target: key === "kcal" ? Math.round(target) : round1(target), value: key === "kcal" ? Math.round(value) : round1(value),
      status: statusOf(info.direction, value, target),
    });
  }

  const points = plantPoints(plantNames);
  const meatFreeDays = out.filter((d) => d.meatFree === true).length;
  const weeklyValues: Record<WeeklyAim, number> = { plants: points, fishMeals, meatFreeDays, legumeMeals };
  for (const key of WEEKLY_AIMS) {
    const goal = goals.weekly[key];
    if (goal === null) continue;
    const info = WEEKLY_AIM_INFO[key];
    const value = weeklyValues[key];
    goalsOut.push({
      key, kind: "weekly", label: info.label, emoji: info.emoji, unit: info.unit, direction: "min", goal, target: goal, value,
      status: eaten ? statusOf("min", value, goal) : "none",
    });
  }

  const limits: LimitUse[] = LIMIT_KEYS.flatMap((key) => {
    const max = goals.limits[key];
    if (max === undefined) return [];
    const e = limitMeals.get(key) ?? { used: [], excused: 0 };
    const used = e.used.length;
    const info = LIMIT_INFO[key];
    return [{ key, label: info.label, emoji: info.emoji, max, used, excused: e.excused, status: used > max ? "over" : used === max ? "at" : "ok", meals: e.used } satisfies LimitUse];
  });

  const plateTotal = Object.values(plateGrams).reduce((s, v) => s + v, 0);
  const plate: Partial<Record<PlateGroup, number>> = {};
  if (plateTotal > 0) for (const [k, v] of Object.entries(plateGrams) as [PlateGroup, number][]) plate[k] = Math.round((v / plateTotal) * 100) / 100;

  const average = counted.length
    ? roundNutrients(addNutrients(NO_NUTRIENTS, counted.reduce((s, d) => addNutrients(s, d.nutrients), { ...NO_NUTRIENTS }), 1 / counted.length))
    : { ...NO_NUTRIENTS };

  // With nothing eaten there's nothing to score: an empty week keeps every limit, but that isn't a win.
  const scored = goalsOut.filter((g) => g.status !== "none");
  const met = eaten ? scored.filter((g) => g.status === "met").length + limits.filter((l) => l.status !== "over").length : 0;
  const of = eaten ? scored.length + limits.length : 0;

  return {
    from,
    to: days[6]!,
    days: out,
    goals: goalsOut,
    limits,
    treats: { allowed: goals.cheat.treats, used: treatsUsed },
    plants: { points, names: [...plantNames].sort() },
    plate,
    average,
    coverage: { meals: eaten, estimated, skipped, ingredientsRead, ingredients },
    score: { met, of },
    notes: weekNotes(out, goalsOut, limits, points, goals),
  };
}

/** A few friendly lines about the week. They notice things; they don't tell anyone off. */
function weekNotes(days: DietDay[], goals: GoalProgress[], limits: LimitUse[], plants: number, settings: DietGoals): string[] {
  const notes: string[] = [];
  const best = [...days].filter((d) => d.vegPortions > 0).sort((a, b) => b.vegPortions - a.vegPortions)[0];
  if (best && best.vegPortions >= 3) notes.push(`${weekdayName(best.weekday)} is the most colourful day, with ${best.vegPortions} portions of fruit and veg.`);
  const cheat = days.find((d) => d.cheat && d.meals.length);
  if (cheat) notes.push(`${weekdayName(cheat.weekday)} is a cheat day. Enjoy it, it doesn't count against your limits.`);
  const nearly = goals.find((g) => g.status === "close" && g.direction === "min");
  if (nearly) notes.push(`${nearly.label} is nearly there: ${fmt(nearly.value)} of ${fmt(nearly.target)} ${nearly.unit}.`);
  const over = limits.find((l) => l.status === "over");
  if (over) notes.push(`${over.label} is on ${over.used} meals, ${over.used - over.max} more than you'd like. Marking one as a treat makes it count as one.`);
  if (plants >= 30) notes.push(`${plants} different plants this week. That's the 30 a week the gut-health folks talk about!`);
  else if (settings.weekly.plants !== null && plants > 0) notes.push(`${plants} plants so far. A handful of seeds or a new herb adds more.`);
  return notes.slice(0, 3);
}

export function weekdayName(weekday: number): string {
  return ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][weekday - 1] ?? "";
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

/** One week in the trend: the scores without the detail. */
export interface DietTrendWeek {
  from: string;
  met: number;
  of: number;
  plants: number;
  vegPortions: number;
  kcal: number;
  meals: number;
  limitsKept: boolean;
}

export function trendWeek(w: DietWeek): DietTrendWeek {
  const counted = w.days.filter((d) => d.share > 0);
  return {
    from: w.from,
    met: w.score.met,
    of: w.score.of,
    plants: w.plants.points,
    vegPortions: counted.length ? round1(counted.reduce((s, d) => s + d.vegPortions, 0) / counted.length) : 0,
    kcal: w.average.kcal,
    meals: w.coverage.meals,
    limitsKept: w.limits.every((l) => l.status !== "over"),
  };
}

/** Weeks in a row, newest back, with planned meals and every limit kept. */
export function limitStreak(weeks: DietTrendWeek[]): number {
  let n = 0;
  for (const w of [...weeks].sort((a, b) => b.from.localeCompare(a.from))) {
    if (!w.meals) continue;
    if (!w.limitsKept) break;
    n++;
  }
  return n;
}
