import { type CreateChore, type CreateEvent, type LetterItem, type LetterReading } from '@homefarer/shared';

import { eventTimeLabel, longDay } from '@/lib/dates';

/** A letter that's been read, with the photos on this device to compare against. */
export type ReadLetter = LetterReading & { uris: string[] };

/** Hands a reading to the check screen. It's only ever kept in memory, and is gone once it's checked. */
let pending: ReadLetter | null = null;

export function setLetter(letter: ReadLetter | null): void {
  pending = letter;
}

/** Left in place: a render can be thrown away before it shows, so the check screen clears it once it's on screen. */
export function pendingLetter(): ReadLetter | null {
  return pending;
}

/** What goes in the notes: the extra detail, the deadline, and the letter's own words, so they outlive the letter. */
export function letterNotes(item: LetterItem, from: string | null): string {
  const quoted = item.quotes.map((q) => `“${q.replace(/\s+/g, ' ')}”`).join(', ');
  return [
    item.detail,
    item.dueDay ? `Due ${longDay(item.dueDay)}.` : null,
    quoted ? `${from ? `Letter from ${from}` : 'From a letter'}: ${quoted}` : null,
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 2000);
}

/** "Thursday 14 January, due Friday 15 January" for a chore; "Friday 15 January, 08:40 to 15:00" for an event. */
export function letterItemWhen(item: LetterItem): string {
  if (item.kind === 'event') return `${longDay(item.day)}, ${eventTimeLabel(item).replace(/^All/, 'all')}`;
  return [
    longDay(item.day),
    item.startTime ? ` at ${item.startTime}` : '',
    item.dueDay && item.dueDay !== item.day ? `, due ${longDay(item.dueDay)}` : item.dueDay ? ', the day it’s due' : '',
  ].join('');
}

export function letterChore(item: LetterItem, from: string | null, assigneeIds: string[]): CreateChore {
  return {
    title: item.title.trim(),
    notes: letterNotes(item, from) || null,
    startDay: item.day,
    time: item.startTime,
    repeat: null,
    assigneeIds,
  };
}

export function letterEvent(item: LetterItem, from: string | null): CreateEvent {
  return {
    title: item.title.trim(),
    day: item.day,
    endDay: item.endDay,
    startTime: item.startTime,
    endTime: item.endTime,
    location: item.location,
    notes: letterNotes(item, from) || null,
    visibility: 'household',
  };
}
