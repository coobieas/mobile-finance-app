/**
 * @jest-environment node
 */
import {
  barScale,
  eatingWindow,
  fillPeriod,
  incompleteDates,
  kcalRange,
  metricTarget,
  mealShares,
  periodRange,
  previousPeriodRange,
  streak,
  summarize,
  topFoods,
  weightChart,
  weekBudget,
  weekdayAverages,
  weeklyAverages,
  weekStart,
  withoutDays,
} from '@/features/stats/model';
import { formatShortDate, formatShortDay, weekdayName } from '@/lib/format';
import { addEntry, deleteEntry, listDailyTotals } from '@/repositories/diary';
import { setDayIncomplete } from '@/repositories/incomplete-days';
import type { DayTotals } from '@/repositories/diary';
import type { Db } from '@/repositories/types';
import { deleteWeight, listWeightsBetween, setWeightForDay } from '@/repositories/weight';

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
    expect(summary).toEqual({
      loggedDays: 1,
      average: null,
      averagedDays: 0,
      incompleteDays: 0,
    });
  });

  it('leaves days logged only in part out of the average, but not out of logged days', () => {
    const days = fillPeriod(
      [
        day('2026-11-30', 1800),
        { ...day('2026-12-01', 600), incomplete: true },
        day('2026-12-02', 2200),
        { ...day(TODAY, 500), incomplete: true }, // today is not averaged anyway
      ],
      TODAY,
      '7',
    );
    const summary = summarize(days, TODAY);
    expect(summary).toMatchObject({ loggedDays: 4, averagedDays: 2, incompleteDays: 1 });
    expect(summary.average?.kcal).toBe(2000);
    expect([...incompleteDates(days)]).toEqual([TODAY, '2026-12-01']);

    const onlyPartial = summarize([{ ...day('2026-12-02', 700), incomplete: true }], TODAY);
    expect(onlyPartial).toMatchObject({ average: null, averagedDays: 0, incompleteDays: 1 });
  });

  it('drops the entries of given days', () => {
    const entries = [
      { localDate: '2026-12-01', kcal: 300 },
      { localDate: '2026-12-02', kcal: 500 },
    ];
    expect(withoutDays(entries, new Set(['2026-12-01']))).toEqual([entries[1]]);
    expect(withoutDays(entries, new Set())).toEqual(entries);
  });

  it('keeps the target mark in place unless a day goes past the scale', () => {
    expect(barScale([day(TODAY, 1500)], 2000)).toBe(2500);
    expect(barScale([day(TODAY, 3000)], 2000)).toBe(3000);
  });

  it('scales macro bars by grams against the macro target', () => {
    const profile = { targetKcal: 2000, proteinG: 110, fatG: 60, carbsG: 220 };
    expect(metricTarget(profile, 'kcal')).toBe(2000);
    expect(metricTarget(profile, 'protein')).toBe(110);
    expect(metricTarget(profile, 'carbs')).toBe(220);
    // day(…, 3000) has 150 g of protein: past 110 × 1.25, so the scale reaches it.
    expect(barScale([day(TODAY, 3000)], 110, 'protein')).toBe(150);
    expect(barScale([day(TODAY, 1000)], 60, 'fat')).toBe(75);
  });

  it('formats a compact day label', () => {
    expect(formatShortDay(TODAY, 'ru')).toBe('3 дек., чт');
    expect(formatShortDate('2026-11-30', 'ru')).toBe('30 нояб.');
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

  it('flags the days marked as logged only in part', async () => {
    await add('u1', '2026-12-01', 700);
    await add('u1', '2026-12-02', 1900);
    await setDayIncomplete(db, 'u1', '2026-12-01', true);
    await setDayIncomplete(db, 'u1', '2026-12-02', true);
    await setDayIncomplete(db, 'u1', '2026-12-02', false);
    await setDayIncomplete(db, 'u2', '2026-12-02', true);
    // A marked day without entries has no totals to flag.
    await setDayIncomplete(db, 'u1', '2026-11-30', true);

    const totals = await listDailyTotals(db, 'u1', '2026-11-27', TODAY);
    expect(totals.map((d) => [d.localDate, d.incomplete ?? false])).toEqual([
      ['2026-12-01', true],
      ['2026-12-02', false],
    ]);
  });
});

describe('weightChart', () => {
  const w = (localDate: string, weightKg: number) => ({ localDate, weightKg });

  it('places weights across the period on round ticks around them', () => {
    const chart = weightChart(
      [w('2026-12-03', 79.8), w('2026-11-03', 82.6), w('2026-11-18', 81)],
      '2026-11-03',
      TODAY,
    );
    expect(chart?.ticks).toEqual([79, 80, 81, 82, 83]);
    expect(chart?.change).toBe(-2.8);
    expect(chart?.points.map((p) => p.localDate)).toEqual(['2026-11-03', '2026-11-18', TODAY]);
    expect(chart?.points.map((p) => p.x)).toEqual([0, 0.5, 1]);
    expect(chart?.points[0]?.y).toBeCloseTo(0.9);
    expect(chart?.points[2]?.y).toBeCloseTo(0.2);
  });

  it('uses finer ticks for a small change and centres a flat line', () => {
    expect(
      weightChart([w('2026-12-01', 64.5), w(TODAY, 64.9)], '2026-11-27', TODAY)?.ticks,
    ).toEqual([64.4, 64.6, 64.8, 65]);
    const flat = weightChart([w('2026-12-01', 70), w(TODAY, 70)], '2026-11-27', TODAY);
    expect(flat?.ticks).toEqual([69.8, 70, 70.2]);
    expect(flat?.points.map((p) => p.y)).toEqual([0.5, 0.5]);
    expect(flat?.change).toBe(0);
  });

  it('stretches the scale to a near target and draws it, but not a far one', () => {
    const weights = [w('2026-12-01', 64.5), w(TODAY, 64.9)];
    const near = weightChart(weights, '2026-11-27', TODAY, 63);
    expect(near?.ticks).toEqual([63, 64, 65]);
    expect(near?.target).toBe(0);
    expect(near?.points[1]?.y).toBeCloseTo(0.95);

    const far = weightChart(weights, '2026-11-27', TODAY, 55);
    expect(far?.ticks).toEqual([64.4, 64.6, 64.8, 65]);
    expect(far?.target).toBeNull();
    expect(weightChart(weights, '2026-11-27', TODAY)?.target).toBeNull();
  });

  it('needs two weights inside the period', () => {
    expect(weightChart([w(TODAY, 70)], '2026-11-27', TODAY)).toBeNull();
    expect(weightChart([w('2026-11-01', 71), w(TODAY, 70)], '2026-11-27', TODAY)).toBeNull();
  });
});

describe('listWeightsBetween', () => {
  it('returns live weights of the range, oldest first', async () => {
    const db = await createTestDb();
    await setWeightForDay(db, 'u1', 81, '2026-11-26');
    await setWeightForDay(db, 'u1', 80.4, TODAY);
    await setWeightForDay(db, 'u1', 80.8, '2026-11-30');
    const removed = await setWeightForDay(db, 'u1', 80.6, '2026-12-01');
    await deleteWeight(db, removed.id);
    await setWeightForDay(db, 'u2', 60, '2026-12-02');

    const rows = await listWeightsBetween(db, 'u1', '2026-11-27', TODAY);
    expect(rows.map((r) => [r.localDate, r.weightKg])).toEqual([
      ['2026-11-30', 80.8],
      [TODAY, 80.4],
    ]);
  });
});

describe('streak', () => {
  const today = '2026-12-04';

  it('counts the days in a row up to today and the longest run', () => {
    const dates = ['2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23', '2026-12-02'];
    expect(streak([...dates, '2026-12-03', today], today)).toEqual({
      current: 3,
      best: 4,
      loggedToday: true,
    });
  });

  it('keeps the streak while today has no entries yet, and breaks it after a missed day', () => {
    expect(streak(['2026-12-02', '2026-12-03'], today)).toEqual({
      current: 2,
      best: 2,
      loggedToday: false,
    });
    expect(streak(['2026-12-01', '2026-12-02'], today)).toEqual({
      current: 0,
      best: 2,
      loggedToday: false,
    });
    expect(streak([], today)).toEqual({ current: 0, best: 0, loggedToday: false });
  });

  it('counts across a month end and ignores repeated days', () => {
    expect(streak(['2026-11-30', '2026-12-01', '2026-12-01'], '2026-12-01')).toMatchObject({
      current: 2,
      best: 2,
    });
  });
});

describe('topFoods', () => {
  const e = (name: string, kcal: number, foodRef: string | null = null, protein = 0) => ({
    foodRef,
    name,
    kcal,
    protein,
  });

  it('adds up a food by its reference and the rest by name, biggest first', () => {
    const result = topFoods([
      e('Гречка', 300, 'food:1'),
      e('Быстрые калории', 150),
      e('Гречка отварная', 330, 'food:1'), // renamed since: the latest name is shown
      e('Борщ', 200),
      e('  БОРЩ ', 220),
      e('Ёжики', 0), // nothing to add
    ]);
    expect(result.total).toBe(1200);
    expect(result.items).toEqual([
      { key: 'food:1', name: 'Гречка отварная', value: 630, share: 0.525, entries: 2 },
      { key: 'name:борщ', name: '  БОРЩ ', value: 420, share: 0.35, entries: 2 },
      {
        key: 'name:быстрые калории',
        name: 'Быстрые калории',
        value: 150,
        share: 0.125,
        entries: 1,
      },
    ]);
  });

  it('keeps the top of the list and shares of the whole period', () => {
    const result = topFoods(
      ['А', 'Б', 'В', 'Г', 'Д', 'Е', 'Ж'].map((name, i) => e(name, 100 * (i + 1))),
    );
    expect(result.items.map((f) => f.name)).toEqual(['Ж', 'Е', 'Д', 'Г', 'В']);
    expect(result.items[0]?.share).toBeCloseTo(700 / 2800);
    expect(topFoods([e('Ж', 100), e('А', 100)], 1).items.map((f) => f.name)).toEqual(['А']);
    expect(topFoods([])).toEqual({ items: [], total: 0 });
  });

  it('ranks by protein, leaving out entries without it', () => {
    const entries = [
      e('Торт', 900, null, 8),
      e('Творог 5%', 242, 'food:2', 34),
      e('Куриная грудка', 165, 'food:3', 31),
      e('Творог 5%', 121, 'food:2', 17),
      e('Быстрые калории', 300), // no protein known
    ];
    const result = topFoods(entries, undefined, 'protein');
    expect(result.total).toBe(90);
    expect(result.items.map((f) => [f.name, f.value, f.entries])).toEqual([
      ['Творог 5%', 51, 2],
      ['Куриная грудка', 31, 1],
      ['Торт', 8, 1],
    ]);
    expect(result.items[0]?.share).toBeCloseTo(51 / 90);
    // The same entries by calories.
    expect(topFoods(entries).items[0]?.name).toBe('Торт');
  });
});

describe('mealShares', () => {
  it('splits the calories by meal, in the diary order', () => {
    expect(
      mealShares([
        { meal: 'dinner', kcal: 600 },
        { meal: 'breakfast', kcal: 300 },
        { meal: 'dinner', kcal: 300 },
        { meal: 'snack', kcal: 0 },
      ]),
    ).toEqual([
      { meal: 'breakfast', kcal: 300, share: 0.25 },
      { meal: 'lunch', kcal: 0, share: 0 },
      { meal: 'dinner', kcal: 900, share: 0.75 },
      { meal: 'snack', kcal: 0, share: 0 },
    ]);
  });

  it('has nothing to say without calories', () => {
    expect(mealShares([])).toBeNull();
    expect(mealShares([{ meal: 'lunch', kcal: 0 }])).toBeNull();
  });
});

describe('weekdayAverages', () => {
  const day = (localDate: string, kcal: number, entries = 1): DayTotals => ({
    localDate,
    kcal,
    protein: 0,
    fat: 0,
    carbs: 0,
    entries,
  });
  const today = '2026-12-07'; // a Monday

  it('averages finished days with entries for each weekday, Monday first', () => {
    const result = weekdayAverages(
      [
        day('2026-12-07', 900), // today: still going
        day('2026-12-06', 2500), // Sunday
        day('2026-12-01', 1500), // Tuesday
        day('2026-11-30', 2000), // Monday
        day('2026-11-28', 0, 0), // Saturday without entries
        day('2026-11-23', 1800), // Monday
        { ...day('2026-11-16', 400), incomplete: true }, // Monday logged only in part
      ],
      today,
    );
    expect(result?.map((d) => d.weekday)).toEqual([1, 2, 3, 4, 5, 6, 0]);
    expect(result?.[0]).toEqual({ weekday: 1, kcal: 1900, days: 2 });
    expect(result?.[1]).toEqual({ weekday: 2, kcal: 1500, days: 1 });
    expect(result?.[5]).toEqual({ weekday: 6, kcal: null, days: 0 });
    expect(result?.[6]).toEqual({ weekday: 0, kcal: 2500, days: 1 });
  });

  it('has nothing to compare with a single weekday', () => {
    expect(weekdayAverages([day('2026-11-30', 2000), day('2026-11-23', 1800)], today)).toBeNull();
    expect(weekdayAverages([], today)).toBeNull();
  });

  it('names the days in Russian', () => {
    expect(weekdayName(1, 'ru', 'short')).toBe('пн');
    expect(weekdayName(0, 'ru', 'long')).toBe('воскресенье');
  });
});

describe('previousPeriodRange', () => {
  it('is the same number of days right before the period', () => {
    expect(periodRange('2026-12-07', '7')).toEqual({ from: '2026-12-01', to: '2026-12-07' });
    expect(previousPeriodRange('2026-12-07', '7')).toEqual({
      from: '2026-11-24',
      to: '2026-11-30',
    });
    expect(previousPeriodRange('2026-12-07', '30')).toEqual({
      from: '2026-10-09',
      to: '2026-11-07',
    });
  });
});

describe('weeklyAverages', () => {
  const day = (localDate: string, kcal: number, entries = 1): DayTotals => ({
    localDate,
    kcal,
    protein: 0,
    fat: 0,
    carbs: 0,
    entries,
  });
  const today = '2026-12-08'; // a Tuesday

  it('averages finished days with entries of each calendar week, newest first', () => {
    const days = fillPeriod(
      [
        day('2026-12-08', 700), // today: still going
        day('2026-12-07', 2100), // Monday of this week
        day('2026-12-06', 2400), // Sunday of last week
        day('2026-12-01', 1600),
        day('2026-11-29', 0, 0),
        { ...day('2026-11-27', 300), incomplete: true }, // logged only in part
        day('2026-11-20', 1800), // Friday, two weeks back
      ],
      today,
      '30',
    );
    const result = weeklyAverages(days, today);
    expect(result?.map((w) => [w.from, w.to, w.kcal, w.days])).toEqual([
      ['2026-12-07', '2026-12-08', 2100, 1],
      ['2026-11-30', '2026-12-06', 2000, 2],
      ['2026-11-23', '2026-11-29', null, 0],
      ['2026-11-16', '2026-11-22', 1800, 1],
      // The period starts on Monday 9 November: the 30th day back.
      ['2026-11-09', '2026-11-15', null, 0],
    ]);
  });

  it('starts the first week where the period starts', () => {
    const days = fillPeriod([day('2026-11-12', 1500), day('2026-12-02', 1700)], '2026-12-10', '30');
    const result = weeklyAverages(days, '2026-12-10');
    expect(result?.at(-1)).toEqual({ from: '2026-11-11', to: '2026-11-15', kcal: 1500, days: 1 });
  });

  it('has no trend with a single week of entries', () => {
    const days = fillPeriod([day('2026-12-01', 2000), day('2026-12-03', 1800)], today, '30');
    expect(weeklyAverages(days, today)).toBeNull();
    // Today alone does not count.
    const withToday = fillPeriod([day('2026-12-08', 900), day('2026-12-02', 1800)], today, '30');
    expect(weeklyAverages(withToday, today)).toBeNull();
    expect(weeklyAverages([], today)).toBeNull();
  });
});

describe('this week', () => {
  const day = (localDate: string, kcal: number, entries = 1) => ({
    localDate,
    kcal,
    protein: 0,
    fat: 0,
    carbs: 0,
    entries,
  });

  it('starts on Monday', () => {
    expect(weekStart('2026-12-07')).toBe('2026-12-07'); // Monday
    expect(weekStart('2026-12-09')).toBe('2026-12-07');
    expect(weekStart('2026-12-13')).toBe('2026-12-07'); // Sunday
    expect(weekStart('2027-01-01')).toBe('2026-12-28'); // across the new year
  });

  it('adds up Monday to today against seven days of the norm', () => {
    const totals = [day('2026-12-06', 3000), day('2026-12-07', 2100), day('2026-12-09', 450)];
    expect(weekBudget(totals, '2026-12-09', 2000)).toEqual({
      from: '2026-12-07',
      to: '2026-12-13',
      eaten: 2550,
      budget: 14000,
      // Tuesday has no entries; today does not count as empty while it goes on.
      emptyDays: 1,
      incompleteDays: 0,
    });
    const partly = [{ ...day('2026-12-07', 900), incomplete: true }, day('2026-12-09', 450)];
    expect(weekBudget(partly, '2026-12-09', 2000)).toMatchObject({
      eaten: 1350,
      emptyDays: 1,
      incompleteDays: 1,
    });
    expect(weekBudget([], '2026-12-07', 1800)).toMatchObject({ eaten: 0, emptyDays: 0 });
  });
});

describe('eatingWindow', () => {
  const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute);
  const logged = (localDate: string, eaten: Date, created = eaten) => ({
    localDate,
    eatenAt: eaten.toISOString(),
    createdAt: created.toISOString(),
  });

  it('averages the first and last entry of finished days logged on their own day', () => {
    const entries = [
      logged('2026-12-01', at(1, 20)),
      logged('2026-12-01', at(1, 8)),
      logged('2026-12-02', at(2, 9)),
      logged('2026-12-02', at(2, 19)),
      logged('2026-12-02', at(2, 21)),
      logged('2026-12-03', at(3, 7, 30)),
      // Added to 2 December the day after: midday stands in for its time.
      logged('2026-12-02', at(2, 12), at(3, 9)),
      // Today is still going.
      logged('2026-12-04', at(4, 6)),
    ];
    expect(eatingWindow(entries, '2026-12-04')).toEqual({
      firstMinute: Math.round((8 * 60 + 9 * 60 + 7 * 60 + 30) / 3),
      lastMinute: Math.round((20 * 60 + 21 * 60 + 7 * 60 + 30) / 3),
      days: 3,
    });
  });

  it('waits for three finished days', () => {
    const entries = [logged('2026-12-01', at(1, 8)), logged('2026-12-02', at(2, 8))];
    expect(eatingWindow(entries, '2026-12-04')).toBeNull();
  });
});

describe('kcalRange', () => {
  const d = (localDate: string, kcal: number, extra: Partial<DayTotals> = {}): DayTotals => ({
    localDate,
    kcal,
    protein: 0,
    fat: 0,
    carbs: 0,
    entries: 1,
    ...extra,
  });
  const today = '2026-12-12';

  it('finds the lightest and heaviest averaged days, the latest of equal ones', () => {
    expect(
      kcalRange(
        [
          d('2026-12-05', 1800),
          d('2026-12-06', 1500.2),
          d('2026-12-07', 2200),
          d('2026-12-08', 1499.8),
          d('2026-12-09', 900, { incomplete: true }),
          d('2026-12-10', 0, { entries: 0 }),
          d(today, 3000),
        ],
        today,
      ),
    ).toEqual({
      min: { localDate: '2026-12-08', kcal: 1499.8 },
      max: { localDate: '2026-12-07', kcal: 2200 },
    });
  });

  it('gives nothing below two different days', () => {
    expect(kcalRange([d('2026-12-05', 1800)], today)).toBeNull();
    expect(kcalRange([d('2026-12-05', 1800), d('2026-12-06', 1800.2)], today)).toBeNull();
  });
});
