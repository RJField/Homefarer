/** Calendar days as "2026-12-17" strings, in the phone's own time zone. */

export function toDay(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function fromDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y!, m! - 1, d!);
}

export function addDays(day: string, n: number): string {
  const d = fromDay(day);
  d.setDate(d.getDate() + n);
  return toDay(d);
}

export const today = () => toDay(new Date());

/** The later of two days. */
export const maxDay = (a: string, b: string) => (a > b ? a : b);

/** The Monday of the week the day is in. */
export function weekStart(day: string): string {
  const d = fromDay(day);
  return addDays(day, -((d.getDay() + 6) % 7));
}

export function weekDays(start: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** "Today", "Tomorrow", or "Thu 17". */
export function shortDay(day: string): string {
  if (day === today()) return 'Today';
  if (day === addDays(today(), 1)) return 'Tomorrow';
  const d = fromDay(day);
  return `${d.toLocaleDateString(undefined, { weekday: 'short' })} ${d.getDate()}`;
}

/** "Thursday 17 December". */
export function longDay(day: string): string {
  return fromDay(day).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
}

export const SLOT_LABEL = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner' } as const;

/** "All day", "17:00", or "17:00 to 18:00"; multi-day events say until when. */
export function eventTimeLabel(e: { day: string; endDay: string | null; startTime: string | null; endTime: string | null }): string {
  if (!e.startTime) {
    if (!e.endDay || e.endDay === e.day) return 'All day';
    return `All day, until ${fromDay(e.endDay).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}`;
  }
  return e.endTime ? `${e.startTime} to ${e.endTime}` : e.startTime;
}

/** "Today", "Yesterday", or "Thu 17 Dec", for a moment such as when a shopping trip started. */
export function dayOf(iso: string): string {
  const day = toDay(new Date(iso));
  if (day === today()) return 'Today';
  if (day === addDays(today(), -1)) return 'Yesterday';
  return fromDay(day).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

/** "Fri 18 Dec": the date itself, even when it's today. */
export function dateOf(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

/**
 * A chat's name. A shopping trip's chat also gives the date the shopper set off, since there's one for every trip:
 * "Robin's Shopping Trip · Fri 18 Dec".
 */
export function chatTitle(c: { kind: string; title: string; createdAt: string }): string {
  return c.kind === 'trip' ? `${c.title} · ${dateOf(c.createdAt)}` : c.title;
}

/** "18:42" for a moment today, "Yesterday", "Tue" within the last week, else "17 Dec": when a chat last moved. */
export function chatTime(iso: string, now = new Date()): string {
  const at = new Date(iso);
  const day = toDay(at);
  const todayIs = toDay(now);
  if (day === todayIs) return clockOf(at);
  if (day === addDays(todayIs, -1)) return 'Yesterday';
  if (day > addDays(todayIs, -7)) return at.toLocaleDateString(undefined, { weekday: 'short' });
  return at.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** "18:42": the time of day, in the phone's own style. */
export function clockOf(at: Date | string): string {
  return new Date(at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}
