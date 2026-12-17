import type { MealSlot } from "@homefarer/shared";
import { and, eq, gte, inArray, lte } from "drizzle-orm";

import { loadViewer, viewersOf, visibleTo } from "../access";
import { auth } from "../auth";
import type { Db } from "../db";
import { calendarLink, mealPlanEntry, recipe } from "../db/schema";
import { env } from "../env";
import { googleCalendar, type CalendarEvent } from "./google";

type Meal = typeof mealPlanEntry.$inferSelect;
type Link = typeof calendarLink.$inferSelect;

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

function addMinutes(day: string, time: string, minutes: number): string {
  const [h, m] = time.split(":").map(Number);
  const total = h! * 60 + m! + minutes;
  const pad = (n: number) => String(n).padStart(2, "0");
  // Meals never run past midnight, so the day stays the same.
  return `${day}T${pad(Math.floor(total / 60))}:${pad(total % 60)}:00`;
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

async function pushOne(db: Db, link: Link, meal: Meal, removed: boolean) {
  try {
    const google = clientFor(link);
    if (removed) await google.deleteEvent(link.googleCalendarId, eventId(meal.id));
    else await google.putEvent(link.googleCalendarId, eventId(meal.id), mealEvent(meal, link.timeZone, await recipeLinkFor(db, link.userId, meal)));
    await record(db, link, null);
  } catch (e) {
    await record(db, link, e);
  }
}

const pending = new Set<Promise<void>>();

/** Waits for calendar updates in flight. For tests and shutdown. */
export async function calendarIdle(): Promise<void> {
  while (pending.size > 0) await Promise.all([...pending]);
}

function background(work: Promise<void>) {
  const p = work.catch((e) => console.error("Calendar sync failed:", e)).finally(() => pending.delete(p));
  pending.add(p);
}

/**
 * Brings everyone's calendar in step after a meal changed. `before` is the
 * meal as it was, so that people who can no longer see it lose the event.
 * Runs in the background: a slow or failing Google never holds up the app.
 */
export function mealChanged(db: Db, meal: Meal, opts: { removed?: boolean; before?: Meal } = {}): void {
  background(
    (async () => {
      const now = opts.removed ? [] : await viewersOf(db, "meal_plan", meal);
      const was = opts.before || opts.removed ? await viewersOf(db, "meal_plan", opts.before ?? meal) : [];
      const everyone = [...new Set([...now, ...was])];
      if (everyone.length === 0) return;
      const links = await db.select().from(calendarLink).where(inArray(calendarLink.userId, everyone));
      await Promise.all(links.map((link) => pushOne(db, link, meal, !now.includes(link.userId))));
    })(),
  );
}

/** Puts a person's visible meals from a week ago to eight weeks ahead into their calendar. */
export async function backfill(db: Db, link: Link, today: string): Promise<number> {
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
  return meals.length;
}
