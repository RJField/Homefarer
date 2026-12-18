import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { setAi } from "../src/ai/current";
import { aiForHousehold } from "../src/ai/household";
import { AiLimitReached, resetAiLimits, takeAiCall } from "../src/ai/limit";
import { db } from "../src/db";
import { fakeAi, household, signUp } from "./helpers";

afterEach(() => {
  setAi(null);
  resetAiLimits();
});

describe("the hourly AI cap", () => {
  it("allows a person their calls for the hour, then refuses until the oldest is an hour old", () => {
    const start = Date.now();
    for (let i = 0; i < 3; i++) takeAiCall("p1", 3, start + i);
    expect(() => takeAiCall("p1", 3, start + 10)).toThrow(AiLimitReached);
    // Someone else in the house has their own allowance.
    expect(() => takeAiCall("p2", 3, start + 10)).not.toThrow();
    expect(() => takeAiCall("p1", 3, start + 60 * 60 * 1000 + 1)).not.toThrow();
  });

  it("never refuses when the cap is 0", () => {
    for (let i = 0; i < 500; i++) takeAiCall("p3", 0);
  });

  it("counts calls through the AI a person is given, and refuses with a plain reason", async () => {
    setAi(fakeAi(async () => ({ ok: true })));
    const person = await signUp("Ai-cap");
    const home = await household([[person, "owner"]]);
    const ai = (await aiForHousehold(db, home, person.id))!;
    const ask = () => ai.structured({ system: "", text: "hi", schema: z.object({ ok: z.boolean() }) });
    for (let i = 0; i < 60; i++) await ask();
    await expect(ask()).rejects.toThrow(/a lot in the last hour/);
    // Only asking whether AI is on doesn't count against anyone.
    expect(await aiForHousehold(db, home)).not.toBeNull();
  });
});
