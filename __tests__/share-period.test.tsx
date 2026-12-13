import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import StatsScreen from '@/app/stats';
import { periodText } from '@/features/export/period-text';
import { fillPeriod, summarize } from '@/features/stats/model';
import i18n from '@/i18n';
import { addDays, toLocalDate } from '@/lib/local-date';
import { addActivity } from '@/repositories/activity';
import { addEntry, type DayTotals } from '@/repositories/diary';
import { setNote } from '@/repositories/notes';
import { saveProfile } from '@/repositories/profile';
import type { Db } from '@/repositories/types';
import { shareText } from '@/services/share-file';

import { renderWithApp, TEST_USER } from '../test-utils/render';
import { resetRouterMock } from '../test-utils/router-mock';
import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));
jest.mock('expo-router', () => require('../test-utils/router-mock').routerMock());
jest.mock('@/services/share-file', () => ({ shareText: jest.fn(() => Promise.resolve()) }));

const share = shareText as jest.Mock;

const day = (localDate: string, kcal: number): DayTotals => ({
  localDate,
  kcal,
  protein: 80.4,
  fat: 60,
  carbs: 200,
  entries: 3,
});

describe('periodText', () => {
  it('lists every day oldest first, then the average and the norm', () => {
    const today = '2026-12-07';
    const days = fillPeriod(
      [day('2026-12-01', 1850.4), day('2026-12-03', 2100), day('2026-12-07', 600)],
      today,
      '7',
    );
    expect(
      periodText(
        { days, today, locale: 'ru', targetKcal: 1900, summary: summarize(days, today) },
        i18n.t,
      ),
    ).toBe(
      [
        'Дневник питания: с 1 декабря по 7 декабря',
        '',
        '1 дек., вт: 1850 ккал (Б 80 г, Ж 60 г, У 200 г)',
        '2 дек., ср: нет записей',
        '3 дек., чт: 2100 ккал (Б 80 г, Ж 60 г, У 200 г)',
        '4 дек., пт: нет записей',
        '5 дек., сб: нет записей',
        '6 дек., вс: нет записей',
        '7 дек., пн, сегодня, день не закончен: 600 ккал (Б 80 г, Ж 60 г, У 200 г)',
        '',
        'В среднем за законченный день с записями: 1975 ккал (учтено дней: 2)',
        'Белки 80 г · жиры 60 г · углеводы 200 г',
        'Норма: 1900 ккал в день',
      ].join('\n'),
    );
  });

  it('leaves the average out while no day is finished', () => {
    const today = '2026-12-07';
    const days = fillPeriod([day(today, 600)], today, '7');
    const text = periodText(
      { days, today, locale: 'ru', targetKcal: 1900, summary: summarize(days, today) },
      i18n.t,
    );
    expect(text).not.toMatch(/В среднем/);
    expect(text.endsWith('Норма: 1900 ккал в день')).toBe(true);
  });

  it('marks days logged only in part and says they are left out of the average', () => {
    const today = '2026-12-07';
    const days = fillPeriod(
      [day('2026-12-05', 2000), { ...day('2026-12-06', 700), incomplete: true }],
      today,
      '7',
    );
    const text = periodText(
      { days, today, locale: 'ru', targetKcal: 1900, summary: summarize(days, today) },
      i18n.t,
    );
    expect(text).toContain('6 дек., вс, записано не всё: 700 ккал');
    expect(text).toContain('В среднем за законченный день с записями: 2000 ккал (учтено дней: 1)');
    expect(text).toContain('Дней, где записано не всё: 1. В средние значения они не входят.');
  });
});

describe('periodText with activity', () => {
  it('names the burned kcal on days with workouts and sums them for the period', () => {
    const today = '2026-12-07';
    const days = fillPeriod([day('2026-12-05', 2000)], today, '7');
    const text = periodText(
      {
        days,
        today,
        locale: 'ru',
        targetKcal: 1900,
        summary: summarize(days, today),
        activity: [
          { localDate: '2026-11-30', kcal: 999 },
          { localDate: '2026-12-04', kcal: 250 },
          { localDate: '2026-12-05', kcal: 320.4 },
        ],
      },
      i18n.t,
    );
    expect(text).toContain('4 дек., пт: нет записей; активность: 250 ккал');
    expect(text).toContain('5 дек., сб: 2000 ккал (Б 80 г, Ж 60 г, У 200 г); активность: 320 ккал');
    expect(text).toContain('Активность за период: сожжено 570 ккал (дней с тренировками: 2)');
    expect(text).not.toContain('999');
  });

  it('puts the note of a day on one line under the day', () => {
    const today = '2026-12-07';
    const days = fillPeriod([day('2026-12-05', 2000)], today, '7');
    const text = periodText(
      {
        days,
        today,
        locale: 'ru',
        targetKcal: 1900,
        summary: summarize(days, today),
        notes: [
          { localDate: '2026-12-05', text: 'Гости,\n  много сладкого ' },
          { localDate: '2026-12-06', text: 'Болела голова' },
        ],
      },
      i18n.t,
    );
    const lines = text.split('\n');
    const at = lines.indexOf('5 дек., сб: 2000 ккал (Б 80 г, Ж 60 г, У 200 г)');
    expect(lines[at + 1]).toBe('  Заметка: Гости, много сладкого');
    expect(lines[at + 2]).toBe('6 дек., вс: нет записей');
    expect(lines[at + 3]).toBe('  Заметка: Болела голова');
  });

  it('says nothing about activity without workouts', () => {
    const today = '2026-12-07';
    const days = fillPeriod([day('2026-12-05', 2000)], today, '7');
    const text = periodText(
      {
        days,
        today,
        locale: 'ru',
        targetKcal: 1900,
        summary: summarize(days, today),
        activity: [],
      },
      i18n.t,
    );
    expect(text).not.toMatch(/ктивность/);
  });
});

describe('sharing from the stats screen', () => {
  let db: Db;

  beforeEach(async () => {
    db = await createTestDb();
    jest.clearAllMocks();
    resetRouterMock();
    await saveProfile(db, {
      userId: TEST_USER,
      sex: 'female',
      birthDate: '1990-01-01',
      heightCm: 168,
      activityLevel: 'light',
      goal: 'lose',
      targetKcal: 2000,
      proteinG: 110,
      fatG: 60,
      carbsG: 220,
      macrosCustom: false,
    });
  });

  it('shares the chosen period day by day', async () => {
    const today = toLocalDate();
    await addEntry(db, {
      userId: TEST_USER,
      localDate: addDays(today, -1),
      eatenAt: new Date().toISOString(),
      meal: 'lunch',
      foodRef: null,
      name: 'Обед',
      grams: null,
      kcal: 1650,
      protein: 100,
      fat: 50,
      carbs: 200,
      method: 'manual',
    });
    await renderWithApp(<StatsScreen />, db);

    await fireEvent.press(
      await screen.findByLabelText('Поделиться итогами за период текстом, например с диетологом'),
    );
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    const [text, options] = share.mock.calls[0]!;
    const lines = (text as string).split('\n');
    expect(lines[0]).toMatch(/^Дневник питания: с .+ по .+$/);
    // A title, a blank line, seven days, a blank line, the average, macros and the norm.
    expect(lines).toHaveLength(13);
    expect(text).toMatch(/: 1650 ккал \(Б 100 г, Ж 50 г, У 200 г\)/);
    expect(text).toMatch(/В среднем за законченный день с записями: 1650 ккал \(учтено дней: 1\)/);
    expect(options).toEqual({ subject: lines[0], dialogTitle: 'Поделиться итогами по дням' });

    await fireEvent.press(screen.getByText('30 дней'));
    await fireEvent.press(
      screen.getByLabelText('Поделиться итогами за период текстом, например с диетологом'),
    );
    await waitFor(() => expect(share).toHaveBeenCalledTimes(2));
    expect((share.mock.calls[1]![0] as string).split('\n')).toHaveLength(36);
  });

  it('adds the workouts of the period', async () => {
    const today = toLocalDate();
    await addActivity(db, TEST_USER, addDays(today, -2), { name: 'Бег', kcal: 300, minutes: 30 });
    await addEntry(db, {
      userId: TEST_USER,
      localDate: addDays(today, -1),
      eatenAt: new Date().toISOString(),
      meal: 'lunch',
      foodRef: null,
      name: 'Обед',
      grams: null,
      kcal: 1650,
      protein: 100,
      fat: 50,
      carbs: 200,
      method: 'manual',
    });
    await renderWithApp(<StatsScreen />, db);
    await screen.findByLabelText('Активность за период: сожжено 300 ккал');
    await fireEvent.press(
      screen.getByLabelText('Поделиться итогами за период текстом, например с диетологом'),
    );
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    const text = share.mock.calls[0]![0] as string;
    expect(text).toMatch(/: нет записей; активность: 300 ккал/);
    expect(text).toContain('Активность за период: сожжено 300 ккал (дней с тренировками: 1)');
  });

  it('adds the day notes of the period', async () => {
    const today = toLocalDate();
    await addEntry(db, {
      userId: TEST_USER,
      localDate: addDays(today, -1),
      eatenAt: new Date().toISOString(),
      meal: 'lunch',
      foodRef: null,
      name: 'Обед',
      grams: null,
      kcal: 1650,
      protein: 100,
      fat: 50,
      carbs: 200,
      method: 'manual',
    });
    await setNote(db, TEST_USER, addDays(today, -1), 'День рождения');
    await renderWithApp(<StatsScreen />, db);
    await fireEvent.press(
      await screen.findByLabelText('Поделиться итогами за период текстом, например с диетологом'),
    );
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(share.mock.calls[0]![0]).toMatch(/: 1650 ккал .*\n  Заметка: День рождения\n/);
  });

  it('says so when the share sheet does not open', async () => {
    const today = toLocalDate();
    await addEntry(db, {
      userId: TEST_USER,
      localDate: today,
      eatenAt: new Date().toISOString(),
      meal: 'lunch',
      foodRef: null,
      name: 'Обед',
      grams: null,
      kcal: 500,
      protein: 10,
      fat: 10,
      carbs: 10,
      method: 'manual',
    });
    share.mockRejectedValueOnce(new Error('no share'));
    await renderWithApp(<StatsScreen />, db);
    await fireEvent.press(
      await screen.findByLabelText('Поделиться итогами за период текстом, например с диетологом'),
    );
    expect(await screen.findByText('Не удалось открыть окно «Поделиться».')).toBeTruthy();
  });
});
