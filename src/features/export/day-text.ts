import type { TFunction } from 'i18next';

import { mealValues, type DiaryEntry } from '@/db/schema';
import { sumNutrients } from '@/domain/nutrition';
import { waterAmount } from '@/features/water/model';
import { formatDay, formatNum } from '@/lib/format';
import type { LocalDate } from '@/lib/local-date';

export interface DayTextInput {
  date: LocalDate;
  today: LocalDate;
  locale: string;
  /** The day's entries in diary order. */
  entries: Pick<DiaryEntry, 'meal' | 'name' | 'grams' | 'kcal' | 'protein' | 'fat' | 'carbs'>[];
  /** The day's norm as the diary shows it, kcal. */
  targetKcal: number;
  /** Calories burned in the day's workouts; 0 for none. */
  burnedKcal: number;
  /** Water drunk, ml; 0 for none. */
  waterMl: number;
  note: string | null;
}

/**
 * A diary day as plain text for a messenger or e-mail, such as to a dietitian: each meal
 * with its entries, then the totals against the norm, macros, workouts, water and the note.
 * Meals without entries and empty extras are left out.
 */
export function dayText(input: DayTextInput, t: TFunction): string {
  const kcal = (value: number) => formatNum(value);
  const lines = [t('shareDay.title', { day: formatDay(input.date, input.today, input.locale) })];
  for (const meal of mealValues) {
    const items = input.entries.filter((e) => e.meal === meal);
    if (items.length === 0) continue;
    lines.push(
      '',
      t('shareDay.meal', { meal: t(`diary.meals.${meal}`), kcal: kcal(sumNutrients(items).kcal) }),
    );
    for (const e of items) {
      lines.push(
        e.grams != null
          ? t('shareDay.entry', { name: e.name, grams: formatNum(e.grams), kcal: kcal(e.kcal) })
          : t('shareDay.entryNoGrams', { name: e.name, kcal: kcal(e.kcal) }),
      );
    }
  }
  const total = sumNutrients(input.entries);
  lines.push(
    '',
    t('shareDay.total', { kcal: kcal(total.kcal), target: kcal(input.targetKcal) }),
    t('shareDay.macros', {
      protein: formatNum(total.protein),
      fat: formatNum(total.fat),
      carbs: formatNum(total.carbs),
    }),
  );
  if (input.burnedKcal > 0) lines.push(t('shareDay.burned', { kcal: kcal(input.burnedKcal) }));
  if (input.waterMl > 0) {
    const amount = waterAmount(input.waterMl);
    lines.push(t('shareDay.water', { amount: t(`water.${amount.unit}`, { value: amount.value }) }));
  }
  if (input.note) lines.push('', t('shareDay.note', { note: input.note }));
  return lines.join('\n');
}
