import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import DiaryScreen from '@/app/index';
import type { Meal } from '@/db/schema';
import { dayText, type DayTextInput } from '@/features/export/day-text';
import i18n from '@/i18n';
import { addDays, toLocalDate } from '@/lib/local-date';
import { addEntry } from '@/repositories/diary';
import { setNote } from '@/repositories/notes';
import { saveProfile } from '@/repositories/profile';
import type { Db } from '@/repositories/types';
import { addWater } from '@/repositories/water';
import { shareText } from '@/services/share-file';
import { useSession } from '@/stores/session';

import { renderWithApp, TEST_USER } from '../test-utils/render';
import { resetRouterMock } from '../test-utils/router-mock';
import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));
jest.mock('expo-router', () => require('../test-utils/router-mock').routerMock());
jest.mock('@/services/share-file', () => ({ shareText: jest.fn(() => Promise.resolve()) }));

const share = shareText as jest.Mock;

const item = (meal: Meal, name: string, grams: number | null, kcal: number) => ({
  meal,
  name,
  grams,
  kcal,
  protein: 10,
  fat: 4.6,
  carbs: 20,
});

describe('dayText', () => {
  const base: DayTextInput = {
    date: '2026-12-07',
    today: '2026-12-07',
    locale: 'ru',
    entries: [
      item('lunch', 'Борщ', 300, 180),
      item('breakfast', 'Овсянка', 250, 300),
      item('breakfast', 'Кофе', null, 40),
    ],
    targetKcal: 2000,
    burnedKcal: 0,
    waterMl: 0,
    note: null,
  };

  it('lists the meals in diary order with their entries, then the totals', () => {
    expect(dayText(base, i18n.t)).toBe(
      [
        'Дневник питания: 7 декабря, пн',
        '',
        'Завтрак · 340 ккал',
        '• Овсянка, 250 г · 300 ккал',
        '• Кофе · 40 ккал',
        '',
        'Обед · 180 ккал',
        '• Борщ, 300 г · 180 ккал',
        '',
        'Итого: 520 ккал при норме 2000 ккал',
        'Белки 30 г · жиры 14 г · углеводы 60 г',
      ].join('\n'),
    );
  });

  it('adds workouts, water and the note when there are any', () => {
    const text = dayText(
      { ...base, burnedKcal: 250, waterMl: 1750, note: 'Был в гостях', targetKcal: 2250 },
      i18n.t,
    );
    expect(text.split('\n').slice(-6)).toEqual([
      'Итого: 520 ккал при норме 2250 ккал',
      'Белки 30 г · жиры 14 г · углеводы 60 г',
      'Тренировки: 250 ккал',
      'Вода: 1,75 л',
      '',
      'Заметка: Был в гостях',
    ]);
  });
});

describe('sharing a diary day', () => {
  let db: Db;

  beforeEach(async () => {
    db = await createTestDb();
    resetRouterMock();
    share.mockReset().mockResolvedValue(undefined);
    useSession.setState({ selectedDate: null, deletedEntry: null });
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

  const add = (localDate: string, name: string, kcal: number) =>
    addEntry(db, {
      userId: TEST_USER,
      localDate,
      eatenAt: new Date().toISOString(),
      meal: 'dinner',
      foodRef: null,
      name,
      grams: 200,
      kcal,
      protein: 10,
      fat: 5,
      carbs: 30,
      method: 'manual',
    });
  const button = () =>
    screen.findByRole('button', {
      name: 'Поделиться записями этого дня текстом, например с диетологом',
    });

  it('sends the day with its water and note through the share sheet', async () => {
    const today = toLocalDate();
    await add(today, 'Гречка с курицей', 420);
    await addWater(db, TEST_USER, today, 500);
    await setNote(db, TEST_USER, today, 'Мало спал');
    await renderWithApp(<DiaryScreen />, db);
    await screen.findByText('Мало спал');

    await fireEvent.press(await button());
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    const [text, options] = share.mock.calls[0];
    expect(text).toMatch(/^Дневник питания: /);
    expect(options).toEqual({ subject: text.split('\n')[0], dialogTitle: 'Поделиться днём' });
    expect(text).toContain('Ужин · 420 ккал\n• Гречка с курицей, 200 г · 420 ккал');
    expect(text).toContain('Итого: 420 ккал при норме 2000 ккал');
    expect(text).toContain('Вода: 500 мл');
    expect(text).toContain('Заметка: Мало спал');
  });

  it('is not offered for a day without entries, and says when sharing fails', async () => {
    const today = toLocalDate();
    await add(addDays(today, -1), 'Сырники', 350);
    share.mockRejectedValueOnce(new Error('no sheet'));
    await renderWithApp(<DiaryScreen />, db);
    expect(await screen.findByText('Завтрак')).toBeTruthy();
    expect(screen.queryByText('Поделиться днём')).toBeNull();

    await fireEvent.press(await screen.findByRole('button', { name: 'Предыдущий день' }));
    await fireEvent.press(await button());
    expect(await screen.findByText('Не удалось открыть окно «Поделиться».')).toBeTruthy();
  });
});
