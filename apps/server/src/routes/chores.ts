import {
  choreCommentSchema,
  choreDayUpdateSchema,
  choreDays,
  choreFallsOn,
  choreRangeSchema,
  createChoreSchema,
  daySchema,
  nextChoreDay,
  updateChoreSchema,
  type Role,
} from "@homefarer/shared";
import { and, asc, count, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import type { AppEnv } from "../app";
import { choreChanged } from "../calendar/sync";
import { ensureMealChores } from "../chores/meal-chores";
import type { Db } from "../db";
import { chore, choreAssignment, choreComment, choreDay, householdPet, member } from "../db/schema";
import { notify } from "../live";

type Chore = typeof chore.$inferSelect;
type Viewer = AppEnv["Variables"]["viewer"];

const manages = (role: Role | undefined) => role === "owner" || role === "adult";

async function parse<T extends z.ZodType>(schema: T, req: Request): Promise<z.infer<T> | z.ZodError> {
  const body = await req.json().catch(() => undefined);
  const result = schema.safeParse(body);
  return result.success ? result.data : result.error;
}

/** Today in the server's clock, as a fallback when the app doesn't say. */
const serverToday = () => new Date().toISOString().slice(0, 10);

async function loadChore(db: Db, viewer: Viewer, id: string): Promise<Chore | undefined> {
  if (!z.uuid().safeParse(id).success) return undefined;
  const row = await db.query.chore.findFirst({ where: eq(chore.id, id) });
  return row && viewer.memberships.has(row.householdId) ? row : undefined;
}

async function announce(db: Db, householdId: string) {
  const rows = await db.select({ userId: member.userId }).from(member).where(eq(member.organizationId, householdId));
  notify(
    rows.map((r) => r.userId),
    { type: "chores" },
  );
}

/** Problems with who the chore is for: the assignee must live there, the pet must be the household's. */
async function checkPeople(db: Db, householdId: string, fields: { assigneeId?: string | null; petId?: string | null }): Promise<string | null> {
  if (fields.assigneeId) {
    const [m] = await db
      .select({ userId: member.userId })
      .from(member)
      .where(and(eq(member.organizationId, householdId), eq(member.userId, fields.assigneeId)));
    if (!m) return "Only people in the household can be picked";
  }
  if (fields.petId) {
    const [p] = await db
      .select({ id: householdPet.id })
      .from(householdPet)
      .where(and(eq(householdPet.householdId, householdId), eq(householdPet.id, fields.petId)));
    if (!p) return "That pet isn't in the household";
  }
  return null;
}

/** Whether the viewer may set how a time went: the person doing it, the owner and adults, or anyone while nobody is assigned. */
function canSetStatus(viewer: Viewer, c: Chore, assigneeId: string | null): boolean {
  return assigneeId === null || assigneeId === viewer.userId || manages(viewer.memberships.get(c.householdId));
}

/** Who does one time of a chore: that time's own person if one was picked, else the chore's usual person. */
async function assigneeOn(db: Db, c: Chore, day: string): Promise<{ assigneeId: string | null; reassigned: boolean }> {
  const [a] = await db
    .select({ assigneeId: choreAssignment.assigneeId })
    .from(choreAssignment)
    .where(and(eq(choreAssignment.choreId, c.id), eq(choreAssignment.day, day)));
  return a ? { assigneeId: a.assigneeId, reassigned: true } : { assigneeId: c.assigneeId, reassigned: false };
}

function presentChore(viewer: Viewer, c: Chore, today: string) {
  return {
    id: c.id,
    title: c.title,
    notes: c.notes,
    startDay: c.startDay,
    time: c.time,
    repeat: c.repeat ?? null,
    assigneeId: c.assigneeId,
    petId: c.petId,
    /** For a meal's chore slot: the meal, and whether it's cooking or cleaning up. */
    mealId: c.mealId,
    mealRole: c.mealRole,
    /** The next time it comes up, today included; null once a one-off chore is past. */
    nextDay: nextChoreDay(c, today),
    canManage: manages(viewer.memberships.get(c.householdId)),
  };
}

/**
 * Every time the chores come up from `from` to `to`, with how each went and
 * who does it: the chore's usual person, unless that time has its own.
 */
async function daysOf(db: Db, viewer: Viewer, chores: Chore[], from: string, to: string) {
  if (chores.length === 0) return [];
  const ids = chores.map((c) => c.id);
  const [states, comments, assignments] = await Promise.all([
    db
      .select()
      .from(choreDay)
      .where(and(inArray(choreDay.choreId, ids), gte(choreDay.day, from), lte(choreDay.day, to))),
    db
      .select({ choreId: choreComment.choreId, day: choreComment.day, n: count() })
      .from(choreComment)
      .where(and(inArray(choreComment.choreId, ids), gte(choreComment.day, from), lte(choreComment.day, to)))
      .groupBy(choreComment.choreId, choreComment.day),
    db
      .select()
      .from(choreAssignment)
      .where(and(inArray(choreAssignment.choreId, ids), gte(choreAssignment.day, from), lte(choreAssignment.day, to))),
  ]);
  const key = (choreId: string, day: string) => `${choreId}/${day}`;
  const state = new Map(states.map((s) => [key(s.choreId, s.day), s]));
  const counts = new Map(comments.map((c) => [key(c.choreId, c.day), c.n]));
  const own = new Map(assignments.map((a) => [key(a.choreId, a.day), a.assigneeId]));
  const out = [];
  for (const c of chores) {
    for (const day of choreDays(c, from, to)) {
      const s = state.get(key(c.id, day));
      const reassigned = own.has(key(c.id, day));
      const assigneeId = reassigned ? own.get(key(c.id, day))! : c.assigneeId;
      out.push({
        choreId: c.id,
        day,
        title: c.title,
        time: c.time,
        petId: c.petId,
        mealId: c.mealId,
        mealRole: c.mealRole,
        assigneeId,
        /** The chore's usual person, and whether this time has someone else (or nobody) instead. */
        usualAssigneeId: c.assigneeId,
        reassigned,
        /** Repeating chores can have a different person each time; one-off ones change on the chore. */
        repeats: c.repeat !== null,
        status: s?.status ?? "open",
        statusBy: s?.statusBy ?? null,
        statusAt: s?.statusAt?.toISOString() ?? null,
        comments: counts.get(key(c.id, day)) ?? 0,
        canSetStatus: canSetStatus(viewer, c, assigneeId),
      });
    }
  }
  // By day, then any-time chores before timed ones, then by name.
  return out.sort((a, b) => a.day.localeCompare(b.day) || (a.time ?? "").localeCompare(b.time ?? "") || a.title.localeCompare(b.title));
}

async function oneDay(db: Db, viewer: Viewer, c: Chore, day: string) {
  const [d] = await daysOf(db, viewer, [c], day, day);
  const comments = await db
    .select({ id: choreComment.id, authorId: choreComment.authorId, body: choreComment.body, createdAt: choreComment.createdAt })
    .from(choreComment)
    .where(and(eq(choreComment.choreId, c.id), eq(choreComment.day, day)))
    .orderBy(asc(choreComment.createdAt));
  return {
    ...d!,
    notes: c.notes,
    repeat: c.repeat ?? null,
    startDay: c.startDay,
    comments: comments.map((m) => ({ ...m, createdAt: m.createdAt.toISOString(), mine: m.authorId === viewer.userId })),
  };
}

/**
 * Chores and maintenance. Chores belong to the household: everyone sees them
 * all and can comment; the owner and adults set them up and pick who does
 * each. The person doing a chore marks how it went, and it shows in their
 * Google calendar when they connected one.
 */
export const chores = new Hono<AppEnv>()
  /** The household's chores, soonest first. `today` is the app's own day, for "next time". */
  .get("/", async (c) => {
    const { db, viewer } = c.var;
    const households = [...viewer.memberships.keys()];
    if (households.length === 0) return c.json([]);
    const today = daySchema.safeParse(c.req.query("today")).data ?? serverToday();
    // A meal's cooking and clean-up slots come with the meal; they're on the plan and in /days, not here.
    const rows = await db
      .select()
      .from(chore)
      .where(and(inArray(chore.householdId, households), isNull(chore.mealId)))
      .orderBy(asc(chore.title));
    const out = rows.map((r) => presentChore(viewer, r, today));
    // Soonest first; chores that never come up again go last.
    out.sort((a, b) => (a.nextDay ?? "9999").localeCompare(b.nextDay ?? "9999") || a.title.localeCompare(b.title));
    return c.json(out);
  })

  /** Every time a chore comes up from `from` to `to`, everyone's. The app picks out the viewer's own. */
  .get("/days", async (c) => {
    const { db, viewer } = c.var;
    const range = choreRangeSchema.safeParse({ from: c.req.query("from"), to: c.req.query("to") });
    if (!range.success) return c.json({ error: "Give from and to as dates, at most 62 days apart" }, 400);
    const households = [...viewer.memberships.keys()];
    if (households.length === 0) return c.json([]);
    for (const h of households) await ensureMealChores(h, range.data.from, range.data.to);
    const rows = await db
      .select()
      .from(chore)
      .where(and(inArray(chore.householdId, households), lte(chore.startDay, range.data.to)));
    return c.json(await daysOf(db, viewer, rows, range.data.from, range.data.to));
  })

  .get("/:id", async (c) => {
    const { db, viewer } = c.var;
    const row = await loadChore(db, viewer, c.req.param("id"));
    if (!row) return c.json({ error: "Not found" }, 404);
    const today = daySchema.safeParse(c.req.query("today")).data ?? serverToday();
    return c.json(presentChore(viewer, row, today));
  })

  .post("/", async (c) => {
    const { db, viewer } = c.var;
    const input = await parse(createChoreSchema, c.req.raw);
    if (input instanceof z.ZodError) return c.json({ error: z.treeifyError(input) }, 400);
    const householdId = [...viewer.memberships.keys()][0];
    if (!householdId) return c.json({ error: "Chores need a household" }, 400);
    if (!manages(viewer.memberships.get(householdId))) return c.json({ error: "Only the owner or an adult can set up chores" }, 403);
    const problem = await checkPeople(db, householdId, input);
    if (problem) return c.json({ error: problem }, 400);

    const [row] = await db
      .insert(chore)
      .values({ ...input, householdId, createdBy: viewer.userId })
      .returning();
    await announce(db, householdId);
    choreChanged(row!);
    return c.json(presentChore(viewer, row!, input.startDay), 201);
  })

  /** Changes a chore, including who does it. For the owner and adults. */
  .patch("/:id", async (c) => {
    const { db, viewer } = c.var;
    const before = await loadChore(db, viewer, c.req.param("id"));
    if (!before) return c.json({ error: "Not found" }, 404);
    if (!manages(viewer.memberships.get(before.householdId))) return c.json({ error: "Only the owner or an adult can change chores" }, 403);
    const input = await parse(updateChoreSchema, c.req.raw);
    if (input instanceof z.ZodError) return c.json({ error: z.treeifyError(input) }, 400);
    if (before.mealId && Object.keys(input).some((k) => k !== "assigneeId" && k !== "notes")) {
      return c.json({ error: "This chore follows its meal: change the meal on the plan instead" }, 400);
    }
    const problem = await checkPeople(db, before.householdId, input);
    if (problem) return c.json({ error: problem }, 400);

    const [row] = await db.update(chore).set(input).where(eq(chore.id, before.id)).returning();
    await announce(db, before.householdId);
    choreChanged(row!, { before });
    return c.json(presentChore(viewer, row!, daySchema.safeParse(c.req.query("today")).data ?? serverToday()));
  })

  .delete("/:id", async (c) => {
    const { db, viewer } = c.var;
    const row = await loadChore(db, viewer, c.req.param("id"));
    if (!row) return c.json({ error: "Not found" }, 404);
    if (!manages(viewer.memberships.get(row.householdId))) return c.json({ error: "Only the owner or an adult can remove chores" }, 403);
    if (row.mealId) return c.json({ error: "This chore goes with its meal. Turn meal chores off in household settings, or take the meal off the plan." }, 400);
    // Who does which time, for their calendars, while the rows still exist.
    const times = await db.select().from(choreAssignment).where(eq(choreAssignment.choreId, row.id));
    await db.delete(chore).where(eq(chore.id, row.id));
    await announce(db, row.householdId);
    choreChanged(row, { removed: true, times });
    return c.body(null, 204);
  })

  /**
   * Who does one time of a repeating chore. The owner and adults pick anyone,
   * or nobody; anyone else can take a time nobody has, or let go of their own.
   */
  .put("/:id/days/:day/assignee", async (c) => {
    const { db, viewer } = c.var;
    const row = await loadChore(db, viewer, c.req.param("id"));
    const day = c.req.param("day");
    if (!row || !daySchema.safeParse(day).success || !choreFallsOn(row, day)) return c.json({ error: "Not found" }, 404);
    if (!row.repeat) return c.json({ error: "This chore happens once: change who does it on the chore" }, 400);
    const input = await parse(z.object({ assigneeId: z.string().min(1).nullable() }), c.req.raw);
    if (input instanceof z.ZodError) return c.json({ error: "Say who does it, or nobody" }, 400);
    const now = await assigneeOn(db, row, day);
    const to = input.assigneeId;
    if (to === now.assigneeId) return c.json(await oneDay(db, viewer, row, day));
    const adult = manages(viewer.memberships.get(row.householdId));
    const allowed = adult || (to === viewer.userId && now.assigneeId === null) || (to === null && now.assigneeId === viewer.userId);
    if (!allowed) {
      return c.json({ error: now.assigneeId === null || to !== viewer.userId ? "Only an adult can pick someone else" : "Someone already does this one" }, 403);
    }
    const problem = await checkPeople(db, row.householdId, { assigneeId: to });
    if (problem) return c.json({ error: problem }, 400);
    if (to === row.assigneeId) {
      // Back to the usual person: no row needed.
      await db.delete(choreAssignment).where(and(eq(choreAssignment.choreId, row.id), eq(choreAssignment.day, day)));
    } else {
      // Update or insert, not an upsert: the database checks an upsert's row as a new one even when it updates.
      const set = { assigneeId: to, assignedBy: viewer.userId, updatedAt: new Date() };
      // Only if nobody changed that time in the meantime.
      const was = now.assigneeId === null ? isNull(choreAssignment.assigneeId) : eq(choreAssignment.assigneeId, now.assigneeId);
      const saved = now.reassigned
        ? await db
            .update(choreAssignment)
            .set(set)
            .where(and(eq(choreAssignment.choreId, row.id), eq(choreAssignment.day, day), was))
            .returning({ day: choreAssignment.day })
        : await db.insert(choreAssignment).values({ choreId: row.id, day, ...set }).onConflictDoNothing().returning({ day: choreAssignment.day });
      if (saved.length === 0) return c.json({ error: "Someone changed that time just now" }, 409);
    }
    await announce(db, row.householdId);
    choreChanged(row, { people: [now.assigneeId, to], days: [day] });
    return c.json(await oneDay(db, viewer, row, day));
  })

  /** That time goes back to the chore's usual person. For the owner and adults. */
  .delete("/:id/days/:day/assignee", async (c) => {
    const { db, viewer } = c.var;
    const row = await loadChore(db, viewer, c.req.param("id"));
    const day = c.req.param("day");
    if (!row || !daySchema.safeParse(day).success || !choreFallsOn(row, day)) return c.json({ error: "Not found" }, 404);
    if (!manages(viewer.memberships.get(row.householdId))) return c.json({ error: "Only the owner or an adult can change that" }, 403);
    const now = await assigneeOn(db, row, day);
    await db.delete(choreAssignment).where(and(eq(choreAssignment.choreId, row.id), eq(choreAssignment.day, day)));
    await announce(db, row.householdId);
    choreChanged(row, { people: [now.assigneeId], days: [day] });
    return c.json(await oneDay(db, viewer, row, day));
  })

  /** "I'll do it": anyone at home takes a chore nobody has yet. */
  .post("/:id/take", async (c) => {
    const { db, viewer } = c.var;
    const before = await loadChore(db, viewer, c.req.param("id"));
    if (!before) return c.json({ error: "Not found" }, 404);
    if (before.assigneeId === viewer.userId) return c.json(presentChore(viewer, before, serverToday()));
    if (before.assigneeId !== null) return c.json({ error: "Someone already does this one" }, 409);
    const [row] = await db
      .update(chore)
      .set({ assigneeId: viewer.userId })
      .where(and(eq(chore.id, before.id), isNull(chore.assigneeId)))
      .returning();
    if (!row) return c.json({ error: "Someone already does this one" }, 409);
    await announce(db, row.householdId);
    choreChanged(row, { before });
    return c.json(presentChore(viewer, row, serverToday()));
  })

  /** Lets go of a chore that's yours, so someone else can take it. */
  .post("/:id/let-go", async (c) => {
    const { db, viewer } = c.var;
    const before = await loadChore(db, viewer, c.req.param("id"));
    if (!before) return c.json({ error: "Not found" }, 404);
    if (before.assigneeId !== viewer.userId) return c.json({ error: "It isn't yours" }, 409);
    const [row] = await db.update(chore).set({ assigneeId: null }).where(eq(chore.id, before.id)).returning();
    await announce(db, row!.householdId);
    choreChanged(row!, { before });
    return c.json(presentChore(viewer, row!, serverToday()));
  })

  /** One time a chore comes up, with its comments. */
  .get("/:id/days/:day", async (c) => {
    const { db, viewer } = c.var;
    const row = await loadChore(db, viewer, c.req.param("id"));
    const day = c.req.param("day");
    if (!row || !daySchema.safeParse(day).success || !choreFallsOn(row, day)) return c.json({ error: "Not found" }, 404);
    return c.json(await oneDay(db, viewer, row, day));
  })

  /** Sets how it went: to do, started, done or skipped. */
  .put("/:id/days/:day", async (c) => {
    const { db, viewer } = c.var;
    const row = await loadChore(db, viewer, c.req.param("id"));
    const day = c.req.param("day");
    if (!row || !daySchema.safeParse(day).success || !choreFallsOn(row, day)) return c.json({ error: "Not found" }, 404);
    if (!canSetStatus(viewer, row, (await assigneeOn(db, row, day)).assigneeId)) {
      return c.json({ error: "Only the person doing it, or an adult, can change that" }, 403);
    }
    const input = await parse(choreDayUpdateSchema, c.req.raw);
    if (input instanceof z.ZodError) return c.json({ error: z.treeifyError(input) }, 400);
    const set = { status: input.status, statusBy: viewer.userId, statusAt: new Date() };
    await db
      .insert(choreDay)
      .values({ choreId: row.id, day, ...set })
      .onConflictDoUpdate({ target: [choreDay.choreId, choreDay.day], set });
    await announce(db, row.householdId);
    return c.json(await oneDay(db, viewer, row, day));
  })

  .post("/:id/days/:day/comments", async (c) => {
    const { db, viewer } = c.var;
    const row = await loadChore(db, viewer, c.req.param("id"));
    const day = c.req.param("day");
    if (!row || !daySchema.safeParse(day).success || !choreFallsOn(row, day)) return c.json({ error: "Not found" }, 404);
    const input = await parse(choreCommentSchema, c.req.raw);
    if (input instanceof z.ZodError) return c.json({ error: "Write something first" }, 400);
    await db.insert(choreComment).values({ choreId: row.id, day, authorId: viewer.userId, body: input.body });
    await announce(db, row.householdId);
    return c.json(await oneDay(db, viewer, row, day), 201);
  })

  .delete("/:id/days/:day/comments/:commentId", async (c) => {
    const { db, viewer } = c.var;
    const row = await loadChore(db, viewer, c.req.param("id"));
    const commentId = c.req.param("commentId");
    if (!row || !z.uuid().safeParse(commentId).success) return c.json({ error: "Not found" }, 404);
    const [gone] = await db
      .delete(choreComment)
      .where(and(eq(choreComment.id, commentId), eq(choreComment.choreId, row.id), eq(choreComment.authorId, viewer.userId)))
      .returning({ id: choreComment.id });
    if (!gone) return c.json({ error: "Not found" }, 404);
    await announce(db, row.householdId);
    return c.body(null, 204);
  });
