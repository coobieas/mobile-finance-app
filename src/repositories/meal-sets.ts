import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm';

import {
  diaryEntries,
  mealSetItems,
  mealSets,
  type DiaryEntry,
  type Meal,
  type MealSet,
  type MealSetItem,
} from '@/db/schema';
import { newId, nowIso } from '@/lib/id';
import type { LocalDate } from '@/lib/local-date';

import type { Db } from './types';

export interface MealSetWithItems {
  set: MealSet;
  items: MealSetItem[];
}

/** Saves entries (a meal of the diary) as a set; the items keep the entries' order. */
export async function saveMealSet(
  db: Db,
  userId: string,
  name: string,
  entries: DiaryEntry[],
  now: Date = new Date(),
): Promise<MealSet> {
  const ts = nowIso(now);
  const set = { id: newId(), userId, name, lastUsedAt: ts, createdAt: ts, updatedAt: ts };
  await db.insert(mealSets).values(set);
  if (entries.length > 0) {
    await db.insert(mealSetItems).values(
      entries.map((e, position) => ({
        id: newId(),
        setId: set.id,
        position,
        foodRef: e.foodRef,
        name: e.name,
        grams: e.grams,
        kcal: e.kcal,
        protein: e.protein,
        fat: e.fat,
        carbs: e.carbs,
        fiber: e.fiber,
        sugar: e.sugar,
        salt: e.salt,
        method: e.method,
        createdAt: ts,
        updatedAt: ts,
      })),
    );
  }
  return { ...set, deletedAt: null };
}

/** The person's sets with their foods, the most recently used first. */
export async function listMealSets(db: Db, userId: string): Promise<MealSetWithItems[]> {
  const sets = await db
    .select()
    .from(mealSets)
    .where(and(eq(mealSets.userId, userId), isNull(mealSets.deletedAt)))
    .orderBy(desc(mealSets.lastUsedAt))
    .all();
  if (sets.length === 0) return [];
  const items = await db
    .select()
    .from(mealSetItems)
    .where(
      and(
        inArray(
          mealSetItems.setId,
          sets.map((s) => s.id),
        ),
        isNull(mealSetItems.deletedAt),
      ),
    )
    .orderBy(asc(mealSetItems.position))
    .all();
  return sets.map((set) => ({ set, items: items.filter((i) => i.setId === set.id) }));
}

/** A food of a set as edited: the same row, maybe with a new weight and numbers. */
export type EditedSetItem = Pick<
  MealSetItem,
  'id' | 'grams' | 'kcal' | 'protein' | 'fat' | 'carbs' | 'fiber' | 'sugar' | 'salt'
>;

/**
 * Saves an edited set: its name, and the foods left in it in the given order with their
 * numbers. Foods of the set missing from `items` are soft-deleted. Entries already added from
 * the set stay as they are.
 */
export async function updateMealSet(
  db: Db,
  id: string,
  name: string,
  items: EditedSetItem[],
  now: Date = new Date(),
): Promise<void> {
  const ts = nowIso(now);
  await db.update(mealSets).set({ name, updatedAt: ts }).where(eq(mealSets.id, id));
  const live = await db
    .select()
    .from(mealSetItems)
    .where(and(eq(mealSetItems.setId, id), isNull(mealSetItems.deletedAt)))
    .all();
  const kept = new Map(items.map((item, position) => [item.id, { item, position }]));
  for (const row of live) {
    const edit = kept.get(row.id);
    if (!edit) {
      await db
        .update(mealSetItems)
        .set({ deletedAt: ts, updatedAt: ts })
        .where(eq(mealSetItems.id, row.id));
      continue;
    }
    const { grams, kcal, protein, fat, carbs, fiber, sugar, salt } = edit.item;
    const changed =
      row.position !== edit.position ||
      row.grams !== grams ||
      row.kcal !== kcal ||
      row.protein !== protein ||
      row.fat !== fat ||
      row.carbs !== carbs ||
      row.fiber !== fiber ||
      row.sugar !== sugar ||
      row.salt !== salt;
    if (!changed) continue;
    await db
      .update(mealSetItems)
      .set({
        position: edit.position,
        grams,
        kcal,
        protein,
        fat,
        carbs,
        fiber,
        sugar,
        salt,
        updatedAt: ts,
      })
      .where(eq(mealSetItems.id, row.id));
  }
}

/** Soft-deletes a set with its foods. Entries already added from it stay in the diary. */
export async function deleteMealSet(db: Db, id: string, now: Date = new Date()): Promise<void> {
  const ts = nowIso(now);
  await db.update(mealSets).set({ deletedAt: ts, updatedAt: ts }).where(eq(mealSets.id, id));
  await db
    .update(mealSetItems)
    .set({ deletedAt: ts, updatedAt: ts })
    .where(and(eq(mealSetItems.setId, id), isNull(mealSetItems.deletedAt)));
}

/**
 * Adds a set's foods to a meal of a day as new entries with the saved numbers, a millisecond
 * apart from `eatenAt` so they keep the set's order. Returns the new entries.
 */
export async function addMealSetToDiary(
  db: Db,
  userId: string,
  setId: string,
  meal: Meal,
  localDate: LocalDate,
  eatenAt: string,
  now: Date = new Date(),
): Promise<DiaryEntry[]> {
  const items = await db
    .select()
    .from(mealSetItems)
    .where(and(eq(mealSetItems.setId, setId), isNull(mealSetItems.deletedAt)))
    .orderBy(asc(mealSetItems.position))
    .all();
  const ts = nowIso(now);
  const start = new Date(eatenAt).getTime();
  const rows: DiaryEntry[] = items.map((item, i) => ({
    id: newId(),
    userId,
    localDate,
    eatenAt: nowIso(new Date(start + i)),
    meal,
    foodRef: item.foodRef,
    name: item.name,
    grams: item.grams,
    kcal: item.kcal,
    protein: item.protein,
    fat: item.fat,
    carbs: item.carbs,
    fiber: item.fiber,
    sugar: item.sugar,
    salt: item.salt,
    method: item.method,
    createdAt: ts,
    updatedAt: ts,
    deletedAt: null,
  }));
  if (rows.length > 0) await db.insert(diaryEntries).values(rows);
  // Used sets move to the top of the list. Only the use time changes, not updatedAt, so a
  // backup from another phone with a renamed set still wins by its own edit time.
  await db.update(mealSets).set({ lastUsedAt: ts }).where(eq(mealSets.id, setId));
  return rows;
}
