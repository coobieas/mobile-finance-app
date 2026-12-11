import { screen } from '@testing-library/react-native';

import ProfileScreen from '@/app/profile';
import { formatDayMonth } from '@/lib/format';
import { addDays, toLocalDate } from '@/lib/local-date';
import { goalForecast, weightTrend } from '@/features/profile/trend';
import { saveProfile, type ProfileInput } from '@/repositories/profile';
import type { Db } from '@/repositories/types';
import { setWeightForDay } from '@/repositories/weight';

import { renderWithApp, TEST_USER } from '../test-utils/render';
import { resetRouterMock } from '../test-utils/router-mock';
import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));
jest.mock('expo-router', () => require('../test-utils/router-mock').routerMock());

const DAY = '2027-01-28';
const w = (daysAgo: number, weightKg: number) => ({ localDate: addDays(DAY, -daysAgo), weightKg });
const goal = (remainingKg: number) => ({
  targetKg: 70,
  remainingKg,
  reached: remainingKg === 0,
  donePercent: null,
  startKg: null,
});

describe('weight pace', () => {
  it('is the slope of the last four weeks, in kg per week', () => {
    const logs = [w(0, 78.8), w(7, 79.2), w(14, 79.6), w(21, 80)];
    expect(weightTrend(logs, DAY)).toBeCloseTo(-0.4);
    // Older weighings do not count.
    expect(weightTrend([...logs, w(40, 90)], DAY)).toBeCloseTo(-0.4);
  });

  it('is not thrown off by one heavy morning', () => {
    const logs = [w(0, 79), w(3, 79.1), w(6, 80.5), w(9, 79.4), w(12, 79.5), w(15, 79.6)];
    expect(weightTrend(logs, DAY)).toBeCloseTo(-0.24, 1);
  });

  it('needs three weighings at least ten days apart', () => {
    expect(weightTrend([w(0, 79), w(20, 80)], DAY)).toBeNull();
    expect(weightTrend([w(0, 79), w(4, 79.5), w(9, 80)], DAY)).toBeNull();
    expect(weightTrend([w(0, 79), w(5, 79.5), w(10, 80)], DAY)).toBeCloseTo(-0.7);
    expect(weightTrend([w(0, 79), w(5, 79.5), w(27, 80), w(28, 81)], DAY)).not.toBeNull();
    expect(weightTrend([w(0, 79), w(5, 79.5), w(28, 81)], DAY)).toBeNull();
  });
});

describe('goal forecast', () => {
  it('names the day the target is reached at this pace, from the last weighing', () => {
    expect(goalForecast(goal(4), 'lose', -0.5, DAY)).toEqual({
      kind: 'date',
      date: addDays(DAY, 56),
    });
    expect(goalForecast(goal(1), 'gain', 0.25, DAY)).toEqual({
      kind: 'date',
      date: addDays(DAY, 28),
    });
  });

  it('says when the weight does not move toward the target, or too slowly', () => {
    expect(goalForecast(goal(4), 'lose', 0.2, DAY)).toEqual({ kind: 'not_closer' });
    expect(goalForecast(goal(4), 'lose', -0.02, DAY)).toEqual({ kind: 'not_closer' });
    expect(goalForecast(goal(4), 'gain', -0.3, DAY)).toEqual({ kind: 'not_closer' });
    expect(goalForecast(goal(30), 'lose', -0.5, DAY)).toEqual({ kind: 'far' });
  });

  it('has nothing to say without a target or a pace', () => {
    expect(goalForecast(null, 'lose', -0.5, DAY)).toBeNull();
    expect(goalForecast(goal(0), 'lose', -0.5, DAY)).toBeNull();
    expect(goalForecast(goal(4), 'maintain', -0.5, DAY)).toBeNull();
    expect(goalForecast(goal(4), 'lose', null, DAY)).toBeNull();
  });

  it('writes the day with the year only when it is another year', () => {
    expect(formatDayMonth('2027-03-20', DAY, 'ru')).toBe('20 марта');
    expect(formatDayMonth('2028-03-20', DAY, 'ru')).toBe('20 марта 2028 г.');
  });
});

describe('pace and forecast in the profile', () => {
  const today = toLocalDate();
  const [y, m, d] = today.split('-');
  const base: ProfileInput = {
    userId: TEST_USER,
    sex: 'female',
    birthDate: `${Number(y) - 35}-${m}-${d}`,
    heightCm: 168,
    activityLevel: 'light',
    goal: 'lose',
    targetWeightKg: 76,
    targetKcal: 1800,
    proteinG: 110,
    fatG: 60,
    carbsG: 200,
    macrosCustom: false,
  };
  let db: Db;

  beforeEach(async () => {
    db = await createTestDb();
    jest.clearAllMocks();
    resetRouterMock();
  });

  const weigh = async (entries: [number, number][]) => {
    for (const [daysAgo, kg] of entries) {
      await setWeightForDay(db, TEST_USER, kg, addDays(today, -daysAgo));
    }
  };

  it('shows the pace and the day the target would be reached', async () => {
    await saveProfile(db, base);
    await weigh([
      [21, 81.2],
      [14, 80.8],
      [7, 80.4],
      [0, 80],
    ]);
    await renderWithApp(<ProfileScreen />, db);

    expect(await screen.findByTestId('weight-pace')).toHaveTextContent(
      'Темп за 4 недели: −0,4 кг в неделю',
    );
    // 4 kg left at 0.4 kg a week: ten weeks after the last weighing.
    const date = formatDayMonth(addDays(today, 70), today, 'ru');
    expect(screen.getByTestId('weight-forecast')).toHaveTextContent(
      `В таком темпе цель будет достигнута примерно к ${date}`,
    );
    expect(screen.getByText(/Это примерная оценка/)).toBeTruthy();
  });

  it('says when the weight is not getting closer to the target', async () => {
    await saveProfile(db, base);
    await weigh([
      [20, 80],
      [10, 80.1],
      [0, 80],
    ]);
    await renderWithApp(<ProfileScreen />, db);

    expect(await screen.findByTestId('weight-pace')).toHaveTextContent(
      'За 4 недели вес почти не изменился',
    );
    expect(screen.getByTestId('weight-forecast')).toHaveTextContent(
      'Сейчас вес не приближается к цели',
    );
    expect(screen.queryByText(/Это примерная оценка/)).toBeNull();
  });

  it('shows only the pace without a target', async () => {
    await saveProfile(db, { ...base, goal: 'maintain', targetWeightKg: null });
    await weigh([
      [14, 80],
      [7, 80.3],
      [0, 80.6],
    ]);
    await renderWithApp(<ProfileScreen />, db);

    expect(await screen.findByTestId('weight-pace')).toHaveTextContent(
      'Темп за 4 недели: +0,3 кг в неделю',
    );
    expect(screen.queryByTestId('weight-forecast')).toBeNull();
  });

  it('explains what it needs while there are too few weighings', async () => {
    await saveProfile(db, base);
    await weigh([
      [3, 80.4],
      [0, 80],
    ]);
    await renderWithApp(<ProfileScreen />, db);

    expect(await screen.findByTestId('weight-trend-hint')).toHaveTextContent(
      /хотя бы три взвешивания/,
    );
    expect(screen.queryByTestId('weight-pace')).toBeNull();
  });
});
