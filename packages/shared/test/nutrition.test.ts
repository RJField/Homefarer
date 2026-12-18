import { describe, expect, it } from "vitest";

import { applyPreset, dietGoalsSchema, hasDietGoals, NO_DIET_GOALS, type DietGoals } from "../src/diet-goals";
import { dietWeek, limitStreak, mealFacts, trendWeek, type DietMeal } from "../src/diet-week";
import { parseIngredientLine } from "../src/ingredients";
import { FOODS } from "../src/nutrition-data";
import { ingredientGrams, looksEatenOut, looksFried, matchFood, plantPoints, recipeNutrition, titleGroups } from "../src/nutrition";

const lines = (...l: string[]) => l.map(parseIngredientLine);

describe("matchFood", () => {
  it("prefers the longest name", () => {
    expect(matchFood("extra virgin olive oil")?.names[0]).toBe("olive oil");
    expect(matchFood("sweet potatoes")?.names[0]).toBe("sweet potato");
    expect(matchFood("chicken stock")?.names[0]).toBe("stock");
    expect(matchFood("peanut butter")?.names[0]).toBe("peanut butter");
    expect(matchFood("tinned butter beans")?.group).toBe("legume");
    expect(matchFood("coconut milk")?.names[0]).toBe("coconut milk");
    expect(matchFood("black pepper")?.group).toBe("herb-spice");
    expect(matchFood("red pepper")?.group).toBe("veg");
  });

  it("reads plurals, accents and German", () => {
    expect(matchFood("Tomatoes")?.names[0]).toBe("tomato");
    expect(matchFood("crème fraîche")?.names[0]).toBe("sour cream");
    expect(matchFood("Kichererbsen")?.names[0]).toBe("chickpea");
    expect(matchFood("Zwiebeln")?.names[0]).toBe("onion");
  });

  it("knows nothing about made-up things", () => {
    expect(matchFood("unicorn dust")).toBeNull();
  });

  it("has sensible numbers in every row", () => {
    for (const f of FOODS) {
      const n = f.per100g;
      // Energy roughly from the macros, allowing for alcohol and fibre.
      expect(n.sugar).toBeLessThanOrEqual(n.carbs + 0.01);
      expect(n.satFat).toBeLessThanOrEqual(n.fat + 0.01);
      expect(n.protein + n.carbs + n.fat).toBeLessThanOrEqual(101);
    }
  });
});

describe("ingredientGrams", () => {
  const g = (line: string) => {
    const ing = parseIngredientLine(line);
    return ingredientGrams(ing, matchFood(ing.name));
  };
  it("weighs, measures and counts", () => {
    expect(g("200 g spaghetti")).toBe(200);
    expect(g("1 kg potatoes")).toBe(1000);
    expect(g("2 onions")).toBe(300);
    expect(g("3 cloves garlic")).toBe(15);
    expect(g("1 can chickpeas")).toBe(240);
    expect(Math.round(g("2 tbsp olive oil")!)).toBe(27);
    expect(g("a pinch of salt")).toBeCloseTo(0.4);
  });
  it("gives a little for to-taste and nothing for the unknown", () => {
    expect(g("salt")).toBe(1);
    expect(g("olive oil, for drizzling")).toBe(5);
    expect(g("chicken")).toBeNull();
  });
});

describe("recipeNutrition", () => {
  const chilli = recipeNutrition(
    lines("500 g beef mince", "1 onion", "2 cloves garlic", "1 can kidney beans", "400 g chopped tomatoes", "1 tsp cumin", "1 tbsp olive oil", "salt"),
    4,
  );

  it("estimates one serving", () => {
    // 500 g mince alone is 1250 kcal, so a quarter of the pot is well over 300.
    expect(chilli.perServing.kcal).toBeGreaterThan(400);
    expect(chilli.perServing.kcal).toBeLessThan(600);
    expect(chilli.perServing.protein).toBeGreaterThan(25);
    expect(chilli.perServing.fibre).toBeGreaterThan(4);
  });

  it("knows the groups and the plants", () => {
    expect(chilli.groups["red-meat"]).toBe(125);
    expect(chilli.plants).toEqual(["cumin", "garlic", "kidney bean", "onion", "chopped tomato"].sort());
    expect(chilli.vegPortions).toBeGreaterThan(1);
  });

  it("says what it couldn't read", () => {
    const r = recipeNutrition(lines("2 dragon fruit", "100 g rice", "some broccoli"), 2);
    expect(r.coverage).toEqual({ read: 1, of: 3, missing: ["dragon fruit", "some broccoli"] });
  });

  it("counts herbs as a quarter plant", () => {
    expect(plantPoints(["onion", "basil", "cumin", "carrot"])).toBe(2.5);
  });
});

describe("meal words", () => {
  it("spots fried food and takeaways", () => {
    expect(looksFried("Fish and chips", [])).toBe(true);
    expect(looksFried("Chicken stir fry", [])).toBe(false);
    expect(looksFried("Pasta bake", ["fried"])).toBe(true);
    expect(looksEatenOut("Pizza night", [])).toBe(true);
    expect(looksEatenOut("Takeaway", [])).toBe(true);
    expect(looksEatenOut("Homemade pizza", [])).toBe(false);
  });
  it("reads groups from a title", () => {
    expect(titleGroups("Salmon with new potatoes")).toEqual(expect.arrayContaining(["fish", "potato"]));
  });
});

// ---- The week -----------------------------------------------------------------------------

const MON = "2026-12-14";
const day = (n: number) => `2026-12-${String(14 + n).padStart(2, "0")}`;
let id = 0;
function meal(n: number, title: string, ingredients: string[] | null, extra: Partial<DietMeal> = {}): DietMeal {
  return {
    id: `m${id++}`,
    day: day(n),
    slot: "dinner",
    title,
    tags: [],
    nutrition: ingredients ? recipeNutrition(lines(...ingredients), 4) : null,
    mark: null,
    ...extra,
  };
}

const chilli = ["500 g beef mince", "1 onion", "1 can kidney beans", "400 g chopped tomatoes"];
const salmon = ["4 salmon fillets", "800 g new potatoes", "300 g broccoli", "1 lemon"];
const dal = ["300 g dried lentils", "1 onion", "2 carrots", "200 g spinach", "1 tsp turmeric", "1 tbsp oil"];

function goals(change: Partial<DietGoals> = {}): DietGoals {
  return { ...applyPreset(NO_DIET_GOALS, "balanced"), ...change };
}

describe("dietWeek", () => {
  const week = [
    meal(0, "Chilli", chilli),
    meal(1, "Salmon and potatoes", salmon),
    meal(2, "Dal", dal),
    meal(3, "Chilli again", chilli),
    meal(4, "Burgers", ["500 g beef mince", "4 bread rolls"]),
    meal(5, "Pizza night", null),
    meal(6, "Roast pork", ["1 kg pork shoulder", "1 kg potatoes", "4 carrots"]),
  ];

  it("counts limits, fish and meat-free days", () => {
    const w = dietWeek(MON, week, goals());
    const red = w.limits.find((l) => l.key === "red-meat")!;
    expect(red.used).toBe(4);
    expect(red.status).toBe("over");
    expect(w.goals.find((g) => g.key === "fishMeals")).toMatchObject({ value: 1, status: "under" });
    expect(w.days.map((d) => d.meatFree)).toEqual([false, false, true, false, false, true, false]);
  });

  it("lets a cheat day and a treat off the limits", () => {
    const marked = week.map((m) => (m.title === "Burgers" ? { ...m, mark: "treat" as const } : m));
    // Sunday is the cheat day.
    const w = dietWeek(MON, marked, goals({ cheat: { days: [7], treats: 1, skipTargets: false } }));
    const red = w.limits.find((l) => l.key === "red-meat")!;
    expect(red).toMatchObject({ used: 2, excused: 2, status: "ok" });
    expect(w.treats).toEqual({ allowed: 1, used: 1 });
    expect(w.days[6]!.cheat).toBe(true);
  });

  it("leaves skipped meals out", () => {
    const marked = week.map((m) => (m.title === "Chilli again" ? { ...m, mark: "skipped" as const } : m));
    const w = dietWeek(MON, marked, goals());
    expect(w.limits.find((l) => l.key === "red-meat")!.used).toBe(3);
    expect(w.coverage.skipped).toBe(1);
    expect(w.days[3]!.share).toBe(0);
  });

  it("scales daily targets to the meals planned", () => {
    const w = dietWeek(MON, week, goals());
    const kcal = w.goals.find((g) => g.key === "kcal")!;
    // Dinners only: 40% of 2000.
    expect(kcal.target).toBe(800);
    expect(kcal.goal).toBe(2000);
  });

  it("keeps cheat-day meals out of the targets when asked", () => {
    const g = goals({ cheat: { days: [1], treats: 0, skipTargets: true } });
    const w = dietWeek(MON, week, g);
    expect(w.days[0]!.share).toBe(0);
    expect(w.days[0]!.nutrients.kcal).toBe(0);
  });

  it("adds up plants and the plate", () => {
    const w = dietWeek(MON, week, goals());
    expect(w.plants.points).toBeGreaterThanOrEqual(9);
    const total = Object.values(w.plate).reduce((s, v) => s + v, 0);
    expect(total).toBeGreaterThan(0.97);
    expect(total).toBeLessThan(1.03);
    expect(w.score.of).toBeGreaterThan(0);
  });

  it("works with no goals and no meals", () => {
    const w = dietWeek(MON, [], NO_DIET_GOALS);
    expect(w.goals).toEqual([]);
    expect(w.limits).toEqual([]);
    expect(w.score).toEqual({ met: 0, of: 0 });
    expect(w.days).toHaveLength(7);
  });

  it("reads limits from a title with no recipe", () => {
    expect(mealFacts(meal(0, "Fish and chips", null)).limits).toContain("fried");
    expect(mealFacts(meal(0, "Fish and chips", null)).fish).toBe(true);
  });

  it("counts a streak of weeks within limits", () => {
    const kept = trendWeek(dietWeek(MON, [meal(0, "Dal", dal)], goals()));
    const broke = trendWeek(dietWeek(MON, week, goals()));
    expect(limitStreak([{ ...broke, from: "2026-11-30" }, { ...kept, from: "2026-12-07" }, kept])).toBe(2);
  });
});

describe("goals", () => {
  it("validates and knows when there are none", () => {
    expect(dietGoalsSchema.safeParse(goals()).success).toBe(true);
    expect(dietGoalsSchema.safeParse({ ...goals(), daily: { ...goals().daily, salt: 50 } }).success).toBe(false);
    expect(hasDietGoals(NO_DIET_GOALS)).toBe(false);
    expect(hasDietGoals(goals())).toBe(true);
  });
  it("keeps cheat days and sharing when a preset is picked", () => {
    const mine: DietGoals = { ...NO_DIET_GOALS, cheat: { days: [6], treats: 2, skipTargets: true }, share: "household" };
    const p = applyPreset(mine, "plants");
    expect(p.cheat).toEqual(mine.cheat);
    expect(p.share).toBe("household");
    expect(p.weekly.plants).toBe(30);
  });
});
