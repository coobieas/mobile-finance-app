/**
 * @jest-environment node
 */
import { barScale, fillPeriod, periodRange, summarize } from '@/features/stats/model';
import { formatShortDay } from '@/lib/format';
import { addEntry, deleteEntry, listDailyTotals } from '@/repositories/diary';
import type { DayTotals } from '@/repositories/diary';
import type { Db } from '@/repositories/types';

import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));

const TODAY = '2026-12-03';
const day = (localDate: string, kcal: number, entries = 1): DayTotals => ({
  localDate,
  kcal,
  protein: kcal / 20,
  fat: kcal / 40,
  carbs: kcal / 8,
  entries,
});

describe('statistics model', () => {
  it('covers the period that ends today', () => {
    expect(periodRange(TODAY, '7')).toEqual({ from: '2026-11-27', to: TODAY });
    expect(periodRange(TODAY, '30')).toEqual({ from: '2026-11-04', to: TODAY });
  });

  it('fills days without entries, newest first', () => {
    const days = fillPeriod([day('2026-11-29', 1800), day(TODAY, 900)], TODAY, '7');
    expect(days.map((d) => d.localDate)).toEqual([
      '2026-12-03',
      '2026-12-02',
      '2026-12-01',
      '2026-11-30',
      '2026-11-29',
      '2026-11-28',
      '2026-11-27',
    ]);
    expect(days[0].kcal).toBe(900);
    expect(days[1]).toMatchObject({ kcal: 0, entries: 0 });
    expect(days[4].kcal).toBe(1800);
  });

  it('averages finished days with entries only', () => {
    const days = fillPeriod(
      [day('2026-11-30', 1800), day('2026-12-02', 2200), day(TODAY, 500)],
      TODAY,
      '7',
    );
    const summary = summarize(days, TODAY);
    expect(summary).toMatchObject({ loggedDays: 3, averagedDays: 2 });
    expect(summary.average).toEqual({ kcal: 2000, protein: 100, fat: 50, carbs: 250 });
  });

  it('has no average before the first finished day', () => {
    const summary = summarize(fillPeriod([day(TODAY, 500)], TODAY, '7'), TODAY);
    expect(summary).toEqual({ loggedDays: 1, average: null, averagedDays: 0 });
  });

  it('keeps the target mark in place unless a day goes past the scale', () => {
    expect(barScale([day(TODAY, 1500)], 2000)).toBe(2500);
    expect(barScale([day(TODAY, 3000)], 2000)).toBe(3000);
  });

  it('formats a compact day label', () => {
    expect(formatShortDay(TODAY, 'ru')).toBe('3 дек., чт');
  });
});

describe('listDailyTotals', () => {
  let db: Db;
  beforeEach(async () => {
    db = await createTestDb();
  });

  const add = (userId: string, localDate: string, kcal: number) =>
    addEntry(db, {
      userId,
      localDate,
      eatenAt: `${localDate}T09:00:00.000Z`,
      meal: 'breakfast',
      foodRef: null,
      name: 'Еда',
      grams: null,
      kcal,
      protein: 10,
      fat: 5.5,
      carbs: 20,
      method: 'manual',
    });

  it('sums each day in the range, without deleted entries or other users', async () => {
    await add('u1', '2026-11-26', 999); // before the range
    await add('u1', '2026-11-27', 400);
    await add('u1', '2026-11-27', 600);
    const removed = await add('u1', '2026-12-01', 700);
    await deleteEntry(db, removed.id);
    await add('u2', '2026-12-02', 1500);
    await add('u1', TODAY, 300);

    expect(await listDailyTotals(db, 'u1', '2026-11-27', TODAY)).toEqual([
      { localDate: '2026-11-27', kcal: 1000, protein: 20, fat: 11, carbs: 40, entries: 2 },
      { localDate: TODAY, kcal: 300, protein: 10, fat: 5.5, carbs: 20, entries: 1 },
    ]);
  });
});
