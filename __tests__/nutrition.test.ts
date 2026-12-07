import {
  bmr,
  calculateTargets,
  forGrams,
  EFSA_ENERGY_RANGES,
  EFSA_PROTEIN_PRI_G_PER_KG,
  kcalFromMacros,
  macroEnergyShares,
  proteinPerKg,
  macrosFor,
  sumNutrients,
  tdee,
  validateBody,
  type BodyParams,
} from '@/domain/nutrition';

const man: BodyParams = {
  sex: 'male',
  ageYears: 30,
  heightCm: 180,
  weightKg: 80,
  activity: 'moderate',
  goal: 'maintain',
};

const woman: BodyParams = {
  sex: 'female',
  ageYears: 28,
  heightCm: 165,
  weightKg: 60,
  activity: 'light',
  goal: 'lose',
};

describe('bmr (Mifflin–St Jeor)', () => {
  it('matches the formula for a man', () => {
    // 10*80 + 6.25*180 - 5*30 + 5 = 1780
    expect(bmr(man)).toBe(1780);
  });

  it('matches the formula for a woman', () => {
    // 10*60 + 6.25*165 - 5*28 - 161 = 1330.25
    expect(bmr(woman)).toBeCloseTo(1330.25);
  });
});

describe('tdee', () => {
  it('multiplies by the activity factor', () => {
    expect(tdee(man)).toBeCloseTo(1780 * 1.55);
    expect(tdee({ ...man, activity: 'sedentary' })).toBeCloseTo(1780 * 1.2);
    expect(tdee({ ...man, activity: 'very_high' })).toBeCloseTo(1780 * 1.9);
  });
});

describe('calculateTargets', () => {
  it('keeps TDEE for maintenance, rounded to 10', () => {
    const t = calculateTargets(man);
    expect(t.tdee).toBe(2759);
    expect(t.kcal).toBe(2760);
    expect(t.clampedToMinimum).toBe(false);
  });

  it('applies a deficit to lose and a surplus to gain', () => {
    const lose = calculateTargets({ ...man, goal: 'lose' });
    const gain = calculateTargets({ ...man, goal: 'gain' });
    expect(lose.kcal).toBe(2280); // 2759 * 0.825 = 2276 -> 2280
    expect(gain.kcal).toBe(3100); // 2759 * 1.125 = 3104 -> 3100
  });

  it('never goes below the safety minimum', () => {
    const small: BodyParams = {
      sex: 'female',
      ageYears: 60,
      heightCm: 150,
      weightKg: 45,
      activity: 'sedentary',
      goal: 'lose',
    };
    const t = calculateTargets(small);
    expect(t.kcal).toBe(1200);
    expect(t.clampedToMinimum).toBe(true);

    const smallMan = calculateTargets({ ...small, sex: 'male' });
    expect(smallMan.kcal).toBe(1500);
  });

  it.each<[string, BodyParams]>([
    ['man', man],
    ['woman', woman],
    ['gainer', { ...man, goal: 'gain', activity: 'high' }],
    ['older', { ...woman, ageYears: 70, goal: 'maintain' }],
  ])('macros add up to the calorie target within 10 kcal (%s)', (_, params) => {
    const t = calculateTargets(params);
    const fromMacros = kcalFromMacros({ protein: t.proteinG, fat: t.fatG, carbs: t.carbsG });
    expect(Math.abs(fromMacros - t.kcal)).toBeLessThanOrEqual(10);
  });
});

describe('macrosFor', () => {
  it('uses protein per kg by goal and 28% fat', () => {
    expect(macrosFor(2000, 70, 'lose')).toEqual({ proteinG: 140, fatG: 62, carbsG: 221 });
  });

  it('never returns negative carbs', () => {
    expect(macrosFor(1200, 150, 'lose').carbsG).toBe(0);
  });
});

describe('validateBody', () => {
  it('accepts normal values', () => {
    expect(validateBody(man)).toEqual([]);
  });

  it('rejects minors and typos', () => {
    expect(validateBody({ ageYears: 16, heightCm: 170, weightKg: 60 })).toEqual(['age_under_min']);
    expect(validateBody({ ageYears: 30, heightCm: 17, weightKg: 600 })).toEqual([
      'height_out_of_range',
      'weight_out_of_range',
    ]);
  });
});

describe('portion math', () => {
  const buckwheat = { kcal100: 110, protein100: 4.2, fat100: 1.1, carbs100: 21.3 };

  it('scales per-100 g values', () => {
    expect(forGrams(buckwheat, 250)).toEqual({ kcal: 275, protein: 10.5, fat: 2.8, carbs: 53.3 });
  });

  it('sums a day', () => {
    expect(
      sumNutrients([
        { kcal: 275, protein: 10.5, fat: 2.8, carbs: 53.3 },
        { kcal: 165, protein: 31, fat: 3.6, carbs: 0 },
      ]),
    ).toEqual({ kcal: 440, protein: 41.5, fat: 6.4, carbs: 53.3 });
  });
});

describe('macroEnergyShares', () => {
  it("gives whole percents of the macros' energy that add up to 100", () => {
    // 400 + 450 + 800 = 1650 kcal: 24.2 %, 27.3 %, 48.5 %.
    expect(macroEnergyShares({ protein: 100, fat: 50, carbs: 200 })).toEqual({
      protein: 24,
      fat: 27,
      carbs: 49,
    });
    // Thirds: the remainders tie, and the sum still comes to 100.
    const thirds = macroEnergyShares({ protein: 25, fat: 100 / 9, carbs: 25 })!;
    expect(thirds.protein + thirds.fat + thirds.carbs).toBe(100);
    expect(macroEnergyShares({ protein: 0, fat: 10, carbs: 0 })).toEqual({
      protein: 0,
      fat: 100,
      carbs: 0,
    });
  });

  it('has nothing to say without macros', () => {
    expect(macroEnergyShares({ protein: 0, fat: 0, carbs: 0 })).toBeNull();
  });

  it("uses EFSA's adult ranges for fat and carbs", () => {
    expect(EFSA_ENERGY_RANGES).toEqual({ fat: [20, 35], carbs: [45, 60] });
  });
});

describe('proteinPerKg', () => {
  it('divides by the body weight, to 0.1 g', () => {
    expect(proteinPerKg(100, 80)).toBe(1.3);
    expect(proteinPerKg(66, 80)).toBe(0.8);
  });

  it('needs a weight', () => {
    expect(proteinPerKg(100, null)).toBeNull();
    expect(proteinPerKg(100, 0)).toBeNull();
  });

  it("uses EFSA's adult population reference intake", () => {
    expect(EFSA_PROTEIN_PRI_G_PER_KG).toBe(0.83);
  });
});
