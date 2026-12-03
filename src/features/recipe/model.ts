import type { Food } from '@/db/schema';
import { computeRecipe, type Per100, type RecipeTotals } from '@/domain/nutrition';
import { numToInput, parseNumber } from '@/lib/format';
import { userFoodRef } from '@/lib/food-ref';
import type { RecipeIngredient, RecipeInput } from '@/repositories/recipes';

export interface IngredientDraft {
  /** Id of the ingredient food; null when that food was deleted since. */
  foodId: string | null;
  name: string;
  per100: Per100 | null;
  grams: string;
}

export interface RecipeDraft {
  name: string;
  items: IngredientDraft[];
  /** Weight of the finished dish, g; empty = sum of ingredients. */
  yieldGrams: string;
  servings: string;
}

export function emptyRecipeDraft(name = ''): RecipeDraft {
  return { name, items: [], yieldGrams: '', servings: '' };
}

const per100Of = (f: Food): Per100 => ({
  kcal100: f.kcal100,
  protein100: f.protein100,
  fat100: f.fat100,
  carbs100: f.carbs100,
});

export function ingredientFromFood(food: Food, grams = 100): IngredientDraft {
  const name = food.brand ? `${food.name}, ${food.brand}` : food.name;
  return { foodId: food.id, name, per100: per100Of(food), grams: numToInput(grams) };
}

export function draftFromRecipe(
  recipe: Food,
  ingredients: RecipeIngredient[],
  missingName: string,
): RecipeDraft {
  return {
    name: recipe.name,
    items: ingredients.map(({ item, food }) =>
      food
        ? ingredientFromFood(food, item.grams)
        : { foodId: null, name: missingName, per100: null, grams: numToInput(item.grams) },
    ),
    yieldGrams: numToInput(recipe.yieldGrams),
    servings: recipe.servings ? String(recipe.servings) : '',
  };
}

/** Totals for the ingredients that can be counted so far (for the live preview). */
export function previewTotals(draft: RecipeDraft): RecipeTotals | null {
  const items = draft.items.flatMap((i) => {
    const grams = parseNumber(i.grams);
    return i.per100 && grams && grams > 0 ? [{ per100: i.per100, grams }] : [];
  });
  const servings = parseNumber(draft.servings);
  return computeRecipe(items, parseNumber(draft.yieldGrams), servings);
}

export type RecipeErrorCode =
  | 'name_required'
  | 'items_required'
  | 'item_grams_invalid'
  | 'missing_ingredient'
  | 'yield_invalid'
  | 'servings_invalid';

export type RecipeField = 'name' | 'items' | 'yieldGrams' | 'servings';
export type RecipeErrors = Partial<Record<RecipeField, RecipeErrorCode>>;

export interface PortionLabels {
  serving: string;
  whole: string;
}

export function validateRecipe(
  draft: RecipeDraft,
  labels: PortionLabels,
): { value: RecipeInput; errors: RecipeErrors } | { value: null; errors: RecipeErrors } {
  const errors: RecipeErrors = {};
  const name = draft.name.trim();
  if (!name) errors.name = 'name_required';

  if (draft.items.length === 0) errors.items = 'items_required';
  else if (draft.items.some((i) => !i.foodId || !i.per100)) errors.items = 'missing_ingredient';
  else if (
    draft.items.some((i) => {
      const g = parseNumber(i.grams);
      return g == null || g <= 0 || g > 20000;
    })
  ) {
    errors.items = 'item_grams_invalid';
  }

  let yieldGrams: number | null = null;
  if (draft.yieldGrams.trim() !== '') {
    yieldGrams = parseNumber(draft.yieldGrams);
    if (yieldGrams == null || yieldGrams <= 0 || yieldGrams > 50000)
      errors.yieldGrams = 'yield_invalid';
  }

  let servings: number | null = null;
  if (draft.servings.trim() !== '') {
    servings = parseNumber(draft.servings);
    if (servings == null || !Number.isInteger(servings) || servings < 1 || servings > 100) {
      errors.servings = 'servings_invalid';
    }
  }

  const totals = Object.keys(errors).length === 0 ? previewTotals(draft) : null;
  if (!totals) return { value: null, errors };

  const portions = [
    ...(totals.servingGrams ? [{ label: labels.serving, grams: totals.servingGrams }] : []),
    { label: labels.whole, grams: totals.totalGrams },
  ];
  return {
    value: {
      name,
      items: draft.items.map((i) => ({
        foodRef: userFoodRef(i.foodId!),
        grams: parseNumber(i.grams)!,
      })),
      per100: totals.per100,
      yieldGrams,
      servings,
      portions,
    },
    errors: {},
  };
}
