import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import {
  askText, createContactSchema, createTextRequestSchema, phoneSchema, textReplySchema, timeZoneSchema,
  type MyTextPhone, type OutsideContact, type TextRequest,
} from "@homefarer/shared";
import { and, asc, eq, inArray, isNotNull, ne } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { loadAccess, viewersOf } from "../access";
import type { AppEnv } from "../app";
import { manages } from "../chores/rules";
import type { Db } from "../db";
import { systemDb } from "../db/request";
import { householdEvent, member, memberPhone, organization, outsideContact, textMessage, textPicture, textRequest, user } from "../db/schema";
import { env } from "../env";
import { notify } from "../live";
import { textChannel } from "../text/channel";
import { handleIncoming } from "../text/incoming";
import { callOffText, firstName, isOver, nudgeTime, type TextRequestRow } from "../text/requests";
import { hasStopped, inBackground, OFF, queueText, STOPPED } from "../text/send";
import { textUse } from "../text/settings";

type Viewer = AppEnv["Variables"]["viewer"];

const ADULTS = "Only an adult can text people outside the household";
const problemIn = (e: z.ZodError, fallback: string) => e.issues.find((i) => i.code === "custom")?.message ?? fallback;

function householdOf(viewer: Viewer): { id: string; adult: boolean } | null {
  const [first] = viewer.memberships;
  return first ? { id: first[0], adult: manages(first[1]) } : null;
}

const outdated = (r: TextRequestRow, e: { day: string; startTime: string | null }) =>
  (r.status === "waiting" || r.status === "yes") && (r.day !== e.day || r.startTime !== e.startTime);

/** Who has been asked to help with each event, for the calendar. */
export async function helpersFor(db: Db, events: { id: string; day: string; startTime: string | null }[]) {
  const rows = events.length === 0 ? [] : await db.select().from(textRequest).where(inArray(textRequest.eventId, events.map((e) => e.id))).orderBy(asc(textRequest.createdAt));
  return (e: { id: string; day: string; startTime: string | null }) =>
    rows.filter((r) => r.eventId === e.id).map((r) => ({ id: r.id, name: r.contactName, status: r.status, outdated: outdated(r, e) }));
}

/** A request this person can see, with its event; RLS and the event's own sharing both apply. */
async function loadRequest(db: Db, viewer: Viewer, id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const r = await db.query.textRequest.findFirst({ where: eq(textRequest.id, id) });
  const ev = r && (await db.query.householdEvent.findFirst({ where: eq(householdEvent.id, r.eventId) }));
  if (!r || !ev || !(await loadAccess(db, viewer, "event", ev)).view) return null;
  return { r, ev };
}

async function requestsOf(db: Db, ev: typeof householdEvent.$inferSelect): Promise<TextRequest[]> {
  const rows = await db.select().from(textRequest).where(eq(textRequest.eventId, ev.id)).orderBy(asc(textRequest.createdAt));
  if (rows.length === 0) return [];
  const messages = await db
    .select({
      id: textMessage.id, requestId: textMessage.requestId, direction: textMessage.direction, body: textMessage.body,
      state: textMessage.state, error: textMessage.error, createdAt: textMessage.createdAt,
    })
    .from(textMessage)
    .where(inArray(textMessage.requestId, rows.map((r) => r.id)))
    .orderBy(asc(textMessage.createdAt));
  const pictures = await db
    .select({ id: textPicture.id, messageId: textPicture.messageId })
    .from(textPicture)
    .innerJoin(textMessage, eq(textMessage.id, textPicture.messageId))
    .where(inArray(textMessage.requestId, rows.map((r) => r.id)))
    .orderBy(asc(textPicture.createdAt));
  return rows.map((r) => ({
    id: r.id, name: r.contactName, status: r.status, outdated: outdated(r, ev), question: r.question,
    nudgeAt: r.nudgeAt?.toISOString() ?? null, nudgedAt: r.nudgedAt?.toISOString() ?? null,
    messages: messages
      .filter((m) => m.requestId === r.id)
      .map((m) => ({ id: m.id, from: m.direction === "in" ? ("them" as const) : ("us" as const), body: m.body, pictures: pictures.filter((p) => p.messageId === m.id).map((p) => ({ id: p.id })), state: m.state, error: m.error, createdAt: m.createdAt.toISOString() })),
  }));
}

/** The number for a request. Only adults can read it. */
const phoneOf = async (db: Db, r: TextRequestRow) => (await db.query.outsideContact.findFirst({ where: eq(outsideContact.id, r.contactId) }))?.phone;

async function askerFor(db: Db, userId: string): Promise<string> {
  const [self] = await db.select({ name: user.name }).from(user).where(eq(user.id, userId));
  return self!.name;
}

/** Asking people outside the household for help with a family event, by text. */
export const textRequests = new Hono<AppEnv>()
  .get("/contacts", async (c) => {
    const { db, viewer } = c.var;
    const home = householdOf(viewer);
    if (!home?.adult) return c.json([] as OutsideContact[]);
    const rows = await db.select().from(outsideContact).where(eq(outsideContact.householdId, home.id)).orderBy(asc(outsideContact.name));
    const texted = await db
      .selectDistinct({ contactId: textRequest.contactId })
      .from(textMessage)
      .innerJoin(textRequest, eq(textRequest.id, textMessage.requestId))
      .where(and(eq(textRequest.householdId, home.id), eq(textMessage.direction, "out"), eq(textMessage.state, "sent")));
    const before = new Set(texted.map((t) => t.contactId));
    const out: OutsideContact[] = [];
    for (const r of rows) out.push({ id: r.id, name: r.name, phone: r.phone, texted: before.has(r.id), stopped: await hasStopped(r.phone, db) });
    return c.json(out);
  })

  .post("/contacts", async (c) => {
    const { db, viewer } = c.var;
    const home = householdOf(viewer);
    if (!home?.adult) return c.json({ error: ADULTS }, 403);
    const input = createContactSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: problemIn(input.error, "Give a name and a phone number") }, 400);
    // Someone at home has the app; asking them by text would also mix up their own conversation.
    const [own] = await systemDb
      .select({ name: user.name })
      .from(memberPhone)
      .innerJoin(member, eq(member.userId, memberPhone.userId))
      .innerJoin(user, eq(user.id, memberPhone.userId))
      .where(and(eq(memberPhone.phone, input.data.phone), isNotNull(memberPhone.verifiedAt), eq(member.organizationId, home.id)));
    if (own) return c.json({ error: `That's ${own.name}'s number, who is in your household` }, 409);
    const [row] = await db.insert(outsideContact).values({ ...input.data, householdId: home.id, addedBy: viewer.userId }).onConflictDoNothing().returning();
    if (!row) return c.json({ error: "You already have someone with that number" }, 409);
    return c.json({ id: row.id, name: row.name, phone: row.phone, texted: false, stopped: await hasStopped(row.phone, db) } satisfies OutsideContact, 201);
  })

  /** Forgets someone, and every text to and from them. */
  .delete("/contacts/:id", async (c) => {
    const { db, viewer } = c.var;
    const id = c.req.param("id");
    const home = householdOf(viewer);
    if (!home?.adult || !z.uuid().safeParse(id).success) return c.json({ error: "Not found" }, 404);
    // Read as the server: an event kept from this person still counts, without saying which.
    const open = await systemDb
      .select()
      .from(textRequest)
      .where(and(eq(textRequest.contactId, id), eq(textRequest.householdId, home.id), inArray(textRequest.status, ["waiting", "yes"])));
    if (open.some((r) => !isOver(r))) return c.json({ error: "They've been asked to help with something coming up. Call that off first." }, 409);
    const gone = await db.delete(outsideContact).where(and(eq(outsideContact.id, id), eq(outsideContact.householdId, home.id))).returning({ id: outsideContact.id });
    return gone.length > 0 ? c.body(null, 204) : c.json({ error: "Not found" }, 404);
  })

  .get("/", async (c) => {
    const { db, viewer } = c.var;
    const id = c.req.query("eventId") ?? "";
    const ev = z.uuid().safeParse(id).success ? await db.query.householdEvent.findFirst({ where: eq(householdEvent.id, id) }) : undefined;
    if (!ev || !(await loadAccess(db, viewer, "event", ev)).view) return c.json({ error: "Not found" }, 404);
    return c.json(await requestsOf(db, ev));
  })

  /** A picture someone texted back, for whoever sees the event. */
  .get("/pictures/:id", async (c) => {
    const { db, viewer } = c.var;
    const id = c.req.param("id");
    const [found] = z.uuid().safeParse(id).success
      ? await db
          .select({ requestId: textMessage.requestId })
          .from(textPicture)
          .innerJoin(textMessage, eq(textMessage.id, textPicture.messageId))
          .where(eq(textPicture.id, id))
      : [];
    if (!found?.requestId || !(await loadRequest(db, viewer, found.requestId))) return c.json({ error: "Not found" }, 404);
    const [picture] = await db.select({ data: textPicture.data, mediaType: textPicture.mediaType }).from(textPicture).where(eq(textPicture.id, id));
    // A stranger's file: shown as a picture and never as a page.
    return c.body(new Uint8Array(picture!.data), 200, {
      "Content-Type": picture!.mediaType, "Cache-Control": "private, max-age=3600", "Content-Security-Policy": "default-src 'none'; sandbox; frame-ancestors 'none'",
    });
  })

  /** Asks someone. The text goes out once the request is saved; how that went shows on the request. */
  .post("/", async (c) => {
    const { db, viewer } = c.var;
    if (!(await textUse(db)).outside) return c.json({ error: OFF }, 409);
    const home = householdOf(viewer);
    if (!home?.adult) return c.json({ error: ADULTS }, 403);
    const input = createTextRequestSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "Pick who to ask, and write what to ask them" }, 400);
    const { eventId, contactId, question, nudge, timeZone } = input.data;
    const ev = await db.query.householdEvent.findFirst({ where: eq(householdEvent.id, eventId) });
    if (!ev || ev.householdId !== home.id || !(await loadAccess(db, viewer, "event", ev)).view) return c.json({ error: "Not found" }, 404);
    const contact = await db.query.outsideContact.findFirst({ where: and(eq(outsideContact.id, contactId), eq(outsideContact.householdId, home.id)) });
    if (!contact) return c.json({ error: "Not found" }, 404);
    if (isOver({ day: ev.day, startTime: ev.startTime, timeZone })) return c.json({ error: "That's already been" }, 409);
    if (await hasStopped(contact.phone, db)) return c.json({ error: STOPPED }, 409);

    const [spoken] = await db
      .select({ id: textMessage.id })
      .from(textMessage)
      .innerJoin(textRequest, eq(textRequest.id, textMessage.requestId))
      .where(and(eq(textRequest.contactId, contact.id), eq(textMessage.direction, "out"), eq(textMessage.state, "sent")))
      .limit(1);
    // Asking the same person about the same event again, such as after it moved, replaces the earlier ask.
    await db
      .update(textRequest)
      .set({ status: "cancelled" })
      .where(and(eq(textRequest.eventId, ev.id), eq(textRequest.contactId, contact.id), ne(textRequest.status, "cancelled")));
    const [household] = await db.select({ name: organization.name }).from(organization).where(eq(organization.id, home.id));
    const [row] = await db
      .insert(textRequest)
      .values({
        householdId: home.id, eventId: ev.id, contactId: contact.id, contactName: contact.name, askedBy: viewer.userId, question,
        day: ev.day, startTime: ev.startTime, timeZone, nudgeAt: nudgeTime(nudge, ev, timeZone),
      })
      .returning();
    await queueText(db, {
      householdId: home.id, phone: contact.phone, place: "request", requestId: row!.id,
      body: askText({ contact: contact.name, asker: await askerFor(db, viewer.userId), household: household!.name, question, introduce: !spoken }),
    });
    return c.json(await requestsOf(db, ev), 201);
  })

  /** Writes back to someone who was asked, such as to answer their question. */
  .post("/:id/messages", async (c) => {
    const { db, viewer } = c.var;
    const found = await loadRequest(db, viewer, c.req.param("id"));
    if (!found) return c.json({ error: "Not found" }, 404);
    if (!manages(viewer.memberships.get(found.r.householdId))) return c.json({ error: ADULTS }, 403);
    const input = textReplySchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "Write a message first" }, 400);
    if (!(await textUse(db)).outside) return c.json({ error: OFF }, 409);
    const phone = await phoneOf(db, found.r);
    if (!phone) return c.json({ error: "Not found" }, 404);
    if (await hasStopped(phone, db)) return c.json({ error: STOPPED }, 409);
    await queueText(db, {
      householdId: found.r.householdId, phone, place: "request", requestId: found.r.id,
      body: `${firstName(await askerFor(db, viewer.userId))}: ${input.data.body}`,
    });
    return c.json(await requestsOf(db, found.ev), 201);
  })

  /** Calls it off, and tells them so. */
  .post("/:id/cancel", async (c) => {
    const { db, viewer } = c.var;
    const found = await loadRequest(db, viewer, c.req.param("id"));
    if (!found) return c.json({ error: "Not found" }, 404);
    if (!manages(viewer.memberships.get(found.r.householdId))) return c.json({ error: ADULTS }, 403);
    const [row] = await db
      .update(textRequest)
      .set({ status: "cancelled" })
      .where(and(eq(textRequest.id, found.r.id), ne(textRequest.status, "cancelled")))
      .returning();
    const phone = await phoneOf(db, found.r);
    // Someone who said no, or for whom it's over, needn't hear about it.
    if (row && phone && found.r.status !== "no" && !isOver(found.r)) {
      await queueText(db, {
        householdId: row.householdId, phone, place: "request", requestId: row.id,
        body: callOffText(row, firstName(await askerFor(db, viewer.userId))),
      });
    }
    notify(await viewersOf(db, "event", found.ev), { type: "events" });
    return c.json(await requestsOf(db, found.ev));
  });

// ---- Your own phone -------------------------------------------------------------------------

const CODE_MS = 10 * 60 * 1000;
const CODE_TRIES = 5;
/** Codes one person can ask for in a day, so nobody uses this to pester a number. */
const CODES_PER_DAY = 5;
const codesAsked = new Map<string, number[]>();
const hashCode = (userId: string, phone: string, code: string) => createHmac("sha256", env.BETTER_AUTH_SECRET).update(`text-code:${userId}:${phone}:${code}`).digest("hex");

async function myPhone(userId: string): Promise<MyTextPhone> {
  const row = await systemDb.query.memberPhone.findFirst({ where: eq(memberPhone.userId, userId) });
  return { phone: row?.phone ?? null, verified: Boolean(row?.verifiedAt), checkin: Boolean(row?.verifiedAt && row.checkinTexts), stopped: row ? await hasStopped(row.phone) : false };
}

/** Linking your own phone, to answer the weekly check-in and the Home assistant by text. Runs outside a request transaction. */
export const myTexts = new Hono<AppEnv>()
  .get("/", async (c) => c.json(await myPhone(c.var.viewer.userId)))

  /** Texts a code to the number, to show it's yours. */
  .post("/", async (c) => {
    const { viewer } = c.var;
    const channel = textChannel();
    if (!channel || !(await textUse()).members) return c.json({ error: OFF }, 409);
    if (viewer.memberships.size === 0) return c.json({ error: "Set up a household first" }, 409);
    const input = z.object({ phone: phoneSchema, timeZone: timeZoneSchema }).safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: problemIn(input.error, "Give your phone number") }, 400);
    const { phone, timeZone } = input.data;
    if (await hasStopped(phone)) return c.json({ error: "That number replied STOP. Text START from it first." }, 409);
    const asked = (codesAsked.get(viewer.userId) ?? []).filter((t) => t > Date.now() - 24 * 60 * 60 * 1000);
    if (asked.length >= CODES_PER_DAY) return c.json({ error: "That's a lot of codes for one day. Try again tomorrow." }, 429);
    codesAsked.set(viewer.userId, [...asked, Date.now()]);

    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    const fresh = {
      phone, timeZone, verifiedAt: null, codeHash: hashCode(viewer.userId, phone, code), codeExpiresAt: new Date(Date.now() + CODE_MS),
      codeTries: 0, checkinTexts: true, checkinTextedFor: null,
    };
    await systemDb.insert(memberPhone).values({ userId: viewer.userId, ...fresh }).onConflictDoUpdate({ target: memberPhone.userId, set: fresh });
    try {
      // Straight through the channel: a code doesn't belong in the saved texts.
      await channel.send(phone, `${code} is your Homefarer code. It lasts 10 minutes. If you didn't ask for it, ignore this text.`);
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : "The text couldn't be sent." }, 502);
    }
    return c.json(await myPhone(viewer.userId));
  })

  .post("/verify", async (c) => {
    const { viewer } = c.var;
    const input = z.object({ code: z.string().trim().regex(/^\d{6}$/) }).safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "Type the 6-digit code" }, 400);
    const ok = await systemDb.transaction(async (tx) => {
      const [row] = await tx.select().from(memberPhone).where(eq(memberPhone.userId, viewer.userId)).for("update");
      if (!row?.codeHash || !row.codeExpiresAt || row.codeExpiresAt < new Date() || row.codeTries >= CODE_TRIES) return null;
      const right = timingSafeEqual(Buffer.from(hashCode(viewer.userId, row.phone, input.data.code)), Buffer.from(row.codeHash));
      if (!right) {
        await tx.update(memberPhone).set({ codeTries: row.codeTries + 1 }).where(eq(memberPhone.userId, viewer.userId));
        return false;
      }
      // A number is one person's: whoever proves they hold it now takes it over.
      await tx.delete(memberPhone).where(and(eq(memberPhone.phone, row.phone), ne(memberPhone.userId, viewer.userId)));
      await tx.update(memberPhone).set({ verifiedAt: new Date(), codeHash: null, codeExpiresAt: null, codeTries: 0 }).where(eq(memberPhone.userId, viewer.userId));
      return true;
    });
    if (ok === null) return c.json({ error: "That code has run out. Ask for a new one." }, 409);
    if (!ok) return c.json({ error: "That code isn't right" }, 400);
    return c.json(await myPhone(viewer.userId));
  })

  .put("/", async (c) => {
    const input = z.object({ checkin: z.boolean() }).safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "Say whether to text the check-in" }, 400);
    await systemDb.update(memberPhone).set({ checkinTexts: input.data.checkin }).where(eq(memberPhone.userId, c.var.viewer.userId));
    return c.json(await myPhone(c.var.viewer.userId));
  })

  /** Unlinks the phone and forgets the conversation. */
  .delete("/", async (c) => {
    const { userId } = c.var.viewer;
    await systemDb.delete(memberPhone).where(eq(memberPhone.userId, userId));
    await systemDb.delete(textMessage).where(eq(textMessage.userId, userId));
    return c.body(null, 204);
  });

// ---- Texts arriving -------------------------------------------------------------------------

/**
 * Where the provider delivers replies. No sign-in: the provider's signature
 * is what counts. Answers straight away and deals with the text afterwards,
 * since the AI can take longer than the provider waits.
 */
export const publicTexts = new Hono().post("/incoming", async (c) => {
  const channel = textChannel();
  if (!channel) return c.json({ error: "Not found" }, 404);
  const got = channel.receive({ headers: c.req.raw.headers, body: await c.req.text() });
  if (got.kind === "refused") return c.json({ error: "Not signed by the texting service" }, 403);
  if (got.kind === "text") inBackground(handleIncoming(got));
  // Twilio reads the answer as instructions: an empty one means "nothing to add".
  if (channel.name === "twilio") return c.body("<Response/>", 200, { "Content-Type": "text/xml" });
  return c.json({ ok: true });
});
