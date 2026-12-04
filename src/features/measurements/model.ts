import type { Measurement } from '@/db/schema';
import { chartScale, scaleY } from '@/lib/chart-scale';
import { numToInput, parseNumber } from '@/lib/format';
import { daysBetween, type LocalDate } from '@/lib/local-date';

export const measureKeys = ['waistCm', 'hipsCm', 'chestCm'] as const;
export type MeasureKey = (typeof measureKeys)[number];

export type MeasureValues = Record<MeasureKey, number | null>;
export type MeasureDraft = Record<MeasureKey, string>;

/** Wider than any adult waist, hips or chest on record is a typo, and so is under 30 cm. */
export const MIN_CM = 30;
export const MAX_CM = 250;

export function draftFromMeasurement(m: Measurement | null): MeasureDraft {
  return {
    waistCm: numToInput(m?.waistCm),
    hipsCm: numToInput(m?.hipsCm),
    chestCm: numToInput(m?.chestCm),
  };
}

export type MeasureError = 'out_of_range';

/**
 * Turns the form into values. Every field is optional, but at least one must be filled
 * (`empty` otherwise); a filled one must be a number from 30 to 250 cm, kept to 0.1 cm.
 */
export function validateMeasurements(draft: MeasureDraft): {
  value: MeasureValues | null;
  errors: Partial<Record<MeasureKey, MeasureError>>;
  empty: boolean;
} {
  const errors: Partial<Record<MeasureKey, MeasureError>> = {};
  const value = {} as MeasureValues;
  for (const key of measureKeys) {
    const text = draft[key].trim();
    if (text === '') {
      value[key] = null;
      continue;
    }
    const n = parseNumber(text);
    if (n == null || n < MIN_CM || n > MAX_CM) errors[key] = 'out_of_range';
    else value[key] = Math.round(n * 10) / 10;
  }
  const empty = measureKeys.every((key) => draft[key].trim() === '');
  const ok = !empty && Object.keys(errors).length === 0;
  return { value: ok ? value : null, errors, empty };
}

/**
 * Change of each measurement from its first value to its latest one, cm (rows newest
 * first, as the log lists them); null until a measurement has been taken twice.
 */
export function changesSinceFirst(rows: Measurement[]): Record<MeasureKey, number | null> {
  const result = {} as Record<MeasureKey, number | null>;
  for (const key of measureKeys) {
    const values = rows.flatMap((r) => (r[key] == null ? [] : [r[key]]));
    result[key] =
      values.length < 2 ? null : Math.round((values[0] - values[values.length - 1]) * 10) / 10;
  }
  return result;
}

export interface MeasurePoint {
  localDate: LocalDate;
  value: number;
  /** 0 on the first day the measurement was taken, 1 on the last. */
  x: number;
  y: number;
}

export interface MeasureChart {
  /** Oldest first. */
  points: MeasurePoint[];
  /** Round values for the gridlines, lowest first. */
  ticks: number[];
}

/**
 * One measurement over every day it was taken, spaced by date, on a scale that fits the
 * values. Null until it has been taken twice.
 */
export function measureChart(rows: Measurement[], key: MeasureKey): MeasureChart | null {
  const taken: { localDate: LocalDate; value: number }[] = [];
  for (const r of rows) {
    const value = r[key];
    if (value != null) taken.push({ localDate: r.localDate, value });
  }
  if (taken.length < 2) return null;
  taken.sort((a, b) => a.localDate.localeCompare(b.localDate));
  const first = taken[0].localDate;
  const span = Math.max(daysBetween(first, taken[taken.length - 1].localDate), 1);
  const values = taken.map((t) => t.value);
  const scale = chartScale(Math.min(...values), Math.max(...values));
  return {
    points: taken.map((t) => ({
      ...t,
      x: daysBetween(first, t.localDate) / span,
      y: scaleY(scale, t.value),
    })),
    ticks: scale.ticks,
  };
}
