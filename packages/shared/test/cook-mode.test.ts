import { describe, expect, it } from "vitest";

import { clockLabel, COOK_SCENES, cookPages, timerName, stepIngredients, stepScene, stepTimer, whoCooks } from "../src/cook-mode";
import { cookCast, cookSceneShapes } from "../src/cook-scenes";
import { defaultAvatar } from "../src/avatar";

describe("cookPages", () => {
  it("checks first, then prep, a break, the cooking and the meal", () => {
    const pages = cookPages({ prepSteps: ["Slice the garlic.", "Pick the basil."], steps: ["Fry.", "Serve."] });
    expect(pages.map((p) => p.kind)).toEqual(["check", "step", "step", "break", "step", "step", "done"]);
    const cooking = pages[4];
    expect(cooking).toMatchObject({ phase: "cook", index: 0, of: 2, number: 2 });
  });

  it("leaves out the break when there's no prep", () => {
    expect(cookPages({ prepSteps: [], steps: ["Fry."] }).map((p) => p.kind)).toEqual(["check", "step", "done"]);
  });
});

describe("stepTimer", () => {
  it("finds the time a step mentions", () => {
    expect(stepTimer("Add the tomatoes and simmer for 15 minutes.")).toEqual({ seconds: 900, label: "15 min" });
    expect(stepTimer("Bake for 1 hour 20 minutes")).toEqual({ seconds: 4800, label: "1 hr 20 min" });
    expect(stepTimer("Roast for 1½ hours")?.seconds).toBe(5400);
    expect(stepTimer("Rest for an hour")?.seconds).toBe(3600);
    expect(stepTimer("Whisk for 30 seconds")).toEqual({ seconds: 30, label: "30 sec" });
  });

  it("times the longer end of a range", () => {
    expect(stepTimer("Cook for 10-12 mins until golden")?.seconds).toBe(720);
    expect(stepTimer("Cook for 10 to 12 minutes")?.seconds).toBe(720);
  });

  it("leaves steps without a time alone", () => {
    expect(stepTimer("Serve with basil and parmesan.")).toBeNull();
    expect(stepTimer("Use 2 cans of tomatoes")).toBeNull();
  });
});

describe("clockLabel", () => {
  it("counts down in minutes and seconds", () => {
    expect(clockLabel(702)).toBe("11:42");
    expect(clockLabel(3900)).toBe("1:05:00");
    expect(clockLabel(-3)).toBe("0:00");
  });
});

describe("stepIngredients", () => {
  const ingredients = [
    { name: "spaghetti" },
    { name: "olive oil" },
    { name: "garlic cloves" },
    { name: "canned tomatoes" },
    { name: "basil bunch" },
    { name: "parmesan" },
    { name: "salted butter" },
  ];

  it("finds what a step uses", () => {
    expect(stepIngredients("Warm the oil and garlic in a wide pan.", ingredients)).toEqual([1, 2]);
    expect(stepIngredients("Add the tomatoes, crush them with a spoon.", ingredients)).toEqual([3]);
    expect(stepIngredients("Pick the basil leaves.", ingredients)).toEqual([4]);
    expect(stepIngredients("Serve with basil and parmesan.", ingredients)).toEqual([4, 5]);
  });

  it("doesn't take a describing word for the thing", () => {
    expect(stepIngredients("Bring a pot of salted water to the boil.", ingredients)).toEqual([]);
  });
});

describe("stepScene", () => {
  it("picks a scene from what the step says to do", () => {
    expect(stepScene("Slice the garlic.", "prep")).toBe("chop");
    expect(stepScene("Put a large pot of salted water on to boil.", "prep")).toBe("simmer");
    expect(stepScene("Simmer for 15 minutes.", "cook")).toBe("simmer");
    expect(stepScene("Bake for 25 minutes.", "cook")).toBe("waiting");
    expect(stepScene("Serve with basil and parmesan.", "cook")).toBe("dinner");
  });
});

describe("whoCooks", () => {
  const household = ["robin", "sam", "alex"];
  it("is whoever has the cooking chore", () => {
    expect(whoCooks({ cook: { choreId: "c", assigneeIds: ["sam"] } } as never, household, "robin")).toBe("sam");
  });
  it("is you when you're one of several on it", () => {
    expect(whoCooks({ cook: { assigneeIds: ["sam", "robin"] } }, household, "robin")).toBe("robin");
  });
  it("is you without a meal, or with nobody on the chore", () => {
    expect(whoCooks(null, household, "robin")).toBe("robin");
    expect(whoCooks({ cook: { assigneeIds: [] } }, household, "alex")).toBe("alex");
  });
});

describe("cook scenes", () => {
  const cast = [
    { id: "robin", name: "Robin", avatar: defaultAvatar("adult", "robin") },
    { id: "alex", name: "Alex", avatar: defaultAvatar("kid", "alex") },
    { id: "biscuit", name: "Biscuit", avatar: defaultAvatar("dog", "biscuit") },
  ];
  const tint = { wall: "#FFF", tile: "#EEE", ground: "#DDD", outline: "#CCC", ink: "#333", night: false };

  it("puts the cook first and the pets in their places", () => {
    const c = cookCast(cast, "alex", "recipe")!;
    expect(c.cook.kind).toBe("kid");
    expect(c.others).toHaveLength(1);
    expect(c.floorPet?.kind).toBe("dog");
    expect(c.perchPet).toBeNull();
    expect(c.names).toEqual(["Alex", "Robin", "Biscuit"]);
  });

  it("has no cast for someone who isn't in the household", () => {
    expect(cookCast(cast, "stranger", "recipe")).toBeNull();
    expect(cookCast(cast, "biscuit", "recipe")).toBeNull();
  });

  it("draws every scene, for a household of one too", () => {
    const alone = cookCast(cast.slice(0, 1), "robin", "recipe")!;
    for (const scene of COOK_SCENES) {
      expect(cookSceneShapes(scene, cookCast(cast, "robin", "r")!, tint).length).toBeGreaterThan(5);
      expect(cookSceneShapes(scene, alone, tint).length).toBeGreaterThan(5);
    }
  });
});

describe("timerName", () => {
  const ingredients = [{ name: "spaghetti" }, { name: "canned tomatoes" }, { name: "garlic cloves" }];
  it("names a timer after what's cooking", () => {
    expect(timerName("Add the tomatoes and simmer for 15 minutes.", ingredients, 5)).toBe("Tomatoes");
    expect(timerName("Cook the spaghetti for 10 minutes.", ingredients, 6)).toBe("Spaghetti");
    expect(timerName("Bake for 45 minutes.", ingredients, 8)).toBe("Oven");
    expect(timerName("Rest for 5 minutes.", ingredients, 2)).toBe("Step 3");
  });
  it("tells two timers with the same name apart by their step", () => {
    expect(timerName("Simmer the tomatoes for 5 minutes.", ingredients, 6, ["Tomatoes"])).toBe("Tomatoes, step 7");
  });
});

describe("cookPages and the oven", () => {
  it("puts turning the oven on first in the prep", () => {
    const pages = cookPages({ prepSteps: ["Chop."], steps: ["Preheat the oven to 200°C.", "Roast for 40 minutes."] });
    const steps = pages.filter((p) => p.kind === "step");
    expect(steps.map((p) => [p.phase, p.text])).toEqual([["prep", "Preheat the oven to 200°C."], ["prep", "Chop."], ["cook", "Roast for 40 minutes."]]);
  });
});
