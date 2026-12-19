import { choreFallsOn, choreRecurrence, choreRepeatLabel, nextChoreDay, type MealSlot } from "@homefarer/shared";
import { and, arrayContains, eq, gte, inArray, lte, or, sql } from "drizzle-orm";

import { loadViewer, viewersOf, visibleTo } from "../access";
import { auth } from "../auth";
import type { Db } from "../db";
import { calendarLink, chore, choreAssignment, householdEvent, householdPet, mealPlanEntry, recipe } from "../db/schema";
import { env } from "../env";
import { afterCommit, systemDb } from "../db/request";
import { googleCalendar, type CalendarEvent } from "./google";
import { mealChoresChanged } from "../chores/meal-chores";

type Meal = typeof mealPlanEntry.$inferSelect;
type FamilyEvent = typeof householdEvent.$inferSelect;
type Link = typeof calendarLink.$inferSelect;
type Chore = typeof chore.$inferSelect;

/** When each meal shows in the calendar. Fixed for now. */
export const SLOT_TIMES: Record<MealSlot, { start: string; minutes: number; label: string }> = {
  breakfast: { start: "08:00", minutes: 30, label: "Breakfast" },
  lunch: { start: "12:30", minutes: 45, label: "Lunch" },
  dinner: { start: "18:30", minutes: 60, label: "Dinner" },
};

/** Gets a valid Google access token for a link. Swapped in tests. */
let tokenFor = async (link: Link): Promise<string> => {
  const res = await auth.api.getAccessToken({ body: { accountId: link.accountId, userId: link.userId } });
  return res.accessToken;
};
let apiBase = env.GOOGLE_CALENDAR_API;

export function setGoogleForTests(opts: { token: (link: Link) => Promise<string>; base: string }) {
  tokenFor = opts.token;
  apiBase = opts.base;
}

export function clientFor(link: Link) {
  return googleCalendar(apiBase, () => tokenFor(link));
}

/** Google event ids use the letters a-v and digits; a uuid's hex digits fit. */
export const eventId = (mealId: string) => `hf${mealId.replace(/-/g, "")}`;
/** Family events get their own prefix, so they never clash with a meal's id. */
export const familyEventId = (id: string) => `hfe${id.replace(/-/g, "")}`;
/** Chores too: one repeating event per chore, in the calendar of the person doing it. */
export const choreEventId = (id: string) => `hfc${id.replace(/-/g, "")}`;
/** One time of a repeating chore that someone other than its usual person does: its own event in their calendar. */
export const choreTimeEventId = (id: string, day: string) => `hfc${id.replace(/-/g, "")}${day.replace(/-/g, "")}`;

function nextDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function minutesOf(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h! * 60 + m!;
}

export const FAMILY_FOOTER = "From the family calendar in Homefarer.";

export function familyEvent(ev: FamilyEvent, timeZone: string): CalendarEvent {
  const base = {
    status: "confirmed" as const,
    summary: ev.title,
    description: [ev.notes, FAMILY_FOOTER].filter(Boolean).join("\n\n"),
    ...(ev.location ? { location: ev.location } : {}),
  };
  if (!ev.startTime) {
    // Google's all-day end date is the day after the last day.
    return { ...base, start: { date: ev.day }, end: { date: nextDay(ev.endDay ?? ev.day) } };
  }
  const start = minutesOf(ev.startTime);
  // No end time means an hour, kept within the day.
  const end = ev.endTime ? minutesOf(ev.endTime) : Math.min(start + 60, 23 * 60 + 59);
  return {
    ...base,
    start: { dateTime: addMinutes(ev.day, "00:00", start), timeZone },
    end: { dateTime: addMinutes(ev.day, "00:00", end), timeZone },
  };
}

function addMinutes(day: string, time: string, minutes: number): string {
  const [h, m] = time.split(":").map(Number);
  const total = h! * 60 + m! + minutes;
  const pad = (n: number) => String(n).padStart(2, "0");
  // Meals never run past midnight, so the day stays the same.
  return `${day}T${pad(Math.floor(total / 60))}:${pad(total % 60)}:00`;
}

export const CHORE_FOOTER = "A chore from Homefarer. Mark it done or add a comment in the app:";

/**
 * A chore as one Google event that repeats on the chore's schedule, or null
 * if it never comes up. Chores at a time get half an hour; the others are
 * all-day reminders.
 */
export function choreEvent(c: Chore, timeZone: string, petName: string | null, except: string[] = []): CalendarEvent | null {
  // Google counts the start as a time even when the rule wouldn't, so start on a real one.
  const first = nextChoreDay(c, c.startDay);
  if (!first) return null;
  const rule = choreRecurrence(c);
  // Times someone else does (or nobody): left out of the usual person's repeating event.
  const skip = except.filter((d) => d >= first).sort().map((d) => d.replace(/-/g, ""));
  const exdate = !rule || skip.length === 0
    ? null
    : c.time
      ? `EXDATE;TZID=${timeZone}:${skip.map((d) => `${d}T${c.time!.replace(":", "")}00`).join(",")}`
      : `EXDATE;VALUE=DATE:${skip.join(",")}`;
  const base = {
    status: "confirmed" as const,
    summary: petName ? `${c.title} (${petName})` : c.title,
    description: [c.notes, c.repeat ? `${choreRepeatLabel(c)}.` : null, `${CHORE_FOOTER} ${env.PUBLIC_URL}/chores`].filter(Boolean).join("\n\n"),
    ...(rule ? { recurrence: exdate ? [rule, exdate] : [rule] } : {}),
  };
  if (!c.time) return { ...base, start: { date: first }, end: { date: nextDay(first) } };
  const start = minutesOf(c.time);
  return {
    ...base,
    start: { dateTime: addMinutes(first, "00:00", start), timeZone },
    end: { dateTime: addMinutes(first, "00:00", Math.min(start + 30, 23 * 60 + 59)), timeZone },
  };
}

export function mealEvent(meal: Meal, timeZone: string, recipeUrl: string | null): CalendarEvent {
  const slot = SLOT_TIMES[meal.slot];
  return {
    status: "confirmed",
    summary: `${slot.label}: ${meal.title}`,
    description: [`Serves ${meal.servings}.`, recipeUrl ? `Recipe: ${recipeUrl}` : null, "Planned in Homefarer."]
      .filter(Boolean)
      .join("\n"),
    start: { dateTime: addMinutes(meal.day, slot.start, 0), timeZone },
    end: { dateTime: addMinutes(meal.day, slot.start, slot.minutes), timeZone },
  };
}

async function recipeLinkFor(db: Db, userId: string, meal: Meal): Promise<string | null> {
  if (!meal.recipeId) return null;
  const viewer = await loadViewer(db, userId);
  const [visible] = await db
    .select({ id: recipe.id })
    .from(recipe)
    .where(and(eq(recipe.id, meal.recipeId), visibleTo(db, viewer, "recipe", recipe)));
  return visible ? `${env.PUBLIC_URL}/recipes/${visible.id}` : null;
}

async function record(db: Db, link: Link, error: unknown) {
  const message = error instanceof Error ? error.message : error ? String(error) : null;
  if (message !== link.lastError) await db.update(calendarLink).set({ lastError: message }).where(eq(calendarLink.userId, link.userId));
}

/** Puts one event into a person's calendar, or takes it out when `build` is null. Errors are kept on the link, never thrown. */
async function push(db: Db, link: Link, googleId: string, build: (() => Promise<CalendarEvent | null>) | null) {
  try {
    const google = clientFor(link);
    const event = build ? await build() : null;
    if (event) await google.putEvent(link.googleCalendarId, googleId, event);
    else await google.deleteEvent(link.googleCalendarId, googleId);
    await record(db, link, null);
  } catch (e) {
    await record(db, link, e);
  }
}

function pushOne(db: Db, link: Link, meal: Meal, removed: boolean) {
  return push(db, link, eventId(meal.id), removed ? null : async () => mealEvent(meal, link.timeZone, await recipeLinkFor(db, link.userId, meal)));
}

function pushFamilyEvent(db: Db, link: Link, ev: FamilyEvent, removed: boolean) {
  return push(db, link, familyEventId(ev.id), removed ? null : async () => familyEvent(ev, link.timeZone));
}

async function petNameOf(db: Db, c: Chore): Promise<string | null> {
  if (!c.petId) return null;
  const [pet] = await db.select({ name: householdPet.name }).from(householdPet).where(eq(householdPet.id, c.petId));
  return pet?.name ?? null;
}

type ChoreTime = { day: string; assigneeIds: string[] };

/**
 * Brings one person's calendar in step with a chore: the repeating event if
 * they're one of its usual people (without the times they don't do), and a
 * single event for each time they do in someone else's place. `days` are
 * times to check beyond those with their own people, such as one just handed back.
 */
async function pushChore(db: Db, link: Link, c: Chore, removed: boolean, times: ChoreTime[], days: string[] = []) {
  const petName = await petNameOf(db, c);
  const me = link.userId;
  const own = new Map(times.map((t) => [t.day, t.assigneeIds]));
  const usual = !removed && c.assigneeIds.includes(me);
  const away = times.filter((t) => !t.assigneeIds.includes(me)).map((t) => t.day);
  await push(db, link, choreEventId(c.id), usual ? async () => choreEvent(c, link.timeZone, petName, away) : null);
  if (!c.repeat && times.length === 0 && days.length === 0) return;
  for (const day of new Set([...own.keys(), ...days])) {
    const who = own.get(day) ?? c.assigneeIds;
    const theirs = !removed && who.includes(me) && !c.assigneeIds.includes(me) && choreFallsOn(c, day);
    await push(db, link, choreTimeEventId(c.id, day), theirs ? async () => choreEvent({ ...c, startDay: day, repeat: null }, link.timeZone, petName) : null);
  }
}

async function choreTimes(db: Db, choreId: string): Promise<ChoreTime[]> {
  return db.select({ day: choreAssignment.day, assigneeIds: choreAssignment.assigneeIds }).from(choreAssignment).where(eq(choreAssignment.choreId, choreId));
}

const pending = new Set<Promise<void>>();

/** Waits for calendar updates in flight. For tests and shutdown. */
export async function calendarIdle(): Promise<void> {
  while (pending.size > 0) await Promise.all([...pending]);
}

/** Starts calendar (and other follow-up) work once the request's changes are saved, as the server (see db/request.ts). */
export function background(work: (db: Db) => Promise<void>) {
  afterCommit(() => {
    const p = work(systemDb)
      .catch((e) => console.error("Calendar sync failed:", e))
      .finally(() => pending.delete(p));
    pending.add(p);
  });
}

/**
 * Brings everyone's calendar in step after a meal changed. `before` is the
 * meal as it was, so that people who can no longer see it lose the event.
 * Runs in the background: a slow or failing Google never holds up the app.
 */
export function mealChanged(meal: Meal, opts: { removed?: boolean; before?: Meal } = {}): void {
  // Its cooking and clean-up chores follow it (see chores/meal-chores.ts).
  background(() => mealChoresChanged(meal, opts));
  background(async (db) => {
      const now = opts.removed ? [] : await viewersOf(db, "meal_plan", meal);
      const was = opts.before || opts.removed ? await viewersOf(db, "meal_plan", opts.before ?? meal) : [];
      const everyone = [...new Set([...now, ...was])];
      if (everyone.length === 0) return;
      const links = await db.select().from(calendarLink).where(inArray(calendarLink.userId, everyone));
      await Promise.all(links.map((link) => pushOne(db, link, meal, !now.includes(link.userId))));
  });
}

/** Like mealChanged, for a family calendar event. */
export function familyEventChanged(
  ev: FamilyEvent,
  /** `viewers`: who could see it before the change, worked out before its share list changed. */
  opts: { removed?: boolean; before?: FamilyEvent; viewers?: string[] } = {},
): void {
  background(async (db) => {
      const now = opts.removed ? [] : await viewersOf(db, "event", ev);
      const was = opts.viewers ?? (opts.before || opts.removed ? await viewersOf(db, "event", opts.before ?? ev) : []);
      const everyone = [...new Set([...now, ...was])];
      if (everyone.length === 0) return;
      const links = await db.select().from(calendarLink).where(inArray(calendarLink.userId, everyone));
      await Promise.all(links.map((link) => pushFamilyEvent(db, link, ev, !now.includes(link.userId))));
  });
}

/**
 * Like mealChanged, for a chore: it goes into the calendar of everyone
 * doing it, and comes out of the calendar of whoever did it before.
 */
export function choreChanged(
  c: Chore,
  opts: {
    removed?: boolean;
    before?: Chore;
    /** Others whose calendars may change, such as who did a time before it was handed on. */
    people?: string[];
    /** Times with their own person, when the chore's rows are already gone (it was removed). */
    times?: ChoreTime[];
    /** Times to check beyond those with their own person, such as one just handed back. */
    days?: string[];
  } = {},
): void {
  background(async (db) => {
    const times = opts.times ?? (opts.removed ? [] : await choreTimes(db, c.id));
    const everyone = [...new Set([...c.assigneeIds, ...(opts.before?.assigneeIds ?? []), ...(opts.people ?? []), ...times.flatMap((t) => t.assigneeIds)])];
    if (everyone.length === 0) return;
    const links = await db.select().from(calendarLink).where(inArray(calendarLink.userId, everyone));
    await Promise.all(links.map((link) => pushChore(db, link, c, Boolean(opts.removed), times, opts.days)));
  });
}

/**
 * After a change to who can see many meals and family events at once (someone
 * left the household), takes them out of the calendars of people who can't
 * see them any more. `before` is each item's viewers before the change.
 */
export function calendarAccessLost(before: {
  meals: { id: string; viewers: string[] }[];
  events: { id: string; viewers: string[] }[];
  /** Chores, with who they were assigned to. */
  chores?: { id: string; viewers: string[] }[];
}): void {
  background(async (db) => {
    const mealIds = before.meals.map((m) => m.id);
    const eventIds = before.events.map((e) => e.id);
    const [meals, events] = await Promise.all([
      mealIds.length ? db.select().from(mealPlanEntry).where(inArray(mealPlanEntry.id, mealIds)) : [],
      eventIds.length ? db.select().from(householdEvent).where(inArray(householdEvent.id, eventIds)) : [],
    ]);
    const lost: { userId: string; googleId: string }[] = [];
    const now = new Map<string, string[]>();
    for (const m of meals) now.set(m.id, await viewersOf(db, "meal_plan", m));
    for (const e of events) now.set(e.id, await viewersOf(db, "event", e));
    for (const m of before.meals) for (const u of m.viewers) if (!now.get(m.id)?.includes(u)) lost.push({ userId: u, googleId: eventId(m.id) });
    for (const e of before.events) for (const u of e.viewers) if (!now.get(e.id)?.includes(u)) lost.push({ userId: u, googleId: familyEventId(e.id) });
    const choreIds = (before.chores ?? []).map((c) => c.id);
    const chores = choreIds.length ? await db.select().from(chore).where(inArray(chore.id, choreIds)) : [];
    const assignees = new Map(chores.map((c) => [c.id, c.assigneeIds]));
    for (const c of before.chores ?? []) {
      for (const u of c.viewers) if (!assignees.get(c.id)?.includes(u)) lost.push({ userId: u, googleId: choreEventId(c.id) });
    }
    if (lost.length === 0) return;

    const links = await db.select().from(calendarLink).where(inArray(calendarLink.userId, [...new Set(lost.map((l) => l.userId))]));
    for (const link of links) {
      for (const l of lost) if (l.userId === link.userId) await push(db, link, l.googleId, null);
    }
  });
}

/**
 * Puts a person's visible meals and family events from a week ago to eight
 * weeks ahead into their calendar, and the chores they do.
 */
export async function backfill(db: Db, link: Link, today: string): Promise<{ meals: number; events: number; chores: number }> {
  const viewer = await loadViewer(db, link.userId);
  const from = new Date(`${today}T00:00:00Z`);
  const to = new Date(from);
  from.setUTCDate(from.getUTCDate() - 7);
  to.setUTCDate(to.getUTCDate() + 56);
  const meals = await db
    .select()
    .from(mealPlanEntry)
    .where(
      and(
        visibleTo(db, viewer, "meal_plan", mealPlanEntry),
        gte(mealPlanEntry.day, from.toISOString().slice(0, 10)),
        lte(mealPlanEntry.day, to.toISOString().slice(0, 10)),
      ),
    );
  for (const meal of meals) await pushOne(db, link, meal, false);

  const events = await db
    .select()
    .from(householdEvent)
    .where(
      and(
        visibleTo(db, viewer, "event", householdEvent),
        lte(householdEvent.day, to.toISOString().slice(0, 10)),
        gte(sql`coalesce(${householdEvent.endDay}, ${householdEvent.day})`, from.toISOString().slice(0, 10)),
      ),
    );
  for (const ev of events) await pushFamilyEvent(db, link, ev, false);

  const households = [...viewer.memberships.keys()];
  // Chores they usually do, and ones where they do some times in someone else's place.
  const stepIns = households.length
    ? await db
        .select({ choreId: choreAssignment.choreId })
        .from(choreAssignment)
        .where(arrayContains(choreAssignment.assigneeIds, [link.userId]))
    : [];
  const chores = households.length
    ? await db
        .select()
        .from(chore)
        .where(
          and(
            inArray(chore.householdId, households),
            stepIns.length
              ? or(arrayContains(chore.assigneeIds, [link.userId]), inArray(chore.id, stepIns.map((s) => s.choreId)))
              : arrayContains(chore.assigneeIds, [link.userId]),
          ),
        )
    : [];
  for (const c of chores) await pushChore(db, link, c, false, await choreTimes(db, c.id));
  return { meals: meals.length, events: events.length, chores: chores.length };
}
