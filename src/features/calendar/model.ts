import { addDays, fromLocalDate, type LocalDate } from '@/lib/local-date';

/** A calendar month, "2026-12". */
export type YearMonth = string;

export function monthOf(date: LocalDate): YearMonth {
  return date.slice(0, 7);
}

export function addMonths(month: YearMonth, n: number): YearMonth {
  const [y, m] = month.split('-').map(Number);
  const index = y * 12 + (m - 1) + n;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** First and last day of the month. */
export function monthRange(month: YearMonth): { first: LocalDate; last: LocalDate } {
  const [y, m] = month.split('-').map(Number);
  const days = new Date(y, m, 0).getDate();
  return { first: `${month}-01`, last: `${month}-${String(days).padStart(2, '0')}` };
}

/** Weeks from Monday to Sunday that cover the month; null stands for days of other months. */
export function monthGrid(month: YearMonth): (LocalDate | null)[][] {
  const { first, last } = monthRange(month);
  const cells: (LocalDate | null)[] = Array((fromLocalDate(first).getDay() + 6) % 7).fill(null);
  for (let day = first; day <= last; day = addDays(day, 1)) cells.push(day);
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (LocalDate | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** "Декабрь 2026": the month's own name (nominative) with the year. */
export function monthTitle(month: YearMonth, locale: string): string {
  const [y, m] = month.split('-').map(Number);
  const name = new Intl.DateTimeFormat(locale, { month: 'long' }).format(new Date(y, m - 1, 15));
  return `${name.charAt(0).toLocaleUpperCase(locale)}${name.slice(1)} ${y}`;
}
