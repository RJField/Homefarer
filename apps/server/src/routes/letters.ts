import { daySchema } from "@homefarer/shared";
import { Hono } from "hono";

import type { AppEnv } from "../app";
import { aiForViewer } from "../ai/household";
import { readLetter } from "../ai/letter";
import { manages } from "../chores/rules";
import { asUser } from "../db/request";
import { pagePhotos, photosFailure } from "../recipes/photos";

/**
 * Reads a letter into chores and calendar events to check. Nothing is saved
 * here, not the photos, the letter's text or what was found: the app adds
 * what the person accepts through /api/chores and /api/events, with their
 * usual rules. Runs outside a transaction, since the AI takes a while.
 */
export const letters = new Hono<AppEnv>()
  /** From photos of its pages (form fields "page", in order). `today` is the app's own day. */
  .post("/read/photos", async (c) => {
    const { viewer } = c.var;
    // Chores are for the owner and adults to set up, so reading a letter into them is too.
    const role = [...viewer.memberships.values()][0];
    if (!role) return c.json({ error: "Chores need a household" }, 400);
    if (!manages(role)) return c.json({ error: "Only an adult can set up chores" }, 403);
    const sent = await pagePhotos(c.req.raw, "letter");
    if ("error" in sent) return c.json({ error: sent.error }, sent.status);
    const today = daySchema.safeParse(sent.form.get("today")).data ?? new Date().toISOString().slice(0, 10);
    const ai = await asUser(viewer.userId, (tx) => aiForViewer(tx, viewer));
    if (!ai) return c.json({ error: "Reading a letter needs AI, and it's turned off for your household.", code: "ai_off" }, 422);
    let reading;
    try {
      reading = await readLetter(ai, { images: sent.images }, today);
    } catch (e) {
      const { status, ...failure } = photosFailure(ai, "reading a letter", e);
      return c.json(failure, status);
    }
    if (!reading) {
      return c.json({ error: "No letter found in these photos. Check they show the whole page, in good light.", code: "no_letter" }, 422);
    }
    return c.json(reading);
  });
