import { and, eq, isNull } from 'drizzle-orm';

import { foods, recipeItems, type Food, type RecipeItem } from '@/db/schema';
import type { Per100 } from '@/domain/nutrition';
import { parseFoodRef, type FoodRef } from '@/lib/food-ref';
import { newId, nowIso } from '@/lib/id';
import { normalizeSearch } from '@/lib/search';

import { getFood, replacePortions, type PortionInput } from './foods';
import type { Db } from './types';

export interface RecipeInput {
  name: string;
  items: { foodRef: FoodRef; grams: number }[];
  /** Calculated from the items by the caller (computeRecipe). */
  per100: Per100;
  yieldGrams: number | null;
  servings: number | null;
  portions: PortionInput[];
}

export interface RecipeIngredient {
  item: RecipeItem;
  /** The ingredient food, or null when it was deleted since. */
  food: Food | null;
}

/** Creates or updates a recipe: a food with source 'recipe' plus its ingredient rows. */
export async function saveRecipe(
  db: Db,
  userId: string,
  input: RecipeInput,
  id?: string,
  now: Date = new Date(),
): Promise<string> {
  const ts = nowIso(now);
  const fields = {
    name: input.name,
    searchName: normalizeSearch(input.name),
    kcal100: input.per100.kcal100,
    protein100: input.per100.protein100,
    fat100: input.per100.fat100,
    carbs100: input.per100.carbs100,
    yieldGrams: input.yieldGrams,
    servings: input.servings,
    updatedAt: ts,
  };
  let recipeId: string;
  if (id) {
    recipeId = id;
    await db.update(foods).set(fields).where(eq(foods.id, id));
  } else {
    recipeId = newId();
    await db.insert(foods).values({
      ...fields,
      id: recipeId,
      userId,
      source: 'recipe',
      sourceRef: null,
      barcode: null,
      brand: null,
      isLiquid: false,
      createdAt: ts,
    });
  }

  await db
    .update(recipeItems)
    .set({ deletedAt: ts, updatedAt: ts })
    .where(and(eq(recipeItems.recipeId, recipeId), isNull(recipeItems.deletedAt)));
  if (input.items.length > 0) {
    await db.insert(recipeItems).values(
      input.items.map((i, position) => ({
        id: newId(),
        recipeId,
        foodRef: i.foodRef,
        grams: i.grams,
        position,
        createdAt: ts,
        updatedAt: ts,
      })),
    );
  }
  await replacePortions(db, recipeId, input.portions, now);
  return recipeId;
}

/** A recipe with its ingredients in the order they were added. */
export async function getRecipe(
  db: Db,
  id: string,
): Promise<{ recipe: Food; ingredients: RecipeIngredient[] } | null> {
  const recipe = await getFood(db, id);
  if (!recipe || recipe.source !== 'recipe') return null;
  const items = await db
    .select()
    .from(recipeItems)
    .where(and(eq(recipeItems.recipeId, id), isNull(recipeItems.deletedAt)))
    .orderBy(recipeItems.position)
    .all();
  const ingredients: RecipeIngredient[] = [];
  for (const item of items) {
    const ref = parseFoodRef(item.foodRef);
    ingredients.push({ item, food: ref?.kind === 'food' ? await getFood(db, ref.id) : null });
  }
  return { recipe, ingredients };
}
