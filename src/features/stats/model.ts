import type { Nutrients } from '@/domain/nutrition';
import { addDays, type LocalDate } from '@/lib/local-date';
import type { DayTotals } from '@/repositories/diary';

export const periodValues = ['7', '30'] as const;
export type Period = (typeof periodValues)[number];

/** First and last day of a period that ends today. */
export function periodRange(today: LocalDate, period: Period): { from: LocalDate; to: LocalDate } {
  return { from: addDays(today, 1 - Number(period)), to: today };
}

/** Every day of the period, newest first, with zero totals for days without entries. */
export function fillPeriod(totals: DayTotals[], today: LocalDate, period: Period): DayTotals[] {
  const byDate = new Map(totals.map((d) => [d.localDate, d]));
  return Array.from({ length: Number(period) }, (_, i) => {
    const localDate = addDays(today, -i);
    return (
      byDate.get(localDate) ?? { localDate, kcal: 0, protein: 0, fat: 0, carbs: 0, entries: 0 }
    );
  });
}

export interface PeriodSummary {
  /** Days with at least one entry, today included. */
  loggedDays: number;
  /**
   * Average per day over finished days with entries. Today is left out while it is still
   * going, and so are empty days, which mostly mean "forgot to log" rather than "ate nothing".
   */
  average: Nutrients | null;
  /** How many days the average covers. */
  averagedDays: number;
}

export function summarize(days: DayTotals[], today: LocalDate): PeriodSummary {
  const logged = days.filter((d) => d.entries > 0);
  const finished = logged.filter((d) => d.localDate !== today);
  if (finished.length === 0) {
    return { loggedDays: logged.length, average: null, averagedDays: 0 };
  }
  const sum = finished.reduce(
    (acc, d) => ({
      kcal: acc.kcal + d.kcal,
      protein: acc.protein + d.protein,
      fat: acc.fat + d.fat,
      carbs: acc.carbs + d.carbs,
    }),
    { kcal: 0, protein: 0, fat: 0, carbs: 0 },
  );
  const n = finished.length;
  return {
    loggedDays: logged.length,
    average: {
      kcal: sum.kcal / n,
      protein: sum.protein / n,
      fat: sum.fat / n,
      carbs: sum.carbs / n,
    },
    averagedDays: n,
  };
}

/**
 * Upper end of the day bars' scale: a quarter above the target, or the biggest day if that is
 * higher, so the target mark stays put while the period has no extreme days.
 */
export function barScale(days: DayTotals[], targetKcal: number): number {
  return Math.max(targetKcal * 1.25, ...days.map((d) => d.kcal), 1);
}
