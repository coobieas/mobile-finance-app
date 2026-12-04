import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Alert } from 'react-native';

import MeasurementsScreen from '@/app/measurements';
import ProfileScreen from '@/app/profile';
import type { Measurement } from '@/db/schema';
import {
  changesSinceFirst,
  draftFromMeasurement,
  measureChart,
  validateMeasurements,
} from '@/features/measurements/model';
import { chartScale } from '@/lib/chart-scale';
import { addDays, toLocalDate } from '@/lib/local-date';
import {
  deleteMeasurement,
  listMeasurements,
  listMeasurementsBetween,
  setMeasurementsForDay,
} from '@/repositories/measurements';
import { saveProfile } from '@/repositories/profile';
import type { Db } from '@/repositories/types';

import { renderWithApp, TEST_USER } from '../test-utils/render';
import { resetRouterMock } from '../test-utils/router-mock';
import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));
jest.mock('expo-router', () => require('../test-utils/router-mock').routerMock());

const at = (minute: number) => new Date(Date.UTC(2026, 11, 3, 8, minute));
const none = { waistCm: null, hipsCm: null, chestCm: null };
let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  jest.clearAllMocks();
  resetRouterMock();
});

describe('measurements form', () => {
  const draft = (patch: Partial<Record<'waistCm' | 'hipsCm' | 'chestCm', string>>) => ({
    ...draftFromMeasurement(null),
    ...patch,
  });

  it('takes any of the three, rounded to a millimetre', () => {
    expect(validateMeasurements(draft({ waistCm: ' 80,46 ' }))).toEqual({
      value: { waistCm: 80.5, hipsCm: null, chestCm: null },
      errors: {},
      empty: false,
    });
    expect(validateMeasurements(draft({ hipsCm: '98', chestCm: '95.5' })).value).toEqual({
      waistCm: null,
      hipsCm: 98,
      chestCm: 95.5,
    });
  });

  it('needs at least one value, and only sensible ones', () => {
    expect(validateMeasurements(draft({}))).toEqual({ value: null, errors: {}, empty: true });
    const bad = validateMeasurements(draft({ waistCm: '8', hipsCm: '300', chestCm: 'много' }));
    expect(bad.value).toBeNull();
    expect(bad.errors).toEqual({
      waistCm: 'out_of_range',
      hipsCm: 'out_of_range',
      chestCm: 'out_of_range',
    });
    expect(validateMeasurements(draft({ waistCm: '30', hipsCm: '250' })).errors).toEqual({});
  });

  it('fills the form from a saved day', () => {
    const saved = { waistCm: 80.5, hipsCm: null, chestCm: 95 } as Measurement;
    expect(draftFromMeasurement(saved)).toEqual({ waistCm: '80,5', hipsCm: '', chestCm: '95' });
  });

  it('counts the change of each measurement from its first value', () => {
    const rows = [
      { waistCm: 78, hipsCm: null, chestCm: 96 },
      { waistCm: 80.4, hipsCm: 99, chestCm: null },
      { waistCm: 82, hipsCm: null, chestCm: 95 },
    ] as Measurement[];
    expect(changesSinceFirst(rows)).toEqual({ waistCm: -4, hipsCm: null, chestCm: 1 });
    expect(changesSinceFirst([])).toEqual(none);
  });

  it('places a measurement on a chart by date, skipping days it was not taken', () => {
    const rows = [
      { localDate: '2026-12-03', waistCm: 80, hipsCm: 99, chestCm: null },
      { localDate: '2026-11-23', waistCm: null, hipsCm: 100, chestCm: null },
      { localDate: '2026-11-13', waistCm: 82, hipsCm: null, chestCm: 95 },
      { localDate: '2026-11-03', waistCm: 84, hipsCm: null, chestCm: null },
    ] as Measurement[];
    expect(measureChart(rows, 'waistCm')).toEqual({
      points: [
        { localDate: '2026-11-03', value: 84, x: 0, y: 1 },
        { localDate: '2026-11-13', value: 82, x: 1 / 3, y: 0.5 },
        { localDate: '2026-12-03', value: 80, x: 1, y: 0 },
      ],
      ticks: [80, 82, 84],
    });
    expect(measureChart(rows, 'hipsCm')?.points.map((p) => p.x)).toEqual([0, 1]);
    // Taken once: nothing to draw.
    expect(measureChart(rows, 'chestCm')).toBeNull();
  });

  it('fits the chart scale to the values with round steps', () => {
    // 0.7 cm would take four steps of 0.2, so the step is 0.5.
    expect(chartScale(80.4, 81.1)).toEqual({ low: 80, high: 81.5, ticks: [80, 80.5, 81, 81.5] });
    expect(chartScale(96, 96).ticks).toEqual([95.8, 96, 96.2]);
    expect(chartScale(70, 85).ticks).toEqual([70, 75, 80, 85]);
  });
});

describe('measurements repository', () => {
  it('keeps one row per day per person and lists them newest first', async () => {
    await setMeasurementsForDay(db, 'u', '2026-12-01', { ...none, waistCm: 82 }, at(0));
    await setMeasurementsForDay(db, 'u', '2026-12-03', { ...none, waistCm: 81 }, at(1));
    await setMeasurementsForDay(db, 'u', '2026-12-03', { ...none, waistCm: 80, hipsCm: 98 }, at(2));
    await setMeasurementsForDay(db, 'other', '2026-12-03', { ...none, waistCm: 60 }, at(3));

    const rows = await listMeasurements(db, 'u');
    expect(rows.map((r) => [r.localDate, r.waistCm, r.hipsCm])).toEqual([
      ['2026-12-03', 80, 98],
      ['2026-12-01', 82, null],
    ]);
    expect(
      (await listMeasurementsBetween(db, 'u', '2026-11-30', '2026-12-02')).map((r) => r.localDate),
    ).toEqual(['2026-12-01']);

    await deleteMeasurement(db, rows[0].id, at(4));
    expect((await listMeasurements(db, 'u')).map((r) => r.localDate)).toEqual(['2026-12-01']);
    // A day whose row was deleted can be measured again.
    await setMeasurementsForDay(db, 'u', '2026-12-03', { ...none, chestCm: 94 }, at(5));
    expect((await listMeasurements(db, 'u')).map((r) => [r.localDate, r.chestCm])).toEqual([
      ['2026-12-03', 94],
      ['2026-12-01', null],
    ]);
  });
});

describe('MeasurementsScreen', () => {
  const today = toLocalDate();

  it('saves today’s measurements and says so', async () => {
    await renderWithApp(<MeasurementsScreen />, db);
    expect(await screen.findByText('Замеров пока нет.')).toBeTruthy();

    await fireEvent.press(screen.getByText('Сохранить'));
    expect(screen.getByText('Заполните хотя бы одно поле.')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Талия, см'), '300');
    await fireEvent.press(screen.getByText('Сохранить'));
    expect(screen.getByText('Укажите от 30 до 250 см.')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Талия, см'), '80,5');
    await fireEvent.changeText(screen.getByLabelText('Грудь, см'), '95');
    await fireEvent.press(screen.getByText('Сохранить'));

    expect(await screen.findByText('Замер сохранён.')).toBeTruthy();
    expect(screen.queryByText('Укажите от 30 до 250 см.')).toBeNull();
    expect(await listMeasurements(db, TEST_USER)).toEqual([
      expect.objectContaining({ localDate: today, waistCm: 80.5, hipsCm: null, chestCm: 95 }),
    ]);
    expect(
      await screen.findByLabelText(/: талия 80,5 см, грудь 95 см$/, { exact: false }),
    ).toBeTruthy();
  });

  it('opens with today’s values and shows the change since the first measurement', async () => {
    await setMeasurementsForDay(db, TEST_USER, addDays(today, -30), {
      waistCm: 84,
      hipsCm: 100,
      chestCm: null,
    });
    await setMeasurementsForDay(db, TEST_USER, today, { waistCm: 80, hipsCm: null, chestCm: 96 });
    await renderWithApp(<MeasurementsScreen />, db);

    expect((await screen.findByLabelText('Талия, см')).props.value).toBe('80');
    expect(screen.getByLabelText('Бёдра, см').props.value).toBe('');
    expect(screen.getByLabelText('Грудь, см').props.value).toBe('96');

    expect(screen.getByText('С первого замера')).toBeTruthy();
    expect(screen.getByTestId('change-waistCm')).toHaveTextContent('Талия: −4 см');
    // Hips and chest were measured only once each: nothing to compare yet.
    expect(screen.queryByTestId('change-hipsCm')).toBeNull();
    expect(screen.queryByTestId('change-chestCm')).toBeNull();
    // Only the waist has a chart, so there is nothing to choose between.
    expect(screen.getByTestId('measure-chart').props.accessibilityLabel).toMatch(
      /^График, талия: 84 см .*80 см .*Наименьший 80 см, наибольший 84 см\.$/,
    );
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('draws the chosen measurement and shows a tapped point', async () => {
    await setMeasurementsForDay(db, TEST_USER, addDays(today, -28), {
      waistCm: 84,
      hipsCm: 102,
      chestCm: null,
    });
    await setMeasurementsForDay(db, TEST_USER, addDays(today, -14), {
      waistCm: 82.5,
      hipsCm: 101,
      chestCm: null,
    });
    await setMeasurementsForDay(db, TEST_USER, today, { waistCm: 81, hipsCm: 99.5, chestCm: null });
    await renderWithApp(<MeasurementsScreen />, db);

    const chart = await screen.findByTestId('measure-chart');
    expect(chart.props.accessibilityLabel).toMatch(/^График, талия: 84 см/);
    // The latest measurement is shown until another point is tapped.
    expect(screen.getByText(/: 81 см$/)).toBeTruthy();
    await fireEvent(chart, 'layout', { nativeEvent: { layout: { width: 300, height: 140 } } });
    await fireEvent.press(chart, { nativeEvent: { locationX: 0 } });
    expect(screen.getByText(/: 84 см$/)).toBeTruthy();

    await fireEvent.press(screen.getByRole('radio', { name: 'Бёдра' }));
    expect(screen.getByTestId('measure-chart').props.accessibilityLabel).toMatch(
      /^График, бёдра: 102 см .*99,5 см .*Наименьший 99,5 см, наибольший 102 см\.$/,
    );
    expect(screen.getByText(/: 99,5 см$/)).toBeTruthy();
    expect(screen.queryByRole('radio', { name: 'Грудь' })).toBeNull();
  });

  it('deletes a day after asking', async () => {
    await setMeasurementsForDay(db, TEST_USER, addDays(today, -7), {
      waistCm: 82,
      hipsCm: 99,
      chestCm: null,
    });
    const alert = jest.spyOn(Alert, 'alert');
    await renderWithApp(<MeasurementsScreen />, db);

    const remove = await screen.findByRole('button', { name: /^Удалить замер за / });
    await fireEvent.press(remove);
    expect(alert.mock.calls[0][0]).toBe('Удалить замер?');
    expect(alert.mock.calls[0][1]).toMatch(/талия 82 см, бёдра 99 см$/);
    alert.mock.calls[0][2]![1].onPress!();

    expect(await screen.findByText('Замеров пока нет.')).toBeTruthy();
    expect(await listMeasurements(db, TEST_USER)).toEqual([]);
  });
});

describe('measurements in the profile', () => {
  it('opens from the profile', async () => {
    await saveProfile(db, {
      userId: TEST_USER,
      sex: 'female',
      birthDate: '1990-01-01',
      heightCm: 168,
      activityLevel: 'light',
      goal: 'lose',
      targetKcal: 1700,
      proteinG: 110,
      fatG: 55,
      carbsG: 190,
      macrosCustom: false,
    });
    await renderWithApp(<ProfileScreen />, db);

    await fireEvent.press(await screen.findByText('Объёмы тела'));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/measurements'));
  });
});
