import { and, eq, isNull } from 'drizzle-orm';

import { foods, recipeItems, type Food, type RecipeItem } from '@/db/schema';
import { computeRecipe, type Per100, type RecipeItemInput } from '@/domain/nutrition';
import { parseFoodRef, userFoodRef, type FoodRef } from '@/lib/food-ref';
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

/**
 * Recounts the recipes that use a food, after the food's nutrition changed, so search and
 * the portion screen show the dish as it is now. Ingredients deleted since keep counting
 * with their last values, as they did when the recipe was saved. Diary entries keep their
 * own copy and do not change. Returns the ids of the recipes whose values changed.
 */
export async function refreshRecipesUsing(
  db: Db,
  foodId: string,
  now: Date = new Date(),
): Promise<string[]> {
  const uses = await db
    .select({ recipeId: recipeItems.recipeId })
    .from(recipeItems)
    .where(and(eq(recipeItems.foodRef, userFoodRef(foodId)), isNull(recipeItems.deletedAt)))
    .all();
  const changed: string[] = [];
  for (const recipeId of new Set(uses.map((u) => u.recipeId))) {
    const recipe = await getFood(db, recipeId);
    if (!recipe || recipe.source !== 'recipe') continue;
    const items = await recountableItems(db, recipeId);
    const totals = items && computeRecipe(items, recipe.yieldGrams, recipe.servings);
    if (!totals) continue;
    const { per100 } = totals;
    if (
      per100.kcal100 === recipe.kcal100 &&
      per100.protein100 === recipe.protein100 &&
      per100.fat100 === recipe.fat100 &&
      per100.carbs100 === recipe.carbs100
    ) {
      continue;
    }
    await db
      .update(foods)
      .set({ ...per100, updatedAt: nowIso(now) })
      .where(eq(foods.id, recipeId));
    changed.push(recipeId);
  }
  return changed;
}

/** A recipe's ingredients with their current values, deleted foods included; null if one is unknown. */
async function recountableItems(db: Db, recipeId: string): Promise<RecipeItemInput[] | null> {
  const items = await db
    .select()
    .from(recipeItems)
    .where(and(eq(recipeItems.recipeId, recipeId), isNull(recipeItems.deletedAt)))
    .all();
  const result: RecipeItemInput[] = [];
  for (const item of items) {
    const ref = parseFoodRef(item.foodRef);
    const food =
      ref?.kind === 'food' ? await db.select().from(foods).where(eq(foods.id, ref.id)).get() : null;
    if (!food) return null;
    const { kcal100, protein100, fat100, carbs100 } = food;
    result.push({ per100: { kcal100, protein100, fat100, carbs100 }, grams: item.grams });
  }
  return result;
}
