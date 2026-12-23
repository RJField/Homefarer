import { createEventSchema, eventRangeSchema, eventTimesProblem, updateEventSchema } from "@homefarer/shared";
import { and, asc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { loadAccess, viewersOf, visibleTo } from "../access";
import type { AppEnv } from "../app";
import { background, familyEventChanged } from "../calendar/sync";
import { pullFamilyChanges } from "../calendar/two-way";
import type { Db } from "../db";
import { calendarLink, householdEvent, itemShare, member } from "../db/schema";
import { notify } from "../live";
import { helpersOfRemoved } from "../text/requests";
import { helpersFor } from "./texts";

const ITEM_TYPE = "event";
type FamilyEvent = typeof householdEvent.$inferSelect;
type Viewer = AppEnv["Variables"]["viewer"];
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

async function parse<T extends z.ZodType>(schema: T, req: Request): Promise<z.infer<T> | z.ZodError> {
  const body = await req.json().catch(() => undefined);
  const result = schema.safeParse(body);
  return result.success ? result.data : result.error;
}

async function loadEvent(db: Db, id: string) {
  if (!z.uuid().safeParse(id).success) return undefined;
  return db.query.householdEvent.findFirst({ where: eq(householdEvent.id, id) });
}

async function announce(db: Db, ev: FamilyEvent) {
  notify(await viewersOf(db, ITEM_TYPE, ev), { type: "events" });
}

/** Everyone in `sharedWith` must belong to the household; returns the ones who don't. */
async function outsiders(db: Db, householdId: string, userIds: string[]): Promise<string[]> {
  if (userIds.length === 0) return [];
  const rows = await db
    .select({ userId: member.userId })
    .from(member)
    .where(and(eq(member.organizationId, householdId), inArray(member.userId, userIds)));
  const inside = new Set(rows.map((r) => r.userId));
  return userIds.filter((id) => !inside.has(id));
}

async function present(db: Db, viewer: Viewer, events: FamilyEvent[]) {
  const picked = events.filter((e) => e.visibility === "members").map((e) => e.id);
  const shares =
    picked.length === 0
      ? []
      : await db
          .select({ itemId: itemShare.itemId, userId: itemShare.userId })
          .from(itemShare)
          .where(and(eq(itemShare.itemType, ITEM_TYPE), inArray(itemShare.itemId, picked)));
  const helpers = await helpersFor(db, events);
  const out = [];
  for (const e of events) {
    const access = await loadAccess(db, viewer, ITEM_TYPE, e);
    out.push({
      id: e.id,
      title: e.title,
      day: e.day,
      endDay: e.endDay,
      startTime: e.startTime,
      endTime: e.endTime,
      location: e.location,
      notes: e.notes,
      visibility: e.visibility,
      sharedWith: shares.filter((s) => s.itemId === e.id).map((s) => s.userId),
      ownerId: e.ownerId,
      canEdit: access.edit,
      canManage: access.manage,
      helpers: helpers(e),
    });
  }
  return out;
}

async function setShares(db: Db | Tx, eventId: string, visibility: FamilyEvent["visibility"], sharedWith: string[]) {
  await db.delete(itemShare).where(and(eq(itemShare.itemType, ITEM_TYPE), eq(itemShare.itemId, eventId)));
  if (visibility === "members" && sharedWith.length > 0) {
    await db.insert(itemShare).values([...new Set(sharedWith)].map((userId) => ({ itemType: ITEM_TYPE, itemId: eventId, userId })));
  }
}

/**
 * The family calendar. Events are shared with the household by default and
 * can be kept to picked members or to oneself; the same access rules as
 * every other item apply, and each person's Google calendar gets only what
 * they can see.
 */
export const events = new Hono<AppEnv>()
  /** Events touching any day from `from` to `to`, all-day ones first each day. */
  .get("/", async (c) => {
    const { db, viewer } = c.var;
    const range = eventRangeSchema.safeParse({ from: c.req.query("from"), to: c.req.query("to") });
    if (!range.success) return c.json({ error: "Give from and to as dates, at most 62 days apart" }, 400);
    // Take in what the person changed in Google since last time, after this answer: waiting on Google here would
    // hold this request's database connection the whole time. Anything that changes reaches the app as a live update.
    const link = await db.query.calendarLink.findFirst({ where: eq(calendarLink.userId, viewer.userId) });
    if (link) background(async (systemDb) => void (await pullFamilyChanges(systemDb, link)));
    const rows = await db
      .select()
      .from(householdEvent)
      .where(
        and(
          visibleTo(db, viewer, ITEM_TYPE, householdEvent),
          lte(householdEvent.day, range.data.to),
          gte(sql`coalesce(${householdEvent.endDay}, ${householdEvent.day})`, range.data.from),
        ),
      )
      .orderBy(asc(householdEvent.day), sql`${householdEvent.startTime} asc nulls first`, asc(householdEvent.createdAt));
    return c.json(await present(db, viewer, rows));
  })

  .get("/:id", async (c) => {
    const { db, viewer } = c.var;
    const ev = await loadEvent(db, c.req.param("id"));
    if (!ev || !(await loadAccess(db, viewer, ITEM_TYPE, ev)).view) return c.json({ error: "Not found" }, 404);
    return c.json((await present(db, viewer, [ev]))[0]);
  })

  .post("/", async (c) => {
    const { db, viewer } = c.var;
    const input = await parse(createEventSchema, c.req.raw);
    if (input instanceof z.ZodError) return c.json({ error: z.treeifyError(input) }, 400);
    const { sharedWith, visibility, ...fields } = input;

    const householdId = [...viewer.memberships.keys()][0] ?? null;
    if (visibility !== "private" && !householdId) return c.json({ error: "Sharing needs a household" }, 400);
    if (householdId && (await outsiders(db, householdId, sharedWith)).length > 0) {
      return c.json({ error: "Only people in the household can be picked" }, 400);
    }

    const row = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(householdEvent)
        .values({ ...fields, endDay: fields.endDay === fields.day ? null : fields.endDay, ownerId: viewer.userId, householdId, visibility })
        .returning();
      await setShares(tx, created!.id, visibility, sharedWith);
      return created!;
    });
    await announce(db, row);
    familyEventChanged(row);
    return c.json((await present(db, viewer, [row]))[0], 201);
  })

  /** Changes an event. Anyone who can see it can change the details; who sees it is for the owner or an adult. */
  .patch("/:id", async (c) => {
    const { db, viewer } = c.var;
    const ev = await loadEvent(db, c.req.param("id"));
    const access = ev && (await loadAccess(db, viewer, ITEM_TYPE, ev));
    if (!ev || !access?.view) return c.json({ error: "Not found" }, 404);
    if (!access.edit) return c.json({ error: "Not allowed" }, 403);
    const input = await parse(updateEventSchema, c.req.raw);
    if (input instanceof z.ZodError) return c.json({ error: z.treeifyError(input) }, 400);
    const { sharedWith, visibility, ...fields } = input;

    const sharingChanges = visibility !== undefined || sharedWith !== undefined;
    if (sharingChanges && !access.manage) return c.json({ error: "Only an adult can change who sees it" }, 403);
    if (visibility && visibility !== "private" && !ev.householdId) return c.json({ error: "Sharing needs a household" }, 400);
    if (sharedWith && ev.householdId && (await outsiders(db, ev.householdId, sharedWith)).length > 0) {
      return c.json({ error: "Only people in the household can be picked" }, 400);
    }

    const next = { ...ev, ...fields };
    if (next.endDay === next.day) next.endDay = null;
    const problem = eventTimesProblem(next);
    if (problem) return c.json({ error: { properties: { [problem.path]: { errors: [problem.message] } } } }, 400);

    // Who could see it before, while the old share list still exists.
    const before = await viewersOf(db, ITEM_TYPE, ev);
    const row = await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(householdEvent)
        .set({
          title: next.title, day: next.day, endDay: next.endDay, startTime: next.startTime, endTime: next.endTime,
          location: next.location, notes: next.notes, ...(visibility ? { visibility } : {}),
        })
        .where(eq(householdEvent.id, ev.id))
        .returning();
      if (sharingChanges) {
        let keep = sharedWith;
        if (keep === undefined) {
          const rows = await tx.select({ userId: itemShare.userId }).from(itemShare).where(and(eq(itemShare.itemType, ITEM_TYPE), eq(itemShare.itemId, ev.id)));
          keep = rows.map((r) => r.userId);
        }
        await setShares(tx, ev.id, updated!.visibility, keep);
      }
      return updated!;
    });
    const now = await viewersOf(db, ITEM_TYPE, row);
    notify(new Set([...before, ...now]), { type: "events" });
    familyEventChanged(row, { before: ev, viewers: before });
    return c.json((await present(db, viewer, [row]))[0]);
  })

  .delete("/:id", async (c) => {
    const { db, viewer } = c.var;
    const ev = await loadEvent(db, c.req.param("id"));
    const access = ev && (await loadAccess(db, viewer, ITEM_TYPE, ev));
    if (!ev || !access?.view) return c.json({ error: "Not found" }, 404);
    if (!access.manage) return c.json({ error: "Only an adult can remove it" }, 403);
    // Worked out before the delete, while the share list still exists.
    const viewers = await viewersOf(db, ITEM_TYPE, ev);
    // Anyone texted for help hears that it's off.
    const tellHelpers = await helpersOfRemoved(db, ev.id);
    await db.transaction(async (tx) => {
      await tx.delete(householdEvent).where(eq(householdEvent.id, ev.id));
      await tx.delete(itemShare).where(and(eq(itemShare.itemType, ITEM_TYPE), eq(itemShare.itemId, ev.id)));
    });
    notify(viewers, { type: "events" });
    familyEventChanged(ev, { removed: true, viewers });
    tellHelpers();
    return c.body(null, 204);
  });
