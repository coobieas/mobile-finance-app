import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import DiaryScreen from '@/app/index';
import StatsScreen from '@/app/stats';
import { incompleteDays } from '@/db/schema';
import { addDays, toLocalDate } from '@/lib/local-date';
import { addEntry } from '@/repositories/diary';
import {
  isDayIncomplete,
  listIncompleteDays,
  setDayIncomplete,
} from '@/repositories/incomplete-days';
import { saveProfile } from '@/repositories/profile';
import type { Db } from '@/repositories/types';
import { useSession } from '@/stores/session';

import { renderWithApp, TEST_USER } from '../test-utils/render';
import { resetRouterMock } from '../test-utils/router-mock';
import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));
jest.mock('expo-router', () => require('../test-utils/router-mock').routerMock());

const today = toLocalDate();
const yesterday = addDays(today, -1);
let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  jest.clearAllMocks();
  resetRouterMock();
  useSession.setState({ selectedDate: null, deletedEntry: null });
  await saveProfile(db, {
    userId: TEST_USER,
    sex: 'female',
    birthDate: '1990-01-01',
    heightCm: 168,
    activityLevel: 'light',
    goal: 'maintain',
    targetKcal: 2000,
    proteinG: 100,
    fatG: 60,
    carbsG: 230,
    macrosCustom: false,
  });
});

function entry(localDate: string, kcal: number) {
  return addEntry(db, {
    userId: TEST_USER,
    localDate,
    eatenAt: new Date().toISOString(),
    meal: 'lunch',
    foodRef: null,
    name: 'Суп',
    grams: null,
    kcal,
    protein: 100,
    fat: 50,
    carbs: 200,
    method: 'manual',
  });
}

describe('incomplete days repository', () => {
  it('keeps one mark per day, however often it is set', async () => {
    await setDayIncomplete(db, TEST_USER, yesterday, true);
    await setDayIncomplete(db, TEST_USER, yesterday, true);
    expect(await listIncompleteDays(db, TEST_USER, yesterday, today)).toEqual([yesterday]);
    expect(await db.select().from(incompleteDays).all()).toHaveLength(1);

    await setDayIncomplete(db, TEST_USER, yesterday, false);
    await setDayIncomplete(db, TEST_USER, yesterday, false);
    expect(await isDayIncomplete(db, TEST_USER, yesterday)).toBe(false);
    // Marked again: a new row, the old one stays deleted for a later sync to see.
    await setDayIncomplete(db, TEST_USER, yesterday, true);
    expect(await listIncompleteDays(db, TEST_USER, yesterday, today)).toEqual([yesterday]);
    expect(await db.select().from(incompleteDays).all()).toHaveLength(2);
  });
});

describe('marking a day on the diary', () => {
  it('marks a past day as logged only in part and takes the mark off', async () => {
    await entry(yesterday, 600);
    await renderWithApp(<DiaryScreen />, db);
    await fireEvent.press(await screen.findByLabelText('Предыдущий день'));

    const mark = await screen.findByRole('button', {
      name: 'Отметить, что за этот день записано не всё: тогда он не войдёт в средние значения статистики',
    });
    await fireEvent.press(mark);

    expect(await screen.findByTestId('incomplete-day')).toBeTruthy();
    expect(screen.getByText(/Этот день не входит в средние значения статистики/)).toBeTruthy();
    expect(await isDayIncomplete(db, TEST_USER, yesterday)).toBe(true);

    await fireEvent.press(
      screen.getByRole('button', { name: 'Снять отметку «записано не всё» с этого дня' }),
    );
    expect(await screen.findByTestId('mark-incomplete')).toBeTruthy();
    expect(screen.queryByTestId('incomplete-day')).toBeNull();
    expect(await isDayIncomplete(db, TEST_USER, yesterday)).toBe(false);
  });

  it('offers no mark for today or for a past day without entries', async () => {
    await entry(today, 600);
    await renderWithApp(<DiaryScreen />, db);
    expect(await screen.findByText('Суп')).toBeTruthy();
    expect(screen.getByText('Добавить заметку')).toBeTruthy();
    expect(screen.queryByTestId('mark-incomplete')).toBeNull();

    await fireEvent.press(screen.getByLabelText('Предыдущий день'));
    await waitFor(() => expect(screen.queryByText('Суп')).toBeNull());
    expect(screen.getByText('Добавить заметку')).toBeTruthy();
    expect(screen.queryByTestId('mark-incomplete')).toBeNull();
  });
});

describe('statistics without days logged only in part', () => {
  it('leaves a marked day out of the average and says so next to it', async () => {
    await entry(addDays(today, -1), 1700);
    await entry(addDays(today, -2), 500);
    await entry(addDays(today, -3), 1900);
    await setDayIncomplete(db, TEST_USER, addDays(today, -2), true);
    await renderWithApp(<StatsScreen />, db);

    expect(await screen.findByTestId('average-kcal')).toHaveTextContent('1800 ккал');
    expect(screen.getByText(/Учтены законченные дни с записями: 2\./)).toBeTruthy();
    expect(screen.getByTestId('incomplete-days')).toHaveTextContent(
      'Дней, где записано не всё: 1. В средние значения они не входят.',
    );
    // Still a logged day, with its number marked in the day list.
    expect(screen.getByText('Дней с записями: 3 из 7')).toBeTruthy();
    expect(screen.getByLabelText(/: 500 ккал, записано не всё$/)).toBeTruthy();
    expect(screen.getByText('500 ккал*')).toBeTruthy();
    expect(screen.getByText(/^\* За этот день записано не всё/)).toBeTruthy();

    await fireEvent.press(screen.getByRole('radio', { name: 'Белки по дням' }));
    expect(await screen.findByText('100 г*')).toBeTruthy();
    expect(screen.getAllByLabelText(/: 100 г белков, записано не всё$/)).toHaveLength(1);
  });

  it('shows no note while no day is marked', async () => {
    await entry(addDays(today, -1), 1700);
    await renderWithApp(<StatsScreen />, db);

    expect(await screen.findByTestId('average-kcal')).toHaveTextContent('1700 ккал');
    expect(screen.queryByTestId('incomplete-days')).toBeNull();
    expect(screen.queryByText(/^\* За этот день записано не всё/)).toBeNull();
  });
});
