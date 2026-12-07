/**
 * @jest-environment node
 */
import { addEntry, deleteEntry, listRecentEntries, type NewDiaryEntry } from '@/repositories/diary';
import {
  createFood,
  deleteFood,
  getFood,
  listPortions,
  saveOffProduct,
  searchUserFoods,
  updateFood,
} from '@/repositories/foods';
import type { Db } from '@/repositories/types';
import { likePatterns, normalizeSearch } from '@/lib/search';

import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));

const USER = 'user-1';
let db: Db;

beforeEach(async () => {
  db = await createTestDb();
});

const per100 = { kcal100: 110, protein100: 4.2, fat100: 1.1, carbs100: 21.3 };

describe('search helpers', () => {
  it('normalises case, ё and spaces', () => {
    expect(normalizeSearch('  Тёплый   ХЛЕБ ')).toBe('теплый хлеб');
  });

  it('escapes LIKE wildcards', () => {
    expect(likePatterns('50% _сок')).toEqual(['%50\\%%', '%\\_сок%']);
    expect(likePatterns('   ')).toEqual([]);
  });
});

describe('foods', () => {
  it('creates a food with portions and finds it case-insensitively in Cyrillic', async () => {
    const food = await createFood(db, USER, { name: 'Гречка', brand: 'Мистраль', ...per100 }, [
      { label: '1 порция', grams: 150 },
      { label: '1 ст. л.', grams: 20 },
    ]);
    expect(await getFood(db, food.id)).toMatchObject({ name: 'Гречка', source: 'user' });
    expect((await listPortions(db, food.id)).map((p) => p.label)).toEqual(['1 ст. л.', '1 порция']);

    for (const q of ['гречка', 'ГРЕЧ', 'мистраль греч', '']) {
      expect((await searchUserFoods(db, USER, q)).map((f) => f.id)).toEqual([food.id]);
    }
    expect(await searchUserFoods(db, USER, 'рис')).toEqual([]);
    expect(await searchUserFoods(db, 'someone-else', 'гречка')).toEqual([]);
  });

  it('lists names that start with the query first, then names with a word that does', async () => {
    const at = (day: number) => new Date(Date.UTC(2026, 11, day));
    // Created oldest first, so the latest edited would otherwise come first.
    await createFood(db, USER, { name: 'Молоко 2,5%', brand: null, ...per100 }, [], at(1));
    await createFood(db, USER, { name: 'Шоколад молочный', brand: null, ...per100 }, [], at(2));
    await createFood(
      db,
      USER,
      { name: 'Кисломолочный продукт', brand: null, ...per100 },
      [],
      at(3),
    );
    await createFood(db, USER, { name: 'Коктейль молочный', brand: null, ...per100 }, [], at(4));
    await createFood(db, USER, { name: 'Творог', brand: 'Молочная речка', ...per100 }, [], at(5));

    expect((await searchUserFoods(db, USER, 'мол')).map((f) => f.name)).toEqual([
      'Молоко 2,5%',
      'Творог',
      'Коктейль молочный',
      'Шоколад молочный',
      'Кисломолочный продукт',
    ]);
    // Every word must match; the first one decides the order.
    expect((await searchUserFoods(db, USER, 'молочный шок')).map((f) => f.name)).toEqual([
      'Шоколад молочный',
    ]);
  });

  it('finds ё and е interchangeably and treats % literally', async () => {
    await createFood(db, USER, { name: 'Мёд', brand: null, ...per100 });
    await createFood(db, USER, { name: 'Сок 100%', brand: null, ...per100 });
    expect((await searchUserFoods(db, USER, 'мед')).map((f) => f.name)).toEqual(['Мёд']);
    expect((await searchUserFoods(db, USER, '100%')).map((f) => f.name)).toEqual(['Сок 100%']);
    expect(await searchUserFoods(db, USER, '%')).toHaveLength(1);
  });

  it('updates fields and replaces portions', async () => {
    const food = await createFood(db, USER, { name: 'Каша', brand: null, ...per100 }, [
      { label: 'Тарелка', grams: 250 },
    ]);
    await updateFood(db, food.id, { name: 'Овсянка', brand: null, ...per100, kcal100: 88 }, [
      { label: 'Миска', grams: 300 },
    ]);
    expect(await getFood(db, food.id)).toMatchObject({ name: 'Овсянка', kcal100: 88 });
    expect((await listPortions(db, food.id)).map((p) => p.label)).toEqual(['Миска']);
    expect(await searchUserFoods(db, USER, 'каша')).toEqual([]);
    expect(await searchUserFoods(db, USER, 'овсян')).toHaveLength(1);
  });

  it('soft-deletes a food', async () => {
    const food = await createFood(db, USER, { name: 'Сыр', brand: null, ...per100 });
    await deleteFood(db, food.id);
    expect(await getFood(db, food.id)).toBeNull();
    expect(await searchUserFoods(db, USER, '')).toEqual([]);
  });
});

describe('listRecentEntries', () => {
  const base: NewDiaryEntry = {
    userId: USER,
    localDate: '2026-12-01',
    eatenAt: '2026-12-01T08:00:00.000Z',
    meal: 'breakfast',
    foodRef: null,
    name: 'Омлет',
    grams: 150,
    kcal: 230,
    protein: 15,
    fat: 17,
    carbs: 2,
    method: 'manual',
  };

  it('returns one row per food or name, newest first, without quick calories', async () => {
    const food = await createFood(db, USER, { name: 'Гречка', brand: null, ...per100 });
    await addEntry(db, { ...base, eatenAt: '2026-12-01T08:00:00.000Z', grams: 150 });
    await addEntry(db, { ...base, eatenAt: '2026-12-02T08:00:00.000Z', grams: 200 });
    await addEntry(db, {
      ...base,
      name: 'Гречка',
      foodRef: `food:${food.id}`,
      method: 'search',
      eatenAt: '2026-12-02T13:00:00.000Z',
    });
    await addEntry(db, {
      ...base,
      name: 'Быстрые калории',
      method: 'quick',
      eatenAt: '2026-12-03T08:00:00.000Z',
    });

    const recent = await listRecentEntries(db, USER);
    expect(recent.map((r) => [r.entry.name, r.foodId])).toEqual([
      ['Гречка', food.id],
      ['Омлет', null],
    ]);
    expect(recent[1].entry.grams).toBe(200);
  });

  it('filters by name and forgets deleted foods and entries', async () => {
    const food = await createFood(db, USER, { name: 'Творог', brand: null, ...per100 });
    await addEntry(db, { ...base, name: 'Творог', foodRef: `food:${food.id}`, method: 'search' });
    const gone = await addEntry(db, {
      ...base,
      name: 'Ёжики',
      eatenAt: '2026-12-01T09:00:00.000Z',
    });

    expect((await listRecentEntries(db, USER, 'ТВОР')).map((r) => r.entry.name)).toEqual([
      'Творог',
    ]);
    expect((await listRecentEntries(db, USER, 'ежик')).map((r) => r.entry.name)).toEqual(['Ёжики']);

    await deleteFood(db, food.id);
    await deleteEntry(db, gone.id);
    expect((await listRecentEntries(db, USER)).map((r) => [r.entry.name, r.foodId])).toEqual([
      ['Творог', null],
    ]);
  });
});

describe('saveOffProduct', () => {
  const product = {
    barcode: '3017624010701',
    name: 'Nutella',
    brand: 'Ferrero',
    per100: { kcal100: 539, protein100: 6.3, fat100: 30.9, carbs100: 57.5 },
    isLiquid: false,
    incomplete: false,
    portions: [{ label: '15 g', grams: 15 }],
  };

  it('caches a product once and refreshes it on the next download', async () => {
    const first = await saveOffProduct(db, USER, product, 'Товар');
    expect(first).toMatchObject({ source: 'off', barcode: '3017624010701', kcal100: 539 });
    expect((await listPortions(db, first.id)).map((p) => p.grams)).toEqual([15]);

    const again = await saveOffProduct(
      db,
      USER,
      { ...product, per100: { ...product.per100, kcal100: 540 } },
      'Товар',
    );
    expect(again.id).toBe(first.id);
    expect(again.kcal100).toBe(540);
    expect((await searchUserFoods(db, USER, 'nutella ferrero')).map((f) => f.id)).toEqual([
      first.id,
    ]);
  });

  it('never overwrites a product the person edited', async () => {
    const cached = await saveOffProduct(db, USER, product, 'Товар');
    await updateFood(
      db,
      cached.id,
      { name: 'Нутелла', brand: 'Ferrero', ...product.per100, kcal100: 530 },
      [],
    );
    const again = await saveOffProduct(db, USER, product, 'Товар');
    expect(again).toMatchObject({ id: cached.id, source: 'user', name: 'Нутелла', kcal100: 530 });
  });

  it('keeps one copy when the same product is saved twice at once', async () => {
    const [a, b] = await Promise.all([
      saveOffProduct(db, USER, product, 'Товар'),
      saveOffProduct(db, USER, product, 'Товар'),
    ]);
    expect(b.id).toBe(a.id);
    expect(await searchUserFoods(db, USER, 'nutella')).toHaveLength(1);
  });

  it('uses the fallback name when the product has none', async () => {
    const saved = await saveOffProduct(db, USER, { ...product, name: null }, 'Товар 3017624010701');
    expect(saved.name).toBe('Товар 3017624010701');
  });
});
