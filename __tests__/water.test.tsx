import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import DiaryScreen from '@/app/index';
import ProfileScreen from '@/app/profile';
import WaterGoalScreen from '@/app/water-goal';
import {
  EFSA_DRINKS_ML,
  GLASS_SIZES_ML,
  parseWaterGoal,
  waterAmount,
  waterGoalToInput,
  waterSummary,
} from '@/features/water/model';
import { addDays, toLocalDate } from '@/lib/local-date';
import { getProfile, saveProfile, setWaterGlass, setWaterGoal } from '@/repositories/profile';
import type { Db } from '@/repositories/types';
import * as waterRepository from '@/repositories/water';
import {
  addWater,
  lastWaterAt,
  listDailyWater,
  removeLastWater,
  waterForDay,
} from '@/repositories/water';

import { renderWithApp, TEST_USER } from '../test-utils/render';
import { resetRouterMock } from '../test-utils/router-mock';
import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));
jest.mock('expo-router', () => require('../test-utils/router-mock').routerMock());

let db: Db;
const at = (minute: number) => new Date(Date.UTC(2026, 11, 3, 9, minute));

beforeEach(async () => {
  db = await createTestDb();
  jest.clearAllMocks();
  resetRouterMock();
});

describe('waterAmount', () => {
  it('shows millilitres below a litre and litres from a litre on', () => {
    expect(waterAmount(0)).toEqual({ unit: 'ml', value: '0' });
    expect(waterAmount(750)).toEqual({ unit: 'ml', value: '750' });
    expect(waterAmount(1000)).toEqual({ unit: 'l', value: '1' });
    expect(waterAmount(1250)).toEqual({ unit: 'l', value: '1,25' });
    expect(waterAmount(250 * 7)).toEqual({ unit: 'l', value: '1,75' });
  });
});

describe('water goal', () => {
  it('reads litres or millilitres, rounds to 50 ml and keeps to sane bounds', () => {
    expect(parseWaterGoal('1,6')).toBe(1600);
    expect(parseWaterGoal('2')).toBe(2000);
    expect(parseWaterGoal('2,27')).toBe(2250);
    expect(parseWaterGoal('1800')).toBe(1800);
    expect(parseWaterGoal('0,4')).toBeNull();
    expect(parseWaterGoal('9')).toBeNull(); // 9 l
    expect(parseWaterGoal('7000')).toBeNull();
    expect(parseWaterGoal('')).toBeNull();
    expect(parseWaterGoal('много')).toBeNull();
    expect(waterGoalToInput(1600)).toBe('1,6');
    expect(waterGoalToInput(2250)).toBe('2,25');
  });

  it('suggests what EFSA counts as adequate from drinks', () => {
    // 2.0 l (women) and 2.5 l (men) of total water, about a fifth of it from food.
    expect(EFSA_DRINKS_ML).toEqual({ female: 1600, male: 2000 });
  });
});

describe('waterSummary', () => {
  const today = '2026-12-07';
  it('averages finished days with water and counts the days at the goal', () => {
    const days = [
      { localDate: '2026-12-05', ml: 1800 },
      { localDate: '2026-12-06', ml: 1200 },
      { localDate: today, ml: 2000 },
    ];
    expect(waterSummary(days, today, 1600)).toEqual({
      loggedDays: 3,
      averageMl: 1500,
      averagedDays: 2,
      goalDays: 2,
    });
    expect(waterSummary(days, today, null).goalDays).toBeNull();
  });

  it('has no average while only today has water', () => {
    expect(waterSummary([{ localDate: today, ml: 500 }], today, 2000)).toEqual({
      loggedDays: 1,
      averageMl: null,
      averagedDays: 0,
      goalDays: 0,
    });
    expect(waterSummary([], today, null)).toMatchObject({ loggedDays: 0, averageMl: null });
  });
});

describe('glass size', () => {
  const input = {
    userId: 'u',
    sex: 'female' as const,
    birthDate: '1990-01-01',
    heightCm: 165,
    activityLevel: 'light' as const,
    goal: 'maintain' as const,
    targetKcal: 1800,
    proteinG: 90,
    fatG: 60,
    carbsG: 220,
    macrosCustom: false,
  };

  it('is an ordinary 250 ml glass until another one is chosen', async () => {
    expect(GLASS_SIZES_ML).toContain(250);
    expect(await saveProfile(db, input, at(0))).toMatchObject({ waterGlassMl: 250 });
    await setWaterGlass(db, 'u', 330, at(1));
    // Editing the profile later keeps the chosen glass.
    expect(await saveProfile(db, { ...input, heightCm: 166 }, at(2))).toMatchObject({
      heightCm: 166,
      waterGlassMl: 330,
    });
  });
});

describe('water repository', () => {
  it('adds glasses and takes back the last one of that day only', async () => {
    await addWater(db, 'u', '2026-12-02', 500, at(0));
    await addWater(db, 'u', '2026-12-03', 250, at(1));
    await addWater(db, 'u', '2026-12-03', 330, at(2));
    await addWater(db, 'other', '2026-12-03', 250, at(3));

    expect(await waterForDay(db, 'u', '2026-12-03')).toBe(580);
    expect(await removeLastWater(db, 'u', '2026-12-03', at(4))).toBe(true);
    expect(await waterForDay(db, 'u', '2026-12-03')).toBe(250);
    expect(await waterForDay(db, 'other', '2026-12-03')).toBe(250);

    expect(await removeLastWater(db, 'u', '2026-12-03', at(5))).toBe(true);
    expect(await removeLastWater(db, 'u', '2026-12-03', at(6))).toBe(false);
    expect(await listDailyWater(db, 'u', '2026-12-01', '2026-12-03')).toEqual([
      { localDate: '2026-12-02', ml: 500 },
    ]);
  });

  it('knows when the last glass of a day was logged', async () => {
    expect(await lastWaterAt(db, 'u', '2026-12-03')).toBeNull();
    await addWater(db, 'u', '2026-12-03', 250, at(1));
    await addWater(db, 'u', '2026-12-03', 250, at(7));
    await addWater(db, 'u', '2026-12-04', 250, at(9));
    await addWater(db, 'other', '2026-12-03', 250, at(9));
    expect(await lastWaterAt(db, 'u', '2026-12-03')).toBe(at(7).toISOString());
    await removeLastWater(db, 'u', '2026-12-03', at(8));
    expect(await lastWaterAt(db, 'u', '2026-12-03')).toBe(at(1).toISOString());
  });
});

describe('water on the diary', () => {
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

  it('adds a glass with one tap and takes the last one back', async () => {
    await renderWithApp(<DiaryScreen />, db);
    expect(await screen.findByLabelText('Вода: 0 мл')).toBeTruthy();
    const remove = screen.getByRole('button', { name: 'Убрать последний стакан воды' });
    expect(remove).toBeDisabled();

    const add = screen.getByRole('button', { name: 'Добавить стакан воды, 250 мл' });
    await fireEvent.press(add);
    expect(await screen.findByLabelText('Вода: 250 мл')).toBeTruthy();
    await fireEvent.press(add);
    await fireEvent.press(add);
    await fireEvent.press(add);
    expect(await screen.findByLabelText('Вода: 1 л')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Убрать последний стакан воды' }));
    expect(await screen.findByLabelText('Вода: 750 мл')).toBeTruthy();
    await waitFor(async () => expect(await waterForDay(db, TEST_USER, toLocalDate())).toBe(750));
  });

  it('adds a glass of the chosen size', async () => {
    await setWaterGlass(db, TEST_USER, 330);
    await renderWithApp(<DiaryScreen />, db);
    const add = await screen.findByRole('button', { name: 'Добавить стакан воды, 330 мл' });
    expect(screen.getByText('+ 330 мл')).toBeTruthy();
    await fireEvent.press(add);
    expect(await screen.findByLabelText('Вода: 330 мл')).toBeTruthy();
  });

  it("shows no amount until the day's water has loaded", async () => {
    await addWater(db, TEST_USER, toLocalDate(), 250);
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const load = waterRepository.waterForDay;
    const slow = jest.spyOn(waterRepository, 'waterForDay').mockImplementation(async (...args) => {
      await gate;
      return load(...args);
    });
    try {
      await renderWithApp(<DiaryScreen />, db);
      expect(await screen.findByLabelText('Вода')).toBeTruthy();
      expect(screen.queryByLabelText('Вода: 0 мл')).toBeNull();
      expect(screen.getByRole('button', { name: 'Убрать последний стакан воды' })).toBeDisabled();

      release();
      expect(await screen.findByLabelText('Вода: 250 мл')).toBeTruthy();
      expect(
        screen.getByRole('button', { name: 'Убрать последний стакан воды' }),
      ).not.toBeDisabled();
    } finally {
      slow.mockRestore();
    }
  });

  it('shows the water of the day that is open', async () => {
    const yesterday = addDays(toLocalDate(), -1);
    await addWater(db, TEST_USER, yesterday, 1500);
    await renderWithApp(<DiaryScreen />, db);
    expect(await screen.findByLabelText('Вода: 0 мл')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Предыдущий день' }));
    expect(await screen.findByLabelText('Вода: 1,5 л')).toBeTruthy();
  });

  it('shows the goal, how much of it is done, and opens it on tap', async () => {
    await setWaterGoal(db, TEST_USER, 2000);
    await addWater(db, TEST_USER, toLocalDate(), 750);
    await renderWithApp(<DiaryScreen />, db);

    const water = await screen.findByRole('button', { name: 'Вода: 750 мл из 2 л' });
    expect(screen.getByText('750 мл из 2 л')).toBeTruthy();
    await fireEvent.press(water);
    expect(router.push).toHaveBeenCalledWith('/water-goal');
  });
});

describe('water goal screen', () => {
  const profile = (sex: 'male' | 'female') =>
    saveProfile(db, {
      userId: TEST_USER,
      sex,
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

  it('fills in the EFSA reference and saves it', async () => {
    await profile('female');
    await renderWithApp(<WaterGoalScreen />, db);

    await fireEvent.press(await screen.findByText('По ориентиру EFSA: 1,6 л'));
    expect(screen.getByLabelText('Цель, л')).toHaveProp('value', '1,6');
    await fireEvent.press(screen.getByText('Сохранить цель'));
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(await getProfile(db, TEST_USER)).toMatchObject({ waterGoalMl: 1600 });
  });

  it('turns down a goal out of bounds, then saves a typed one', async () => {
    await profile('male');
    await renderWithApp(<WaterGoalScreen />, db);
    expect(await screen.findByText('По ориентиру EFSA: 2 л')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Цель, л'), '12');
    await fireEvent.press(screen.getByText('Сохранить цель'));
    expect(await screen.findByText('Укажите от 0,5 до 6 л.')).toBeTruthy();
    expect(router.back).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByLabelText('Цель, л'), '2,5');
    expect(screen.queryByText('Укажите от 0,5 до 6 л.')).toBeNull();
    await fireEvent.press(screen.getByText('Сохранить цель'));
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(await getProfile(db, TEST_USER)).toMatchObject({ waterGoalMl: 2500 });
  });

  it('removes a goal', async () => {
    await profile('female');
    await setWaterGoal(db, TEST_USER, 1800);
    await renderWithApp(<WaterGoalScreen />, db);
    expect(await screen.findByLabelText('Цель, л')).toHaveProp('value', '1,8');
    await fireEvent.press(screen.getByText('Убрать цель'));
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(await getProfile(db, TEST_USER)).toMatchObject({ waterGoalMl: null });
  });

  it('saves the glass size as soon as it is picked', async () => {
    await profile('female');
    await renderWithApp(<WaterGoalScreen />, db);

    const ordinary = await screen.findByRole('radio', { name: '250 мл' });
    expect(ordinary).toBeChecked();
    await fireEvent.press(screen.getByRole('radio', { name: '500 мл' }));
    expect(screen.getByRole('radio', { name: '500 мл' })).toBeChecked();
    expect(screen.getByRole('radio', { name: '250 мл' })).not.toBeChecked();
    await waitFor(async () =>
      expect(await getProfile(db, TEST_USER)).toMatchObject({ waterGlassMl: 500 }),
    );
    // The goal is untouched and the screen stays open.
    expect(await getProfile(db, TEST_USER)).toMatchObject({ waterGoalMl: null });
    expect(router.back).not.toHaveBeenCalled();
  });

  it('is linked from the profile', async () => {
    await profile('female');
    await renderWithApp(<ProfileScreen />, db);
    await fireEvent.press(await screen.findByText('Вода в день'));
    expect(router.push).toHaveBeenCalledWith('/water-goal');
  });
});
