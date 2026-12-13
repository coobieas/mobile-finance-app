import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';

import CalendarScreen from '@/app/calendar';
import { addMonths, monthGrid, monthOf, monthRange, monthTitle } from '@/features/calendar/model';
import { formatDay } from '@/lib/format';
import { addDays, toLocalDate } from '@/lib/local-date';
import { addActivity } from '@/repositories/activity';
import { addEntry } from '@/repositories/diary';
import { setDayIncomplete } from '@/repositories/incomplete-days';
import { setNote } from '@/repositories/notes';
import { saveProfile } from '@/repositories/profile';
import type { Db } from '@/repositories/types';
import { useSession } from '@/stores/session';

import { renderWithApp, TEST_USER } from '../test-utils/render';
import { resetRouterMock } from '../test-utils/router-mock';
import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));
jest.mock('expo-router', () => require('../test-utils/router-mock').routerMock());

describe('calendar model', () => {
  it('steps through months and years', () => {
    expect(monthOf('2026-12-07')).toBe('2026-12');
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
    expect(addMonths('2026-03', -14)).toBe('2025-01');
  });

  it('knows the last day of the month, leap years included', () => {
    expect(monthRange('2028-02')).toEqual({ first: '2028-02-01', last: '2028-02-29' });
    expect(monthRange('2026-02').last).toBe('2026-02-28');
    expect(monthRange('2026-12').last).toBe('2026-12-31');
  });

  it('lays the month out in weeks from Monday', () => {
    // 1 December 2026 is a Tuesday, the 31st a Thursday.
    const weeks = monthGrid('2026-12');
    expect(weeks).toHaveLength(5);
    expect(weeks[0]).toEqual([null, ...Array.from({ length: 6 }, (_, i) => `2026-12-0${i + 1}`)]);
    expect(weeks[4]).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      null,
      null,
      null,
    ]);
    // February 2027 starts on a Monday and fills exactly four weeks.
    expect(monthGrid('2027-02')).toHaveLength(4);
  });

  it('names the month in the nominative', () => {
    expect(monthTitle('2026-12', 'ru')).toBe('Декабрь 2026');
    expect(monthTitle('2027-05', 'ru')).toBe('Май 2027');
  });
});

describe('CalendarScreen', () => {
  let db: Db;

  beforeEach(async () => {
    db = await createTestDb();
    resetRouterMock();
    useSession.setState({ selectedDate: null });
  });

  afterEach(() => useSession.setState({ selectedDate: null }));

  it('shows the calories of each day and opens the day picked', async () => {
    const today = toLocalDate();
    // Another day of this month: yesterday, or tomorrow on the 1st.
    const other = today.endsWith('-01') ? addDays(today, 1) : addDays(today, -1);
    await addEntry(db, {
      userId: TEST_USER,
      localDate: other,
      eatenAt: new Date().toISOString(),
      meal: 'lunch',
      foodRef: null,
      name: 'Обед',
      grams: null,
      kcal: 1849.6,
      protein: 0,
      fat: 0,
      carbs: 0,
      method: 'manual',
    });
    await renderWithApp(<CalendarScreen />, db);

    expect(screen.getByText(monthTitle(monthOf(today), 'ru'))).toBeTruthy();
    const day = await screen.findByLabelText(`${formatDay(other, today, 'ru')}, 1850 ккал`);
    expect(screen.getByText('1850')).toBeTruthy();
    expect(
      screen.getByLabelText(`${formatDay(today, today, 'ru')}, нет записей, сегодня`),
    ).toBeTruthy();

    await fireEvent.press(day);
    expect(useSession.getState().selectedDate).toBe(other);
    expect(router.back).toHaveBeenCalled();
  });

  it('sums up the month like the stats average', async () => {
    const today = toLocalDate();
    const month = monthOf(addDays(today, -60));
    const { first } = monthRange(month);
    const log = (localDate: string, kcal: number) =>
      addEntry(db, {
        userId: TEST_USER,
        localDate,
        eatenAt: `${localDate}T12:00:00.000Z`,
        meal: 'lunch',
        foodRef: null,
        name: 'Обед',
        grams: null,
        kcal,
        protein: 0,
        fat: 0,
        carbs: 0,
        method: 'manual',
      });
    await log(first, 1800);
    await log(addDays(first, 1), 1500);
    await log(addDays(first, 1), 700);
    // Logged only in part: a logged day, but not part of the average.
    await log(addDays(first, 2), 300);
    await setDayIncomplete(db, TEST_USER, addDays(first, 2), true);
    jest.mocked(useLocalSearchParams).mockReturnValue({ date: first });
    await renderWithApp(<CalendarScreen />, db);

    await waitFor(() =>
      expect(screen.getByTestId('month-summary')).toHaveTextContent(
        'Дней с записями за месяц: 3. В среднем за законченный день: 2000 ккал.',
      ),
    );
    expect(screen.getByTestId('month-incomplete')).toHaveTextContent(
      'Дней, где записано не всё: 1. В средние значения они не входят.',
    );
    await fireEvent.press(screen.getByLabelText('Предыдущий месяц'));
    await waitFor(() =>
      expect(screen.getByTestId('month-summary')).toHaveTextContent('В этом месяце записей нет.'),
    );
    expect(screen.queryByTestId('month-incomplete')).toBeNull();
  });

  it('marks days over the norm and counts the finished ones', async () => {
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
    const today = toLocalDate();
    const { first } = monthRange(monthOf(addDays(today, -60)));
    const log = (localDate: string, kcal: number) =>
      addEntry(db, {
        userId: TEST_USER,
        localDate,
        eatenAt: `${localDate}T12:00:00.000Z`,
        meal: 'lunch',
        foodRef: null,
        name: 'Обед',
        grams: null,
        kcal,
        protein: 0,
        fat: 0,
        carbs: 0,
        method: 'manual',
      });
    await log(first, 2000.4);
    await log(addDays(first, 1), 2350);
    await log(addDays(first, 2), 1700);
    // Logged only in part: marked, but not counted with the finished days.
    await log(addDays(first, 3), 2600);
    await setDayIncomplete(db, TEST_USER, addDays(first, 3), true);
    jest.mocked(useLocalSearchParams).mockReturnValue({ date: first });
    await renderWithApp(<CalendarScreen />, db);

    const day = (d: string) => formatDay(d, today, 'ru');
    expect(
      await screen.findByLabelText(`${day(addDays(first, 1))}, 2350 ккал, больше нормы`),
    ).toBeTruthy();
    expect(screen.getByLabelText(`${day(first)}, 2000 ккал`)).toBeTruthy();
    expect(
      screen.getByLabelText(`${day(addDays(first, 3))}, 2600 ккал, больше нормы`),
    ).toBeTruthy();
    await waitFor(() =>
      expect(screen.getByTestId('month-over')).toHaveTextContent(
        'Законченных дней больше нормы (2000 ккал): 1 из 3.',
      ),
    );
  });

  it('marks nothing over the norm without a profile', async () => {
    const today = toLocalDate();
    const { first } = monthRange(monthOf(addDays(today, -60)));
    await addEntry(db, {
      userId: TEST_USER,
      localDate: first,
      eatenAt: `${first}T12:00:00.000Z`,
      meal: 'lunch',
      foodRef: null,
      name: 'Обед',
      grams: null,
      kcal: 9000,
      protein: 0,
      fat: 0,
      carbs: 0,
      method: 'manual',
    });
    jest.mocked(useLocalSearchParams).mockReturnValue({ date: first });
    await renderWithApp(<CalendarScreen />, db);
    expect(
      await screen.findByLabelText(`${formatDay(first, today, 'ru')}, 9000 ккал`),
    ).toBeTruthy();
    expect(screen.queryByTestId('month-over')).toBeNull();
  });

  it('marks days with a workout and counts them', async () => {
    const today = toLocalDate();
    const { first } = monthRange(monthOf(addDays(today, -40)));
    await addActivity(db, TEST_USER, addDays(first, 2), { name: 'Бег', kcal: 300, minutes: 30 });
    await addActivity(db, TEST_USER, addDays(first, 2), { name: 'Йога', kcal: 120, minutes: null });
    await addActivity(db, TEST_USER, addDays(first, 5), { name: 'Бег', kcal: 280, minutes: 30 });
    jest.mocked(useLocalSearchParams).mockReturnValue({ date: first });
    await renderWithApp(<CalendarScreen />, db);

    expect(
      await screen.findByLabelText(
        `${formatDay(addDays(first, 2), today, 'ru')}, нет записей, активность 420 ккал`,
      ),
    ).toBeTruthy();
    expect(screen.getAllByTestId('activity-dot')).toHaveLength(2);
    expect(screen.getByTestId('month-activity')).toHaveTextContent(
      'Дней с тренировками за месяц: 2.',
    );
    await fireEvent.press(screen.getByLabelText('Предыдущий месяц'));
    await waitFor(() => expect(screen.queryByTestId('month-activity')).toBeNull());
  });

  it('marks days with a note', async () => {
    const today = toLocalDate();
    const month = monthOf(addDays(today, -40));
    const { first } = monthRange(month);
    const day = addDays(first, 4);
    await setNote(db, TEST_USER, day, 'Гости');
    jest.mocked(useLocalSearchParams).mockReturnValue({ date: first });
    await renderWithApp(<CalendarScreen />, db);

    expect(
      await screen.findByLabelText(`${formatDay(day, today, 'ru')}, нет записей, есть заметка`),
    ).toBeTruthy();
    expect(screen.getAllByTestId('note-dot')).toHaveLength(1);
  });

  it('has no average for a month with only today, which is still going', async () => {
    const today = toLocalDate();
    await addEntry(db, {
      userId: TEST_USER,
      localDate: today,
      eatenAt: new Date().toISOString(),
      meal: 'lunch',
      foodRef: null,
      name: 'Обед',
      grams: null,
      kcal: 900,
      protein: 0,
      fat: 0,
      carbs: 0,
      method: 'manual',
    });
    await renderWithApp(<CalendarScreen />, db);
    await waitFor(() =>
      expect(screen.getByTestId('month-summary')).toHaveTextContent('Дней с записями за месяц: 1.'),
    );
  });

  it('starts at the month of the day open in the diary and goes back to today', async () => {
    const today = toLocalDate();
    const past = addDays(today, -60);
    jest.mocked(useLocalSearchParams).mockReturnValue({ date: past });
    await renderWithApp(<CalendarScreen />, db);

    expect(screen.getByText(monthTitle(monthOf(past), 'ru'))).toBeTruthy();
    expect(
      screen.getByLabelText(`${formatDay(past, today, 'ru')}, нет записей`).props
        .accessibilityState,
    ).toEqual({ selected: true });

    await fireEvent.press(screen.getByLabelText('Следующий месяц'));
    expect(screen.getByText(monthTitle(addMonths(monthOf(past), 1), 'ru'))).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Предыдущий месяц'));
    await fireEvent.press(screen.getByLabelText('Предыдущий месяц'));
    expect(screen.getByText(monthTitle(addMonths(monthOf(past), -1), 'ru'))).toBeTruthy();

    await fireEvent.press(screen.getByText('Сегодня'));
    expect(useSession.getState().selectedDate).toBeNull();
    expect(router.back).toHaveBeenCalled();
  });
});
