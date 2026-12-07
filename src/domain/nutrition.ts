/**
 * Daily calorie and macro targets.
 * BMR: Mifflin–St Jeor. TDEE = BMR × activity factor. Goal adjusts TDEE.
 * Pure TypeScript, no React or database imports, fully unit-tested.
 */

export type Sex = 'male' | 'female';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'high' | 'very_high';
export type Goal = 'lose' | 'maintain' | 'gain';

export const ACTIVITY_FACTORS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  high: 1.725,
  very_high: 1.9,
};

/** Multipliers applied to TDEE: −17.5% to lose (middle of 15–20%), +12.5% to gain (middle of 10–15%). */
export const GOAL_FACTORS: Record<Goal, number> = {
  lose: 0.825,
  maintain: 1,
  gain: 1.125,
};

/** Lowest daily target we suggest without an explicit user override. */
export const MIN_KCAL: Record<Sex, number> = { female: 1200, male: 1500 };

export const KCAL_PER_GRAM = { protein: 4, fat: 9, carbs: 4 } as const;

/** Protein grams per kg of body weight, by goal. */
export const PROTEIN_G_PER_KG: Record<Goal, number> = { lose: 2.0, maintain: 1.6, gain: 1.8 };

/** Share of calories from fat. */
export const FAT_SHARE = 0.28;

export const MIN_AGE = 18;

export interface BodyParams {
  sex: Sex;
  ageYears: number;
  heightCm: number;
  weightKg: number;
  activity: ActivityLevel;
  goal: Goal;
}

export interface Targets {
  bmr: number;
  tdee: number;
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  /** true when the goal-adjusted value was raised to the safety minimum. */
  clampedToMinimum: boolean;
}

export type ValidationIssue =
  'age_under_min' | 'age_out_of_range' | 'height_out_of_range' | 'weight_out_of_range';

/** Rejects values that are almost certainly typos and minors (no weight-loss plans under 18). */
export function validateBody(
  params: Pick<BodyParams, 'ageYears' | 'heightCm' | 'weightKg'>,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (params.ageYears < MIN_AGE) issues.push('age_under_min');
  else if (params.ageYears > 100) issues.push('age_out_of_range');
  if (params.heightCm < 120 || params.heightCm > 230) issues.push('height_out_of_range');
  if (params.weightKg < 35 || params.weightKg > 300) issues.push('weight_out_of_range');
  return issues;
}

export function bmr({
  sex,
  ageYears,
  heightCm,
  weightKg,
}: Omit<BodyParams, 'activity' | 'goal'>): number {
  const s = sex === 'male' ? 5 : -161;
  return 10 * weightKg + 6.25 * heightCm - 5 * ageYears + s;
}

export function tdee(params: Omit<BodyParams, 'goal'>): number {
  return bmr(params) * ACTIVITY_FACTORS[params.activity];
}

/** Rounds calories to the nearest 10 so targets look intentional, not falsely precise. */
const round10 = (n: number) => Math.round(n / 10) * 10;

export function macrosFor(
  kcal: number,
  weightKg: number,
  goal: Goal,
): Pick<Targets, 'proteinG' | 'fatG' | 'carbsG'> {
  const proteinG = Math.round(weightKg * PROTEIN_G_PER_KG[goal]);
  const fatG = Math.round((kcal * FAT_SHARE) / KCAL_PER_GRAM.fat);
  const rest = kcal - proteinG * KCAL_PER_GRAM.protein - fatG * KCAL_PER_GRAM.fat;
  const carbsG = Math.max(0, Math.round(rest / KCAL_PER_GRAM.carbs));
  return { proteinG, fatG, carbsG };
}

export function calculateTargets(params: BodyParams): Targets {
  const b = bmr(params);
  const t = tdee(params);
  const adjusted = round10(t * GOAL_FACTORS[params.goal]);
  const min = MIN_KCAL[params.sex];
  const kcal = Math.max(adjusted, min);
  return {
    bmr: Math.round(b),
    tdee: Math.round(t),
    kcal,
    ...macrosFor(kcal, params.weightKg, params.goal),
    clampedToMinimum: adjusted < min,
  };
}

/**
 * Fiber, sugars and salt, g. Labels and people often leave them out, so each one is optional:
 * null or absent means unknown, never zero.
 */
export const EXTRAS = ['fiber', 'sugar', 'salt'] as const;
export type Extra = (typeof EXTRAS)[number];
export type Extras = Partial<Record<Extra, number | null>>;
export type Extras100 = Partial<Record<`${Extra}100`, number | null>>;

/**
 * WHO healthy diet guidance for adults (fact sheet "Healthy diet", 2026): at least 25 g of
 * dietary fibre and less than 5 g of salt a day. Its sugar limit is for free sugars, which
 * labels do not give (they print total sugars), so sugar has no reference here.
 */
export const WHO_FIBER_MIN_G = 25;
export const WHO_SALT_MAX_G = 5;

export type Macro = 'kcal' | 'protein' | 'fat' | 'carbs';

export interface Nutrients extends Extras {
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
}

export interface Per100 extends Extras100 {
  kcal100: number;
  protein100: number;
  fat100: number;
  carbs100: number;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Salt is printed to hundredths of a gram (0,35 г), fiber and sugars to tenths. */
export function roundExtra(extra: Extra, n: number): number {
  return extra === 'salt' ? round2(n) : round1(n);
}

/** All three extras, with null for the unknown ones, so a saved row never keeps a stale value. */
export function allExtras(values: Extras): Record<Extra, number | null> {
  return { fiber: values.fiber ?? null, sugar: values.sugar ?? null, salt: values.salt ?? null };
}

/** The extras of a food per 100 g, as stored in its row. */
export function extras100(values: Extras): Record<`${Extra}100`, number | null> {
  return {
    fiber100: values.fiber ?? null,
    sugar100: values.sugar ?? null,
    salt100: values.salt ?? null,
  };
}

/**
 * All per-100 g values of a food (a row of `foods`, say), with null for unknown extras: the
 * shape to save, so a value that became unknown is cleared rather than kept.
 */
export function per100Of(food: Per100): Required<Per100> {
  return {
    kcal100: food.kcal100,
    protein100: food.protein100,
    fat100: food.fat100,
    carbs100: food.carbs100,
    fiber100: food.fiber100 ?? null,
    sugar100: food.sugar100 ?? null,
    salt100: food.salt100 ?? null,
  };
}

/** Nutrition of `grams` of a food given per-100 g values. Unknown extras stay out. */
export function forGrams(food: Per100, grams: number): Nutrients {
  const k = grams / 100;
  const result: Nutrients = {
    kcal: Math.round(food.kcal100 * k),
    protein: round1(food.protein100 * k),
    fat: round1(food.fat100 * k),
    carbs: round1(food.carbs100 * k),
  };
  for (const extra of EXTRAS) {
    const value = food[`${extra}100`];
    if (value != null) result[extra] = roundExtra(extra, value * k);
  }
  return result;
}

export interface ExtraTotal {
  /** Sum over the items that have the value; null when none has it. */
  value: number | null;
  /** Some items have the value and some do not, so the sum is too low. */
  partial: boolean;
}

/** Day totals of fiber, sugars and salt, saying where they are incomplete. */
export function sumExtras(items: Extras[]): Record<Extra, ExtraTotal> {
  const result = {} as Record<Extra, ExtraTotal>;
  for (const extra of EXTRAS) {
    const known = items.map((i) => i[extra]).filter((v): v is number => v != null);
    result[extra] = {
      value:
        known.length > 0
          ? roundExtra(
              extra,
              known.reduce((a, b) => a + b, 0),
            )
          : null,
      partial: known.length > 0 && known.length < items.length,
    };
  }
  return result;
}

export function sumNutrients(items: Nutrients[]): Nutrients {
  const total = items.reduce(
    (acc, n) => ({
      kcal: acc.kcal + n.kcal,
      protein: acc.protein + n.protein,
      fat: acc.fat + n.fat,
      carbs: acc.carbs + n.carbs,
    }),
    { kcal: 0, protein: 0, fat: 0, carbs: 0 },
  );
  return {
    kcal: Math.round(total.kcal),
    protein: round1(total.protein),
    fat: round1(total.fat),
    carbs: round1(total.carbs),
  };
}

/** Calories implied by macros; used to warn when a manual entry's numbers don't add up. */
export function kcalFromMacros(n: Pick<Nutrients, 'protein' | 'fat' | 'carbs'>): number {
  return (
    n.protein * KCAL_PER_GRAM.protein + n.fat * KCAL_PER_GRAM.fat + n.carbs * KCAL_PER_GRAM.carbs
  );
}

/**
 * EFSA reference intake ranges for adults, in % of energy (EFSA 2010 dietary reference values
 * for fats and for carbohydrates). Protein has none: EFSA gives it in g per kg of body weight.
 */
export const EFSA_ENERGY_RANGES = { fat: [20, 35], carbs: [45, 60] } as const;

/**
 * EFSA population reference intake of protein for adults, older adults included (EFSA 2012
 * dietary reference values for protein): g per kg of body weight a day. Children's values
 * depend on age, so it is used only from PROTEIN_PRI_MIN_AGE.
 */
export const EFSA_PROTEIN_PRI_G_PER_KG = 0.83;
export const PROTEIN_PRI_MIN_AGE = 18;

/** Protein in g per kg of body weight, rounded to 0.1; null without a usable weight. */
export function proteinPerKg(proteinG: number, weightKg: number | null): number | null {
  if (weightKg == null || !(weightKg > 0)) return null;
  return Math.round((proteinG / weightKg) * 10) / 10;
}

export interface MacroShares {
  protein: number;
  fat: number;
  carbs: number;
}

/**
 * Shares of the energy from protein, fat and carbs, in whole percent adding up to 100
 * (largest remainder), from the macros' own calories; null when there are no macros.
 */
export function macroEnergyShares(
  n: Pick<Nutrients, 'protein' | 'fat' | 'carbs'>,
): MacroShares | null {
  const total = kcalFromMacros(n);
  if (!(total > 0)) return null;
  const keys = ['protein', 'fat', 'carbs'] as const;
  const exact = keys.map((key) => ((n[key] * KCAL_PER_GRAM[key]) / total) * 100);
  const shares = exact.map(Math.floor);
  const byRemainder = keys
    .map((_, i) => i)
    .sort((a, b) => exact[b] - shares[b] - (exact[a] - shares[a]));
  for (let left = 100 - shares.reduce((a, b) => a + b, 0), i = 0; left > 0; left--, i++) {
    shares[byRemainder[i]] += 1;
  }
  return { protein: shares[0], fat: shares[1], carbs: shares[2] };
}

/**
 * Calories implied by macros when they disagree with the stated calories by more than 20 %,
 * otherwise null. Usually a typo, or calories copied from another column of the label.
 */
export function macroMismatch(n: Nutrients): number | null {
  if (n.protein + n.fat + n.carbs === 0) return null;
  const implied = kcalFromMacros(n);
  const diff = Math.abs(implied - n.kcal) / Math.max(implied, n.kcal, 1);
  return diff > 0.2 ? Math.round(implied) : null;
}

export interface RecipeItemInput {
  per100: Per100;
  grams: number;
}

export interface RecipeTotals {
  /** Weight of the finished dish. */
  totalGrams: number;
  total: Nutrients;
  per100: Per100;
  /** Weight of one serving, when the number of servings is known. */
  servingGrams: number | null;
}

/**
 * Nutrition of a dish from its ingredients. Cooking changes the weight (water boils off or is
 * absorbed) but not the calories, so per-100 g values are spread over the finished weight.
 */
export function computeRecipe(
  items: RecipeItemInput[],
  yieldGrams?: number | null,
  servings?: number | null,
): RecipeTotals | null {
  const rawGrams = items.reduce((sum, i) => sum + i.grams, 0);
  if (rawGrams <= 0) return null;
  const totalGrams = yieldGrams && yieldGrams > 0 ? yieldGrams : rawGrams;
  const exact = items.reduce(
    (acc, i) => {
      const k = i.grams / 100;
      return {
        kcal: acc.kcal + i.per100.kcal100 * k,
        protein: acc.protein + i.per100.protein100 * k,
        fat: acc.fat + i.per100.fat100 * k,
        carbs: acc.carbs + i.per100.carbs100 * k,
      };
    },
    { kcal: 0, protein: 0, fat: 0, carbs: 0 },
  );
  const f = 100 / totalGrams;
  const total: Nutrients = {
    kcal: Math.round(exact.kcal),
    protein: round1(exact.protein),
    fat: round1(exact.fat),
    carbs: round1(exact.carbs),
  };
  const per100: Per100 = {
    kcal100: Math.round(exact.kcal * f),
    protein100: round1(exact.protein * f),
    fat100: round1(exact.fat * f),
    carbs100: round1(exact.carbs * f),
  };
  // An extra is known for the dish only when every ingredient has it; a sum over some of
  // them would quietly understate it.
  for (const extra of EXTRAS) {
    const values = items.map((i) => i.per100[`${extra}100`]);
    if (values.some((v) => v == null)) continue;
    const sum = items.reduce((acc, i, n) => acc + values[n]! * (i.grams / 100), 0);
    total[extra] = roundExtra(extra, sum);
    per100[`${extra}100`] = roundExtra(extra, sum * f);
  }
  return {
    totalGrams,
    total,
    per100,
    servingGrams: servings && servings > 0 ? Math.round(totalGrams / servings) : null,
  };
}
