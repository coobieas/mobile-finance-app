import type { TFunction } from 'i18next';

import { activitySummary } from '@/features/activity/model';
import type { PeriodSummary } from '@/features/stats/model';
import { formatDayMonth, formatNum, formatShortDay } from '@/lib/format';
import type { LocalDate } from '@/lib/local-date';
import type { DayTotals } from '@/repositories/diary';

export interface PeriodTextInput {
  /** Every day of the period, newest first, as `fillPeriod` gives them. */
  days: DayTotals[];
  today: LocalDate;
  locale: string;
  /** The plain daily norm, kcal, as stats compare with it. */
  targetKcal: number;
  summary: PeriodSummary;
  /** Burned kcal per day with activity, if the person logs workouts. */
  activity?: readonly { localDate: LocalDate; kcal: number }[];
  /** Day notes, shown under their day on one line each. */
  notes?: readonly { localDate: LocalDate; text: string }[];
}

/**
 * The statistics period as plain text for a messenger or e-mail, such as to a dietitian: one
 * line per day, oldest first, with calories and macros or "no entries", then the average of
 * finished days with entries and the norm. Today is marked as not over yet, and days logged
 * only in part as such, since the average leaves them out. Days with workouts name the burned
 * kcal, and the period's total follows the average. A day's note follows its line.
 */
export function periodText(input: PeriodTextInput, t: TFunction): string {
  const { days, today, locale, summary } = input;
  const burned = new Map((input.activity ?? []).map((a) => [a.localDate, a.kcal]));
  const notes = new Map(
    (input.notes ?? []).map((n) => [n.localDate, n.text.replace(/\s+/g, ' ').trim()]),
  );
  const oldest = days[days.length - 1].localDate;
  const newest = days[0].localDate;
  const lines = [
    t('sharePeriod.title', {
      from: formatDayMonth(oldest, today, locale),
      to: formatDayMonth(newest, today, locale),
    }),
    '',
  ];
  for (const d of [...days].reverse()) {
    const name = formatShortDay(d.localDate, locale);
    const day =
      d.localDate === today
        ? t('sharePeriod.today', { day: name })
        : d.incomplete && d.entries > 0
          ? t('sharePeriod.incomplete', { day: name })
          : name;
    const line =
      d.entries > 0
        ? t('sharePeriod.day', {
            day,
            kcal: formatNum(d.kcal),
            protein: formatNum(d.protein),
            fat: formatNum(d.fat),
            carbs: formatNum(d.carbs),
          })
        : t('sharePeriod.empty', { day });
    const kcal = burned.get(d.localDate);
    lines.push(kcal ? t('sharePeriod.withActivity', { line, kcal: formatNum(kcal) }) : line);
    const note = notes.get(d.localDate);
    if (note) lines.push(t('sharePeriod.note', { note }));
  }
  lines.push('');
  if (summary.average) {
    lines.push(
      t('sharePeriod.average', {
        kcal: formatNum(summary.average.kcal),
        days: summary.averagedDays,
      }),
      t('shareDay.macros', {
        protein: formatNum(summary.average.protein),
        fat: formatNum(summary.average.fat),
        carbs: formatNum(summary.average.carbs),
      }),
    );
  }
  const active = activitySummary(
    (input.activity ?? []).filter((a) => a.localDate >= oldest && a.localDate <= newest),
  );
  if (active.activeDays > 0) {
    lines.push(
      t('sharePeriod.activity', { kcal: formatNum(active.totalKcal), days: active.activeDays }),
    );
  }
  if (summary.incompleteDays > 0) {
    lines.push(t('stats.incompleteDays', { n: summary.incompleteDays }));
  }
  lines.push(t('sharePeriod.target', { kcal: formatNum(input.targetKcal) }));
  return lines.join('\n');
}
