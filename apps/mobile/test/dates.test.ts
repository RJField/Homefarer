import { describe, expect, it } from 'vitest';
import { addDays, toDay, weekDays, weekStart } from '../src/lib/dates';

// The meal plan, chores and calendar all page by these days, so an off-by-one
// around a month end or a clock change would show the wrong week.
describe('calendar days', () => {
  it('starts weeks on Monday, including from a Sunday', () => {
    expect(weekStart('2026-12-17')).toBe('2026-12-14');
    expect(weekStart('2026-12-20')).toBe('2026-12-14');
    expect(weekStart('2026-12-14')).toBe('2026-12-14');
  });

  it('crosses month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(weekDays('2026-12-28')).toEqual([
      '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03',
    ]);
  });

  it('gives seven different days across a clock change', () => {
    for (const tz of ['America/Los_Angeles', 'Europe/London', 'Australia/Sydney']) {
      process.env.TZ = tz;
      for (const start of ['2027-03-08', '2027-03-22', '2027-03-29', '2027-10-25', '2027-10-04', '2027-11-01']) {
        expect(new Set(weekDays(start)).size).toBe(7);
        expect(addDays(start, 7)).toBe(weekDays(addDays(start, 7))[0]);
        expect(weekStart(addDays(start, 6))).toBe(start);
      }
    }
  });

  it('names the local day, not the UTC one', () => {
    process.env.TZ = 'America/Los_Angeles';
    expect(toDay(new Date('2026-12-18T07:30:00Z'))).toBe('2026-12-17');
  });
});
