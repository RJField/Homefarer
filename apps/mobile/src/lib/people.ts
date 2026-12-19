import type { Household, HouseholdMember } from '@/lib/api';

/** "Sam", "Sam and Alex", "Sam, Alex and Jo". */
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** The household's people on a chore, in the order they were picked. People who left are skipped. */
export function peopleOn(household: Household | undefined, ids: string[]): HouseholdMember[] {
  return ids.flatMap((id) => household?.members.find((m) => m.userId === id) ?? []);
}

/** "You", "Sam", "You and Sam", "Sam, Alex and Jo": you first, then the others in order. Empty: nobody. */
export function whoLabel(household: Household | undefined, ids: string[], myId: string | undefined): string {
  const people = peopleOn(household, ids);
  const mine = people.some((p) => p.userId === myId);
  return joinNames([...(mine ? ['You'] : []), ...people.filter((p) => p.userId !== myId).map((p) => p.name)]);
}

/** Adds someone to a list of people, or takes them off it. */
export function togglePerson(ids: string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
}

/** The same people, in any order. */
export function samePeople(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((id) => b.includes(id));
}
