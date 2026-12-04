import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Alert } from 'react-native';

import FoodSearchScreen from '@/app/food/search';
import DiaryScreen from '@/app/index';
import MealSetScreen from '@/app/meal-set';
import type { Meal } from '@/db/schema';
import { setMatches, setSummary, validateSetName } from '@/features/meal-sets/model';
import { toLocalDate } from '@/lib/local-date';
import { addEntry, listEntriesByDate, type NewDiaryEntry } from '@/repositories/diary';
import {
  addMealSetToDiary,
  deleteMealSet,
  listMealSets,
  saveMealSet,
} from '@/repositories/meal-sets';
import { saveProfile } from '@/repositories/profile';
import type { Db } from '@/repositories/types';

import { renderWithApp, TEST_USER } from '../test-utils/render';
import { resetRouterMock } from '../test-utils/router-mock';
import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));
jest.mock('expo-router', () => require('../test-utils/router-mock').routerMock());

const params = useLocalSearchParams as jest.Mock;
const at = (minute: number) => new Date(Date.UTC(2026, 11, 3, 7, minute));
const today = toLocalDate();
let db: Db;

const food = (name: string, kcal: number, minute: number, meal: Meal = 'breakfast') =>
  ({
    userId: TEST_USER,
    localDate: '2026-12-03',
    eatenAt: at(minute).toISOString(),
    meal,
    foodRef: null,
    name,
    grams: 200,
    kcal,
    protein: 10,
    fat: 5,
    carbs: 30,
    method: 'manual',
  }) satisfies NewDiaryEntry;

beforeEach(async () => {
  db = await createTestDb();
  jest.clearAllMocks();
  resetRouterMock();
});

describe('meal set model', () => {
  it('needs a name that fits a row', () => {
    expect(validateSetName('  Обычный завтрак ')).toEqual({ value: 'Обычный завтрак' });
    expect(validateSetName('  ')).toEqual({ error: 'name_required' });
    expect(validateSetName('а'.repeat(61))).toEqual({ error: 'name_too_long' });
  });

  it('sums up a set by its foods, and finds it by name', () => {
    expect(
      setSummary([
        { name: 'Овсянка', kcal: 255 },
        { name: 'Кофе', kcal: 58.4 },
      ]),
    ).toEqual({ names: 'Овсянка, Кофе', kcal: 313.4 });
    expect(setMatches('Ёжик в тумане', 'ежик')).toBe(true);
    expect(setMatches('Обычный завтрак', '')).toBe(true);
    expect(setMatches('Обычный завтрак', 'обед')).toBe(false);
  });
});

describe('meal sets repository', () => {
  it('saves a meal as a set and adds it to another day in the same order', async () => {
    const oats = await addEntry(db, food('Овсянка', 255, 0));
    const coffee = await addEntry(db, food('Кофе', 58, 1));
    const breakfast = await saveMealSet(db, TEST_USER, 'Завтрак', [oats, coffee], at(2));
    const lunch = await saveMealSet(db, TEST_USER, 'Обед', [oats], at(3));
    await saveMealSet(db, 'other', 'Чужой', [oats], at(4));

    expect((await listMealSets(db, TEST_USER)).map((s) => s.set.name)).toEqual(['Обед', 'Завтрак']);

    const added = await addMealSetToDiary(
      db,
      TEST_USER,
      breakfast.id,
      'snack',
      '2026-12-05',
      at(10).toISOString(),
      at(10),
    );
    expect(added.map((e) => [e.name, e.meal, e.localDate, e.kcal])).toEqual([
      ['Овсянка', 'snack', '2026-12-05', 255],
      ['Кофе', 'snack', '2026-12-05', 58],
    ]);
    expect((await listEntriesByDate(db, TEST_USER, '2026-12-05')).map((e) => e.name)).toEqual([
      'Овсянка',
      'Кофе',
    ]);
    // A set just used goes to the top.
    expect((await listMealSets(db, TEST_USER)).map((s) => s.set.name)).toEqual(['Завтрак', 'Обед']);

    await deleteMealSet(db, lunch.id, at(11));
    expect((await listMealSets(db, TEST_USER)).map((s) => s.set.name)).toEqual(['Завтрак']);
    expect(await listEntriesByDate(db, TEST_USER, '2026-12-03')).toHaveLength(2);
  });
});

describe('saving a set from the diary', () => {
  beforeEach(async () => {
    await saveProfile(db, {
      userId: TEST_USER,
      sex: 'male',
      birthDate: '1990-01-01',
      heightCm: 180,
      activityLevel: 'moderate',
      goal: 'maintain',
      targetKcal: 2000,
      proteinG: 120,
      fatG: 60,
      carbsG: 240,
      macrosCustom: false,
    });
  });

  it('is offered for meals that have food', async () => {
    await addEntry(db, { ...food('Овсянка', 255, 0), localDate: today });
    await renderWithApp(<DiaryScreen />, db);

    const save = await screen.findByRole('button', { name: 'Сохранить завтрак как набор' });
    expect(screen.queryByRole('button', { name: 'Сохранить обед как набор' })).toBeNull();
    await fireEvent.press(save);
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/meal-set',
      params: { meal: 'breakfast', date: today },
    });
  });

  it('names the set and saves the meal into it', async () => {
    await addEntry(db, food('Овсянка', 255, 0));
    await addEntry(db, food('Кофе', 58, 1));
    await addEntry(db, food('Суп', 300, 2, 'lunch'));
    params.mockReturnValue({ meal: 'breakfast', date: '2026-12-03' });
    await renderWithApp(<MealSetScreen />, db);

    const name = await screen.findByLabelText('Название');
    expect(name.props.value).toBe('Завтрак');
    expect(screen.getByText('Всего: 313 ккал')).toBeTruthy();
    expect(screen.queryByText('Суп')).toBeNull();

    await fireEvent.changeText(name, ' ');
    await fireEvent.press(screen.getByText('Сохранить набор'));
    expect(screen.getByText('Введите название набора.')).toBeTruthy();

    await fireEvent.changeText(name, 'Обычный завтрак');
    await fireEvent.press(screen.getByText('Сохранить набор'));
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    const [saved] = await listMealSets(db, TEST_USER);
    expect(saved.set.name).toBe('Обычный завтрак');
    expect(saved.items.map((i) => [i.name, i.kcal])).toEqual([
      ['Овсянка', 255],
      ['Кофе', 58],
    ]);
  });

  it('says so when the meal is empty', async () => {
    params.mockReturnValue({ meal: 'dinner', date: '2026-12-03' });
    await renderWithApp(<MealSetScreen />, db);
    expect(await screen.findByText('В этом приёме пищи пока ничего нет.')).toBeTruthy();
  });
});

describe('sets in food search', () => {
  async function seedSets() {
    const oats = await addEntry(db, food('Овсянка', 255, 0));
    const coffee = await addEntry(db, food('Кофе', 58, 1));
    await saveMealSet(db, TEST_USER, 'Обычный завтрак', [oats, coffee], at(2));
    await saveMealSet(db, TEST_USER, 'Перекус', [coffee], at(3));
  }

  it('adds a set to the meal with one tap', async () => {
    await seedSets();
    const day = '2026-11-20'; // not the day the sets were made from
    params.mockReturnValue({ meal: 'lunch', date: day });
    await renderWithApp(<FoodSearchScreen />, db);

    expect(await screen.findByText('Мои наборы')).toBeTruthy();
    expect(screen.getByText('Овсянка, Кофе · 313 ккал')).toBeTruthy();
    await fireEvent.press(
      screen.getByRole('button', {
        name: 'Добавить набор «Обычный завтрак»: Овсянка, Кофе, 313 ккал',
      }),
    );

    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith('/'));
    expect((await listEntriesByDate(db, TEST_USER, day)).map((e) => [e.name, e.meal])).toEqual([
      ['Овсянка', 'lunch'],
      ['Кофе', 'lunch'],
    ]);
  });

  it('finds sets by name and deletes one after asking', async () => {
    await seedSets();
    params.mockReturnValue({ meal: 'snack', date: today });
    const alert = jest.spyOn(Alert, 'alert');
    await renderWithApp(<FoodSearchScreen />, db);

    await fireEvent.changeText(await screen.findByLabelText('Поиск продуктов'), 'завтр');
    await waitFor(() => expect(screen.queryByText('Перекус')).toBeNull());
    expect(screen.getByText('Обычный завтрак')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Удалить набор «Обычный завтрак»' }));
    expect(alert.mock.calls[0][1]).toMatch(/останутся в дневнике/);
    alert.mock.calls[0][2]![1].onPress!();
    await waitFor(() => expect(screen.queryByText('Обычный завтрак')).toBeNull());
    expect((await listMealSets(db, TEST_USER)).map((s) => s.set.name)).toEqual(['Перекус']);
  });
});
