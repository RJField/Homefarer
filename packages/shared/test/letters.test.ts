import { describe, expect, it } from "vitest";

import { findQuote, letterItems, letterItemWanted, markQuotes, switchLetterItem, type RawLetterItem } from "../src/letters";

const TEXT = `Dear parents and carers,
Class 3 will visit the city museum on Friday 15
January. We leave at 08:40 and are back by 15:00.
Please send £12 by Wednesday 13th and return the signed form below. Children need a packed lunch, no nuts.`;
const TODAY = "2027-01-04";

const raw = (over: Partial<RawLetterItem>): RawLetterItem => ({
  kind: "chore", title: "Pay £12", detail: null, day: null, weekDay: null, endDay: null, startTime: null, endTime: null,
  location: null, readyBy: false, quotes: ["£12 by Wednesday 13th"], unclear: false, ...over,
});
const one = (over: Partial<RawLetterItem>, today = TODAY) => letterItems([raw(over)], TEXT, today)[0]!;

describe("letter items", () => {
  it("puts something due by a day on the day before", () => {
    expect(one({ day: "2027-01-13", weekDay: 3, readyBy: true })).toMatchObject({ day: "2027-01-12", dueDay: "2027-01-13", checks: [] });
    // Across a month, and never before today.
    expect(one({ day: "2027-02-01", readyBy: true }).day).toBe("2027-01-31");
    expect(one({ day: TODAY, readyBy: true })).toMatchObject({ day: TODAY, dueDay: TODAY, checks: [] });
  });

  it("keeps a chore on its own day, with its time, when it isn't a deadline", () => {
    expect(one({ day: "2027-01-13", startTime: "16:00" })).toMatchObject({ day: "2027-01-13", dueDay: null, startTime: "16:00" });
    expect(one({ day: "2027-01-13", startTime: "16:00", readyBy: true }).startTime).toBeNull();
  });

  it("keeps an event's times, and drops ones that can't be right", () => {
    const trip = { kind: "event" as const, title: "Museum trip", day: "2027-01-15", weekDay: 5, startTime: "08:40", endTime: "15:00" };
    expect(one(trip)).toMatchObject({ day: "2027-01-15", startTime: "08:40", endTime: "15:00", dueDay: null, checks: [] });
    expect(one({ ...trip, endTime: "07:00" })).toMatchObject({ startTime: "08:40", endTime: null });
    expect(one({ ...trip, startTime: "9am" })).toMatchObject({ startTime: null, endTime: null });
    expect(one({ ...trip, endDay: "2027-01-17" })).toMatchObject({ endDay: "2027-01-17", startTime: null, endTime: null });
    expect(one({ ...trip, endDay: "2027-01-10" }).endDay).toBeNull();
  });

  it("flags what needs a second look", () => {
    expect(one({ day: "2027-01-13", weekDay: 4 }).checks).toEqual(["weekday"]);
    expect(one({ day: "2027-02-31" })).toMatchObject({ day: TODAY, checks: ["no_day"] });
    expect(one({ day: "2026-12-01", readyBy: true })).toMatchObject({ day: TODAY, checks: ["past"] });
    expect(one({ day: "2027-01-13", unclear: true }).checks).toEqual(["unclear"]);
    // Words the letter doesn't hold are never shown as its own.
    expect(one({ day: "2027-01-13", quotes: ["£15 by Friday"] })).toMatchObject({ quotes: [], checks: ["no_quote"] });
  });

  it("starts with everything ticked but what's over, or an event with no day", () => {
    expect(letterItemWanted(one({ day: "2027-01-13" }))).toBe(true);
    expect(letterItemWanted(one({}))).toBe(true);
    expect(letterItemWanted(one({ kind: "event" }))).toBe(false);
    expect(letterItemWanted(one({ day: "2026-12-01" }))).toBe(false);
  });

  it("drops empty titles and stops at 20", () => {
    expect(letterItems([raw({ title: " " })], TEXT, TODAY)).toEqual([]);
    expect(letterItems(Array.from({ length: 30 }, () => raw({})), TEXT, TODAY)).toHaveLength(20);
  });

  it("switches between a chore and an event", () => {
    const pay = one({ day: "2027-01-13", readyBy: true });
    expect(switchLetterItem(pay, "event")).toMatchObject({ kind: "event", day: "2027-01-13", dueDay: null });
    const trip = one({ kind: "event", day: "2027-01-15", startTime: "08:40", endTime: "15:00", location: "Museum" });
    expect(switchLetterItem(trip, "chore")).toMatchObject({ kind: "chore", day: "2027-01-15", startTime: "08:40", endTime: null, location: null });
  });
});

describe("the letter's own words", () => {
  it("finds them across line breaks, capitals and quote marks, as whole words", () => {
    const at = findQuote(TEXT, "City museum on Friday 15 January")!;
    expect(TEXT.slice(...at)).toBe("city museum on Friday 15\nJanuary");
    expect(findQuote("Don’t forget", "don't")).toEqual([0, 5]);
    expect(findQuote("information form", "form")).toEqual([12, 16]);
    expect(findQuote("£12 (cash)", "(cash)")).toEqual([4, 10]);
    expect(findQuote(TEXT, "  ")).toBeNull();
  });

  it("marks them without losing or repeating any text", () => {
    const parts = markQuotes(TEXT, ["£12 by Wednesday 13th", "Wednesday 13th and return", "08:40", "not there"]);
    expect(parts.map((p) => p.text).join("")).toBe(TEXT);
    expect(parts.filter((p) => p.marked).map((p) => p.text)).toEqual(["08:40", "£12 by Wednesday 13th", " and return"]);
  });
});
