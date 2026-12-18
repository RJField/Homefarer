import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/**
 * The time now, kept fresh: on the hour, every hour, and whenever the app comes back to the front.
 * Screens that stay open, like the tabs, use it so "today", the greeting and the meal that's next
 * move on at midnight (and at the hours they change) instead of keeping the time they were first shown.
 */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const d = new Date();
    const nextHour = new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() + 1, 0, 1);
    const timer = setTimeout(() => setNow(new Date()), nextHour.getTime() - d.getTime());
    return () => clearTimeout(timer);
  }, [now]);

  useEffect(() => {
    // Timers don't run while a phone sleeps, so check again when the app comes back.
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setNow((was) => (sameHour(was, new Date()) ? was : new Date()));
    });
    return () => sub.remove();
  }, []);

  return now;
}

function sameHour(a: Date, b: Date): boolean {
  return a.toDateString() === b.toDateString() && a.getHours() === b.getHours();
}
