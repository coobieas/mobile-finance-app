import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';

import { foodPortions, foods, type Food, type FoodPortion } from '@/db/schema';
import { newId, nowIso } from '@/lib/id';
import { likePatterns, normalizeSearch } from '@/lib/search';

import type { Db } from './types';

export type FoodInput = Pick<
  Food,
  'name' | 'brand' | 'kcal100' | 'protein100' | 'fat100' | 'carbs100'
> & { barcode?: string | null };

export interface PortionInput {
  label: string;
  grams: number;
}

const searchNameFor = (name: string, brand: string | null) =>
  normalizeSearch([name, brand].filter(Boolean).join(' '));

/** Creates a food that belongs to the user, with its portions. */
export async function createFood(
  db: Db,
  userId: string,
  input: FoodInput,
  portions: PortionInput[] = [],
  now: Date = new Date(),
): Promise<Food> {
  const ts = nowIso(now);
  const row = {
    id: newId(),
    userId,
    source: 'user' as const,
    sourceRef: null,
    barcode: input.barcode ?? null,
    name: input.name,
    brand: input.brand,
    searchName: searchNameFor(input.name, input.brand),
    kcal100: input.kcal100,
    protein100: input.protein100,
    fat100: input.fat100,
    carbs100: input.carbs100,
    isLiquid: false,
    createdAt: ts,
    updatedAt: ts,
  };
  await db.insert(foods).values(row);
  await replacePortions(db, row.id, portions, now);
  return { ...row, deletedAt: null };
}

export async function updateFood(
  db: Db,
  id: string,
  input: FoodInput,
  portions: PortionInput[],
  now: Date = new Date(),
): Promise<void> {
  await db
    .update(foods)
    .set({
      name: input.name,
      brand: input.brand,
      searchName: searchNameFor(input.name, input.brand),
      kcal100: input.kcal100,
      protein100: input.protein100,
      fat100: input.fat100,
      carbs100: input.carbs100,
      updatedAt: nowIso(now),
    })
    .where(eq(foods.id, id));
  await replacePortions(db, id, portions, now);
}

/** Soft delete. Diary entries keep their own copy of the nutrition, so history is unchanged. */
export async function deleteFood(db: Db, id: string, now: Date = new Date()): Promise<void> {
  const ts = nowIso(now);
  await db.update(foods).set({ deletedAt: ts, updatedAt: ts }).where(eq(foods.id, id));
}

export async function getFood(db: Db, id: string): Promise<Food | null> {
  const row = await db
    .select()
    .from(foods)
    .where(and(eq(foods.id, id), isNull(foods.deletedAt)))
    .get();
  return row ?? null;
}

export async function listPortions(db: Db, foodId: string): Promise<FoodPortion[]> {
  return db
    .select()
    .from(foodPortions)
    .where(and(eq(foodPortions.foodId, foodId), isNull(foodPortions.deletedAt)))
    .orderBy(asc(foodPortions.grams))
    .all();
}

/** Soft-deletes the old portions and inserts the given ones. */
export async function replacePortions(
  db: Db,
  foodId: string,
  portions: PortionInput[],
  now: Date = new Date(),
): Promise<void> {
  const ts = nowIso(now);
  await db
    .update(foodPortions)
    .set({ deletedAt: ts, updatedAt: ts })
    .where(and(eq(foodPortions.foodId, foodId), isNull(foodPortions.deletedAt)));
  if (portions.length === 0) return;
  await db.insert(foodPortions).values(
    portions.map((p) => ({
      id: newId(),
      foodId,
      label: p.label,
      grams: p.grams,
      createdAt: ts,
      updatedAt: ts,
    })),
  );
}

/**
 * The user's own foods whose name or brand contains every word of the query, newest first.
 * An empty query lists all of them.
 */
export async function searchUserFoods(
  db: Db,
  userId: string,
  query: string,
  limit = 30,
): Promise<Food[]> {
  const words = likePatterns(query).map((p) => sql`${foods.searchName} LIKE ${p} ESCAPE '\\'`);
  return db
    .select()
    .from(foods)
    .where(and(eq(foods.userId, userId), isNull(foods.deletedAt), ...words))
    .orderBy(desc(foods.updatedAt))
    .limit(limit)
    .all();
}
