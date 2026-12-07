import { fireEvent, screen } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';

import CalendarScreen from '@/app/calendar';
import { addMonths, monthGrid, monthOf, monthRange, monthTitle } from '@/features/calendar/model';
import { formatDay } from '@/lib/format';
import { addDays, toLocalDate } from '@/lib/local-date';
import { addEntry } from '@/repositories/diary';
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
