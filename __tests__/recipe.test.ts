/**
 * @jest-environment node
 */
import { computeRecipe } from '@/domain/nutrition';
import {
  emptyRecipeDraft,
  previewTotals,
  validateRecipe,
  type RecipeDraft,
} from '@/features/recipe/model';
import type { FoodRef } from '@/lib/food-ref';
import { createFood, deleteFood, getFood, updateFood } from '@/repositories/foods';
import { getRecipe, refreshRecipesUsing, saveRecipe } from '@/repositories/recipes';
import type { Db } from '@/repositories/types';

import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));

const buckwheat = { kcal100: 343, protein100: 13.3, fat100: 3.4, carbs100: 62.1 };
const butter = { kcal100: 748, protein100: 0.5, fat100: 82.5, carbs100: 0.8 };
const labels = { serving: '1 порция', whole: 'Всё блюдо' };

describe('computeRecipe', () => {
  it('spreads the nutrition over the cooked weight', () => {
    // 200 g dry buckwheat + 20 g butter = 686 + 149.6 kcal, cooked into 600 g.
    expect(
      computeRecipe(
        [
          { per100: buckwheat, grams: 200 },
          { per100: butter, grams: 20 },
        ],
        600,
        4,
      ),
    ).toEqual({
      totalGrams: 600,
      total: { kcal: 836, protein: 26.7, fat: 23.3, carbs: 124.4 },
      per100: { kcal100: 139, protein100: 4.5, fat100: 3.9, carbs100: 20.7 },
      servingGrams: 150,
    });
  });

  it('uses the raw weight when the cooked weight is unknown', () => {
    expect(computeRecipe([{ per100: buckwheat, grams: 200 }])?.per100.kcal100).toBe(343);
    expect(computeRecipe([])).toBeNull();
  });
});

describe('validateRecipe', () => {
  const item = (grams: string) => ({ foodId: 'f1', name: 'Гречка', per100: buckwheat, grams });
  const draft: RecipeDraft = {
    ...emptyRecipeDraft('Каша'),
    items: [item('200')],
    yieldGrams: '600',
    servings: '3',
  };

  it('builds the recipe with serving and whole-dish portions', () => {
    expect(validateRecipe(draft, labels).value).toEqual({
      name: 'Каша',
      items: [{ foodRef: 'food:f1', grams: 200 }],
      per100: { kcal100: 114, protein100: 4.4, fat100: 1.1, carbs100: 20.7 },
      yieldGrams: 600,
      servings: 3,
      portions: [
        { label: '1 порция', grams: 200 },
        { label: 'Всё блюдо', grams: 600 },
      ],
    });
  });

  it('reports what is missing or wrong', () => {
    expect(validateRecipe(emptyRecipeDraft(''), labels).errors).toEqual({
      name: 'name_required',
      items: 'items_required',
    });
    expect(
      validateRecipe({ ...draft, items: [item('0')], yieldGrams: '-', servings: '2,5' }, labels)
        .errors,
    ).toEqual({
      items: 'item_grams_invalid',
      yieldGrams: 'yield_invalid',
      servings: 'servings_invalid',
    });
    expect(
      validateRecipe(
        { ...draft, items: [{ foodId: null, name: 'x', per100: null, grams: '10' }] },
        labels,
      ).errors,
    ).toEqual({ items: 'missing_ingredient' });
  });

  it('previews totals while the form is incomplete', () => {
    expect(previewTotals({ ...draft, name: '', items: [item('200'), item('')] })?.total.kcal).toBe(
      686,
    );
  });
});

describe('recipes repository', () => {
  let db: Db;
  beforeEach(async () => {
    db = await createTestDb();
  });

  it('saves a recipe with ingredients in order and loads it back', async () => {
    const a = await createFood(db, 'u', { name: 'Гречка', brand: null, ...buckwheat });
    const b = await createFood(db, 'u', { name: 'Масло', brand: null, ...butter });
    const id = await saveRecipe(db, 'u', {
      name: 'Каша с маслом',
      items: [
        { foodRef: `food:${b.id}`, grams: 20 },
        { foodRef: `food:${a.id}`, grams: 200 },
      ],
      per100: { kcal100: 139, protein100: 4.5, fat100: 3.9, carbs100: 20.7 },
      yieldGrams: 600,
      servings: 4,
      portions: [{ label: '1 порция', grams: 150 }],
    });

    const loaded = await getRecipe(db, id);
    expect(loaded?.recipe).toMatchObject({
      source: 'recipe',
      name: 'Каша с маслом',
      kcal100: 139,
      yieldGrams: 600,
      servings: 4,
    });
    expect(loaded?.ingredients.map((i) => [i.food?.name, i.item.grams])).toEqual([
      ['Масло', 20],
      ['Гречка', 200],
    ]);

    await saveRecipe(
      db,
      'u',
      { ...loadedInput(), items: [{ foodRef: `food:${a.id}`, grams: 250 }] },
      id,
    );
    await deleteFood(db, a.id);
    const updated = await getRecipe(db, id);
    expect(updated?.ingredients).toHaveLength(1);
    expect(updated?.ingredients[0].food).toBeNull();
    expect(updated?.ingredients[0].item.grams).toBe(250);
  });

  it('recounts the recipes that use a food after the food changes', async () => {
    const a = await createFood(db, 'u', { name: 'Гречка', brand: null, ...buckwheat });
    const b = await createFood(db, 'u', { name: 'Масло', brand: null, ...butter });
    const recipe = (items: { foodRef: FoodRef; grams: number }[]) =>
      saveRecipe(db, 'u', { ...loadedInput(), items, yieldGrams: 600 });
    const withBoth = await recipe([
      { foodRef: `food:${a.id}`, grams: 200 },
      { foodRef: `food:${b.id}`, grams: 20 },
    ]);
    const withoutA = await recipe([{ foodRef: `food:${b.id}`, grams: 20 }]);
    await deleteFood(db, b.id); // still part of the dish, with its last values

    await updateFood(db, a.id, { name: 'Гречка', brand: null, ...buckwheat, kcal100: 313 }, []);
    expect(await refreshRecipesUsing(db, a.id)).toEqual([withBoth]);
    // (313 × 2 + 748 × 0,2) / 6 = 129,3; the other values stay what they were.
    expect(await getFood(db, withBoth)).toMatchObject({
      kcal100: 129,
      protein100: computeRecipe(
        [
          { per100: buckwheat, grams: 200 },
          { per100: butter, grams: 20 },
        ],
        600,
      )!.per100.protein100,
    });
    expect(await getFood(db, withoutA)).toMatchObject({ kcal100: 100 });

    // Nothing to recount when the numbers did not change.
    expect(await refreshRecipesUsing(db, a.id)).toEqual([]);
  });

  it('does not treat an ordinary food as a recipe', async () => {
    const a = await createFood(db, 'u', { name: 'Гречка', brand: null, ...buckwheat });
    expect(await getRecipe(db, a.id)).toBeNull();
  });
});

function loadedInput() {
  return {
    name: 'Каша',
    items: [],
    per100: { kcal100: 100, protein100: 1, fat100: 1, carbs100: 1 },
    yieldGrams: null,
    servings: null,
    portions: [],
  };
}
