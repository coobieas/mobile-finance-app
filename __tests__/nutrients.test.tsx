import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';

import EditEntryScreen from '@/app/entry/[id]';
import NewEntryScreen from '@/app/entry/new';
import AddFoodScreen from '@/app/food/add';
import FoodEditScreen from '@/app/food/edit';
import DiaryScreen from '@/app/index';
import { foods } from '@/db/schema';
import { computeRecipe, forGrams, per100Of, sumExtras, type Per100 } from '@/domain/nutrition';
import { parseBackup } from '@/features/backup/model';
import { emptyEntryDraft, validateEntry } from '@/features/entry/model';
import { emptyFoodDraft, validateFood } from '@/features/food/model';
import { toLocalDate } from '@/lib/local-date';
import { exportBackup, restoreBackup } from '@/repositories/backup';
import {
  addEntry,
  copyEntries,
  getEntry,
  listEntriesByDate,
  type NewDiaryEntry,
} from '@/repositories/diary';
import { createFood, getFood, saveOffProduct, updateFood } from '@/repositories/foods';
import { addMealSetToDiary, listMealSets, saveMealSet } from '@/repositories/meal-sets';
import { saveProfile } from '@/repositories/profile';
import { refreshRecipesUsing, saveRecipe } from '@/repositories/recipes';
import type { Db } from '@/repositories/types';
import { parseOffProduct } from '@/services/off/parse';

import { renderWithApp, TEST_USER } from '../test-utils/render';
import { resetRouterMock } from '../test-utils/router-mock';
import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));
jest.mock('expo-router', () => require('../test-utils/router-mock').routerMock());

const params = useLocalSearchParams as jest.Mock;
const oats = {
  name: 'Овсяные хлопья',
  brand: null,
  kcal100: 366,
  protein100: 11.9,
  fat100: 7.2,
  carbs100: 59.5,
  fiber100: 10.1,
  sugar100: 1.1,
  salt100: 0.02,
};
const entry = (patch: Partial<NewDiaryEntry> = {}): NewDiaryEntry => ({
  userId: TEST_USER,
  localDate: '2026-12-01',
  eatenAt: '2026-12-01T08:00:00.000Z',
  meal: 'breakfast',
  foodRef: null,
  name: 'Каша',
  grams: 200,
  kcal: 180,
  protein: 6,
  fat: 3,
  carbs: 32,
  method: 'manual',
  ...patch,
});
let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  jest.clearAllMocks();
  resetRouterMock();
});

describe('nutrition with fiber, sugars and salt', () => {
  it('scales the known extras to a portion and leaves unknown ones out', () => {
    expect(forGrams(oats, 40)).toEqual({
      kcal: 146,
      protein: 4.8,
      fat: 2.9,
      carbs: 23.8,
      fiber: 4,
      sugar: 0.4,
      salt: 0.01,
    });
    const noSalt: Per100 = { ...oats, salt100: null };
    expect(forGrams(noSalt, 100)).not.toHaveProperty('salt');
  });

  it('sums the day and says where the sums are incomplete', () => {
    expect(sumExtras([{ fiber: 4, salt: 0.5 }, { fiber: 2.25, salt: null }, {}])).toEqual({
      fiber: { value: 6.3, partial: true },
      sugar: { value: null, partial: false },
      salt: { value: 0.5, partial: true },
    });
    expect(
      sumExtras([
        { sugar: 5, salt: 0.333 },
        { sugar: 0, salt: 1 },
      ]).salt,
    ).toEqual({
      value: 1.33,
      partial: false,
    });
  });

  it('knows an extra of a dish only when every ingredient has it', () => {
    const milk: Per100 = {
      kcal100: 52,
      protein100: 2.9,
      fat100: 2.5,
      carbs100: 4.7,
      sugar100: 4.7,
      salt100: 0.1,
    };
    const totals = computeRecipe(
      [
        { per100: oats, grams: 50 },
        { per100: milk, grams: 200 },
      ],
      250,
    )!;
    expect(totals.per100).toMatchObject({ sugar100: 4, salt100: 0.08 });
    expect(totals.per100).not.toHaveProperty('fiber100'); // milk has no fiber on its label
    expect(totals.total).toMatchObject({ sugar: 10, salt: 0.21 });
    expect(per100Of(totals.per100)).toMatchObject({ fiber100: null, sugar100: 4 });
  });
});

describe('Open Food Facts extras', () => {
  const base = { code: '4600000000008', product_name: 'Хлопья' };

  it('reads fiber, sugars and salt from the v3.5+ structure, converting milligrams', () => {
    const { product } = parseOffProduct({
      ...base,
      nutrition: {
        aggregated_set: {
          per: '100g',
          nutrients: {
            'energy-kcal': { value: 366, unit: 'kcal' },
            proteins: { value: 11.9, unit: 'g' },
            fat: { value: 7.2, unit: 'g' },
            carbohydrates: { value: 59.5, unit: 'g' },
            fiber: { value: 10.1, unit: 'g' },
            sugars: { value: 1100, unit: 'mg' },
            salt: { value: 0.02, unit: 'g' },
          },
        },
      },
    });
    expect(product?.per100).toEqual({
      kcal100: 366,
      protein100: 11.9,
      fat100: 7.2,
      carbs100: 59.5,
      fiber100: 10.1,
      sugar100: 1.1,
      salt100: 0.02,
    });
  });

  it('reads the older _100g keys and counts salt from sodium when only sodium is given', () => {
    const { product } = parseOffProduct({
      ...base,
      nutriments: {
        'energy-kcal_100g': 250,
        proteins_100g: 8,
        fat_100g: 3,
        carbohydrates_100g: 45,
        fiber_100g: 6,
        sodium_100g: 0.4,
      },
    });
    expect(product?.per100).toMatchObject({ fiber100: 6, salt100: 1 });
    expect(product?.per100).not.toHaveProperty('sugar100');
  });

  it('scales per-serving values and drops an impossible extra but keeps the product', () => {
    const { product } = parseOffProduct({
      ...base,
      serving_quantity: 30,
      nutrition: {
        aggregated_set: {
          per: 'serving',
          nutrients: {
            'energy-kcal': { value: 120, unit: 'kcal' },
            fiber: { value: 3, unit: 'g' },
            sugars: { value: 45, unit: 'g' }, // 150 g per 100 g: a typo
          },
        },
      },
    });
    expect(product?.per100).toMatchObject({ kcal100: 400, fiber100: 10 });
    expect(product?.per100).not.toHaveProperty('sugar100');
  });
});

describe('forms', () => {
  it('saves optional extras of a food and rejects impossible ones', () => {
    const draft = { ...emptyFoodDraft('Хлопья'), kcal: '366', fiber: '10,1', salt: '0,02' };
    expect(validateFood(draft).value?.food).toMatchObject({
      fiber100: 10.1,
      sugar100: null,
      salt100: 0.02,
    });
    expect(validateFood({ ...draft, sugar: '120' }).errors).toEqual({
      sugar: 'extra_out_of_range',
    });
  });

  it('scales typed per-100 g extras to the portion of a manual entry', () => {
    const draft = {
      ...emptyEntryDraft('breakfast'),
      basis: 'per100' as const,
      name: 'Мюсли',
      grams: '50',
      kcal: '400',
      fiber: '8',
      salt: '0,5',
    };
    expect(validateEntry(draft, '').values).toMatchObject({
      kcal: 200,
      fiber: 4,
      sugar: null,
      salt: 0.25,
    });
    // Quick calories have no product, so typed extras are ignored.
    expect(validateEntry({ ...draft, quick: true }, 'Быстрые').values).toMatchObject({
      fiber: null,
      salt: null,
    });
  });
});

describe('storage', () => {
  it('keeps the extras of foods, clears removed ones and stores those of OFF products', async () => {
    const food = await createFood(db, TEST_USER, oats);
    expect(await getFood(db, food.id)).toMatchObject({ fiber100: 10.1, salt100: 0.02 });
    await updateFood(db, food.id, { ...oats, salt100: null }, []);
    expect(await getFood(db, food.id)).toMatchObject({ fiber100: 10.1, salt100: null });

    const off = await saveOffProduct(
      db,
      TEST_USER,
      {
        barcode: '4600000000008',
        name: 'Хлопья',
        brand: null,
        per100: { kcal100: 366, protein100: 12, fat100: 7, carbs100: 60, fiber100: 10 },
        isLiquid: false,
        incomplete: false,
        portions: [],
      },
      'Продукт',
    );
    expect(off).toMatchObject({ fiber100: 10, sugar100: null });
  });

  it('recounts a recipe when an ingredient gets its extras', async () => {
    const water = await createFood(db, TEST_USER, {
      name: 'Вода',
      brand: null,
      kcal100: 0,
      protein100: 0,
      fat100: 0,
      carbs100: 0,
    });
    const flakes = await createFood(db, TEST_USER, oats);
    const items = [
      { per100: per100Of(oats), grams: 50 },
      { per100: per100Of(water), grams: 150 },
    ];
    const id = await saveRecipe(db, TEST_USER, {
      name: 'Каша на воде',
      items: [
        { foodRef: `food:${flakes.id}`, grams: 50 },
        { foodRef: `food:${water.id}`, grams: 150 },
      ],
      per100: computeRecipe(items)!.per100,
      yieldGrams: null,
      servings: null,
      portions: [],
    });
    expect(await getFood(db, id)).toMatchObject({ fiber100: null, salt100: null });

    await updateFood(db, water.id, { ...water, fiber100: 0, sugar100: 0, salt100: 0 }, []);
    expect(await refreshRecipesUsing(db, water.id)).toEqual([id]);
    expect(await getFood(db, id)).toMatchObject({ fiber100: 2.5, sugar100: 0.3, salt100: 0.01 });
  });

  it('carries the extras into meal sets, copies and backups', async () => {
    const logged = await addEntry(db, entry({ fiber: 4, sugar: null, salt: 0.35 }));
    const plain = await addEntry(db, entry({ name: 'Чай' }));
    expect(plain).toMatchObject({ fiber: null, sugar: null, salt: null });

    const [copy] = await copyEntries(db, [logged], '2026-12-02');
    expect(copy).toMatchObject({ fiber: 4, salt: 0.35 });

    await saveMealSet(db, TEST_USER, 'Завтрак', [logged]);
    const [{ set }] = await listMealSets(db, TEST_USER);
    const [fromSet] = await addMealSetToDiary(
      db,
      TEST_USER,
      set.id,
      'breakfast',
      '2026-12-03',
      '2026-12-03T08:00:00.000Z',
    );
    expect(fromSet).toMatchObject({ fiber: 4, sugar: null, salt: 0.35 });

    const backup = await exportBackup(db, TEST_USER);
    const parsed = parseBackup(JSON.stringify(backup));
    if (!parsed.ok) throw new Error(parsed.problem);
    const other = await createTestDb();
    restoreBackup(other, 'phone', parsed.backup);
    expect(await getEntry(other, logged.id)).toMatchObject({ fiber: 4, salt: 0.35 });
  });

  it('restores a backup from before the extras with them unknown', async () => {
    const logged = await addEntry(db, entry());
    const backup = await exportBackup(db, TEST_USER);
    const old = JSON.parse(JSON.stringify(backup));
    for (const row of old.data.diaryEntries) {
      delete row.fiber;
      delete row.sugar;
      delete row.salt;
    }
    const parsed = parseBackup(JSON.stringify(old));
    if (!parsed.ok) throw new Error(parsed.problem);
    const other = await createTestDb();
    restoreBackup(other, 'phone', parsed.backup);
    expect(await getEntry(other, logged.id)).toMatchObject({
      kcal: 180,
      fiber: null,
      sugar: null,
      salt: null,
    });
  });
});

describe('screens', () => {
  it('shows the extras of a portion and logs them', async () => {
    const food = await createFood(db, TEST_USER, oats);
    params.mockReturnValue({ ref: `food:${food.id}`, meal: 'breakfast', date: '2026-12-01' });
    await renderWithApp(<AddFoodScreen />, db);

    await fireEvent.changeText(await screen.findByLabelText('Вес, г'), '40');
    expect(screen.getByTestId('portion-extras')).toHaveTextContent(
      'Клетчатка 4 г · Сахар 0,4 г · Соль 0,01 г',
    );
    await fireEvent.press(screen.getByText('Добавить в дневник'));
    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith('/'));
    const [saved] = await listEntriesByDate(db, TEST_USER, '2026-12-01');
    expect(saved).toMatchObject({ grams: 40, fiber: 4, sugar: 0.4, salt: 0.01 });
  });

  it('shows nothing extra for a food without these values', async () => {
    const { fiber100: _f, sugar100: _s, salt100: _salt, ...plain } = oats;
    const food = await createFood(db, TEST_USER, plain);
    params.mockReturnValue({ ref: `food:${food.id}`, meal: 'breakfast' });
    await renderWithApp(<AddFoodScreen />, db);
    expect(await screen.findByTestId('portion-kcal')).toBeTruthy();
    expect(screen.queryByTestId('portion-extras')).toBeNull();
  });

  it('clears an entry’s extras when its food no longer has them', async () => {
    const food = await createFood(db, TEST_USER, oats);
    const logged = await addEntry(
      db,
      entry({ foodRef: `food:${food.id}`, grams: 40, fiber: 4, sugar: 0.4, salt: 0.01 }),
    );
    await updateFood(db, food.id, { ...oats, sugar100: null }, []);
    params.mockReturnValue({ id: logged.id });
    await renderWithApp(<EditEntryScreen />, db);

    await fireEvent.changeText(await screen.findByLabelText('Вес, г'), '50');
    await fireEvent.press(screen.getByText('Сохранить'));
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(await getEntry(db, logged.id)).toMatchObject({
      grams: 50,
      fiber: 5.1,
      sugar: null,
      salt: 0.01,
    });
  });

  it('takes the extras of a food in the editor', async () => {
    params.mockReturnValue({});
    await renderWithApp(<FoodEditScreen />, db);

    await fireEvent.changeText(await screen.findByLabelText('Название'), 'Хлебцы');
    await fireEvent.changeText(screen.getByLabelText('Калории, ккал'), '300');
    await fireEvent.changeText(screen.getByLabelText('Клетчатка, г'), '150');
    await fireEvent.press(screen.getByText('Сохранить продукт'));
    expect(screen.getByText('От 0 до 100 г.')).toBeTruthy();
    expect(router.back).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByLabelText(/^Клетчатка, г/), '15');
    await fireEvent.changeText(screen.getByLabelText('Соль, г'), '1,2');
    await fireEvent.press(screen.getByText('Сохранить продукт'));
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    const [saved] = await db.select().from(foods).all();
    expect(saved).toMatchObject({ name: 'Хлебцы', fiber100: 15, sugar100: null, salt100: 1.2 });
  });

  it('takes extras in a manual entry', async () => {
    params.mockReturnValue({ meal: 'lunch', date: '2026-11-30' });
    await renderWithApp(<NewEntryScreen />, db);

    await fireEvent.changeText(screen.getByLabelText('Название'), 'Суп');
    await fireEvent.changeText(screen.getByLabelText('Калории, ккал'), '180');
    await fireEvent.changeText(screen.getByLabelText('Соль, г'), '1,8');
    await fireEvent.press(screen.getByText('Добавить в дневник'));
    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith('/'));
    const [saved] = await listEntriesByDate(db, TEST_USER, '2026-11-30');
    expect(saved).toMatchObject({ name: 'Суп', fiber: null, sugar: null, salt: 1.8 });
  });

  describe('on the diary', () => {
    const today = toLocalDate();

    beforeEach(async () => {
      await saveProfile(db, {
        userId: TEST_USER,
        sex: 'female',
        birthDate: '1990-01-01',
        heightCm: 168,
        activityLevel: 'light',
        goal: 'maintain',
        targetKcal: 1900,
        proteinG: 100,
        fatG: 60,
        carbsG: 230,
        macrosCustom: false,
      });
    });

    it('stays hidden while no entry has these values', async () => {
      await addEntry(db, entry({ localDate: today }));
      await renderWithApp(<DiaryScreen />, db);
      expect(await screen.findByTestId('eaten-kcal')).toHaveTextContent('180');
      expect(screen.queryByTestId('day-extras')).toBeNull();
    });

    it('sums the day and warns when some entries lack the values', async () => {
      await addEntry(db, entry({ localDate: today, fiber: 4, salt: 0.35 }));
      await addEntry(db, entry({ localDate: today, fiber: 2.5, salt: 1 }));
      const { unmount } = await renderWithApp(<DiaryScreen />, db);

      const line = await screen.findByTestId('day-extras');
      expect(line).toHaveTextContent(/^Клетчатка 6,5 г · Сахар — · Соль 1,35 г/);
      expect(line.props.accessibilityLabel).toBe(
        'Клетчатка 6,5 г, Сахар: нет данных, Соль 1,35 г. ' +
          'Ориентиры ВОЗ: клетчатки не меньше 25 г, соли меньше 5 г в день.',
      );
      expect(screen.queryByText(/суммы неполные/)).toBeNull();
      await unmount();

      await addEntry(db, entry({ localDate: today, name: 'Быстрые калории', method: 'quick' }));
      await renderWithApp(<DiaryScreen />, db);
      expect(
        await screen.findByText(/Не у всех записей есть эти данные, так что суммы неполные\.$/),
      ).toBeTruthy();
    });

    it('marks salt above the WHO reference', async () => {
      await addEntry(db, entry({ localDate: today, salt: 3.5 }));
      await addEntry(db, entry({ localDate: today, salt: 2 }));
      await renderWithApp(<DiaryScreen />, db);

      const line = await screen.findByTestId('day-extras');
      expect(line.props.accessibilityLabel).toMatch(
        /^Клетчатка: нет данных, Сахар: нет данных, Соль 5,5 г, больше ориентира ВОЗ\./,
      );
      expect(screen.getByText('Соль 5,5 г')).toHaveStyle({ color: '#BF360C' });
    });
  });
});
