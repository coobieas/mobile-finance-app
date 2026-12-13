import { mealValues, type Meal } from '@/db/schema';
import type { Nutrients } from '@/domain/nutrition';
import { chartScale, round1, scaleY } from '@/lib/chart-scale';
import { addDays, daysBetween, fromLocalDate, toLocalDate, type LocalDate } from '@/lib/local-date';
import { normalizeSearch } from '@/lib/search';
import type { DayTotals } from '@/repositories/diary';

export const periodValues = ['7', '30', '90'] as const;
export type Period = (typeof periodValues)[number];

/** First and last day of a period that ends today. */
export function periodRange(today: LocalDate, period: Period): { from: LocalDate; to: LocalDate } {
  return { from: addDays(today, 1 - Number(period)), to: today };
}

/** The same number of days just before the period, to compare averages with. */
export function previousPeriodRange(
  today: LocalDate,
  period: Period,
): { from: LocalDate; to: LocalDate } {
  const days = Number(period);
  return { from: addDays(today, 1 - 2 * days), to: addDays(today, -days) };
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
   * going, and so are empty days, which mostly mean "forgot to log" rather than "ate nothing",
   * and days the person marked as logged only in part.
   */
  average: Nutrients | null;
  /** How many days the average covers. */
  averagedDays: number;
  /** Finished days with entries left out of the average as marked logged only in part. */
  incompleteDays: number;
}

/**
 * Days that count towards averages: finished, with entries, and not marked as logged only in
 * part. The same rule for every average in the statistics.
 */
export function countsForAverage(d: DayTotals, today: LocalDate): boolean {
  return d.entries > 0 && d.localDate !== today && !d.incomplete;
}

export function summarize(days: DayTotals[], today: LocalDate): PeriodSummary {
  const logged = days.filter((d) => d.entries > 0);
  const finished = logged.filter((d) => countsForAverage(d, today));
  const incompleteDays = logged.filter((d) => d.localDate !== today && d.incomplete).length;
  if (finished.length === 0) {
    return { loggedDays: logged.length, average: null, averagedDays: 0, incompleteDays };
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
    incompleteDays,
  };
}

export interface KcalRange {
  min: { localDate: LocalDate; kcal: number };
  max: { localDate: LocalDate; kcal: number };
}

/**
 * The lightest and the heaviest of the days the average covers (the latest of equal days);
 * null below two such days or when they are all equal.
 */
export function kcalRange(days: DayTotals[], today: LocalDate): KcalRange | null {
  const counted = days.filter((d) => countsForAverage(d, today));
  if (counted.length < 2) return null;
  let min = counted[0];
  let max = counted[0];
  for (const d of counted) {
    const kcal = Math.round(d.kcal);
    if (
      kcal < Math.round(min.kcal) ||
      (kcal === Math.round(min.kcal) && d.localDate > min.localDate)
    )
      min = d;
    if (
      kcal > Math.round(max.kcal) ||
      (kcal === Math.round(max.kcal) && d.localDate > max.localDate)
    )
      max = d;
  }
  if (Math.round(min.kcal) === Math.round(max.kcal)) return null;
  return {
    min: { localDate: min.localDate, kcal: min.kcal },
    max: { localDate: max.localDate, kcal: max.kcal },
  };
}

/** The days marked as logged only in part among the totals. */
export function incompleteDates(days: DayTotals[]): ReadonlySet<LocalDate> {
  return new Set(days.filter((d) => d.incomplete).map((d) => d.localDate));
}

/**
 * Entries without those of the given days, for figures that the missing part of a day would
 * skew, such as meal shares or the eating window.
 */
export function withoutDays<T extends { localDate: LocalDate }>(
  entries: readonly T[],
  days: ReadonlySet<LocalDate>,
): T[] {
  return days.size === 0 ? [...entries] : entries.filter((e) => !days.has(e.localDate));
}

/** What the day bars show: calories, or grams of one macronutrient. */
export const dayMetrics = ['kcal', 'protein', 'fat', 'carbs'] as const;
export type DayMetric = (typeof dayMetrics)[number];

/** The norm a day bar is compared with: the calorie norm or the macro target in grams. */
export function metricTarget(
  profile: { targetKcal: number; proteinG: number; fatG: number; carbsG: number },
  metric: DayMetric,
): number {
  return metric === 'kcal' ? profile.targetKcal : profile[`${metric}G`];
}

/**
 * Upper end of the day bars' scale: a quarter above the target, or the biggest day if that is
 * higher, so the target mark stays put while the period has no extreme days.
 */
export function barScale(days: DayTotals[], target: number, metric: DayMetric = 'kcal'): number {
  return Math.max(target * 1.25, ...days.map((d) => d[metric]), 1);
}

export interface WeightPoint {
  localDate: LocalDate;
  weightKg: number;
  /** Position across the period, 0 at its first day and 1 at its last. */
  x: number;
  /** Height on the scale, 0 at the lowest tick and 1 at the highest. */
  y: number;
}

export interface WeightChart {
  /** Oldest first. */
  points: WeightPoint[];
  /** Round values for the gridlines, lowest first; the first and last bound the scale. */
  ticks: number[];
  /** Last weight minus the first one in the period, kg. */
  change: number;
  /** Height of the target weight line, or null when there is none or it is far off. */
  target: number | null;
}

/**
 * A target this close to the period's weights is drawn and the scale stretches to it; a
 * farther one would squash the line flat, so then only the text says how far it is.
 */
const NEAR_TARGET_KG = 3;

/**
 * Weights of a period placed on a shared scale. The scale is not anchored at zero: a body
 * weight moves by a few percent, and the change is what the chart is for. Null when fewer
 * than two weights fall into the period, since one point makes no trend.
 */
export function weightChart(
  weights: { localDate: LocalDate; weightKg: number }[],
  from: LocalDate,
  to: LocalDate,
  targetKg: number | null = null,
): WeightChart | null {
  const span = Math.max(daysBetween(from, to), 1);
  const inPeriod = weights
    .filter((w) => w.localDate >= from && w.localDate <= to)
    .sort((a, b) => a.localDate.localeCompare(b.localDate));
  if (inPeriod.length < 2) return null;

  const values = inPeriod.map((w) => w.weightKg);
  let min = Math.min(...values);
  let max = Math.max(...values);
  const showTarget =
    targetKg != null && targetKg >= min - NEAR_TARGET_KG && targetKg <= max + NEAR_TARGET_KG;
  if (showTarget) {
    min = Math.min(min, targetKg);
    max = Math.max(max, targetKg);
  }
  const scale = chartScale(min, max);
  const first = values[0] ?? 0;
  const last = values[values.length - 1] ?? 0;

  return {
    points: inPeriod.map((w) => ({
      localDate: w.localDate,
      weightKg: w.weightKg,
      x: daysBetween(from, w.localDate) / span,
      y: scaleY(scale, w.weightKg),
    })),
    ticks: scale.ticks,
    change: round1(last - first),
    target: showTarget ? scaleY(scale, targetKg) : null,
  };
}

/** How far back the record streak is looked for. */
export const STREAK_WINDOW_DAYS = 365;

export interface Streak {
  /** Days in a row with entries up to today, or up to yesterday while today has none yet. */
  current: number;
  /** The longest run within the window. */
  best: number;
  loggedToday: boolean;
}

/**
 * Days in a row with something in the diary. Today without entries does not break the
 * streak yet: the day is not over.
 */
export function streak(loggedDates: LocalDate[], today: LocalDate): Streak {
  const logged = new Set(loggedDates);
  const loggedToday = logged.has(today);
  let current = 0;
  for (
    let day = loggedToday ? today : addDays(today, -1);
    logged.has(day);
    day = addDays(day, -1)
  ) {
    current++;
  }
  let best = 0;
  let run = 0;
  let previous: LocalDate | null = null;
  for (const day of [...logged].sort()) {
    run = previous && daysBetween(previous, day) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    previous = day;
  }
  return { current, best, loggedToday };
}

/** How many foods the "most calories" list shows. */
export const TOP_FOODS_LIMIT = 5;

export interface TopFood {
  /** The food reference, or "name:" and the normalized name for entries without one. */
  key: string;
  /** The name of the latest entry, so a renamed food shows its current name. */
  name: string;
  /** Kilocalories or grams of protein, by what the list is ranked on. */
  value: number;
  /** Part of the whole period's amount, 0 to 1. */
  share: number;
  /** How many entries were added up. */
  entries: number;
}

export interface TopFoods {
  items: TopFood[];
  /** The amount in every entry of the period, the base of the shares. */
  total: number;
}

/** What the top foods are ranked on: calories or protein. */
export type TopFoodsBy = 'kcal' | 'protein';

/**
 * The foods that gave the most calories (or protein) in a period. Entries of the same food add
 * up through its reference; entries without one (quick calories, photo dishes, typed by hand)
 * add up by name. Entries are expected oldest first, as `listEntriesBetween` returns them.
 */
export function topFoods(
  entries: { foodRef: string | null; name: string; kcal: number; protein: number }[],
  limit: number = TOP_FOODS_LIMIT,
  by: TopFoodsBy = 'kcal',
): TopFoods {
  const groups = new Map<string, Omit<TopFood, 'share'>>();
  let total = 0;
  for (const e of entries) {
    const amount = e[by];
    if (!(amount > 0)) continue;
    total += amount;
    const key = e.foodRef ?? `name:${normalizeSearch(e.name)}`;
    const group = groups.get(key);
    if (group) {
      group.value += amount;
      group.entries++;
      group.name = e.name;
    } else {
      groups.set(key, { key, name: e.name, value: amount, entries: 1 });
    }
  }
  const items = [...groups.values()]
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, 'ru'))
    .slice(0, limit)
    .map((g) => ({ ...g, share: g.value / total }));
  return { items, total };
}

export interface MealShare {
  meal: Meal;
  kcal: number;
  /** Part of all the period's calories, 0 to 1. */
  share: number;
}

/**
 * Calories of each meal over a period and their part of the whole, in the diary's meal order.
 * Null when the period has no calories, since shares of nothing say nothing.
 */
export function mealShares(entries: { meal: Meal; kcal: number }[]): MealShare[] | null {
  const kcal = new Map<Meal, number>(mealValues.map((m) => [m, 0]));
  let total = 0;
  for (const e of entries) {
    if (!(e.kcal > 0)) continue;
    kcal.set(e.meal, (kcal.get(e.meal) ?? 0) + e.kcal);
    total += e.kcal;
  }
  if (total === 0) return null;
  return mealValues.map((meal) => {
    const value = kcal.get(meal) ?? 0;
    return { meal, kcal: value, share: value / total };
  });
}

/** Monday first, as Russian calendars do; values are JavaScript's getDay() numbers. */
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export interface WeekdayAverage {
  weekday: Weekday;
  /** Average kcal over this weekday's days that count for averages; null when there are none. */
  kcal: number | null;
  days: number;
}

/**
 * Average calories for each day of the week, Monday first, over the period's finished days with
 * entries (the same days as the period average). Null with fewer than two weekdays known, since
 * there is nothing to compare then.
 */
export function weekdayAverages(days: DayTotals[], today: LocalDate): WeekdayAverage[] | null {
  const sums = new Map<number, { kcal: number; days: number }>();
  for (const d of days) {
    if (!countsForAverage(d, today)) continue;
    const weekday = fromLocalDate(d.localDate).getDay();
    const sum = sums.get(weekday) ?? { kcal: 0, days: 0 };
    sums.set(weekday, { kcal: sum.kcal + d.kcal, days: sum.days + 1 });
  }
  if (sums.size < 2) return null;
  return WEEKDAYS.map((weekday) => {
    const sum = sums.get(weekday);
    return sum
      ? { weekday, kcal: sum.kcal / sum.days, days: sum.days }
      : { weekday, kcal: null, days: 0 };
  });
}

export interface WeekAverage {
  /** First and last day of the calendar week that fall in the period. */
  from: LocalDate;
  to: LocalDate;
  /** Average calories of the week's finished days with entries; null when it has none. */
  kcal: number | null;
  /** How many days the average covers. */
  days: number;
}

/**
 * Average calories of each calendar week (Monday to Sunday) in the period, newest first, over
 * finished days with entries like the period average. Null below two weeks with such days,
 * where there is no trend to see.
 */
export function weeklyAverages(days: DayTotals[], today: LocalDate): WeekAverage[] | null {
  const weeks = new Map<
    LocalDate,
    { from: LocalDate; to: LocalDate; kcal: number; days: number }
  >();
  for (const d of days) {
    const start = weekStart(d.localDate);
    const week = weeks.get(start) ?? { from: d.localDate, to: d.localDate, kcal: 0, days: 0 };
    if (d.localDate < week.from) week.from = d.localDate;
    if (d.localDate > week.to) week.to = d.localDate;
    if (countsForAverage(d, today)) {
      week.kcal += d.kcal;
      week.days += 1;
    }
    weeks.set(start, week);
  }
  const result = [...weeks.entries()]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([, w]) => ({
      from: w.from,
      to: w.to,
      kcal: w.days > 0 ? w.kcal / w.days : null,
      days: w.days,
    }));
  return result.filter((w) => w.kcal != null).length >= 2 ? result : null;
}

/** Monday of the week that holds `date`: weeks start on Monday, as in Russia. */
export function weekStart(date: LocalDate): LocalDate {
  const weekday = fromLocalDate(date).getDay(); // 0 = Sunday
  return addDays(date, -((weekday + 6) % 7));
}

export interface WeekBudget {
  /** Monday and Sunday of this week. */
  from: LocalDate;
  to: LocalDate;
  /** Calories logged from Monday to today, today included. */
  eaten: number;
  /** The daily norm times seven. */
  budget: number;
  /** Days of the week before today without entries; they count as 0 kcal. */
  emptyDays: number;
  /** Days of the week so far marked as logged only in part; more was eaten than counted. */
  incompleteDays: number;
}

/** This week's calories so far against seven days of the norm. */
export function weekBudget(totals: DayTotals[], today: LocalDate, targetKcal: number): WeekBudget {
  const from = weekStart(today);
  const inWeek = totals.filter((d) => d.localDate >= from && d.localDate <= today);
  const loggedBefore = inWeek.filter((d) => d.entries > 0 && d.localDate < today).length;
  return {
    from,
    to: addDays(from, 6),
    eaten: inWeek.reduce((sum, d) => sum + d.kcal, 0),
    budget: targetKcal * 7,
    emptyDays: daysBetween(from, today) - loggedBefore,
    incompleteDays: inWeek.filter((d) => d.entries > 0 && d.incomplete).length,
  };
}

/** Finished days needed before an eating window is shown; fewer would say little. */
export const EATING_WINDOW_MIN_DAYS = 3;

export interface EatingWindow {
  /** Average time of the day's first and last meal, minutes after midnight. */
  firstMinute: number;
  lastMinute: number;
  /** Finished days it is averaged over. */
  days: number;
}

/**
 * When the day's eating usually starts and ends: the average time of the first and of the last
 * entry over finished days. Only entries logged on their own day count, as their `eatenAt` is
 * when they were logged; entries added to another day later have its midday instead. Null
 * below EATING_WINDOW_MIN_DAYS days.
 */
export function eatingWindow(
  entries: { localDate: LocalDate; eatenAt: string; createdAt: string }[],
  today: LocalDate,
): EatingWindow | null {
  const byDay = new Map<LocalDate, { first: number; last: number }>();
  for (const e of entries) {
    if (e.localDate >= today) continue;
    if (toLocalDate(new Date(e.createdAt)) !== e.localDate) continue;
    const eaten = new Date(e.eatenAt);
    if (toLocalDate(eaten) !== e.localDate) continue;
    const minute = eaten.getHours() * 60 + eaten.getMinutes();
    const day = byDay.get(e.localDate);
    byDay.set(
      e.localDate,
      day
        ? { first: Math.min(day.first, minute), last: Math.max(day.last, minute) }
        : { first: minute, last: minute },
    );
  }
  const days = [...byDay.values()];
  if (days.length < EATING_WINDOW_MIN_DAYS) return null;
  const average = (pick: (d: { first: number; last: number }) => number) =>
    Math.round(days.reduce((sum, d) => sum + pick(d), 0) / days.length);
  return {
    firstMinute: average((d) => d.first),
    lastMinute: average((d) => d.last),
    days: days.length,
  };
}
