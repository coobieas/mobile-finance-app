import type { Profile } from '@/db/schema';
import {
  draftFromProfile,
  emptyDraft,
  parseTargets,
  stepErrors,
  toBodyParams,
  type OnboardingDraft,
} from '@/features/onboarding/model';

const today = '2026-12-03';
const complete: OnboardingDraft = {
  sex: 'male',
  birthDate: '15.04.1990',
  height: '180',
  weight: '80,5',
  activity: 'moderate',
  goal: 'lose',
};

describe('stepErrors', () => {
  it('requires sex and a valid adult birth date on the first step', () => {
    expect(stepErrors('about', emptyDraft, today)).toEqual(['sex_required', 'birth_date_invalid']);
    expect(stepErrors('about', { ...complete, birthDate: '31.02.1990' }, today)).toEqual([
      'birth_date_invalid',
    ]);
    expect(stepErrors('about', { ...complete, birthDate: '04.12.2008' }, today)).toEqual([
      'age_under_min',
    ]);
    expect(stepErrors('about', { ...complete, birthDate: '03.12.2008' }, today)).toEqual([]);
    expect(stepErrors('about', { ...complete, birthDate: '01.01.1900' }, today)).toEqual([
      'age_out_of_range',
    ]);
  });

  it('checks height and weight ranges', () => {
    expect(stepErrors('body', emptyDraft, today)).toEqual([
      'height_out_of_range',
      'weight_out_of_range',
    ]);
    expect(stepErrors('body', { ...complete, height: '1,80' }, today)).toEqual([
      'height_out_of_range',
    ]);
    expect(stepErrors('body', complete, today)).toEqual([]);
  });

  it('requires an activity level and a goal', () => {
    expect(stepErrors('activity', emptyDraft, today)).toEqual(['activity_required']);
    expect(stepErrors('goal', emptyDraft, today)).toEqual(['goal_required']);
    expect(stepErrors('result', emptyDraft, today)).toEqual([]);
  });
});

describe('toBodyParams', () => {
  it('builds formula inputs from a complete draft', () => {
    expect(toBodyParams(complete, today)).toEqual({
      sex: 'male',
      ageYears: 36,
      heightCm: 180,
      weightKg: 80.5,
      activity: 'moderate',
      goal: 'lose',
    });
  });

  it('returns null while anything is missing', () => {
    expect(toBodyParams({ ...complete, goal: null }, today)).toBeNull();
  });
});

describe('draftFromProfile', () => {
  it('prefills the steps from a saved profile and the latest weight', () => {
    const profile = {
      sex: 'female',
      birthDate: '1995-07-09',
      heightCm: 165,
      activityLevel: 'light',
      goal: 'maintain',
    } as Profile;
    expect(draftFromProfile(profile, 61.2)).toEqual({
      sex: 'female',
      birthDate: '09.07.1995',
      height: '165',
      weight: '61,2',
      activity: 'light',
      goal: 'maintain',
    });
  });
});

describe('parseTargets', () => {
  it('rounds valid numbers', () => {
    expect(parseTargets({ kcal: '2280', protein: '161', fat: '70,6', carbs: '249' })).toEqual({
      value: { targetKcal: 2280, proteinG: 161, fatG: 71, carbsG: 249 },
      invalid: [],
    });
  });

  it('lists fields that are empty or out of range', () => {
    expect(parseTargets({ kcal: '300', protein: '', fat: '70', carbs: '2000' })).toEqual({
      value: null,
      invalid: ['kcal', 'protein', 'carbs'],
    });
  });
});
