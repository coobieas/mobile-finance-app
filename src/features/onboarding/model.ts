import type { Profile } from '@/db/schema';
import {
  validateBody,
  type ActivityLevel,
  type BodyParams,
  type Goal,
  type Sex,
  type Targets,
} from '@/domain/nutrition';
import { formatRuDate, numToInput, parseNumber, parseRuDate } from '@/lib/format';
import { ageOn, type LocalDate } from '@/lib/local-date';

export const ONBOARDING_STEPS = ['about', 'body', 'activity', 'goal', 'result'] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

/** What the person typed or picked; strings stay as typed until validation. */
export interface OnboardingDraft {
  sex: Sex | null;
  birthDate: string;
  height: string;
  weight: string;
  activity: ActivityLevel | null;
  goal: Goal | null;
}

export const emptyDraft: OnboardingDraft = {
  sex: null,
  birthDate: '',
  height: '',
  weight: '',
  activity: null,
  goal: null,
};

export type OnboardingError =
  | 'sex_required'
  | 'birth_date_invalid'
  | 'age_under_min'
  | 'age_out_of_range'
  | 'height_out_of_range'
  | 'weight_out_of_range'
  | 'activity_required'
  | 'goal_required';

const BODY_PLACEHOLDER = { ageYears: 30, heightCm: 170, weightKg: 70 };

/** Errors that block leaving the given step. */
export function stepErrors(
  step: OnboardingStep,
  draft: OnboardingDraft,
  today: LocalDate,
): OnboardingError[] {
  switch (step) {
    case 'about': {
      const errors: OnboardingError[] = [];
      if (!draft.sex) errors.push('sex_required');
      const birth = parseRuDate(draft.birthDate);
      if (!birth) {
        errors.push('birth_date_invalid');
      } else {
        const issues = validateBody({ ...BODY_PLACEHOLDER, ageYears: ageOn(birth, today) });
        errors.push(...issues.filter((i) => i === 'age_under_min' || i === 'age_out_of_range'));
      }
      return errors;
    }
    case 'body': {
      const issues = validateBody({
        ...BODY_PLACEHOLDER,
        heightCm: parseNumber(draft.height) ?? 0,
        weightKg: parseNumber(draft.weight) ?? 0,
      });
      return issues.filter((i) => i === 'height_out_of_range' || i === 'weight_out_of_range');
    }
    case 'activity':
      return draft.activity ? [] : ['activity_required'];
    case 'goal':
      return draft.goal ? [] : ['goal_required'];
    case 'result':
      return [];
  }
}

/** Valid inputs for the formula, or null while any step still has errors. */
export function toBodyParams(draft: OnboardingDraft, today: LocalDate): BodyParams | null {
  const blocked = ONBOARDING_STEPS.some((s) => stepErrors(s, draft, today).length > 0);
  if (blocked) return null;
  return {
    sex: draft.sex!,
    ageYears: ageOn(parseRuDate(draft.birthDate)!, today),
    heightCm: parseNumber(draft.height)!,
    weightKg: parseNumber(draft.weight)!,
    activity: draft.activity!,
    goal: draft.goal!,
  };
}

export function draftFromProfile(profile: Profile, weightKg: number | null): OnboardingDraft {
  return {
    sex: profile.sex,
    birthDate: formatRuDate(profile.birthDate),
    height: numToInput(profile.heightCm),
    weight: numToInput(weightKg),
    activity: profile.activityLevel,
    goal: profile.goal,
  };
}

/** Editable daily targets on the result step. */
export interface TargetsDraft {
  kcal: string;
  protein: string;
  fat: string;
  carbs: string;
}

export function targetsDraftFrom(
  t: Pick<Targets, 'kcal' | 'proteinG' | 'fatG' | 'carbsG'>,
): TargetsDraft {
  return {
    kcal: String(t.kcal),
    protein: String(t.proteinG),
    fat: String(t.fatG),
    carbs: String(t.carbsG),
  };
}

export function targetsDraftFromProfile(p: Profile): TargetsDraft {
  return targetsDraftFrom({
    kcal: p.targetKcal,
    proteinG: p.proteinG,
    fatG: p.fatG,
    carbsG: p.carbsG,
  });
}

export type TargetField = keyof TargetsDraft;

export interface ParsedTargets {
  targetKcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
}

/** Hand-edited targets: calories 500–10 000, each macro 0–1000 g. */
export function parseTargets(
  draft: TargetsDraft,
): { value: ParsedTargets; invalid: [] } | { value: null; invalid: TargetField[] } {
  const ranges: Record<TargetField, [number, number]> = {
    kcal: [500, 10000],
    protein: [0, 1000],
    fat: [0, 1000],
    carbs: [0, 1000],
  };
  const nums = {} as Record<TargetField, number>;
  const invalid: TargetField[] = [];
  for (const key of Object.keys(ranges) as TargetField[]) {
    const n = parseNumber(draft[key]);
    const [min, max] = ranges[key];
    if (n == null || n < min || n > max) invalid.push(key);
    else nums[key] = Math.round(n);
  }
  if (invalid.length) return { value: null, invalid };
  return {
    value: { targetKcal: nums.kcal, proteinG: nums.protein, fatG: nums.fat, carbsG: nums.carbs },
    invalid: [],
  };
}
