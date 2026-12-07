import type { Sex } from '@/domain/nutrition';
import { formatNum, parseNumber } from '@/lib/format';
import type { LocalDate } from '@/lib/local-date';
import type { DayWater } from '@/repositories/water';

/**
 * What one tap on the water card can add: a small and an ordinary glass, a mug, a can and a
 * small bottle. 250 ml is the default (the profile column's default).
 */
export const GLASS_SIZES_ML = [200, 250, 300, 330, 500] as const;

/** "750 мл" below a litre, "1,25 л" from a litre on, as the translation keys and value. */
export function waterAmount(ml: number): { unit: 'ml' | 'l'; value: string } {
  return ml < 1000
    ? { unit: 'ml', value: formatNum(ml) }
    : { unit: 'l', value: formatNum(ml / 1000, 2) };
}

/** A goal outside these bounds is a typo, not a plan. */
export const WATER_GOAL_MIN_ML = 500;
export const WATER_GOAL_MAX_ML = 6000;

/**
 * Water from drinks that matches EFSA's adequate intake for adults (2017 dietary reference
 * values): 2.0 l a day of total water for women and 2.5 l for men, of which food usually gives
 * about a fifth, which leaves about 1.6 and 2.0 l to drink.
 */
export const EFSA_DRINKS_ML: Record<Sex, number> = { female: 1600, male: 2000 };

/**
 * A typed goal in ml: "1,6" or "2" read as litres, "1600" as millilitres, rounded to 50 ml.
 * Null for anything that is not a number within the bounds.
 */
export function parseWaterGoal(text: string): number | null {
  const value = parseNumber(text);
  if (value == null || value <= 0) return null;
  const ml = Math.round((value <= 10 ? value * 1000 : value) / 50) * 50;
  return ml >= WATER_GOAL_MIN_ML && ml <= WATER_GOAL_MAX_ML ? ml : null;
}

/** A goal as typed into the field: litres with a decimal comma. */
export function waterGoalToInput(ml: number): string {
  return formatNum(ml / 1000, 2);
}

export interface WaterSummary {
  /** Days of the period with any water, today included. */
  loggedDays: number;
  /**
   * Average ml a day over finished days with water: today is left out while it is still going,
   * and so are days without water, which mostly mean "forgot to log".
   */
  averageMl: number | null;
  averagedDays: number;
  /** Days that reached the goal, today included once it has; null without a goal. */
  goalDays: number | null;
}

/** Water over a period (days as `listDailyWater` gives them) for the stats screen. */
export function waterSummary(
  days: DayWater[],
  today: LocalDate,
  goalMl: number | null,
): WaterSummary {
  const logged = days.filter((d) => d.ml > 0);
  const finished = logged.filter((d) => d.localDate !== today);
  const sum = finished.reduce((acc, d) => acc + d.ml, 0);
  return {
    loggedDays: logged.length,
    averageMl: finished.length > 0 ? sum / finished.length : null,
    averagedDays: finished.length,
    goalDays: goalMl != null ? logged.filter((d) => d.ml >= goalMl).length : null,
  };
}
