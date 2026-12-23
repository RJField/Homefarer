import type { LetterReading } from "@homefarer/shared";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { setAi } from "../src/ai/current";
import { readLetter, type AiPhotoLetter } from "../src/ai/letter";
import { AiNoImages, AiUnavailable, type Ai, type AiImage } from "../src/ai/provider";
import { app } from "../src/app";
import { sql } from "../src/db";
import { household, signUp, type TestUser } from "./helpers";

let robin: TestUser, alex: TestUser, loner: TestUser;
beforeAll(async () => {
  [robin, alex, loner] = await Promise.all([signUp("letter-robin"), signUp("letter-alex"), signUp("letter-loner")]);
  await household([[robin, "owner"], [alex, "child"]]);
});
afterEach(() => setAi(null));

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
const TEXT = "Class 3 will visit the city museum on Friday 15 January. We leave at 08:40 and are back by 15:00.\nPlease send £12 by Wednesday 13th.";
const nothing = { detail: null, weekDay: null, endDay: null, startTime: null, endTime: null, location: null, unclear: false };
const answer: AiPhotoLetter = {
  from: "Hillside Primary",
  text: TEXT,
  items: [
    { ...nothing, kind: "event", title: "Museum trip", day: "2027-01-15", weekDay: 5, startTime: "08:40", endTime: "15:00", readyBy: false, quotes: ["city museum on Friday 15 January", "08:40"] },
    { ...nothing, kind: "chore", title: "Pay £12 for the trip", day: "2027-01-13", weekDay: 3, readyBy: true, quotes: ["£12 by Wednesday 13th"] },
  ],
};

function letterAi(reply: () => unknown) {
  const calls: { text: string; system: string; images?: AiImage[]; open: number }[] = [];
  const ai: Ai = {
    name: "fake",
    structured: async ({ text, system, schema, images }) => {
      const [row] = await sql<{ n: number }[]>`
        select count(*)::int as n from pg_stat_activity
        where datname = current_database() and state like 'idle in transaction%'`;
      calls.push({ text, system, images, open: row!.n });
      return schema.parse(reply());
    },
  };
  return { ai, calls };
}

async function upload(user: TestUser | null, pages = [jpeg], today = "2027-01-04"): Promise<Response> {
  const form = new FormData();
  form.append("today", today);
  pages.forEach((p, n) => form.append("page", new File([new Uint8Array(p)], `page-${n + 1}.jpg`, { type: "image/jpeg" })));
  return app.request("/api/letters/read/photos", {
    method: "POST",
    headers: { Origin: "http://localhost:3000", ...(user ? { Cookie: user.cookie } : {}) },
    body: form,
  });
}

describe("reading a letter", () => {
  it("finds the event and the chore, and saves nothing", async () => {
    const { ai, calls } = letterAi(() => answer);
    setAi(ai);
    const res = await upload(robin, [jpeg, jpeg]);
    expect(res.status).toBe(200);
    const body = (await res.json()) as LetterReading;
    expect(body).toMatchObject({ from: "Hillside Primary", text: TEXT });
    expect(body.items).toMatchObject([
      { kind: "event", title: "Museum trip", day: "2027-01-15", startTime: "08:40", endTime: "15:00", checks: [] },
      { kind: "chore", title: "Pay £12 for the trip", day: "2027-01-12", dueDay: "2027-01-13", checks: [] },
    ]);
    // The model gets the pages, today and the rules, and nobody's name. No transaction is held while it reads.
    expect(calls).toHaveLength(1);
    expect(calls[0]!.images).toHaveLength(2);
    expect(calls[0]!.text).toContain("Mon 2027-01-04");
    expect(calls[0]!.text + calls[0]!.system).not.toMatch(/letter-robin|letter-alex/);
    expect(calls[0]!.open).toBe(0);
    expect(await (await robin.request("/api/chores")).json()).toEqual([]);
    expect(await (await robin.request("/api/events?from=2027-01-01&to=2027-01-31")).json()).toEqual([]);
  });

  it("reads a letter that's already text, such as an email, the same way", async () => {
    const { text: _, ...fromText } = answer;
    const { ai, calls } = letterAi(() => fromText);
    const reading = await readLetter(ai, { text: `${TEXT}\n` }, "2027-01-04");
    expect(reading).toMatchObject({ text: TEXT, items: [{ title: "Museum trip" }, { day: "2027-01-12", quotes: ["£12 by Wednesday 13th"] }] });
    expect(calls[0]!.images).toBeUndefined();
    expect(calls[0]!.text).toContain(TEXT);
  });

  it("answers with no items when the letter asks for nothing, and says when there's no letter", async () => {
    setAi(letterAi(() => ({ ...answer, items: [] })).ai);
    expect(await (await upload(robin)).json()).toMatchObject({ items: [], text: TEXT });
    setAi(letterAi(() => ({ from: null, text: " ", items: [] })).ai);
    const res = await upload(robin);
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ code: "no_letter" });
  });

  it("is for adults in a household", async () => {
    const { ai, calls } = letterAi(() => answer);
    setAi(ai);
    expect((await upload(alex)).status).toBe(403);
    expect((await upload(loner)).status).toBe(400);
    expect((await upload(null)).status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it("says what went wrong", async () => {
    const off = await upload(robin);
    expect([off.status, await off.json()]).toMatchObject([422, { code: "ai_off" }]);
    setAi(letterAi(() => { throw new AiNoImages(); }).ai);
    const blind = await upload(robin);
    expect([blind.status, await blind.json()]).toMatchObject([422, { code: "ai_no_images" }]);
    setAi(letterAi(() => { throw new AiUnavailable("The AI took too long to answer"); }).ai);
    const down = await upload(robin);
    expect([down.status, await down.json()]).toMatchObject([502, { code: "ai_failed" }]);
    const notPhoto = await upload(robin, [new TextEncoder().encode("%PDF-1.7 hello there")]);
    expect(notPhoto.status).toBe(400);
  });
});
