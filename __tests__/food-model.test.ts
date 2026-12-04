import { macroMismatch } from '@/domain/nutrition';
import {
  defaultGrams,
  emptyFoodDraft,
  entryName,
  foodMacroMismatch,
  validateFood,
  type FoodDetails,
} from '@/features/food/model';

const details: FoodDetails = {
  ref: 'food:1',
  foodId: '1',
  isRecipe: false,
  fromOff: false,
  name: 'Творог',
  brand: 'Простоквашино',
  per100: { kcal100: 121, protein100: 17, fat100: 5, carbs100: 1.8 },
  portions: [{ label: 'Пачка', grams: 200 }],
};

describe('food details helpers', () => {
  it('suggests last weight, then first portion, then 100 g', () => {
    expect(defaultGrams(details, 180)).toBe(180);
    expect(defaultGrams(details, null)).toBe(200);
    expect(defaultGrams({ ...details, portions: [] })).toBe(100);
  });

  it('adds the brand to the diary name', () => {
    expect(entryName(details)).toBe('Творог, Простоквашино');
    expect(entryName({ name: 'Творог', brand: null })).toBe('Творог');
  });
});

describe('validateFood', () => {
  const draft = { ...emptyFoodDraft('  Творог  '), brand: '  ', kcal: '121', protein: '17,0' };

  it('trims text, treats a blank brand as none and empty macros as zero', () => {
    expect(validateFood(draft).value).toEqual({
      food: {
        name: 'Творог',
        brand: null,
        kcal100: 121,
        protein100: 17,
        fat100: 0,
        carbs100: 0,
        fiber100: null,
        sugar100: null,
        salt100: null,
      },
      portions: [],
    });
  });

  it('ignores blank portion rows but rejects half-filled ones', () => {
    const blank = validateFood({ ...draft, portions: [{ label: '', grams: '' }] });
    expect(blank.value?.portions).toEqual([]);
    const half = validateFood({ ...draft, portions: [{ label: 'Пачка', grams: '' }] });
    expect(half.errors).toEqual({ portions: 'portion_invalid' });
  });

  it('rejects calories over 950 and macros over 100 g', () => {
    expect(validateFood({ ...draft, kcal: '1000', fat: '101' }).errors).toEqual({
      kcal: 'kcal_out_of_range',
      fat: 'macro_out_of_range',
    });
  });

  it('warns about calories that do not match the macros', () => {
    expect(foodMacroMismatch({ ...draft, kcal: '300' })).toBe(68);
    expect(foodMacroMismatch({ ...draft, kcal: '70' })).toBeNull();
  });
});

describe('macroMismatch', () => {
  it('ignores foods without macros', () => {
    expect(macroMismatch({ kcal: 50, protein: 0, fat: 0, carbs: 0 })).toBeNull();
  });
});
