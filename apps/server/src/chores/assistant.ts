import {
  CHORE_REPEAT_UNITS,
  CHORE_STATUSES,
  choreDays,
  choreFallsOn,
  choreRepeatLabel,
  choreRepeatSchema,
  daySchema,
  nextChoreDay,
  timeOfDaySchema,
  WEEK_DAY_LABEL,
  weekDayOf,
  type ChoreRepeat,
  type ChoreStatus,
} from "@homefarer/shared";
import { and, asc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { z } from "zod";

import type { AppEnv } from "../app";
import { choreChanged } from "../calendar/sync";
import type { Db } from "../db";
import { chore, choreAssignment, choreDay, member, user } from "../db/schema";
import { announce, assigneesOn, canSetStatus, checkPeople, manages, samePeople } from "./rules";

/**
 * Chores in the Home assistant: "add watering the Christmas tree as a weekly
 * chore from Monday, for me", "move the bins to Wednesdays", "I did the
 * hoovering". The AI only sees the household's chores (titles and schedules,
 * with handles instead of ids) and, for who does each, "you", "someone else"
 * or "nobody yet": never anyone's name. When the person names someone, the AI
 * passes on the name as they wrote it and the server finds that person in the
 * household. Everything it decides goes through the same rules as the Chores
 * tab (see ./rules), so a child can't set up chores here either.
 */

type Chore = typeof chore.$inferSelect;
type Viewer = AppEnv["Variables"]["viewer"];

/** Most chores shown to the AI; households rarely have more. */
const MAX_CHORES = 60;
/** How far back "I did it" looks for a time that was due, when it isn't due on the day given. */
const LOOK_BACK_DAYS = 6;

// ---- What the AI answers -------------------------------------------------------------------

const repeatSchema = z.object({
  every: z.number(),
  /** "once" for a chore that happens one time. */
  unit: z.enum([...CHORE_REPEAT_UNITS, "once"]),
  /** For weekly chores: Monday 1 to Sunday 7. Empty: the first day's weekday. */
  weekDays: z.array(z.number()),
});

const createSchema = z.object({
  title: z.string(),
  notes: z.string().nullable(),
  startDay: z.string(),
  time: z.string().nullable(),
  repeat: repeatSchema,
  /** "me", or people's names as the person wrote them. Empty: nobody yet. */
  assignees: z.array(z.string()),
});

/** Null leaves a field as it is. */
const changeSchema = z.object({
  ref: z.string(),
  title: z.string().nullable(),
  /** "" takes the notes off. */
  notes: z.string().nullable(),
  startDay: z.string().nullable(),
  /** "any" makes it any time of day. */
  time: z.string().nullable(),
  repeat: repeatSchema.nullable(),
  assignees: z.array(z.string()).nullable(),
});

const statusSchema = z.object({
  ref: z.string(),
  /** The day it was due, or null for today (or the last time before it). */
  day: z.string().nullable(),
  status: z.enum(CHORE_STATUSES),
});

export const choresAnswerSchema = z.object({
  create: z.array(createSchema),
  change: z.array(changeSchema),
  remove: z.array(z.string()),
  status: z.array(statusSchema),
});
export type ChoresAnswer = z.infer<typeof choresAnswerSchema>;

export const NO_CHORES: ChoresAnswer = { create: [], change: [], remove: [], status: [] };

// ---- What the AI sees ----------------------------------------------------------------------

interface Person {
  userId: string;
  name: string;
}

export interface AssistantChores {
  householdId: string;
  today: string;
  canManage: boolean;
  /** By ref ("c1"), for applying the answer. */
  byRef: Map<string, Chore>;
  people: Person[];
  /** The household's chores, written out for the AI. No names, no ids. */
  text: string;
}

function longDay(day: string): string {
  return `${WEEK_DAY_LABEL[weekDayOf(day)]} ${day}`;
}

/** Who does it, without names. */
function whoDoes(viewer: Viewer, ids: string[]): string {
  if (ids.length === 0) return "nobody yet";
  const others = ids.filter((id) => id !== viewer.userId).length;
  const otherWords = others === 1 ? "someone else" : `${others} others`;
  if (ids.includes(viewer.userId)) return others === 0 ? "you" : others === 1 ? "you and one other" : `you and ${others} others`;
  return otherWords;
}

const STATUS_WORD: Record<ChoreStatus, string> = { open: "to do", started: "started", done: "done", skipped: "skipped" };

/**
 * The household's chores for the AI, with how this week's times went. Meal
 * chores (cooking a planned meal) follow the meal plan, so they're left out.
 */
export async function choresForAssistant(db: Db, viewer: Viewer, today: string): Promise<AssistantChores | null> {
  const householdId = [...viewer.memberships.keys()][0];
  if (!householdId) return null;
  const canManage = manages(viewer.memberships.get(householdId));
  const [rows, people] = await Promise.all([
    db
      .select()
      .from(chore)
      .where(and(eq(chore.householdId, householdId), isNull(chore.mealId)))
      .orderBy(asc(chore.title)),
    db
      .select({ userId: member.userId, name: user.name })
      .from(member)
      .innerJoin(user, eq(user.id, member.userId))
      .where(eq(member.organizationId, householdId)),
  ]);
  const from = shift(today, -LOOK_BACK_DAYS);
  const to = shift(today, 7);
  // Ones that still come up, or came up this past week, first.
  const live = rows
    .map((c) => ({ c, next: nextChoreDay(c, today), recent: choreDays(c, from, shift(today, -1)).at(-1) ?? null }))
    .filter((x) => x.next || x.recent)
    .slice(0, MAX_CHORES);
  const ids = live.map((x) => x.c.id);
  const [states, assignments] = ids.length
    ? await Promise.all([
        db
          .select()
          .from(choreDay)
          .where(and(inArray(choreDay.choreId, ids), gte(choreDay.day, from), lte(choreDay.day, to))),
        db
          .select()
          .from(choreAssignment)
          .where(and(inArray(choreAssignment.choreId, ids), gte(choreAssignment.day, from), lte(choreAssignment.day, to))),
      ])
    : [[], []];
  const status = (id: string, day: string) => states.find((s) => s.choreId === id && s.day === day)?.status ?? "open";
  const peopleOn = (c: Chore, day: string) => assignments.find((a) => a.choreId === c.id && a.day === day)?.assigneeIds ?? c.assigneeIds;

  const byRef = new Map<string, Chore>();
  const lines = live.map(({ c, next, recent }, i) => {
    const ref = `c${i + 1}`;
    byRef.set(ref, c);
    const parts = [`ref ${ref}: ${c.title}`, lower(choreRepeatLabel(c)), `first day ${c.startDay}`];
    if (c.time) parts.push(`at ${c.time}`);
    parts.push(`done by ${whoDoes(viewer, c.assigneeIds)}`);
    if (recent) parts.push(`last time ${longDay(recent)}: ${STATUS_WORD[status(c.id, recent)]}`);
    if (next) {
      const on = peopleOn(c, next);
      const others = samePeople(on, c.assigneeIds) ? "" : `, that time by ${whoDoes(viewer, on)}`;
      parts.push(`next ${longDay(next)}: ${STATUS_WORD[status(c.id, next)]}${others}`);
    } else parts.push("doesn't come up again");
    return parts.join(" · ");
  });
  const total = rows.length;
  const text = [
    `<chores today="${longDay(today)}" this_person_can_set_up_chores="${canManage ? "yes" : "no"}">`,
    ...(lines.length === 0 ? ["(no chores yet)"] : lines),
    ...(total > live.length ? [`(${total - live.length} more chores that are over or not shown)`] : []),
    "</chores>",
  ].join("\n");
  return { householdId, today, canManage, byRef, people, text };
}

export const CHORES_PROMPT = `
Chores:
- You can also look after the family's chores and maintenance jobs (<chores>, each with a ref). Today's date and weekday are on <chores>; work out dates like "Monday" or "next week" from it, as YYYY-MM-DD. "Monday" means the next Monday, or today if today is Monday.
- create: a new chore. title: short and plain, like "Water the Christmas tree" or "Bins out". repeat: every N days, weeks or months, or unit "once" with every 1. For weekly chores, weekDays are the days of the week it falls on (Monday 1 to Sunday 7); give the start day's weekday when they name one day. startDay: the first day it's due (today if they don't say). time: "HH:MM" only if they give a time, else null. notes: null unless they give details.
- assignees: who does it. "me" for the person you're talking to (when they say "me", "I'll do it", "assign it to me"), or the names they wrote ("Sam"). Never guess a name, and never put a name that isn't in their message or the conversation. Empty for nobody yet.
- change: a chore they already have, by ref. Give only what changes; null leaves a field as it is. notes "" takes notes off, time "any" makes it any time of day. assignees replaces everyone on it.
- remove: refs of chores to take away for good. Only when they clearly ask to delete or stop a chore.
- status: when they say they did, started, skipped or want to undo a chore ("I watered the tree", "skip the bins this week"), its ref, the day it was due (null for today) and the status: done, started, skipped, or open to undo.
- Only change chores when they ask about chores. A chore is not a shopping item: never put a chore on the list.
- You don't see people's names: "someone else" is another family member. If they ask who does a chore, say whether it's them, someone else or nobody.
- If this_person_can_set_up_chores is "no", they can still mark chores they do as done, take a chore nobody has (assignees ["me"]) or let go of their own; for anything else, say kindly that an adult sets up chores.
- Don't describe the chore changes in "say": the app states them itself.`;

// ---- Applying the answer -------------------------------------------------------------------

function shift(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

/** The AI's repeat as the app's, or null for once. Bad values are fixed rather than refused. */
function toRepeat(r: z.infer<typeof repeatSchema>): ChoreRepeat | null {
  if (r.unit === "once") return null;
  const every = Number.isFinite(r.every) ? Math.min(366, Math.max(1, Math.round(r.every))) : 1;
  const weekDays = r.weekDays.filter((d) => Number.isInteger(d) && d >= 1 && d <= 7);
  return choreRepeatSchema.parse({ every, unit: r.unit, ...(r.unit === "week" && weekDays.length ? { weekDays } : {}) });
}

/** A weekly chore starts on its first weekday on or after the day given, so its first day is a real time. */
function firstDay(startDay: string, repeat: ChoreRepeat | null): string {
  return repeat ? (nextChoreDay({ startDay, repeat }, startDay) ?? startDay) : startDay;
}

/** "Every week on Mon" as "every week on Mon". */
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

const normal = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** Finds who they mean: "me", a full name, or a first name only one person has. */
function findPeople(viewer: Viewer, people: Person[], names: string[]): { ids: string[]; unknown: string[] } {
  const ids: string[] = [];
  const unknown: string[] = [];
  for (const raw of names) {
    const name = normal(raw);
    if (!name) continue;
    if (["me", "myself"].includes(name)) {
      ids.push(viewer.userId);
      continue;
    }
    const exact = people.filter((p) => normal(p.name) === name);
    const first = people.filter((p) => normal(p.name).split(" ")[0] === name.split(" ")[0]);
    const match = exact.length === 1 ? exact : first.length === 1 ? first : [];
    if (match[0]) ids.push(match[0].userId);
    else unknown.push(raw.trim());
  }
  return { ids: [...new Set(ids)], unknown };
}

function nameList(names: string[]): string {
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

function forWhom(viewer: Viewer, people: Person[], ids: string[]): string {
  if (ids.length === 0) return "nobody yet";
  const names = ids.map((id) => (id === viewer.userId ? "you" : (people.find((p) => p.userId === id)?.name ?? "someone")));
  return nameList(names);
}

/** "Mon 21 Dec" */
function shortDate(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  return `${WEEK_DAY_LABEL[weekDayOf(day)]} ${d.getUTCDate()} ${d.toLocaleString("en-GB", { month: "short", timeZone: "UTC" })}`;
}

const STATUS_DONE: Record<ChoreStatus, string> = {
  open: "back to to do",
  started: "as started",
  done: "as done",
  skipped: "as skipped",
};

export interface ChoresApplied {
  /** What changed, then what couldn't be done and why, in plain sentences. */
  summary: string;
  changed: boolean;
}

/**
 * Does what the AI decided, with the Chores tab's rules: only the owner and
 * adults set up, change and remove chores; anyone takes a chore nobody has,
 * or lets go of their own; the person doing a time, or an adult, marks how
 * it went. Anything not allowed is left undone and said why.
 */
export async function applyChores(db: Db, viewer: Viewer, ctx: AssistantChores, answer: ChoresAnswer): Promise<ChoresApplied> {
  const done: string[] = [];
  const problems: string[] = [];
  const { householdId, people } = ctx;
  const notAllowed = "Only an adult can set up or change chores";

  for (const c of answer.create.slice(0, 10)) {
    const title = c.title.trim().slice(0, 200);
    if (!title) continue;
    if (!ctx.canManage) {
      problems.push(`I couldn't set up “${title}”: only an adult can set up chores.`);
      continue;
    }
    const found = findPeople(viewer, people, c.assignees);
    if (found.unknown.length) {
      problems.push(`I didn't set up “${title}”: I couldn't find ${nameList(found.unknown.map((n) => `“${n}”`))} in your household.`);
      continue;
    }
    const repeat = toRepeat(c.repeat);
    const start = daySchema.safeParse(c.startDay.trim()).data ?? ctx.today;
    const startDay = firstDay(start < ctx.today ? ctx.today : start, repeat);
    const time = c.time ? (timeOfDaySchema.safeParse(c.time.trim()).data ?? null) : null;
    const problem = await checkPeople(db, householdId, { assigneeIds: found.ids });
    if (problem) {
      problems.push(`I couldn't set up “${title}”: ${problem.toLowerCase()}.`);
      continue;
    }
    const [row] = await db
      .insert(chore)
      .values({ householdId, createdBy: viewer.userId, title, notes: c.notes?.trim().slice(0, 2000) || null, startDay, time, repeat, assigneeIds: found.ids })
      .returning();
    choreChanged(row!);
    const when = repeat ? `${lower(choreRepeatLabel(row!))}, starting ${shortDate(startDay)}` : `on ${shortDate(startDay)}`;
    done.push(`Set up “${title}” ${when}${time ? ` at ${time}` : ""}, for ${forWhom(viewer, people, found.ids)}.`);
  }

  const removed = new Set<string>();
  for (const ref of new Set(answer.remove.map((r) => r.trim()))) {
    const c = ctx.byRef.get(ref);
    if (!c) continue;
    if (!ctx.canManage) {
      problems.push(`I couldn't remove “${c.title}”: only an adult can remove chores.`);
      continue;
    }
    const times = await db.select().from(choreAssignment).where(eq(choreAssignment.choreId, c.id));
    await db.delete(chore).where(eq(chore.id, c.id));
    choreChanged(c, { removed: true, times });
    removed.add(ref);
    done.push(`Removed the chore “${c.title}”.`);
  }

  for (const ch of answer.change.slice(0, 20)) {
    const ref = ch.ref.trim();
    const before = ctx.byRef.get(ref);
    if (!before || removed.has(ref)) continue;
    const set: Partial<Pick<Chore, "title" | "notes" | "startDay" | "time" | "repeat" | "assigneeIds">> = {};
    const title = ch.title?.trim().slice(0, 200);
    if (title && title !== before.title) set.title = title;
    if (ch.notes !== null) {
      const notes = ch.notes.trim().slice(0, 2000) || null;
      if (notes !== before.notes) set.notes = notes;
    }
    if (ch.time !== null) {
      const time = ch.time.trim().toLowerCase() === "any" ? null : (timeOfDaySchema.safeParse(ch.time.trim()).data ?? before.time);
      if (time !== before.time) set.time = time;
    }
    const repeat = ch.repeat ? toRepeat(ch.repeat) : before.repeat;
    if (ch.repeat && JSON.stringify(repeat) !== JSON.stringify(before.repeat)) set.repeat = repeat;
    const start = ch.startDay ? daySchema.safeParse(ch.startDay.trim()).data : undefined;
    if (start || set.repeat !== undefined) {
      const day = firstDay(start ?? before.startDay, repeat);
      if (day !== before.startDay) set.startDay = day;
    }
    let assignees: string[] | undefined;
    if (ch.assignees) {
      const found = findPeople(viewer, people, ch.assignees);
      if (found.unknown.length) {
        problems.push(`I didn't change who does “${before.title}”: I couldn't find ${nameList(found.unknown.map((n) => `“${n}”`))} in your household.`);
      } else if (!samePeople(found.ids, before.assigneeIds)) assignees = found.ids;
    }

    if (!ctx.canManage) {
      // Like "I'll do it" and "Let go" on the Chores tab: only about themselves.
      const me = viewer.userId;
      const takes = before.assigneeIds.length === 0 && assignees !== undefined && samePeople(assignees, [me]);
      const letsGo = assignees !== undefined && before.assigneeIds.includes(me) && samePeople(assignees, before.assigneeIds.filter((id) => id !== me));
      if (Object.keys(set).length > 0 || (assignees !== undefined && !takes && !letsGo)) {
        problems.push(`I couldn't change “${before.title}”: ${notAllowed.toLowerCase()}.`);
        continue;
      }
      if (!takes && !letsGo) continue;
    }
    if (assignees !== undefined) {
      const problem = await checkPeople(db, householdId, { assigneeIds: assignees });
      if (problem) {
        problems.push(`I couldn't change who does “${before.title}”: ${problem.toLowerCase()}.`);
        assignees = undefined;
      } else set.assigneeIds = assignees;
    }
    if (Object.keys(set).length === 0) continue;
    // Like the Chores tab, only if nobody took it in the meantime.
    const where = !ctx.canManage && before.assigneeIds.length === 0 ? and(eq(chore.id, before.id), sql`cardinality(${chore.assigneeIds}) = 0`) : eq(chore.id, before.id);
    const [row] = await db.update(chore).set(set).where(where).returning();
    if (!row) {
      problems.push(`Someone already does “${before.title}”.`);
      continue;
    }
    choreChanged(row, { before });
    done.push(describeChange(viewer, people, before, row));
  }

  for (const s of answer.status.slice(0, 20)) {
    const ref = s.ref.trim();
    const c = ctx.byRef.get(ref);
    if (!c || removed.has(ref)) continue;
    const day = timeDue(c, daySchema.safeParse(s.day?.trim()).data ?? ctx.today);
    if (!day) {
      problems.push(`“${c.title}” wasn't due then, so I left it.`);
      continue;
    }
    if (!canSetStatus(viewer, c, (await assigneesOn(db, c, day)).assigneeIds)) {
      problems.push(`I couldn't mark “${c.title}”: only someone doing it, or an adult, can.`);
      continue;
    }
    const set = { status: s.status, statusBy: viewer.userId, statusAt: new Date() };
    await db
      .insert(choreDay)
      .values({ choreId: c.id, day, ...set })
      .onConflictDoUpdate({ target: [choreDay.choreId, choreDay.day], set });
    const when = day === ctx.today ? "today" : `on ${shortDate(day)}`;
    done.push(`Marked “${c.title}” ${when} ${STATUS_DONE[s.status]}.`);
  }

  const changed = done.length > 0;
  if (changed) await announce(db, householdId);
  return { summary: [...done, ...problems].join(" "), changed };
}

/** The time a chore was due: that day, or the last time before it in the past week. */
function timeDue(c: Chore, day: string): string | null {
  if (choreFallsOn(c, day)) return day;
  return choreDays(c, shift(day, -LOOK_BACK_DAYS), shift(day, -1)).at(-1) ?? null;
}

function describeChange(viewer: Viewer, people: Person[], before: Chore, after: Chore): string {
  const parts: string[] = [];
  if (after.title !== before.title) parts.push(`renamed it “${after.title}”`);
  if (JSON.stringify(after.repeat) !== JSON.stringify(before.repeat) || after.startDay !== before.startDay) {
    parts.push(after.repeat ? `it's now ${lower(choreRepeatLabel(after))} from ${shortDate(after.startDay)}` : `it's now once, on ${shortDate(after.startDay)}`);
  }
  if (after.time !== before.time) parts.push(after.time ? `at ${after.time}` : "any time of day");
  if (after.notes !== before.notes) parts.push(after.notes ? "updated the notes" : "took the notes off");
  if (!samePeople(after.assigneeIds, before.assigneeIds)) parts.push(`now for ${forWhom(viewer, people, after.assigneeIds)}`);
  return `Changed “${before.title}”: ${parts.join(", ")}.`;
}
