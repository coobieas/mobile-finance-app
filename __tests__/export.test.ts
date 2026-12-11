import type { DiaryEntry, WeightLog } from '@/db/schema';
import {
  dayRows,
  daysCsv,
  entriesCsv,
  exportFileName,
  exportRange,
  toCsv,
  type ExportLabels,
} from '@/features/export/model';
import {
  addEntry,
  deleteEntry,
  listEntriesBetween,
  type NewDiaryEntry,
} from '@/repositories/diary';

import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));

const labels: ExportLabels = {
  date: 'Дата',
  meal: 'Приём пищи',
  food: 'Продукт',
  grams: 'Порция, г',
  kcal: 'Ккал',
  protein: 'Белки, г',
  fat: 'Жиры, г',
  carbs: 'Углеводы, г',
  fiber: 'Клетчатка, г',
  sugar: 'Сахар, г',
  salt: 'Соль, г',
  count: 'Число записей',
  incomplete: 'Записано не всё',
  yes: 'да',
  weight: 'Вес, кг',
  water: 'Вода, мл',
  activity: 'Активность, ккал',
  waist: 'Талия, см',
  hips: 'Бёдра, см',
  chest: 'Грудь, см',
  note: 'Заметка',
  meals: { breakfast: 'Завтрак', lunch: 'Обед', dinner: 'Ужин', snack: 'Перекус' },
};

let n = 0;
function entry(fields: Partial<DiaryEntry>): DiaryEntry {
  n++;
  return {
    id: `e${n}`,
    userId: 'u',
    localDate: '2026-12-01',
    eatenAt: '2026-12-01T08:00:00.000Z',
    meal: 'breakfast',
    foodRef: null,
    name: 'Каша',
    grams: 200,
    kcal: 180,
    protein: 6,
    fat: 3.25,
    carbs: 32,
    fiber: null,
    sugar: null,
    salt: null,
    method: 'manual',
    createdAt: `2026-12-01T08:00:${String(n).padStart(2, '0')}.000Z`,
    updatedAt: '2026-12-01T08:00:00.000Z',
    deletedAt: null,
    ...fields,
  };
}
const weight = (localDate: string, weightKg: number) =>
  ({ id: `w-${localDate}`, userId: 'u', localDate, weightKg }) as WeightLog;
const lines = (csv: string) => csv.replace(/^﻿/, '').split('\r\n').slice(0, -1);

describe('exportRange', () => {
  it('ends today and counts today as one of the days', () => {
    expect(exportRange('2026-12-03', '7')).toEqual({ from: '2026-11-27', to: '2026-12-03' });
    expect(exportRange('2026-12-03', '90')).toEqual({ from: '2026-09-05', to: '2026-12-03' });
    expect(exportRange('2026-12-03', 'all')).toEqual({ from: null, to: '2026-12-03' });
  });
});

describe('toCsv', () => {
  it('writes semicolon-separated lines with a byte order mark for Excel', () => {
    const csv = toCsv([
      ['a', 'b'],
      ['1,5', null],
    ]);
    expect(csv).toBe('﻿a;b\r\n1,5;\r\n');
  });

  it('quotes cells with separators, quotes or line breaks', () => {
    expect(toCsv([['Сыр; твёрдый', 'Конфеты "Мишка"', 'две\nстроки']])).toBe(
      '﻿"Сыр; твёрдый";"Конфеты ""Мишка""";"две\nстроки"\r\n',
    );
  });

  it('keeps names that look like formulas as text', () => {
    expect(lines(toCsv([['=HYPERLINK("x")', '+7', '-', '@a', 'Обычный']]))).toEqual([
      `"'=HYPERLINK(""x"")";'+7;'-;'@a;Обычный`,
    ]);
  });
});

describe('days table', () => {
  const entries = [
    entry({ localDate: '2026-12-02', kcal: 500.4, protein: 20.04, fat: 10, carbs: 60 }),
    entry({ localDate: '2026-12-01' }),
    entry({ localDate: '2026-12-02', meal: 'dinner', kcal: 300, protein: 10, fat: 5, carbs: 40 }),
  ];

  it('adds up each day and puts the weight, water and activity beside it', () => {
    const rows = dayRows({
      entries,
      weights: [weight('2026-12-02', 72.35), weight('2026-12-03', 72.1)],
      water: [{ localDate: '2026-12-01', ml: 1500 }],
      activity: [{ localDate: '2026-12-02', kcal: 320 }],
      measurements: [{ localDate: '2026-12-03', waistCm: 81.5, hipsCm: null, chestCm: 96 }],
    });
    expect(rows).toEqual([
      {
        localDate: '2026-12-01',
        kcal: 180,
        protein: 6,
        fat: 3.25,
        carbs: 32,
        count: 1,
        incomplete: false,
        weightKg: null,
        waterMl: 1500,
        activityKcal: null,
        waistCm: null,
        hipsCm: null,
        chestCm: null,
        note: null,
      },
      {
        localDate: '2026-12-02',
        kcal: 800.4,
        protein: 30.04,
        fat: 15,
        carbs: 100,
        count: 2,
        incomplete: false,
        weightKg: 72.35,
        waterMl: null,
        activityKcal: 320,
        waistCm: null,
        hipsCm: null,
        chestCm: null,
        note: null,
      },
      {
        localDate: '2026-12-03',
        kcal: 0,
        protein: 0,
        fat: 0,
        carbs: 0,
        count: 0,
        incomplete: false,
        weightKg: 72.1,
        waterMl: null,
        activityKcal: null,
        waistCm: 81.5,
        hipsCm: null,
        chestCm: 96,
        note: null,
      },
    ]);
  });

  it('writes numbers with a decimal comma and leaves a day without food blank', () => {
    const data = {
      entries,
      weights: [weight('2026-12-03', 72.1)],
      water: [{ localDate: '2026-12-04', ml: 750 }],
      activity: [{ localDate: '2026-12-05', kcal: 410 }],
      measurements: [{ localDate: '2026-12-05', waistCm: 80.25, hipsCm: 98, chestCm: null }],
      notes: [
        { localDate: '2026-12-05', text: 'Праздник; ели торт\nи "оливье"' },
        { localDate: '2026-12-06', text: '=плохо спал' },
      ],
      // A day with no entries is not flagged: there is nothing in it to leave out.
      incomplete: ['2026-12-02', '2026-12-03'],
    };
    expect(lines(daysCsv(data, labels))).toEqual([
      'Дата;Ккал;Белки, г;Жиры, г;Углеводы, г;Число записей;Записано не всё;Вес, кг;Вода, мл;Активность, ккал;Талия, см;Бёдра, см;Грудь, см;Заметка',
      '2026-12-01;180;6;3,3;32;1;;;;;;;;',
      '2026-12-02;800;30;15;100;2;да;;;;;;;',
      '2026-12-03;;;;;0;;72,1;;;;;;',
      '2026-12-04;;;;;0;;;750;;;;;',
      // A note with the separator, a line break and quotes stays one quoted cell.
      '2026-12-05;;;;;0;;;;410;80,3;98;;"Праздник; ели торт\nи ""оливье"""',
      // Text that starts like a formula is kept as text.
      "2026-12-06;;;;;0;;;;;;;;'=плохо спал",
    ]);
  });
});

describe('entries table', () => {
  it('lists entries by day and meal, as in the diary', () => {
    const csv = entriesCsv(
      [
        entry({
          localDate: '2026-12-02',
          meal: 'dinner',
          name: 'Суп',
          grams: 250.55,
          fiber: 3.4,
          sugar: 0,
          salt: 1.25,
        }),
        entry({ localDate: '2026-12-02', meal: 'breakfast', name: 'Омлет' }),
        entry({ localDate: '2026-12-01', meal: 'snack', name: 'Быстрые калории', grams: null }),
        entry({ localDate: '2026-12-02', meal: 'breakfast', name: 'Кофе' }),
      ],
      labels,
    );
    expect(lines(csv)).toEqual([
      'Дата;Приём пищи;Продукт;Порция, г;Ккал;Белки, г;Жиры, г;Углеводы, г;Клетчатка, г;Сахар, г;Соль, г',
      '2026-12-01;Перекус;Быстрые калории;;180;6;3,3;32;;;',
      '2026-12-02;Завтрак;Омлет;200;180;6;3,3;32;;;',
      '2026-12-02;Завтрак;Кофе;200;180;6;3,3;32;;;',
      '2026-12-02;Ужин;Суп;250,6;180;6;3,3;32;3,4;0;1,25',
    ]);
  });

  it('names files by kind and days', () => {
    expect(exportFileName('days', '2026-11-04', '2026-12-03')).toBe(
      'calorie-diary-days-2026-11-04-2026-12-03.csv',
    );
  });
});

describe('listEntriesBetween', () => {
  it('returns the live entries of the person in the range', async () => {
    const db = await createTestDb();
    const base: NewDiaryEntry = {
      userId: 'u',
      localDate: '2026-12-01',
      eatenAt: '2026-12-01T08:00:00.000Z',
      meal: 'lunch',
      foodRef: null,
      name: 'Суп',
      grams: 300,
      kcal: 150,
      protein: 6,
      fat: 5,
      carbs: 20,
      method: 'manual',
    };
    await addEntry(db, { ...base, localDate: '2026-11-30', name: 'Раньше' });
    await addEntry(db, { ...base, localDate: '2026-12-02', name: 'Второе' });
    await addEntry(db, { ...base, name: 'Первое' });
    await addEntry(db, { ...base, userId: 'other', name: 'Чужое' });
    const removed = await addEntry(db, { ...base, name: 'Удалённое' });
    await deleteEntry(db, removed.id);
    await addEntry(db, { ...base, localDate: '2026-12-04', name: 'Позже' });

    const found = await listEntriesBetween(db, 'u', '2026-12-01', '2026-12-03');
    expect(found.map((e) => e.name)).toEqual(['Первое', 'Второе']);
  });
});
