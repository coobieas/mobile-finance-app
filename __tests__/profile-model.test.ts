import type { Profile, WeightLog } from '@/db/schema';
import {
  formatChange,
  targetsForWeight,
  totalChange,
  weightGoalProgress,
  withChanges,
} from '@/features/profile/model';
import { normBreakdown } from '@/features/profile/norm';

const profile = {
  sex: 'male',
  birthDate: '1996-12-03',
  heightCm: 180,
  activityLevel: 'moderate',
  goal: 'maintain',
  targetKcal: 2760,
  proteinG: 128,
  fatG: 86,
  carbsG: 369,
  macrosCustom: false,
} as Profile;

const w = (localDate: string, weightKg: number) =>
  ({ id: localDate, localDate, weightKg }) as WeightLog;

describe('targetsForWeight', () => {
  it('recalculates a calculated norm for the new weight', () => {
    // 30 years old: 10·76 + 6.25·180 − 150 + 5 = 1740; × 1.55 = 2697 → 2700.
    expect(targetsForWeight(profile, 76, '2026-12-03')).toMatchObject({
      kcal: 2700,
      proteinG: 122,
    });
  });

  it('leaves a hand-set norm alone and skips no-op changes', () => {
    expect(targetsForWeight({ ...profile, macrosCustom: true }, 76, '2026-12-03')).toBeNull();
    const same = targetsForWeight(profile, 80, '2026-12-03');
    expect(
      targetsForWeight(
        {
          ...profile,
          ...(same && {
            targetKcal: same.kcal,
            proteinG: same.proteinG,
            fatG: same.fatG,
            carbsG: same.carbsG,
          }),
        },
        80,
        '2026-12-03',
      ),
    ).toBeNull();
  });
});

describe('weight history', () => {
  const logs = [w('2026-12-03', 79.4), w('2026-12-01', 80), w('2026-11-28', 80.6)];

  it('shows the change from the previous weighing', () => {
    expect(withChanges(logs).map((r) => r.change)).toEqual([-0.6, -0.6, null]);
  });

  it('counts the change from the first weighing to the latest', () => {
    expect(totalChange(logs[0], logs[2])).toBe(-1.2);
    expect(totalChange(logs[0], logs[0])).toBeNull();
    expect(totalChange(null, null)).toBeNull();
  });

  it('formats changes with a sign and a decimal comma', () => {
    expect(formatChange(0.4)).toBe('+0,4');
    expect(formatChange(-1.2)).toBe('−1,2');
    expect(formatChange(0)).toBe('0');
  });
});

describe('weightGoalProgress', () => {
  it('counts what is left in the direction of the goal', () => {
    expect(weightGoalProgress({ goal: 'lose', targetWeightKg: 65 }, 69.56)).toEqual({
      targetKg: 65,
      remainingKg: 4.6,
      reached: false,
      donePercent: null,
      startKg: null,
    });
    expect(weightGoalProgress({ goal: 'gain', targetWeightKg: 75 }, 72)).toMatchObject({
      remainingKg: 3,
      reached: false,
    });
  });

  it('says the target is reached once it is passed', () => {
    expect(weightGoalProgress({ goal: 'lose', targetWeightKg: 65 }, 64.2, 80)).toEqual({
      targetKg: 65,
      remainingKg: 0,
      reached: true,
      donePercent: null,
      startKg: null,
    });
    expect(weightGoalProgress({ goal: 'gain', targetWeightKg: 75 }, 75)).toMatchObject({
      reached: true,
    });
  });

  it('counts the share of the way from the first weighing, rounded down', () => {
    // 80 → 70: 4 kg of 10 lost.
    expect(weightGoalProgress({ goal: 'lose', targetWeightKg: 70 }, 76, 80)).toMatchObject({
      donePercent: 40,
      startKg: 80,
    });
    // 60 → 66: 2,99 of 6 kg gained is 49 %, not 50 %.
    expect(weightGoalProgress({ goal: 'gain', targetWeightKg: 66 }, 62.99, 60)).toMatchObject({
      donePercent: 49,
    });
    // Just short of the target is 99 %, never 100 % before it is reached.
    expect(weightGoalProgress({ goal: 'lose', targetWeightKg: 70 }, 70.04, 80)).toMatchObject({
      remainingKg: 0,
      reached: true,
      donePercent: null,
    });
    expect(weightGoalProgress({ goal: 'lose', targetWeightKg: 70 }, 70.1, 80)).toMatchObject({
      donePercent: 99,
    });
  });

  it('counts 0 when the weight went the other way, and nothing from a start past the target', () => {
    expect(weightGoalProgress({ goal: 'lose', targetWeightKg: 70 }, 81, 80)).toMatchObject({
      donePercent: 0,
    });
    // Gaining to 75 kg from a first weighing of 76 kg: the start was already past the target.
    expect(weightGoalProgress({ goal: 'gain', targetWeightKg: 75 }, 72, 76)).toMatchObject({
      donePercent: null,
      startKg: null,
    });
    expect(weightGoalProgress({ goal: 'lose', targetWeightKg: 70 }, 76, null)).toMatchObject({
      donePercent: null,
    });
  });

  it('has nothing to show without a target, a weight, or when maintaining', () => {
    expect(weightGoalProgress({ goal: 'lose', targetWeightKg: null }, 70)).toBeNull();
    expect(weightGoalProgress({ goal: 'lose', targetWeightKg: 65 }, null)).toBeNull();
    expect(weightGoalProgress({ goal: 'maintain', targetWeightKg: 65 }, 70)).toBeNull();
  });
});

describe('normBreakdown', () => {
  const profile = {
    id: 'p',
    userId: 'u',
    sex: 'male',
    birthDate: '1996-12-07',
    heightCm: 180,
    activityLevel: 'moderate',
    goal: 'maintain',
    targetKcal: 2760,
    proteinG: 128,
    fatG: 86,
    carbsG: 369,
    macrosCustom: false,
    targetWeightKg: null,
    activityToTarget: false,
    waterGoalMl: null,
    waterGlassMl: 250,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    deletedAt: null,
  } as Profile;

  it('walks from basal metabolism to the saved norm', () => {
    // 30 years, 180 cm, 80 kg: 10 × 80 + 6.25 × 180 − 5 × 30 + 5 = 1780; × 1.55 = 2759.
    expect(normBreakdown(profile, 80, '2026-12-07')).toEqual({
      bmr: 1780,
      activityFactor: 1.55,
      tdee: 2759,
      goalFactor: 1,
      kcal: 2760,
      clamped: false,
      proteinGPerKg: 1.6,
      fatPercent: 28,
    });
  });

  it('shows the safety minimum when the goal goes below it', () => {
    const small = {
      ...profile,
      sex: 'female',
      heightCm: 150,
      activityLevel: 'sedentary',
      goal: 'lose',
      targetKcal: 1200,
    } as Profile;
    expect(normBreakdown(small, 45, '2026-12-07')).toMatchObject({
      goalFactor: 0.825,
      kcal: 1200,
      clamped: true,
    });
  });

  it('explains nothing for a norm set by hand, without a weight or once it no longer adds up', () => {
    expect(normBreakdown({ ...profile, macrosCustom: true }, 80, '2026-12-07')).toBeNull();
    expect(normBreakdown(profile, null, '2026-12-07')).toBeNull();
    expect(normBreakdown(profile, 95, '2026-12-07')).toBeNull();
  });
});
