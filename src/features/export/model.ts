import {
  mealValues,
  type DiaryEntry,
  type Meal,
  type Measurement,
  type WeightLog,
} from '@/db/schema';
import { EXTRAS } from '@/domain/nutrition';
import { formatExtra } from '@/features/nutrients/format';
import { formatNum } from '@/lib/format';
import { addDays, type LocalDate } from '@/lib/local-date';

export const exportPeriods = ['7', '30', '90', 'all'] as const;
export type ExportPeriod = (typeof exportPeriods)[number];
export type ExportKind = 'days' | 'entries';

/** Days covered by a period, ending today; `from` is null for everything ever logged. */
export function exportRange(
  today: LocalDate,
  period: ExportPeriod,
): { from: LocalDate | null; to: LocalDate } {
  if (period === 'all') return { from: null, to: today };
  return { from: addDays(today, 1 - Number(period)), to: today };
}

/**
 * A table as CSV that Excel in a Russian locale opens with a double tap: semicolons between
 * cells (the list separator there), a UTF-8 byte order mark so Cyrillic is not garbled, and
 * CRLF line ends. Numbers come in already written with a decimal comma.
 */
export function toCsv(rows: (string | null)[][]): string {
  return '﻿' + rows.map((row) => row.map(csvCell).join(';')).join('\r\n') + '\r\n';
}

function csvCell(value: string | null): string {
  let text = value ?? '';
  // A product name from Open Food Facts that starts like a formula must stay text.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[";\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export interface ExportLabels {
  date: string;
  meal: string;
  food: string;
  grams: string;
  kcal: string;
  protein: string;
  fat: string;
  carbs: string;
  fiber: string;
  sugar: string;
  salt: string;
  count: string;
  incomplete: string;
  /** What an "incomplete" cell says for a day logged only in part. */
  yes: string;
  weight: string;
  water: string;
  activity: string;
  waist: string;
  hips: string;
  chest: string;
  note: string;
  meals: Record<Meal, string>;
}

export interface DayRow {
  localDate: LocalDate;
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  count: number;
  /** The person marked the day as logged only in part. */
  incomplete: boolean;
  weightKg: number | null;
  waterMl: number | null;
  activityKcal: number | null;
  waistCm: number | null;
  hipsCm: number | null;
  chestCm: number | null;
  note: string | null;
}

/** What the daily table is made of: entries plus the per-day weight, water and activity. */
export interface DaysData {
  entries: DiaryEntry[];
  weights: WeightLog[];
  water?: { localDate: LocalDate; ml: number }[];
  activity?: { localDate: LocalDate; kcal: number }[];
  measurements?: Pick<Measurement, 'localDate' | 'waistCm' | 'hipsCm' | 'chestCm'>[];
  notes?: { localDate: LocalDate; text: string }[];
  /** Days marked as logged only in part; only days with entries are flagged. */
  incomplete?: LocalDate[];
}

/** One row per day that has entries, a weight, water or activity, oldest first. */
export function dayRows({
  entries,
  weights,
  water = [],
  activity = [],
  measurements = [],
  notes = [],
  incomplete = [],
}: DaysData): DayRow[] {
  const days = new Map<LocalDate, DayRow>();
  const day = (localDate: LocalDate) => {
    let row = days.get(localDate);
    if (!row) {
      row = {
        localDate,
        kcal: 0,
        protein: 0,
        fat: 0,
        carbs: 0,
        count: 0,
        incomplete: false,
        weightKg: null,
        waterMl: null,
        activityKcal: null,
        waistCm: null,
        hipsCm: null,
        chestCm: null,
        note: null,
      };
      days.set(localDate, row);
    }
    return row;
  };
  for (const e of entries) {
    const row = day(e.localDate);
    row.kcal += e.kcal;
    row.protein += e.protein;
    row.fat += e.fat;
    row.carbs += e.carbs;
    row.count++;
  }
  for (const w of weights) day(w.localDate).weightKg = w.weightKg;
  for (const w of water) day(w.localDate).waterMl = w.ml;
  for (const a of activity) day(a.localDate).activityKcal = a.kcal;
  for (const m of measurements) {
    Object.assign(day(m.localDate), { waistCm: m.waistCm, hipsCm: m.hipsCm, chestCm: m.chestCm });
  }
  for (const n of notes) day(n.localDate).note = n.text;
  for (const localDate of incomplete) {
    const row = days.get(localDate);
    if (row && row.count > 0) row.incomplete = true;
  }
  return [...days.values()].sort((a, b) => a.localDate.localeCompare(b.localDate));
}

export function daysCsv(data: DaysData, l: ExportLabels): string {
  const rows = dayRows(data).map((d) => [
    d.localDate,
    d.count ? formatNum(d.kcal) : null,
    d.count ? formatNum(d.protein, 1) : null,
    d.count ? formatNum(d.fat, 1) : null,
    d.count ? formatNum(d.carbs, 1) : null,
    String(d.count),
    d.incomplete ? l.yes : null,
    d.weightKg == null ? null : formatNum(d.weightKg, 1),
    d.waterMl == null ? null : formatNum(d.waterMl),
    d.activityKcal == null ? null : formatNum(d.activityKcal),
    d.waistCm == null ? null : formatNum(d.waistCm, 1),
    d.hipsCm == null ? null : formatNum(d.hipsCm, 1),
    d.chestCm == null ? null : formatNum(d.chestCm, 1),
    d.note,
  ]);
  const header = [
    ...[l.date, l.kcal, l.protein, l.fat, l.carbs, l.count, l.incomplete],
    ...[l.weight, l.water, l.activity, l.waist, l.hips, l.chest, l.note],
  ];
  return toCsv([header, ...rows]);
}

/** Every entry on its own row, by day and then in meal order, as the diary shows them. */
export function entriesCsv(entries: DiaryEntry[], l: ExportLabels): string {
  const mealOrder = (m: Meal) => mealValues.indexOf(m);
  const sorted = [...entries].sort(
    (a, b) =>
      a.localDate.localeCompare(b.localDate) ||
      mealOrder(a.meal) - mealOrder(b.meal) ||
      a.createdAt.localeCompare(b.createdAt),
  );
  const rows = sorted.map((e) => [
    e.localDate,
    l.meals[e.meal],
    e.name,
    e.grams == null ? null : formatNum(e.grams, 1),
    formatNum(e.kcal),
    formatNum(e.protein, 1),
    formatNum(e.fat, 1),
    formatNum(e.carbs, 1),
    // Unknown stays empty, not 0.
    ...EXTRAS.map((extra) => (e[extra] == null ? null : formatExtra(extra, e[extra]))),
  ]);
  return toCsv([
    [l.date, l.meal, l.food, l.grams, l.kcal, l.protein, l.fat, l.carbs, l.fiber, l.sugar, l.salt],
    ...rows,
  ]);
}

/** "calorie-diary-days-2026-11-04-2026-12-03.csv"; the first logged day stands in for "all". */
export function exportFileName(kind: ExportKind, from: LocalDate, to: LocalDate): string {
  return `calorie-diary-${kind}-${from}-${to}.csv`;
}
