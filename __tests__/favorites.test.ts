/**
 * @jest-environment node
 */
import { favorites } from '@/db/schema';
import {
  isFavorite,
  listFavoriteFoods,
  setFavorite,
  touchFavorite,
} from '@/repositories/favorites';
import { createFood, deleteFood } from '@/repositories/foods';
import type { Db } from '@/repositories/types';

import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));

const USER = 'user-1';
const per100 = { kcal100: 110, protein100: 4.2, fat100: 1.1, carbs100: 21.3 };
const at = (minute: number) => new Date(Date.UTC(2026, 11, 3, 9, minute));
let db: Db;

beforeEach(async () => {
  db = await createTestDb();
});

const food = (name: string) => createFood(db, USER, { ...per100, name, brand: null });

describe('favorites', () => {
  it('stars and unstars a food with a single row', async () => {
    const f = await food('Гречка');
    const ref = `food:${f.id}` as const;
    expect(await isFavorite(db, USER, ref)).toBe(false);

    await setFavorite(db, USER, ref, true, at(0));
    expect(await isFavorite(db, USER, ref)).toBe(true);
    await setFavorite(db, USER, ref, false, at(1));
    expect(await isFavorite(db, USER, ref)).toBe(false);
    await setFavorite(db, USER, ref, true, at(2));
    await setFavorite(db, USER, ref, true, at(3)); // already starred: nothing changes

    const rows = await db.select().from(favorites).all();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ deletedAt: null, lastUsedAt: at(2).toISOString() });
    expect(await isFavorite(db, 'someone-else', ref)).toBe(false);
  });

  it('lists starred foods, the most recently eaten first', async () => {
    const buckwheat = await food('Гречка');
    const kefir = await food('Кефир');
    const rice = await food('Рис');
    await setFavorite(db, USER, `food:${buckwheat.id}`, true, at(0));
    await setFavorite(db, USER, `food:${kefir.id}`, true, at(1));
    await setFavorite(db, USER, `food:${rice.id}`, true, at(2));
    expect((await listFavoriteFoods(db, USER)).map((f) => f.name)).toEqual([
      'Рис',
      'Кефир',
      'Гречка',
    ]);

    await touchFavorite(db, USER, `food:${buckwheat.id}`, at(5));
    await touchFavorite(db, USER, 'food:not-starred', at(6)); // ignored
    await setFavorite(db, USER, `food:${kefir.id}`, false, at(7));
    await deleteFood(db, rice.id);
    expect((await listFavoriteFoods(db, USER)).map((f) => f.name)).toEqual(['Гречка']);

    const [row] = await db.select().from(favorites).all();
    expect(row).toMatchObject({ useCount: 1 });
  });

  it('does not count uses of a food that was unstarred', async () => {
    const f = await food('Гречка');
    await setFavorite(db, USER, `food:${f.id}`, true, at(0));
    await setFavorite(db, USER, `food:${f.id}`, false, at(1));
    await touchFavorite(db, USER, `food:${f.id}`, at(2));
    const [row] = await db.select().from(favorites).all();
    expect(row).toMatchObject({ useCount: 0, lastUsedAt: at(0).toISOString() });
  });
});
