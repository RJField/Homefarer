import { describe, expect, it, vi } from 'vitest';

vi.mock('@react-native-async-storage/async-storage', () => ({ default: {} }));

const { KEEP_FOR, parseProgress, timeLeft } = await import('../src/lib/cook-progress');

const now = 1_800_000_000_000;
const saved = { page: 3, servings: 4, have: [0, 2], timers: [{ id: 't', label: '15 min', step: 5, endsAt: now + 60_000, left: null }], savedAt: now - 1000 };

describe('cook progress', () => {
  it('reads back what was saved', () => {
    expect(parseProgress(JSON.stringify(saved), now)).toEqual(saved);
  });

  it('forgets it after half a day', () => {
    expect(parseProgress(JSON.stringify({ ...saved, savedAt: now - KEEP_FOR - 1 }), now)).toBeNull();
  });

  it('ignores anything damaged', () => {
    expect(parseProgress(null, now)).toBeNull();
    expect(parseProgress('{', now)).toBeNull();
    expect(parseProgress(JSON.stringify({ ...saved, page: -1 }), now)).toBeNull();
    expect(parseProgress(JSON.stringify({ ...saved, have: ['a'] }), now)).toBeNull();
  });

  it('drops a broken timer but keeps the rest', () => {
    const p = parseProgress(JSON.stringify({ ...saved, timers: [...saved.timers, { id: 'x' }] }), now);
    expect(p?.timers).toHaveLength(1);
  });
});

describe('timeLeft', () => {
  it('counts down while running and holds while paused', () => {
    expect(timeLeft({ id: 'a', label: '', step: 0, endsAt: now + 5000, left: null }, now)).toBe(5000);
    expect(timeLeft({ id: 'a', label: '', step: 0, endsAt: null, left: 42_000 }, now)).toBe(42_000);
  });
});
