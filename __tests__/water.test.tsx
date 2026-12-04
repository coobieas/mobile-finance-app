import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import DiaryScreen from '@/app/index';
import { GLASS_ML, waterAmount } from '@/features/water/model';
import { addDays, toLocalDate } from '@/lib/local-date';
import { saveProfile } from '@/repositories/profile';
import type { Db } from '@/repositories/types';
import * as waterRepository from '@/repositories/water';
import { addWater, listDailyWater, removeLastWater, waterForDay } from '@/repositories/water';

import { renderWithApp, TEST_USER } from '../test-utils/render';
import { resetRouterMock } from '../test-utils/router-mock';
import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));
jest.mock('expo-router', () => require('../test-utils/router-mock').routerMock());

let db: Db;
const at = (minute: number) => new Date(Date.UTC(2026, 11, 3, 9, minute));

beforeEach(async () => {
  db = await createTestDb();
  resetRouterMock();
});

describe('waterAmount', () => {
  it('shows millilitres below a litre and litres from a litre on', () => {
    expect(waterAmount(0)).toEqual({ unit: 'ml', value: '0' });
    expect(waterAmount(750)).toEqual({ unit: 'ml', value: '750' });
    expect(waterAmount(1000)).toEqual({ unit: 'l', value: '1' });
    expect(waterAmount(1250)).toEqual({ unit: 'l', value: '1,25' });
    expect(waterAmount(GLASS_ML * 7)).toEqual({ unit: 'l', value: '1,75' });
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
});
