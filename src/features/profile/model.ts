import type { Profile, WeightLog } from '@/db/schema';
import { calculateTargets, type Targets } from '@/domain/nutrition';
import { ageOn, type LocalDate } from '@/lib/local-date';

/**
 * New daily targets for a new weight, or null when the person set their norm by hand
 * (then we never touch it) or nothing changes.
 */
export function targetsForWeight(
  profile: Profile,
  weightKg: number,
  today: LocalDate,
): Targets | null {
  if (profile.macrosCustom) return null;
  const t = calculateTargets({
    sex: profile.sex,
    ageYears: ageOn(profile.birthDate, today),
    heightCm: profile.heightCm,
    weightKg,
    activity: profile.activityLevel,
    goal: profile.goal,
  });
  const same =
    t.kcal === profile.targetKcal &&
    t.proteinG === profile.proteinG &&
    t.fatG === profile.fatG &&
    t.carbsG === profile.carbsG;
  return same ? null : t;
}

export interface WeightRow {
  log: WeightLog;
  /** Change from the previous weighing, kg; null for the first one. */
  change: number | null;
}

/** Adds the change since the previous weighing to each row (rows are newest first). */
export function withChanges(logs: WeightLog[]): WeightRow[] {
  return logs.map((log, i) => {
    const previous = logs[i + 1];
    return {
      log,
      change: previous ? Math.round((log.weightKg - previous.weightKg) * 10) / 10 : null,
    };
  });
}

/** Change from the first weighing ever to the latest one, kg; null until there are two. */
export function totalChange(latest: WeightLog | null, first: WeightLog | null): number | null {
  if (!latest || !first || latest.id === first.id) return null;
  return Math.round((latest.weightKg - first.weightKg) * 10) / 10;
}

/** "+0,4" / "−1,2" / "0" for a change in kg. */
export function formatChange(kg: number): string {
  if (kg === 0) return '0';
  const abs = String(Math.abs(kg)).replace('.', ',');
  return kg > 0 ? `+${abs}` : `−${abs}`;
}

export interface WeightGoalProgress {
  targetKg: number;
  /** Kilograms still to lose or gain; 0 once the target is reached. */
  remainingKg: number;
  reached: boolean;
}

/** How far the current weight is from the target, in the direction of the goal. */
export function weightGoalProgress(
  profile: Pick<Profile, 'goal' | 'targetWeightKg'>,
  currentKg: number | null,
): WeightGoalProgress | null {
  const targetKg = profile.targetWeightKg;
  if (targetKg == null || currentKg == null || profile.goal === 'maintain') return null;
  const left = profile.goal === 'lose' ? currentKg - targetKg : targetKg - currentKg;
  const remainingKg = Math.max(0, Math.round(left * 10) / 10);
  return { targetKg, remainingKg, reached: remainingKg === 0 };
}
