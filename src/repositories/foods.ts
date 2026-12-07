import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';

import { foodPortions, foods, type Food, type FoodPortion } from '@/db/schema';
import { newId, nowIso } from '@/lib/id';
import { escapeLike, likePatterns, normalizeSearch } from '@/lib/search';
import { createSerialQueue } from '@/lib/serial';
import type { OffProduct } from '@/services/off/parse';

import type { Db } from './types';

export type FoodInput = Pick<
  Food,
  'name' | 'brand' | 'kcal100' | 'protein100' | 'fat100' | 'carbs100'
> &
  Partial<Pick<Food, 'fiber100' | 'sugar100' | 'salt100'>> & { barcode?: string | null };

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
    fiber100: input.fiber100 ?? null,
    sugar100: input.sugar100 ?? null,
    salt100: input.salt100 ?? null,
    isLiquid: false,
    yieldGrams: null,
    servings: null,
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
      // Once edited, a cached Open Food Facts product is the person's own and is never
      // overwritten by a later download.
      source: 'user',
      name: input.name,
      brand: input.brand,
      searchName: searchNameFor(input.name, input.brand),
      kcal100: input.kcal100,
      protein100: input.protein100,
      fat100: input.fat100,
      carbs100: input.carbs100,
      fiber100: input.fiber100 ?? null,
      sugar100: input.sugar100 ?? null,
      salt100: input.salt100 ?? null,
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
  // Names that start with the first word come first, then names with a word that starts with
  // it ("молоко" before "коктейль молочный" before "кисломолочный"); the latest edited next.
  const first = escapeLike(normalizeSearch(query).split(' ')[0] ?? '');
  const rank = sql`CASE WHEN ${foods.searchName} LIKE ${`${first}%`} ESCAPE '\\' THEN 0
    WHEN ${foods.searchName} LIKE ${`% ${first}%`} ESCAPE '\\' THEN 1 ELSE 2 END`;
  return db
    .select()
    .from(foods)
    .where(and(eq(foods.userId, userId), isNull(foods.deletedAt), ...words))
    .orderBy(rank, desc(foods.updatedAt))
    .limit(limit)
    .all();
}

/**
 * Every live food of the person (their own, recipes, Open Food Facts products they opened),
 * by name, for the "Мои продукты" list. `searchName` is lower case with ё → е, so the binary
 * order of SQLite is the alphabet for Russian names.
 */
export async function listUserFoods(db: Db, userId: string): Promise<Food[]> {
  return db
    .select()
    .from(foods)
    .where(and(eq(foods.userId, userId), isNull(foods.deletedAt)))
    .orderBy(asc(foods.searchName), desc(foods.updatedAt))
    .all();
}

export async function getUserFoodByBarcode(
  db: Db,
  userId: string,
  barcode: string,
): Promise<Food | null> {
  const row = await db
    .select()
    .from(foods)
    .where(and(eq(foods.userId, userId), eq(foods.barcode, barcode), isNull(foods.deletedAt)))
    .orderBy(desc(foods.updatedAt))
    .get();
  return row ?? null;
}

// Two saves of one product at once (a double tap) would both miss the cached row and insert
// it twice, so saves wait for each other.
const offSaves = createSerialQueue();

/**
 * Saves an Open Food Facts product into the user's foods, so it works offline and shows up in
 * search next time. A product the person already has keeps their edits (source 'user');
 * a cached OFF product is refreshed with the new data.
 */
export function saveOffProduct(
  db: Db,
  userId: string,
  product: OffProduct,
  fallbackName: string,
  now: Date = new Date(),
): Promise<Food> {
  return offSaves(() => saveOffProductNow(db, userId, product, fallbackName, now));
}

async function saveOffProductNow(
  db: Db,
  userId: string,
  product: OffProduct,
  fallbackName: string,
  now: Date,
): Promise<Food> {
  const existing = await getUserFoodByBarcode(db, userId, product.barcode);
  if (existing && existing.source !== 'off') return existing;

  const ts = nowIso(now);
  const name = product.name ?? fallbackName;
  const fields = {
    name,
    brand: product.brand,
    searchName: searchNameFor(name, product.brand),
    kcal100: product.per100.kcal100,
    protein100: product.per100.protein100,
    fat100: product.per100.fat100,
    carbs100: product.per100.carbs100,
    fiber100: product.per100.fiber100 ?? null,
    sugar100: product.per100.sugar100 ?? null,
    salt100: product.per100.salt100 ?? null,
    isLiquid: product.isLiquid,
    updatedAt: ts,
  };
  let id: string;
  if (existing) {
    id = existing.id;
    await db.update(foods).set(fields).where(eq(foods.id, id));
  } else {
    id = newId();
    await db.insert(foods).values({
      ...fields,
      id,
      userId,
      source: 'off',
      sourceRef: product.barcode,
      barcode: product.barcode,
      createdAt: ts,
    });
  }
  await replacePortions(db, id, product.portions, now);
  const saved = await getFood(db, id);
  if (!saved) throw new Error('Food was not saved');
  return saved;
}
