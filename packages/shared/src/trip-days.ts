/**
 * Shopping for some days' meals: which lines on a list a trip is for. A line is left off only when every amount on it
 * came from a planned meal on a day that wasn't picked. Anything typed in, asked for in a chat, added from a recipe,
 * or from a meal this person can't see stays on, so nothing anyone asked for goes missing.
 */
export function forTripDays(sources: { source: string; day: string | null }[] | undefined, days: readonly string[] | null | undefined): boolean {
  if (!days || days.length === 0 || !sources || sources.length === 0) return true;
  return sources.some((s) => s.source !== "meal_plan" || s.day === null || days.includes(s.day));
}
