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
