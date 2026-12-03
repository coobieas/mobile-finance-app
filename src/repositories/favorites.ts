import { and, desc, eq, inArray, isNull } from 'drizzle-orm';

import { favorites, foods, type Food } from '@/db/schema';
import { parseFoodRef, type FoodRef } from '@/lib/food-ref';
import { newId, nowIso } from '@/lib/id';

import type { Db } from './types';

function findRow(db: Db, userId: string, ref: string) {
  return db
    .select()
    .from(favorites)
    .where(and(eq(favorites.userId, userId), eq(favorites.foodRef, ref)))
    .get();
}

export async function isFavorite(db: Db, userId: string, ref: string): Promise<boolean> {
  const row = await findRow(db, userId, ref);
  return !!row && row.deletedAt == null;
}

/**
 * Stars or unstars a food. There is one row per user and food: unstarring soft-deletes it and
 * starring again brings the same row back, so a later sync sees one record.
 */
export async function setFavorite(
  db: Db,
  userId: string,
  ref: FoodRef,
  on: boolean,
  now: Date = new Date(),
): Promise<void> {
  const ts = nowIso(now);
  const row = await findRow(db, userId, ref);
  if (row) {
    if ((row.deletedAt == null) === on) return;
    await db
      .update(favorites)
      .set(
        on ? { deletedAt: null, updatedAt: ts, lastUsedAt: ts } : { deletedAt: ts, updatedAt: ts },
      )
      .where(eq(favorites.id, row.id));
  } else if (on) {
    await db.insert(favorites).values({
      id: newId(),
      userId,
      foodRef: ref,
      useCount: 0,
      lastUsedAt: ts,
      createdAt: ts,
      updatedAt: ts,
    });
  }
}

/** Counts a use of a starred food, so the most recently eaten favorites come first. */
export async function touchFavorite(
  db: Db,
  userId: string,
  ref: string,
  now: Date = new Date(),
): Promise<void> {
  const row = await findRow(db, userId, ref);
  if (!row || row.deletedAt != null) return;
  const ts = nowIso(now);
  await db
    .update(favorites)
    .set({ useCount: row.useCount + 1, lastUsedAt: ts, updatedAt: ts })
    .where(eq(favorites.id, row.id));
}

/** Starred foods that still exist, the most recently eaten or starred first. */
export async function listFavoriteFoods(db: Db, userId: string, limit = 30): Promise<Food[]> {
  const rows = await db
    .select()
    .from(favorites)
    .where(and(eq(favorites.userId, userId), isNull(favorites.deletedAt)))
    .orderBy(desc(favorites.lastUsedAt))
    .all();
  // Only foods of the user's own table for now; the built-in base joins in when it arrives.
  const ids = rows.flatMap((r) => {
    const parsed = parseFoodRef(r.foodRef);
    return parsed?.kind === 'food' ? [parsed.id] : [];
  });
  if (ids.length === 0) return [];
  const found = await db
    .select()
    .from(foods)
    .where(and(inArray(foods.id, ids), isNull(foods.deletedAt)))
    .all();
  const byId = new Map(found.map((f) => [f.id, f]));
  return ids.flatMap((id) => byId.get(id) ?? []).slice(0, limit);
}
