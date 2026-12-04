import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { toLocalDate, type LocalDate } from './local-date';

/** Milliseconds until the next local midnight (plus a second of margin). */
export function msUntilNextDay(now: Date = new Date()): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
  return next.getTime() - now.getTime();
}

/**
 * Today's local date that updates by itself: at midnight while the app is open, and when the
 * app comes back to the foreground on a new day.
 */
export function useToday(): LocalDate {
  const [today, setToday] = useState(toLocalDate);

  useEffect(() => {
    const refresh = () => setToday(toLocalDate());
    const timer = setTimeout(refresh, msUntilNextDay());
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, [today]);

  return today;
}
