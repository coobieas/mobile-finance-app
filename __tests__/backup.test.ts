/**
 * @jest-environment node
 */
import { diaryEntries, favorites, foods, weightLogs } from '@/db/schema';
import { BACKUP_FORMAT, backupFileName, parseBackup, type Backup } from '@/features/backup/model';
import { addActivity, listActivities } from '@/repositories/activity';
import { exportBackup, restoreBackup } from '@/repositories/backup';
import { addEntry, deleteEntry, listEntriesByDate, updateEntry } from '@/repositories/diary';
import { listFavoriteFoods, setFavorite } from '@/repositories/favorites';
import { listMealSets, saveMealSet } from '@/repositories/meal-sets';
import {
  isDayIncomplete,
  listIncompleteDays,
  setDayIncomplete,
} from '@/repositories/incomplete-days';
import { listMeasurements, setMeasurementsForDay } from '@/repositories/measurements';
import { getNote, setNote } from '@/repositories/notes';
import {
  endFast,
  getActiveFast,
  listFinishedFasts,
  setFastNotify,
  startFast,
} from '@/repositories/fasting';
import {
  createFood,
  getFood,
  listPortions,
  saveOffProduct,
  searchUserFoods,
  updateFood,
} from '@/repositories/foods';
import {
  getProfile,
  saveProfile,
  setActivityToTarget,
  setWaterGlass,
  type ProfileInput,
} from '@/repositories/profile';
import { getRecipe, saveRecipe } from '@/repositories/recipes';
import type { Db } from '@/repositories/types';
import { addWater, waterForDay } from '@/repositories/water';
import { listWeights, setWeightForDay } from '@/repositories/weight';
import type { OffProduct } from '@/services/off/parse';

import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));

const OLD_PHONE = 'user-old';
const NEW_PHONE = 'user-new';
const at = (minute: number) => new Date(Date.UTC(2026, 11, 3, 9, minute));
const per100 = { kcal100: 110, protein100: 4.2, fat100: 1.1, carbs100: 21.3 };
const kefir: OffProduct = {
  barcode: '4600000000017',
  name: 'Кефир',
  brand: 'Ферма',
  per100: { kcal100: 53, protein100: 3, fat100: 2.5, carbs100: 4 },
  isLiquid: true,
  incomplete: false,
  portions: [{ label: '1 стакан', grams: 200 }],
};
const profile = (userId: string, targetKcal: number): ProfileInput => ({
  userId,
  sex: 'female',
  birthDate: '1995-04-10',
  heightCm: 165,
  activityLevel: 'light',
  goal: 'lose',
  targetKcal,
  proteinG: 120,
  fatG: 50,
  carbsG: 170,
  macrosCustom: false,
});
const entry = (userId: string, name: string, foodRef: string | null = null) => ({
  userId,
  localDate: '2026-12-03',
  eatenAt: at(0).toISOString(),
  meal: 'breakfast' as const,
  foodRef,
  name,
  grams: 200,
  kcal: 220,
  protein: 8.4,
  fat: 2.2,
  carbs: 42.6,
  method: 'search' as const,
});

/** Export → file text → parse, as the app does between two phones. */
async function backupOf(db: Db, userId: string): Promise<Backup> {
  const parsed = parseBackup(JSON.stringify(await exportBackup(db, userId, at(30))));
  if (!parsed.ok) throw new Error(parsed.problem);
  return parsed.backup;
}

let oldPhone: Db;
let newPhone: Db;

beforeEach(async () => {
  oldPhone = await createTestDb();
  newPhone = await createTestDb();
});

describe('backup and restore', () => {
  it('moves everything to a new phone under its user id', async () => {
    await saveProfile(oldPhone, profile(OLD_PHONE, 1610), at(0));
    await setWeightForDay(oldPhone, OLD_PHONE, 64.5, '2026-12-03', at(0));
    const buckwheat = await createFood(
      oldPhone,
      OLD_PHONE,
      { ...per100, name: 'Гречка', brand: null },
      [{ label: '1 порция', grams: 180 }],
      at(1),
    );
    const milk = await saveOffProduct(oldPhone, OLD_PHONE, kefir, 'Продукт', at(2));
    const recipeId = await saveRecipe(oldPhone, OLD_PHONE, {
      name: 'Каша',
      items: [{ foodRef: `food:${buckwheat.id}`, grams: 100 }],
      per100,
      yieldGrams: null,
      servings: 2,
      portions: [],
    });
    const eaten = await addEntry(
      oldPhone,
      entry(OLD_PHONE, 'Гречка', `food:${buckwheat.id}`),
      at(3),
    );
    await saveMealSet(oldPhone, OLD_PHONE, 'Обычный завтрак', [eaten], at(3));
    await setFavorite(oldPhone, OLD_PHONE, `food:${milk.id}`, true, at(4));
    await addWater(oldPhone, OLD_PHONE, '2026-12-03', 250, at(5));
    await addWater(oldPhone, OLD_PHONE, '2026-12-03', 500, at(6));
    const run = { name: 'Бег', kcal: 320, minutes: 35 };
    await addActivity(oldPhone, OLD_PHONE, '2026-12-03', run, at(7));
    await setActivityToTarget(oldPhone, OLD_PHONE, true, at(8));
    const waist = { waistCm: 78.5, hipsCm: 97, chestCm: null };
    await setMeasurementsForDay(oldPhone, OLD_PHONE, '2026-12-03', waist, at(9));
    const done = await startFast(oldPhone, OLD_PHONE, at(0), 16, at(0));
    await endFast(oldPhone, done.id, at(10), at(10));
    const going = await startFast(oldPhone, OLD_PHONE, at(11), 18, at(11));
    await setFastNotify(oldPhone, going.id, true, at(12));
    await setNote(oldPhone, OLD_PHONE, '2026-12-03', 'День рождения', at(13));
    await setDayIncomplete(oldPhone, OLD_PHONE, '2026-12-03', true, at(14));

    const summary = restoreBackup(newPhone, NEW_PHONE, await backupOf(oldPhone, OLD_PHONE));

    expect(summary).toEqual({
      entries: 1,
      foods: 3,
      weights: 1,
      favorites: 1,
      water: 2,
      activity: 1,
      sets: 1,
      measurements: 1,
      fasts: 2,
      notes: 1,
      incompleteDays: 1,
      profile: true,
    });
    expect(await isDayIncomplete(newPhone, NEW_PHONE, '2026-12-03')).toBe(true);
    expect(await getNote(newPhone, NEW_PHONE, '2026-12-03')).toMatchObject({
      text: 'День рождения',
    });
    expect((await listFinishedFasts(newPhone, NEW_PHONE)).map((f) => f.targetHours)).toEqual([16]);
    // The reminder was set on the old phone; this one has none scheduled.
    expect(await getActiveFast(newPhone, NEW_PHONE)).toMatchObject({
      id: going.id,
      targetHours: 18,
      notify: false,
    });
    expect(await listMeasurements(newPhone, NEW_PHONE)).toEqual([
      expect.objectContaining({ localDate: '2026-12-03', ...waist }),
    ]);
    expect(
      (await listMealSets(newPhone, NEW_PHONE)).map(({ set, items }) => [
        set.name,
        items.map((i) => i.foodRef),
      ]),
    ).toEqual([['Обычный завтрак', [`food:${buckwheat.id}`]]]);
    expect(await waterForDay(newPhone, NEW_PHONE, '2026-12-03')).toBe(750);
    expect(await listActivities(newPhone, NEW_PHONE, '2026-12-03')).toEqual([
      expect.objectContaining({ ...run, userId: NEW_PHONE }),
    ]);
    expect(await getProfile(newPhone, NEW_PHONE)).toMatchObject({
      targetKcal: 1610,
      activityToTarget: true,
    });
    expect((await listWeights(newPhone, NEW_PHONE)).map((w) => w.weightKg)).toEqual([64.5]);
    expect(await listEntriesByDate(newPhone, NEW_PHONE, '2026-12-03')).toEqual([
      expect.objectContaining({ name: 'Гречка', foodRef: `food:${buckwheat.id}` }),
    ]);
    expect((await searchUserFoods(newPhone, NEW_PHONE, 'греч')).map((f) => f.name)).toEqual([
      'Гречка',
    ]);
    expect(await listPortions(newPhone, buckwheat.id)).toEqual([
      expect.objectContaining({ label: '1 порция', grams: 180 }),
    ]);
    const recipe = await getRecipe(newPhone, recipeId);
    expect(recipe?.ingredients.map((i) => i.food?.name)).toEqual(['Гречка']);
    expect((await listFavoriteFoods(newPhone, NEW_PHONE)).map((f) => f.name)).toEqual(['Кефир']);
    // Nothing is left under the old phone's user id.
    expect(await getProfile(newPhone, OLD_PHONE)).toBeNull();
  });

  it('keeps one set of measurements per day, the newer one', async () => {
    const day = '2026-12-03';
    await setMeasurementsForDay(
      newPhone,
      NEW_PHONE,
      day,
      { waistCm: 80, hipsCm: 99, chestCm: 95 },
      at(1),
    );
    await setMeasurementsForDay(
      oldPhone,
      OLD_PHONE,
      day,
      { waistCm: 79, hipsCm: null, chestCm: 94 },
      at(2),
    );
    await setMeasurementsForDay(
      oldPhone,
      OLD_PHONE,
      '2026-12-01',
      { waistCm: 81, hipsCm: null, chestCm: null },
      at(0),
    );

    const summary = restoreBackup(newPhone, NEW_PHONE, await backupOf(oldPhone, OLD_PHONE));
    expect(summary.measurements).toBe(2);
    expect(
      (await listMeasurements(newPhone, NEW_PHONE)).map((m) => [m.localDate, m.waistCm, m.hipsCm]),
    ).toEqual([
      [day, 79, null],
      ['2026-12-01', 81, null],
    ]);
  });

  it('keeps one note per day, the newer one', async () => {
    await setNote(newPhone, NEW_PHONE, '2026-12-03', 'С нового телефона', at(5));
    await setNote(oldPhone, OLD_PHONE, '2026-12-03', 'Со старого, раньше', at(1));
    await setNote(oldPhone, OLD_PHONE, '2026-12-02', 'Только на старом', at(1));

    const summary = restoreBackup(newPhone, NEW_PHONE, await backupOf(oldPhone, OLD_PHONE));
    expect(summary.notes).toBe(1);
    expect((await getNote(newPhone, NEW_PHONE, '2026-12-03'))?.text).toBe('С нового телефона');
    expect((await getNote(newPhone, NEW_PHONE, '2026-12-02'))?.text).toBe('Только на старом');
  });

  it('keeps one mark per day and carries a taken-off mark over', async () => {
    await setDayIncomplete(newPhone, NEW_PHONE, '2026-12-03', true, at(5));
    await setDayIncomplete(oldPhone, OLD_PHONE, '2026-12-03', true, at(1));
    await setDayIncomplete(oldPhone, OLD_PHONE, '2026-12-02', true, at(1));
    const backup = await backupOf(oldPhone, OLD_PHONE);

    expect(restoreBackup(newPhone, NEW_PHONE, backup).incompleteDays).toBe(1);
    expect(await listIncompleteDays(newPhone, NEW_PHONE, '2026-12-01', '2026-12-31')).toEqual([
      '2026-12-02',
      '2026-12-03',
    ]);

    // Taken off on the old phone later: the same row, newer, so the mark goes here too.
    await setDayIncomplete(oldPhone, OLD_PHONE, '2026-12-02', false, at(9));
    restoreBackup(newPhone, NEW_PHONE, await backupOf(oldPhone, OLD_PHONE));
    expect(await isDayIncomplete(newPhone, NEW_PHONE, '2026-12-02')).toBe(false);
    expect(await isDayIncomplete(newPhone, NEW_PHONE, '2026-12-03')).toBe(true);
  });

  it('leaves one fast going when both phones had one', async () => {
    const older = await startFast(newPhone, NEW_PHONE, at(0), 16, at(0));
    const newer = await startFast(oldPhone, OLD_PHONE, at(30), 18, at(30));

    restoreBackup(newPhone, NEW_PHONE, await backupOf(oldPhone, OLD_PHONE));
    expect(await getActiveFast(newPhone, NEW_PHONE)).toMatchObject({ id: newer.id });
    expect(await listFinishedFasts(newPhone, NEW_PHONE)).toEqual([
      expect.objectContaining({ id: older.id, endedAt: newer.startedAt }),
    ]);
  });

  it('changes nothing when the same backup is restored again', async () => {
    await saveProfile(oldPhone, profile(OLD_PHONE, 1610), at(0));
    await addEntry(oldPhone, entry(OLD_PHONE, 'Омлет'), at(1));
    const backup = await backupOf(oldPhone, OLD_PHONE);
    restoreBackup(newPhone, NEW_PHONE, backup);
    expect(restoreBackup(newPhone, NEW_PHONE, backup)).toEqual({
      entries: 0,
      foods: 0,
      weights: 0,
      favorites: 0,
      water: 0,
      activity: 0,
      sets: 0,
      measurements: 0,
      fasts: 0,
      notes: 0,
      incompleteDays: 0,
      profile: false,
    });
    expect(await newPhone.select().from(diaryEntries).all()).toHaveLength(1);
  });

  it('keeps the newer version of each row, deletions included', async () => {
    const kept = await addEntry(oldPhone, entry(OLD_PHONE, 'Омлет'), at(0));
    const removed = await addEntry(oldPhone, entry(OLD_PHONE, 'Печенье'), at(0));
    const edited = await addEntry(oldPhone, entry(OLD_PHONE, 'Суп'), at(0));
    restoreBackup(newPhone, NEW_PHONE, await backupOf(oldPhone, OLD_PHONE));

    // Later, on the old phone: the cookie is deleted. On the new one: the soup is edited.
    await deleteEntry(oldPhone, removed.id, at(5));
    await updateEntry(newPhone, edited.id, { kcal: 300 }, at(6));
    await updateEntry(oldPhone, edited.id, { kcal: 250 }, at(4));
    restoreBackup(newPhone, NEW_PHONE, await backupOf(oldPhone, OLD_PHONE));

    const rows = await listEntriesByDate(newPhone, NEW_PHONE, '2026-12-03');
    expect(rows.map((r) => r.name).sort()).toEqual(['Омлет', 'Суп']);
    expect(rows.find((r) => r.id === edited.id)?.kcal).toBe(300);
    expect(rows.find((r) => r.id === kept.id)).toBeTruthy();
  });

  it('does not duplicate an Open Food Facts product the new phone already has', async () => {
    const oldKefir = await saveOffProduct(oldPhone, OLD_PHONE, kefir, 'Продукт', at(0));
    await addEntry(oldPhone, entry(OLD_PHONE, 'Кефир', `food:${oldKefir.id}`), at(1));
    await setFavorite(oldPhone, OLD_PHONE, `food:${oldKefir.id}`, true, at(1));
    const newKefir = await saveOffProduct(newPhone, NEW_PHONE, kefir, 'Продукт', at(2));

    restoreBackup(newPhone, NEW_PHONE, await backupOf(oldPhone, OLD_PHONE));

    const live = await newPhone.select().from(foods).all();
    expect(live.map((f) => f.id)).toEqual([newKefir.id]);
    expect(await listPortions(newPhone, newKefir.id)).toHaveLength(1);
    const [restored] = await listEntriesByDate(newPhone, NEW_PHONE, '2026-12-03');
    expect(restored?.foodRef).toBe(`food:${newKefir.id}`);
    expect((await listFavoriteFoods(newPhone, NEW_PHONE)).map((f) => f.id)).toEqual([newKefir.id]);
  });

  it('keeps one weight per day and one profile, the newer one', async () => {
    await saveProfile(oldPhone, profile(OLD_PHONE, 1610), at(5));
    await setWeightForDay(oldPhone, OLD_PHONE, 64.5, '2026-12-03', at(5));
    await saveProfile(newPhone, profile(NEW_PHONE, 2000), at(1));
    await setWeightForDay(newPhone, NEW_PHONE, 66, '2026-12-03', at(1));

    const summary = restoreBackup(newPhone, NEW_PHONE, await backupOf(oldPhone, OLD_PHONE));

    expect(summary).toMatchObject({ weights: 1, profile: true });
    expect(await newPhone.select().from(weightLogs).all()).toEqual([
      expect.objectContaining({ weightKg: 64.5 }),
    ]);
    expect(await getProfile(newPhone, NEW_PHONE)).toMatchObject({ targetKcal: 1610 });

    // An older backup no longer overrides what the new phone has.
    await saveProfile(newPhone, profile(NEW_PHONE, 1800), at(9));
    restoreBackup(newPhone, NEW_PHONE, await backupOf(oldPhone, OLD_PHONE));
    expect(await getProfile(newPhone, NEW_PHONE)).toMatchObject({ targetKcal: 1800 });
  });

  it('takes a food edited later on the old phone, and keeps a later edit on the new one', async () => {
    const { id } = await createFood(
      oldPhone,
      OLD_PHONE,
      { name: 'Гречка', brand: null, ...per100 },
      [],
      at(0),
    );
    restoreBackup(newPhone, NEW_PHONE, await backupOf(oldPhone, OLD_PHONE));

    await updateFood(oldPhone, id, { name: 'Гречка варёная', brand: null, ...per100 }, [], at(5));
    expect(restoreBackup(newPhone, NEW_PHONE, await backupOf(oldPhone, OLD_PHONE)).foods).toBe(1);
    expect(await getFood(newPhone, id)).toMatchObject({
      name: 'Гречка варёная',
      userId: NEW_PHONE,
    });

    await updateFood(newPhone, id, { name: 'Гречка ядрица', brand: null, ...per100 }, [], at(9));
    expect(restoreBackup(newPhone, NEW_PHONE, await backupOf(oldPhone, OLD_PHONE)).foods).toBe(0);
    expect((await getFood(newPhone, id))?.name).toBe('Гречка ядрица');
  });

  it('keeps one favorite per food, with the newer of the two states', async () => {
    const { id } = await createFood(
      oldPhone,
      OLD_PHONE,
      { name: 'Гречка', brand: null, ...per100 },
      [],
      at(0),
    );
    restoreBackup(newPhone, NEW_PHONE, await backupOf(oldPhone, OLD_PHONE));
    // Both phones star the food on their own, so the two rows have different ids.
    await setFavorite(newPhone, NEW_PHONE, `food:${id}`, true, at(1));
    await setFavorite(oldPhone, OLD_PHONE, `food:${id}`, true, at(2));
    await setFavorite(oldPhone, OLD_PHONE, `food:${id}`, false, at(5));

    const summary = restoreBackup(newPhone, NEW_PHONE, await backupOf(oldPhone, OLD_PHONE));

    expect(summary.favorites).toBe(1);
    expect(await newPhone.select().from(favorites).all()).toHaveLength(1);
    expect(await listFavoriteFoods(newPhone, NEW_PHONE)).toEqual([]);
  });

  it('writes nothing when one row fails', async () => {
    await addEntry(oldPhone, entry(OLD_PHONE, 'Омлет'), at(0));
    await setWeightForDay(oldPhone, OLD_PHONE, 64.5, '2026-12-03', at(0));
    const backup = await backupOf(oldPhone, OLD_PHONE);
    // Weights are written after diary entries; this one breaks a NOT NULL column.
    const [weight] = backup.data.weightLogs;
    if (!weight) throw new Error('expected a weight');
    backup.data.weightLogs.push({ ...weight, id: 'broken', localDate: null } as never);
    expect(() => restoreBackup(newPhone, NEW_PHONE, backup)).toThrow();
    expect(await newPhone.select().from(diaryEntries).all()).toEqual([]);
    expect(await newPhone.select().from(weightLogs).all()).toEqual([]);
  });
});

describe('parseBackup', () => {
  const valid = () => ({
    app: 'calorie-diary',
    format: BACKUP_FORMAT,
    exportedAt: '2026-12-03T09:00:00.000Z',
    data: {
      diaryEntries: [
        {
          ...entry('u', 'Омлет'),
          id: 'e1',
          createdAt: '2026-12-03T09:00:00.000Z',
          updatedAt: '2026-12-03T09:00:00.000Z',
          deletedAt: null,
        },
      ],
    },
  });

  it('accepts a backup, drops unknown keys and fills missing tables', () => {
    const file = valid();
    (file.data.diaryEntries[0] as Record<string, unknown>).mood = 'happy';
    const parsed = parseBackup(JSON.stringify(file));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.backup.data.diaryEntries[0]).not.toHaveProperty('mood');
    expect(parsed.backup.data.foods).toEqual([]);
  });

  it('carries the water goal, and reads copies made before it existed', async () => {
    await saveProfile(oldPhone, { ...profile(OLD_PHONE, 1600), waterGoalMl: 1800 }, at(1));
    const file = await exportBackup(oldPhone, OLD_PHONE, at(30));
    restoreBackup(newPhone, NEW_PHONE, file);
    expect(await getProfile(newPhone, NEW_PHONE)).toMatchObject({ waterGoalMl: 1800 });

    const older = JSON.parse(JSON.stringify(file));
    delete older.data.profiles[0].waterGoalMl;
    const parsedOlder = parseBackup(JSON.stringify(older));
    expect(parsedOlder.ok && parsedOlder.backup.data.profiles[0]?.waterGoalMl).toBeNull();
  });

  it('carries the glass size, and gives copies made before it the ordinary glass', async () => {
    await saveProfile(oldPhone, profile(OLD_PHONE, 1600), at(1));
    await setWaterGlass(oldPhone, OLD_PHONE, 500, at(2));
    const file = await exportBackup(oldPhone, OLD_PHONE, at(30));
    restoreBackup(newPhone, NEW_PHONE, file);
    expect(await getProfile(newPhone, NEW_PHONE)).toMatchObject({ waterGlassMl: 500 });

    const older = JSON.parse(JSON.stringify(file));
    delete older.data.profiles[0].waterGlassMl;
    const parsedOlder = parseBackup(JSON.stringify(older));
    expect(parsedOlder.ok).toBe(true);
    if (!parsedOlder.ok) return;
    const fresh = await createTestDb();
    restoreBackup(fresh, NEW_PHONE, parsedOlder.backup);
    expect(await getProfile(fresh, NEW_PHONE)).toMatchObject({ waterGlassMl: 250 });
  });

  it('carries the target weight, and reads copies made before it existed', async () => {
    await saveProfile(oldPhone, { ...profile(OLD_PHONE, 1600), targetWeightKg: 58 }, at(1));
    const file = await exportBackup(oldPhone, OLD_PHONE, at(30));
    const parsed = parseBackup(JSON.stringify(file));
    expect(parsed.ok && parsed.backup.data.profiles[0]?.targetWeightKg).toBe(58);

    const older = JSON.parse(JSON.stringify(file));
    delete older.data.profiles[0].targetWeightKg;
    const parsedOlder = parseBackup(JSON.stringify(older));
    expect(parsedOlder.ok && parsedOlder.backup.data.profiles[0]?.targetWeightKg).toBeNull();
  });

  it('lets column defaults fill missing values', () => {
    const file = valid();
    const row = file.data.diaryEntries[0] as Record<string, unknown>;
    delete row.protein;
    const parsed = parseBackup(JSON.stringify(file));
    expect(parsed.ok && parsed.backup.data.diaryEntries[0]).not.toHaveProperty('protein');
  });

  it.each([
    ['not JSON', 'hello', 'not_backup'],
    ['another app', JSON.stringify({ app: 'other', format: 1, data: {} }), 'not_backup'],
    [
      'a newer app version',
      JSON.stringify({ ...valid(), format: BACKUP_FORMAT + 1 }),
      'newer_format',
    ],
    ['no format', JSON.stringify({ ...valid(), format: 'one' }), 'corrupt'],
    ['no data', JSON.stringify({ ...valid(), data: [] }), 'corrupt'],
    ['a table that is not a list', JSON.stringify({ ...valid(), data: { foods: {} } }), 'corrupt'],
  ])('rejects %s', (_name, text, problem) => {
    expect(parseBackup(text)).toEqual({ ok: false, problem });
  });

  it.each([
    ['a missing required value', { name: undefined }],
    ['a wrong type', { kcal: '220' }],
    ['a value outside the list', { meal: 'brunch' }],
    ['an empty id', { id: '' }],
  ])('rejects a row with %s', (_name, change) => {
    const file = valid();
    Object.assign(file.data.diaryEntries[0] as object, change);
    expect(parseBackup(JSON.stringify(file))).toEqual({ ok: false, problem: 'corrupt' });
  });

  it('names files by day', () => {
    expect(backupFileName('2026-12-03')).toBe('calorie-diary-2026-12-03.json');
  });
});
