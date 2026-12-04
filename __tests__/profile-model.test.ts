import type { Profile, WeightLog } from '@/db/schema';
import {
  formatChange,
  targetsForWeight,
  totalChange,
  weightGoalProgress,
  withChanges,
} from '@/features/profile/model';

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
    });
    expect(weightGoalProgress({ goal: 'gain', targetWeightKg: 75 }, 72)).toMatchObject({
      remainingKg: 3,
      reached: false,
    });
  });

  it('says the target is reached once it is passed', () => {
    expect(weightGoalProgress({ goal: 'lose', targetWeightKg: 65 }, 64.2)).toEqual({
      targetKg: 65,
      remainingKg: 0,
      reached: true,
    });
    expect(weightGoalProgress({ goal: 'gain', targetWeightKg: 75 }, 75)).toMatchObject({
      reached: true,
    });
  });

  it('has nothing to show without a target, a weight, or when maintaining', () => {
    expect(weightGoalProgress({ goal: 'lose', targetWeightKg: null }, 70)).toBeNull();
    expect(weightGoalProgress({ goal: 'lose', targetWeightKg: 65 }, null)).toBeNull();
    expect(weightGoalProgress({ goal: 'maintain', targetWeightKg: 65 }, 70)).toBeNull();
  });
});
