import type { Meal } from '@/db/schema';

import { addDays, fromLocalDate, isLocalDate, type LocalDate } from './local-date';

/** Parses a non-negative number typed by a person; accepts a comma as decimal separator. */
export function parseNumber(text: string): number | null {
  const t = text.replace(/\s/g, '').replace(',', '.');
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(t)) return null;
  return Number(t);
}

/** Rounds and formats a number the Russian way (decimal comma, no grouping). */
export function formatNum(n: number, digits = 0): string {
  const f = 10 ** digits;
  return String(Math.round(n * f) / f).replace('.', ',');
}

/** Number to show in an editable field: empty for zero when `blankZero` is set. */
export function numToInput(n: number | null | undefined, blankZero = false, digits = 1): string {
  if (n == null || (blankZero && n === 0)) return '';
  return formatNum(n, digits);
}

/** Keeps digits only and inserts dots, so "15041990" becomes "15.04.1990" while typing. */
export function maskDateInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  const parts = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)].filter(Boolean);
  return parts.join('.');
}

/** "15.04.1990" → "1990-04-15"; null when the day does not exist. */
export function parseRuDate(text: string): LocalDate | null {
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(text.trim());
  if (!m) return null;
  const value = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return isLocalDate(value) ? value : null;
}

export function formatRuDate(date: LocalDate): string {
  const [y, m, d] = date.split('-');
  return `${d}.${m}.${y}`;
}

export type RelativeDay = 'today' | 'yesterday' | 'tomorrow' | null;

export function relativeDay(date: LocalDate, today: LocalDate): RelativeDay {
  if (date === today) return 'today';
  if (date === addDays(today, -1)) return 'yesterday';
  if (date === addDays(today, 1)) return 'tomorrow';
  return null;
}

/** "3 декабря, ср" in the given locale; the year is added when it differs from today's. */
export function formatDay(date: LocalDate, today: LocalDate, locale: string): string {
  const d = fromLocalDate(date);
  const sameYear = date.slice(0, 4) === today.slice(0, 4);
  const day = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(d);
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(d);
  return `${day}, ${weekday}`;
}

/** "20 марта", with the year when it is not this year's: a day further away than a week. */
export function formatDayMonth(date: LocalDate, today: LocalDate, locale: string): string {
  const sameYear = date.slice(0, 4) === today.slice(0, 4);
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(fromLocalDate(date));
}

/** "3 дек., ср": a compact day label for lists of many days. */
export function formatShortDay(date: LocalDate, locale: string): string {
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(fromLocalDate(date));
  return `${formatShortDate(date, locale)}, ${weekday}`;
}

/** "3 дек.": day and short month, for narrow labels. */
export function formatShortDate(date: LocalDate, locale: string): string {
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(
    fromLocalDate(date),
  );
}

/**
 * Name of a day of the week (JavaScript getDay() number) in the given locale: "пн" or
 * "понедельник". 1 January 2024 was a Monday, so its week supplies the dates.
 */
export function weekdayName(weekday: number, locale: string, width: 'short' | 'long'): string {
  const date = new Date(2024, 0, weekday === 0 ? 7 : weekday, 12);
  return new Intl.DateTimeFormat(locale, { weekday: width }).format(date);
}

/** Meal that most people would log at this time of day. */
export function defaultMealFor(date: Date): Meal {
  const h = date.getHours();
  if (h < 11) return 'breakfast';
  if (h < 15) return 'lunch';
  if (h < 17) return 'snack';
  if (h < 22) return 'dinner';
  return 'snack';
}
