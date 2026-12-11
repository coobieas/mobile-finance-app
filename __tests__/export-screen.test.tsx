import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import ExportScreen from '@/app/export';
import ProfileScreen from '@/app/profile';
import { addDays, toLocalDate } from '@/lib/local-date';
import { addEntry, type NewDiaryEntry } from '@/repositories/diary';
import { saveProfile } from '@/repositories/profile';
import type { Db } from '@/repositories/types';
import { addActivity } from '@/repositories/activity';
import { addWater } from '@/repositories/water';
import { addWeight } from '@/repositories/weight';
import { shareCsvFile } from '@/services/share-file';

import { renderWithApp, TEST_USER } from '../test-utils/render';
import { resetRouterMock } from '../test-utils/router-mock';
import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));
jest.mock('expo-router', () => require('../test-utils/router-mock').routerMock());
jest.mock('@/services/share-file', () => ({ shareCsvFile: jest.fn() }));

const share = shareCsvFile as jest.Mock;
let db: Db;
const today = toLocalDate();

const soup = (localDate: string, name = 'Суп'): NewDiaryEntry => ({
  userId: TEST_USER,
  localDate,
  eatenAt: new Date().toISOString(),
  meal: 'lunch',
  foodRef: null,
  name,
  grams: 300,
  kcal: 150,
  protein: 6,
  fat: 5.5,
  carbs: 20,
  method: 'manual',
});
const shared = () => share.mock.calls[0] as [string, string, string];

beforeEach(async () => {
  db = await createTestDb();
  resetRouterMock();
  share.mockReset().mockResolvedValue(undefined);
});

describe('ExportScreen', () => {
  it('shares a table of the last 30 days, one row per day', async () => {
    await addEntry(db, soup(today));
    await addEntry(db, soup(today, 'Хлеб'));
    await addEntry(db, soup(addDays(today, -40), 'Давно'));
    await addWeight(db, TEST_USER, 71.4, today);
    await addWater(db, TEST_USER, today, 250);
    await addWater(db, TEST_USER, today, 500);
    const yesterday = addDays(today, -1);
    await addActivity(db, TEST_USER, yesterday, { name: 'Бег', kcal: 320, minutes: 35 });
    await renderWithApp(<ExportScreen />, db);

    await fireEvent.press(screen.getByText('Выгрузить итоги'));

    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    const [text, fileName, title] = shared();
    expect(text.split('\r\n')).toEqual([
      '﻿Дата;Ккал;Белки, г;Жиры, г;Углеводы, г;Число записей;Записано не всё;Вес, кг;Вода, мл;Активность, ккал;Талия, см;Бёдра, см;Грудь, см;Заметка',
      `${yesterday};;;;;0;;;;320;;;;`,
      `${today};300;12;11;40;2;;71,4;750;;;;;`,
      '',
    ]);
    expect(fileName).toBe(`calorie-diary-days-${addDays(today, -29)}-${today}.csv`);
    expect(title).toBe('Сохранить таблицу');
  });

  it('shares every entry for all time, named from the first day', async () => {
    const first = addDays(today, -40);
    await addEntry(db, soup(today));
    await addEntry(db, soup(first, 'Давно'));
    await renderWithApp(<ExportScreen />, db);

    await fireEvent.press(screen.getByText('Всё время'));
    await fireEvent.press(screen.getByText('Выгрузить записи'));

    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    const [text, fileName] = shared();
    expect(text).toContain(`${first};Обед;Давно;300;150;6;5,5;20`);
    expect(text).toContain(`${today};Обед;Суп;300;150;6;5,5;20`);
    expect(fileName).toBe(`calorie-diary-entries-${first}-${today}.csv`);
  });

  it('says when the period has nothing to export', async () => {
    await addEntry(db, soup(addDays(today, -10)));
    await renderWithApp(<ExportScreen />, db);
    await fireEvent.press(screen.getByText('7 дней'));
    await fireEvent.press(screen.getByText('Выгрузить записи'));

    expect(await screen.findByText('За этот период в дневнике ничего нет.')).toBeTruthy();
    expect(share).not.toHaveBeenCalled();
  });

  it('says when the table could not be shared', async () => {
    await addEntry(db, soup(today));
    share.mockRejectedValue(new Error('no space'));
    await renderWithApp(<ExportScreen />, db);
    await fireEvent.press(screen.getByText('Выгрузить записи'));
    expect(await screen.findByText(/Не удалось выгрузить таблицу/)).toBeTruthy();
  });

  it('is linked from the profile', async () => {
    await saveProfile(db, {
      userId: TEST_USER,
      sex: 'male',
      birthDate: '1990-01-01',
      heightCm: 180,
      activityLevel: 'moderate',
      goal: 'maintain',
      targetKcal: 2500,
      proteinG: 140,
      fatG: 80,
      carbsG: 300,
      macrosCustom: false,
    });
    await renderWithApp(<ProfileScreen />, db);
    await fireEvent.press(await screen.findByText('Выгрузить в таблицу'));
    expect(router.push).toHaveBeenCalledWith('/export');
  });
});
