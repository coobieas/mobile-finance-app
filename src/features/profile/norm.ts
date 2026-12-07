import type { Profile } from '@/db/schema';
import {
  ACTIVITY_FACTORS,
  calculateTargets,
  FAT_SHARE,
  GOAL_FACTORS,
  PROTEIN_G_PER_KG,
} from '@/domain/nutrition';
import { ageOn, type LocalDate } from '@/lib/local-date';

/** The steps from body data to the daily norm, as the profile explains them. */
export interface NormBreakdown {
  /** Basal metabolic rate, Mifflin–St Jeor, kcal. */
  bmr: number;
  activityFactor: number;
  /** Daily expenditure: BMR × activity factor, kcal. */
  tdee: number;
  goalFactor: number;
  /** The norm: expenditure × goal factor to the nearest 10, at least the safety minimum. */
  kcal: number;
  clamped: boolean;
  proteinGPerKg: number;
  /** Share of calories from fat, in percent. */
  fatPercent: number;
}

/**
 * How the saved norm came out of the person's data, or null when it did not: a norm set by
 * hand, no weight yet, or a norm that today's calculation no longer gives (such as after a
 * birthday), which the steps would not add up to.
 */
export function normBreakdown(
  profile: Profile,
  weightKg: number | null,
  today: LocalDate,
): NormBreakdown | null {
  if (profile.macrosCustom || weightKg == null) return null;
  const t = calculateTargets({
    sex: profile.sex,
    ageYears: ageOn(profile.birthDate, today),
    heightCm: profile.heightCm,
    weightKg,
    activity: profile.activityLevel,
    goal: profile.goal,
  });
  if (t.kcal !== profile.targetKcal) return null;
  return {
    bmr: t.bmr,
    activityFactor: ACTIVITY_FACTORS[profile.activityLevel],
    tdee: t.tdee,
    goalFactor: GOAL_FACTORS[profile.goal],
    kcal: t.kcal,
    clamped: t.clampedToMinimum,
    proteinGPerKg: PROTEIN_G_PER_KG[profile.goal],
    fatPercent: Math.round(FAT_SHARE * 100),
  };
}
