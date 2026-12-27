import { weekDayOf, type WeekDay } from "./meal-times";
import { daySchema, eventTimesProblem, timeOfDaySchema } from "./schemas";

/**
 * Turning a letter into chores: a note from school, the dentist or the
 * landlord is read into the things it asks for, and the person checks them
 * before anything is saved. Something that happens at a set time (a trip, an
 * appointment) becomes a family calendar event; something somebody has to do
 * (pay, sign, pack) becomes a chore.
 *
 * Nothing here knows where the letter came from. Today that's photos; the
 * words of an email go through the same steps and the same check screen.
 */

/** The most things one letter can turn into. */
export const MAX_LETTER_ITEMS = 20;

/** Why an item is worth a second look before it's added. */
export const LETTER_CHECKS = ["no_day", "past", "weekday", "unclear", "no_quote"] as const;
export type LetterCheck = (typeof LETTER_CHECKS)[number];

export interface LetterItem {
  kind: "event" | "chore";
  title: string;
  /** A short extra from the letter that the title leaves out, such as "Cash or online". */
  detail: string | null;
  /** The day of the event, or the day to do the chore: ahead of `dueDay` when there's time. */
  day: string;
  /** Chores: the day the letter wants it by. Null when it happens on a day rather than by one. */
  dueDay: string | null;
  /** Events over several days: the last one. */
  endDay: string | null;
  startTime: string | null;
  /** Events only. */
  endTime: string | null;
  /** Events only. */
  location: string | null;
  /** The letter's own words this came from, each one really in the text. */
  quotes: string[];
  checks: LetterCheck[];
}

export interface LetterReading {
  /** Who it's from, as the letter says it: "Hillside Primary". */
  from: string | null;
  /** What the letter says, for showing where each item came from. */
  text: string;
  items: LetterItem[];
}

/** One item as it was read, before the app's own rules. */
export interface RawLetterItem {
  kind: "event" | "chore";
  title: string;
  detail: string | null;
  day: string | null;
  /** The day of the week the letter itself gives with the date, Monday 1 to Sunday 7. */
  weekDay: number | null;
  endDay: string | null;
  startTime: string | null;
  endTime: string | null;
  location: string | null;
  /** The day is a deadline, or the thing has to be ready by then. */
  readyBy: boolean;
  quotes: string[];
  unclear: boolean;
}

const clip = (s: string | null, n: number) => s?.trim().slice(0, n).trim() || null;
const dayOrNull = (d: string | null) => (d && daySchema.safeParse(d).success ? d : null);
const timeOrNull = (t: string | null) => (t && timeOfDaySchema.safeParse(t).success ? t : null);

function dayBefore(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
}

/**
 * Applies the app's rules to what was read. Anything due by a day is put on
 * the day before, so it isn't left to the last morning. Dates are checked
 * against the weekday the letter gives, and quotes against its text.
 */
export function letterItems(raw: RawLetterItem[], text: string, today: string): LetterItem[] {
  return raw.flatMap((r): LetterItem[] => {
    const title = clip(r.title, 200);
    if (!title) return [];
    const checks = new Set<LetterCheck>();
    const given = dayOrNull(r.day);
    if (!given) checks.add("no_day");
    if (given && r.weekDay !== null && weekDayOf(given) !== (r.weekDay as WeekDay)) checks.add("weekday");
    if (r.unclear) checks.add("unclear");
    const quotes = [...new Set(r.quotes.map((q) => q.trim()).filter((q) => q && findQuote(text, q)))].slice(0, 6);
    if (quotes.length === 0) checks.add("no_quote");

    const shared = { title, detail: clip(r.detail, 500), quotes };
    if (r.kind === "chore") {
      if (given && given < today) checks.add("past");
      const dueDay = r.readyBy ? given : null;
      const wanted = dueDay ? dayBefore(dueDay) : given;
      const day = wanted && wanted > today ? wanted : today;
      return [{
        ...shared, kind: "chore", day, dueDay, endDay: null,
        // A deadline's time isn't when to do it: the words it came from still say it.
        startTime: r.readyBy ? null : timeOrNull(r.startTime),
        endTime: null, location: null, checks: [...checks],
      }];
    }
    const day = given ?? today;
    const startTime = timeOrNull(r.startTime);
    const last = given ? dayOrNull(r.endDay) : null;
    // Only all-day events run over several days, so a trip away keeps its days and loses its times.
    const endDay = last && last > day ? last : null;
    const times = { day, endDay, startTime: endDay ? null : startTime, endTime: endDay ? null : timeOrNull(r.endTime) };
    if (eventTimesProblem(times)) times.endTime = null;
    if ((endDay ?? day) < today) checks.add("past");
    return [{ ...shared, kind: "event", ...times, dueDay: null, location: clip(r.location, 200), checks: [...checks] }];
  }).slice(0, MAX_LETTER_ITEMS);
}

/** Whether an item starts out ticked: not when it's over already, or it's an event with no day to put it on. */
export function letterItemWanted(item: LetterItem): boolean {
  return !item.checks.includes("past") && !(item.kind === "event" && item.checks.includes("no_day"));
}

/** The same item as the other kind, for when the reading picked wrong. */
export function switchLetterItem(item: LetterItem, kind: LetterItem["kind"]): LetterItem {
  if (item.kind === kind) return item;
  return kind === "event"
    ? { ...item, kind, day: item.dueDay ?? item.day, dueDay: null }
    : { ...item, kind, endDay: null, endTime: null, location: null };
}

// ---- Finding the words --------------------------------------------------------------------

const isWordChar = (c: string | undefined) => c !== undefined && (/\d/.test(c) || c.toLowerCase() !== c.toUpperCase());

/** Where `quote` first stands in `text` as whole words, whatever the line breaks, capitals and style of quote marks. */
export function findQuote(text: string, quote: string): [number, number] | null {
  const words = quote.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  const pattern = words
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/['‘’]/g, "['‘’]").replace(/["“”]/g, '["“”]').replace(/[-–—]/g, "[-–—]"))
    .join("\\s+");
  for (const m of text.matchAll(new RegExp(pattern, "gi"))) {
    const start = m.index;
    const end = start + m[0].length;
    const cutsIn = isWordChar(text[start]) && isWordChar(text[start - 1]);
    const cutsOut = isWordChar(text[end - 1]) && isWordChar(text[end]);
    if (!cutsIn && !cutsOut) return [start, end];
  }
  return null;
}

/** The text cut into pieces, with the quoted words marked, for highlighting them. */
export function markQuotes(text: string, quotes: string[]): { text: string; marked: boolean }[] {
  const spans = quotes
    .map((q) => findQuote(text, q))
    .filter((s): s is [number, number] => s !== null)
    .sort((a, b) => a[0] - b[0]);
  const out: { text: string; marked: boolean }[] = [];
  let at = 0;
  for (const [start, end] of spans) {
    const from = Math.max(start, at);
    if (end <= from) continue;
    if (from > at) out.push({ text: text.slice(at, from), marked: false });
    out.push({ text: text.slice(from, end), marked: true });
    at = end;
  }
  if (at < text.length) out.push({ text: text.slice(at), marked: false });
  return out;
}
