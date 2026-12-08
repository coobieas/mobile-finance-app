import { macroMismatch } from '@/domain/nutrition';
import {
  canSaveAsFood,
  defaultGrams,
  emptyFoodDraft,
  foodDraftFromEntry,
  entryName,
  foodMacroMismatch,
  gramsForCount,
  PORTION_COUNT_MAX,
  portionCountFor,
  sameFoodName,
  stepPortionCount,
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

describe('portion count', () => {
  const portions = [
    { label: '1 шт.', grams: 60 },
    { label: 'Пачка', grams: 200 },
  ];

  it('finds the first portion the weight is a whole or half number of', () => {
    expect(portionCountFor(60, portions)).toEqual({ index: 0, count: 1 });
    expect(portionCountFor(180, portions)).toEqual({ index: 0, count: 3 });
    expect(portionCountFor(30, portions)).toEqual({ index: 0, count: 0.5 });
    expect(portionCountFor(150, portions)).toEqual({ index: 0, count: 2.5 });
    // 100 g is half a pack, but not a whole or half number of pieces.
    expect(portionCountFor(100, portions)).toEqual({ index: 1, count: 0.5 });
  });

  it('finds none for other weights, tiny counts or broken portions', () => {
    expect(portionCountFor(75, portions)).toBeNull();
    expect(portionCountFor(0, portions)).toBeNull();
    expect(portionCountFor(15, portions)).toBeNull(); // a quarter piece
    expect(portionCountFor(60 * (PORTION_COUNT_MAX + 1), portions)).toBeNull();
    expect(portionCountFor(60, [{ label: 'Пусто', grams: 0 }])).toBeNull();
    expect(portionCountFor(60, [])).toBeNull();
  });

  it('copes with weights that are not exact in binary', () => {
    expect(portionCountFor(0.3, [{ label: 'Щепотка', grams: 0.1 }])).toEqual({
      index: 0,
      count: 3,
    });
  });

  it('steps by halves below one and by whole numbers above', () => {
    expect(stepPortionCount(1, 1)).toBe(2);
    expect(stepPortionCount(1, -1)).toBe(0.5);
    expect(stepPortionCount(0.5, -1)).toBe(0.5);
    expect(stepPortionCount(0.5, 1)).toBe(1);
    expect(stepPortionCount(2.5, 1)).toBe(3);
    expect(stepPortionCount(2.5, -1)).toBe(2);
    expect(stepPortionCount(1.25, -1)).toBe(1);
    expect(stepPortionCount(PORTION_COUNT_MAX, 1)).toBe(PORTION_COUNT_MAX);
    // An empty or broken field counts as one portion.
    expect(stepPortionCount(null, 1)).toBe(2);
    expect(stepPortionCount(0, -1)).toBe(0.5);
  });

  it('weighs a count of portions to a tenth of a gram', () => {
    expect(gramsForCount(3, 60)).toBe(180);
    expect(gramsForCount(0.5, 33.3)).toBe(16.7);
    expect(gramsForCount(1.25, 60)).toBe(75);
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

describe('saving an entry as a food', () => {
  const entry = {
    name: 'Плов домашний',
    grams: 350,
    kcal: 455,
    protein: 14,
    fat: 15.8,
    carbs: 63,
    fiber: 3.5,
    sugar: null,
    salt: 1.4,
    method: 'photo' as const,
  };

  it('scales the numbers to 100 g and keeps the weight as a portion', () => {
    expect(foodDraftFromEntry(entry, 'Порция')).toEqual({
      name: 'Плов домашний',
      brand: '',
      kcal: '130',
      protein: '4',
      fat: '4,5',
      carbs: '18',
      fiber: '1',
      sugar: '',
      salt: '0,4',
      portions: [{ label: 'Порция', grams: '350' }],
    });
  });

  it('gives values the food editor accepts and that bring back the entry', () => {
    const draft = foodDraftFromEntry(entry, 'Порция');
    const result = validateFood(draft);
    expect(result.value?.food).toMatchObject({ kcal100: 130, protein100: 4, fat100: 4.5 });
    expect(result.value?.portions).toEqual([{ label: 'Порция', grams: 350 }]);
    expect(Math.round((130 * 350) / 100)).toBe(entry.kcal);
  });

  it('is offered only for an entry with a weight and no food behind it', () => {
    expect(canSaveAsFood(entry, false)).toBe(true);
    expect(canSaveAsFood(entry, true)).toBe(false);
    expect(canSaveAsFood({ ...entry, grams: null }, false)).toBe(false);
    expect(canSaveAsFood({ ...entry, grams: 0 }, false)).toBe(false);
    expect(canSaveAsFood({ ...entry, method: 'quick' }, false)).toBe(false);
  });
});

describe('sameFoodName', () => {
  it('ignores case, ё and spaces but not the producer', () => {
    const a = { name: 'Творог  5%', brand: 'Простоквашино' };
    expect(sameFoodName(a, { name: 'творог 5%', brand: ' простоквашино ' })).toBe(true);
    expect(sameFoodName({ name: 'Свёкла', brand: '' }, { name: 'свекла', brand: '' })).toBe(true);
    expect(sameFoodName(a, { name: 'Творог 5%', brand: 'Савушкин' })).toBe(false);
    expect(sameFoodName(a, { name: 'Творог 9%', brand: 'Простоквашино' })).toBe(false);
  });
});
