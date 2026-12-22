import { describe, expect, it } from "vitest";

import { defaultAvatar } from "../src/avatar";
import { cookCast, GUESS_STAGES, guessSceneShapes } from "../src/cook-scenes";
import { answerConflicts, fyiText, guessStage } from "../src/recipe-builder";

const noPork = { groups: [{ key: "no_pork", strict: true }], ingredients: [{ name: "Mushrooms", strict: false }] };

describe("answerConflicts", () => {
  it("names the word that clashes", () => {
    expect(answerConflicts(noPork, "Something smoky with bacon")).toMatchObject([{ label: "pork", ingredients: ["bacon"], strict: true }]);
    expect(answerConflicts(noPork, "mushrooms on toast")).toMatchObject([{ group: null, strict: false, ingredients: ["mushrooms"] }]);
  });

  it("leaves alone answers that rule something out, or have nothing in them", () => {
    for (const a of ["No bacon please", "I don't want bacon", "without mushrooms", "Cosy and warm"]) expect(answerConflicts(noPork, a)).toEqual([]);
  });
});

describe("fyiText", () => {
  const sam = { ...answerConflicts(noPork, "bacon")[0]!, userId: "s", name: "Sam" };
  it("says what was asked for and who doesn't eat it", () => {
    expect(fyiText(sam, "r", "answer")).toBe("You asked for bacon, but Sam doesn't eat pork.");
    expect(fyiText(sam, "s", "answer")).toBe("You asked for bacon, but you don't eat pork.");
    expect(fyiText(sam, "r", "dish")).toBe("Sam doesn't eat pork (bacon).");
  });
  it("is softer about a preference", () => {
    const c = { ...answerConflicts(noPork, "mushrooms")[0]!, userId: "s", name: "Sam" };
    expect(fyiText(c, "s", "dish")).toBe("You would rather not have mushrooms.");
  });
});

describe("the guessing scene", () => {
  it("goes from puzzled to got it", () => {
    expect([0, 25, 60, 95, 100].map(guessStage)).toEqual(["puzzled", "warmer", "close", "close", "got_it"]);
  });
  it("draws every stage, also for one person on their own", () => {
    const alone = cookCast([{ id: "a", name: "Ann", avatar: defaultAvatar("adult", "a") }], "a", "x")!;
    const tint = { wall: "#fff", tile: "#eee", ground: "#ddd", outline: "#ccc", ink: "#000", night: false };
    const drawn = GUESS_STAGES.map((s) => JSON.stringify(guessSceneShapes(s, alone, tint)));
    expect(new Set(drawn).size).toBe(4);
    expect(drawn.join()).not.toMatch(/NaN|undefined/);
  });
});
