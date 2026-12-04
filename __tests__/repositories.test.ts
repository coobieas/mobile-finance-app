/**
 * @jest-environment node
 */
import {
  addEntry,
  copyEntries,
  deleteEntry,
  getEntry,
  listEntriesByDate,
  updateEntry,
} from '@/repositories/diary';
import { getOrCreateLocalUserId } from '@/repositories/meta';
import { getProfile, saveProfile, type ProfileInput } from '@/repositories/profile';
import type { Db } from '@/repositories/types';
import {
  addWeight,
  deleteWeight,
  firstWeight,
  latestWeight,
  listWeights,
  setWeightForDay,
} from '@/repositories/weight';

import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));

let db: Db;

beforeEach(async () => {
  db = await createTestDb();
});

describe('meta', () => {
  it('creates the local user id once and then reuses it', async () => {
    const first = await getOrCreateLocalUserId(db, () => 'user-1');
    const second = await getOrCreateLocalUserId(db, () => 'user-2');
    expect(first).toBe('user-1');
    expect(second).toBe('user-1');
  });
});

describe('profile', () => {
  const input: ProfileInput = {
    userId: 'u1',
    sex: 'female',
    birthDate: '1995-04-10',
    heightCm: 165,
    activityLevel: 'light',
    goal: 'lose',
    targetKcal: 1610,
    proteinG: 120,
    fatG: 50,
    carbsG: 170,
    macrosCustom: false,
  };

  it('returns null before onboarding', async () => {
    expect(await getProfile(db, 'u1')).toBeNull();
  });

  it('creates and then updates the same row', async () => {
    const created = await saveProfile(db, input, new Date('2026-12-03T10:00:00Z'));
    const updated = await saveProfile(
      db,
      { ...input, goal: 'maintain', targetKcal: 1950 },
      new Date('2026-12-04T10:00:00Z'),
    );
    expect(updated.id).toBe(created.id);
    expect(updated.goal).toBe('maintain');
    expect(updated.createdAt).toBe('2026-12-03T10:00:00.000Z');
    expect(updated.updatedAt).toBe('2026-12-04T10:00:00.000Z');
  });
});

describe('weight', () => {
  it('returns the latest weight by day', async () => {
    await addWeight(db, 'u1', 80, '2026-12-01');
    await addWeight(db, 'u1', 79.4, '2026-12-03');
    await addWeight(db, 'u1', 79.8, '2026-12-02');
    await addWeight(db, 'u2', 60, '2026-12-05');
    expect((await latestWeight(db, 'u1'))?.weightKg).toBe(79.4);
  });

  it('returns the first weight by day, skipping deleted ones', async () => {
    expect(await firstWeight(db, 'u1')).toBeNull();
    const gone = await addWeight(db, 'u1', 82, '2026-11-20');
    await addWeight(db, 'u1', 79.4, '2026-12-03');
    await addWeight(db, 'u1', 80, '2026-12-01');
    await addWeight(db, 'u2', 90, '2026-11-01');
    await deleteWeight(db, gone.id);
    expect((await firstWeight(db, 'u1'))?.weightKg).toBe(80);
  });
});

describe('diary', () => {
  const base = {
    userId: 'u1',
    meal: 'lunch' as const,
    foodRef: null,
    grams: 250,
    protein: 10,
    fat: 3,
    carbs: 50,
    method: 'manual' as const,
  };

  it('lists entries for one local day in time order, without deleted ones', async () => {
    const a = await addEntry(db, {
      ...base,
      name: 'Гречка',
      kcal: 275,
      localDate: '2026-12-03',
      eatenAt: '2026-12-03T11:00:00.000Z',
    });
    await addEntry(db, {
      ...base,
      name: 'Суп',
      kcal: 180,
      localDate: '2026-12-03',
      eatenAt: '2026-12-03T10:00:00.000Z',
    });
    await addEntry(db, {
      ...base,
      name: 'Вчера',
      kcal: 500,
      localDate: '2026-12-02',
      eatenAt: '2026-12-02T18:00:00.000Z',
    });
    await addEntry(db, {
      ...base,
      userId: 'u2',
      name: 'Чужое',
      kcal: 100,
      localDate: '2026-12-03',
      eatenAt: '2026-12-03T09:00:00.000Z',
    });

    expect((await listEntriesByDate(db, 'u1', '2026-12-03')).map((e) => e.name)).toEqual([
      'Суп',
      'Гречка',
    ]);

    await deleteEntry(db, a.id);
    expect((await listEntriesByDate(db, 'u1', '2026-12-03')).map((e) => e.name)).toEqual(['Суп']);
    expect(await getEntry(db, a.id)).toBeNull();
  });

  it('updates an entry and bumps updated_at', async () => {
    const e = await addEntry(
      db,
      {
        ...base,
        name: 'Каша',
        kcal: 200,
        localDate: '2026-12-03',
        eatenAt: '2026-12-03T07:00:00.000Z',
      },
      new Date('2026-12-03T07:00:00Z'),
    );
    await updateEntry(db, e.id, { kcal: 230, grams: 280 }, new Date('2026-12-03T08:00:00Z'));
    const saved = await getEntry(db, e.id);
    expect(saved).toMatchObject({ kcal: 230, grams: 280, updatedAt: '2026-12-03T08:00:00.000Z' });
  });
});

describe('weight log', () => {
  it('keeps one weighing per day and lists newest first', async () => {
    await setWeightForDay(db, 'u', 80, '2026-12-01');
    await setWeightForDay(db, 'u', 79.5, '2026-12-02');
    await setWeightForDay(db, 'u', 79.2, '2026-12-02');
    expect((await listWeights(db, 'u')).map((w) => [w.localDate, w.weightKg])).toEqual([
      ['2026-12-02', 79.2],
      ['2026-12-01', 80],
    ]);
  });

  it('deletes a weighing softly', async () => {
    const w = await setWeightForDay(db, 'u', 80, '2026-12-01');
    await deleteWeight(db, w.id);
    expect(await listWeights(db, 'u')).toEqual([]);
    expect(await latestWeight(db, 'u')).toBeNull();
  });
});

describe('copyEntries', () => {
  it('copies entries to another day, keeping time of day and order', async () => {
    const base = {
      userId: 'u',
      localDate: '2026-12-02',
      meal: 'breakfast' as const,
      foodRef: null,
      grams: 100,
      protein: 1,
      fat: 1,
      carbs: 1,
      method: 'manual' as const,
    };
    const coffee = await addEntry(db, {
      ...base,
      name: 'Кофе',
      kcal: 40,
      eatenAt: new Date(2026, 11, 2, 8, 30).toISOString(),
    });
    const oats = await addEntry(db, {
      ...base,
      name: 'Овсянка',
      kcal: 300,
      eatenAt: new Date(2026, 11, 2, 8, 0).toISOString(),
    });

    await copyEntries(db, [coffee, oats], '2026-12-03');
    const copied = await listEntriesByDate(db, 'u', '2026-12-03');
    expect(copied.map((e) => [e.name, e.eatenAt])).toEqual([
      ['Овсянка', new Date(2026, 11, 3, 8, 0).toISOString()],
      ['Кофе', new Date(2026, 11, 3, 8, 30).toISOString()],
    ]);
    expect(copied.every((e) => e.id !== coffee.id && e.id !== oats.id)).toBe(true);

    await copyEntries(db, [oats], '2026-12-04', 'snack');
    expect((await listEntriesByDate(db, 'u', '2026-12-04'))[0]).toMatchObject({
      meal: 'snack',
      kcal: 300,
    });
    expect(await listEntriesByDate(db, 'u', '2026-12-02')).toHaveLength(2);
  });
});
