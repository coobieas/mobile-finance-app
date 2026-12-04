import type { WeightLog } from '@/db/schema';
import { addDays, daysBetween, type LocalDate } from '@/lib/local-date';

import type { WeightGoalProgress } from './model';

/** The pace is read from the weighings of the last four weeks. */
export const TREND_DAYS = 28;
/** Fewer weighings, or weighings closer together, mostly show water and salt, not fat. */
export const TREND_MIN_WEIGHINGS = 3;
export const TREND_MIN_SPAN_DAYS = 10;
/** Slower than this, kg per week, the weight is treated as standing still. */
export const STABLE_KG_PER_WEEK = 0.05;
/** Farther than this the date says nothing useful. */
export const FORECAST_MAX_DAYS = 365;

/**
 * Change of weight in kg per week over the last four weeks: the slope of the least squares
 * line through the weighings, so one heavy morning does not swing it. Null when there are
 * too few weighings, or they are too close together, to tell.
 */
export function weightTrend(
  logs: Pick<WeightLog, 'localDate' | 'weightKg'>[],
  today: LocalDate,
): number | null {
  const from = addDays(today, -(TREND_DAYS - 1));
  const points = logs
    .filter((l) => l.localDate >= from && l.localDate <= today)
    .map((l) => ({ x: daysBetween(from, l.localDate), y: l.weightKg }));
  if (points.length < TREND_MIN_WEIGHINGS) return null;
  const xs = points.map((p) => p.x);
  if (Math.max(...xs) - Math.min(...xs) < TREND_MIN_SPAN_DAYS) return null;

  const meanX = xs.reduce((s, x) => s + x, 0) / points.length;
  const meanY = points.reduce((s, p) => s + p.y, 0) / points.length;
  let num = 0;
  let den = 0;
  for (const p of points) {
    num += (p.x - meanX) * (p.y - meanY);
    den += (p.x - meanX) ** 2;
  }
  return (num / den) * 7;
}

export type GoalForecast =
  /** The day the target weight is reached at this pace. */
  | { kind: 'date'; date: LocalDate }
  /** More than a year away at this pace. */
  | { kind: 'far' }
  /** The weight stands still or moves away from the target. */
  | { kind: 'not_closer' };

/**
 * When the target weight would be reached if the pace held, counted from the last
 * weighing. Null without a target, once it is reached, or without a pace.
 */
export function goalForecast(
  goal: WeightGoalProgress | null,
  direction: 'lose' | 'gain' | 'maintain',
  perWeekKg: number | null,
  lastWeighed: LocalDate,
): GoalForecast | null {
  if (!goal || goal.reached || perWeekKg == null || direction === 'maintain') return null;
  const towardGoal = direction === 'lose' ? -perWeekKg : perWeekKg;
  if (towardGoal < STABLE_KG_PER_WEEK) return { kind: 'not_closer' };
  const days = Math.ceil((goal.remainingKg / towardGoal) * 7);
  if (days > FORECAST_MAX_DAYS) return { kind: 'far' };
  return { kind: 'date', date: addDays(lastWeighed, days) };
}
