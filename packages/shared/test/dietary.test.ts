import { describe, expect, it } from "vitest";
import { dietaryNeedsSchema, findDietaryConflicts, type DietaryNeeds } from "../src/dietary";

const needs = (groups: string[], ingredients: string[] = [], strict = true): DietaryNeeds =>
  dietaryNeedsSchema.parse({ groups: groups.map((key) => ({ key, strict })), ingredients: ingredients.map((name) => ({ name })) });

const clashes = (groups: string[], ingredients: string[]) => findDietaryConflicts(needs(groups), ingredients).flatMap((c) => c.ingredients);

describe("dietary conflicts", () => {
  it("finds meat for vegetarians, in plurals and with accents removed", () => {
    expect(clashes(["vegetarian"], ["Chicken thighs", "onion", "Anchovies", "Crème fraîche"])).toEqual(["Chicken thighs", "Anchovies"]);
  });

  it("doesn't trip over look-alike words", () => {
    expect(clashes(["egg"], ["eggplant", "aubergine"])).toEqual([]);
    expect(clashes(["tree_nut"], ["nutmeg", "coconut milk", "butternut squash", "peanuts"])).toEqual([]);
    expect(clashes(["dairy"], ["coconut milk", "peanut butter", "butter beans", "cream of tartar", "oat milk"])).toEqual([]);
    expect(clashes(["gluten"], ["rice noodles", "almond flour", "gluten-free spaghetti", "buckwheat", "cornflour"])).toEqual([]);
    expect(clashes(["shellfish"], ["oyster mushrooms"])).toEqual([]);
    expect(clashes(["no_alcohol"], ["red wine vinegar", "ginger beer"])).toEqual([]);
    expect(clashes(["no_pork"], ["chicken sausages"])).toEqual([]);
    expect(clashes(["vegetarian"], ["vegan sausages"])).toEqual([]);
  });

  it("catches the usual hidden ones", () => {
    expect(clashes(["gluten"], ["soy sauce", "panko breadcrumbs", "spaghetti"])).toEqual(["soy sauce", "panko breadcrumbs", "spaghetti"]);
    expect(clashes(["vegetarian"], ["Worcestershire sauce", "fish sauce"])).toHaveLength(2);
    expect(clashes(["vegan"], ["honey", "butter", "eggs"])).toHaveLength(3);
    expect(clashes(["halal"], ["dry white wine", "bacon"])).toHaveLength(2);
    expect(clashes(["peanut"], ["Erdnüsse"])).toHaveLength(1);
  });

  it("flags kosher meals that mix meat and dairy, but not either alone", () => {
    expect(clashes(["kosher"], ["beef mince", "onion"])).toEqual([]);
    expect(clashes(["kosher"], ["parmesan", "spaghetti"])).toEqual([]);
    expect(clashes(["kosher"], ["beef mince", "parmesan"])).toEqual(["beef mince", "parmesan"]);
  });

  it("matches the person's own ingredients, singular or plural", () => {
    const c = findDietaryConflicts(needs([], ["Mushrooms", "coriander"]), ["200 g mushroom", "fresh coriander leaves", "lime"]);
    expect(c.map((x) => [x.label, x.ingredients])).toEqual([["Mushrooms", ["200 g mushroom"]], ["coriander", ["fresh coriander leaves"]]]);
    expect(c.every((x) => !x.strict)).toBe(true);
  });

  it("leaves an avoided ingredient's oil alone unless the person names the oil", () => {
    expect(findDietaryConflicts(needs([], ["olives"]), ["olive oil"])).toEqual([]);
    expect(findDietaryConflicts(needs([], ["olives"]), ["black olives"])).toHaveLength(1);
    expect(findDietaryConflicts(needs([], ["sesame oil"]), ["toasted sesame oil"])).toHaveLength(1);
  });

  it("puts musts before preferences, and says what clashes", () => {
    const n = dietaryNeedsSchema.parse({ groups: [{ key: "peanut" }], ingredients: [{ name: "onion" }] });
    const c = findDietaryConflicts(n, ["onion", "peanut butter"]);
    expect(c.map((x) => [x.label, x.strict])).toEqual([["peanuts", true], ["onion", false]]);
  });

  it("keeps each group and ingredient once, and refuses unknown groups", () => {
    const n = dietaryNeedsSchema.parse({ groups: [{ key: "vegan" }, { key: "vegan", strict: false }], ingredients: [{ name: "Olive" }, { name: "olives" }] });
    expect(n.groups).toEqual([{ key: "vegan", strict: true }]);
    expect(n.ingredients).toHaveLength(1);
    expect(dietaryNeedsSchema.safeParse({ groups: [{ key: "paleo" }] }).success).toBe(false);
  });
});
