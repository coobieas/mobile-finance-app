import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Alert } from 'react-native';

import ActivityScreen from '@/app/activity';
import DiaryScreen from '@/app/index';
import ProfileScreen from '@/app/profile';
import {
  activitySummary,
  burnedKcal,
  dayTarget,
  emptyActivityDraft,
  recentActivities,
  validateActivity,
} from '@/features/activity/model';
import { addDays, toLocalDate } from '@/lib/local-date';
import {
  addActivity,
  deleteActivity,
  getActivity,
  listActivities,
  listDailyActivity,
  listLatestActivities,
  updateActivity,
} from '@/repositories/activity';
import { addEntry } from '@/repositories/diary';
import { getProfile, saveProfile, setActivityToTarget } from '@/repositories/profile';
import type { Db } from '@/repositories/types';

import { renderWithApp, TEST_USER } from '../test-utils/render';
import { resetRouterMock } from '../test-utils/router-mock';
import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));
jest.mock('expo-router', () => require('../test-utils/router-mock').routerMock());

const params = useLocalSearchParams as jest.Mock;
const at = (minute: number) => new Date(Date.UTC(2026, 11, 3, 9, minute));
const run = { name: 'Бег', kcal: 320, minutes: 35 };
let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  jest.clearAllMocks();
  resetRouterMock();
});

describe('activity form', () => {
  const draft = (patch: Partial<ReturnType<typeof emptyActivityDraft>>) => ({
    ...emptyActivityDraft(),
    ...patch,
  });

  it('needs the burned calories, and takes the time and the name as optional', () => {
    expect(validateActivity(draft({}), 'Тренировка').errors).toEqual({ kcal: 'kcal_required' });
    expect(validateActivity(draft({ kcal: ' 250,4 ' }), 'Тренировка').value).toEqual({
      name: 'Тренировка',
      kcal: 250,
      minutes: null,
    });
    expect(
      validateActivity(draft({ name: ' Плавание ', kcal: '400', minutes: '45' }), 'Тренировка')
        .value,
    ).toEqual({ name: 'Плавание', kcal: 400, minutes: 45 });
  });

  it('rejects numbers that cannot be right', () => {
    const errors = (kcal: string, minutes = '') =>
      validateActivity(draft({ kcal, minutes }), 'Тренировка').errors;
    expect(errors('0')).toEqual({ kcal: 'kcal_out_of_range' });
    expect(errors('6000')).toEqual({ kcal: 'kcal_out_of_range' });
    expect(errors('много')).toEqual({ kcal: 'kcal_out_of_range' });
    expect(errors('300', '0')).toEqual({ minutes: 'minutes_out_of_range' });
    expect(errors('300', '1500')).toEqual({ minutes: 'minutes_out_of_range' });
    expect(errors('5000', '1440')).toEqual({});
  });

  it('adds the burned calories to the norm only when the person chose so', () => {
    const burned = burnedKcal([{ kcal: 320 }, { kcal: 80 }]);
    expect(burned).toBe(400);
    expect(dayTarget({ targetKcal: 2000, activityToTarget: false }, burned)).toBe(2000);
    expect(dayTarget({ targetKcal: 2000, activityToTarget: true }, burned)).toBe(2400);
  });
});

describe('activity repository', () => {
  it('keeps activities by day and user, edits and deletes them', async () => {
    const first = await addActivity(db, 'u', '2026-12-03', run, at(0));
    await addActivity(db, 'u', '2026-12-03', { name: 'Ходьба', kcal: 150, minutes: null }, at(1));
    await addActivity(db, 'u', '2026-12-01', { name: 'Йога', kcal: 90, minutes: 30 }, at(2));
    await addActivity(db, 'other', '2026-12-03', run, at(3));

    expect((await listActivities(db, 'u', '2026-12-03')).map((a) => a.name)).toEqual([
      'Бег',
      'Ходьба',
    ]);
    expect(await listDailyActivity(db, 'u', '2026-12-01', '2026-12-03')).toEqual([
      { localDate: '2026-12-01', kcal: 90 },
      { localDate: '2026-12-03', kcal: 470 },
    ]);

    await updateActivity(db, first.id, { name: 'Бег', kcal: 350, minutes: 40 }, at(4));
    expect(await getActivity(db, first.id)).toMatchObject({ kcal: 350, minutes: 40 });
    await deleteActivity(db, first.id, at(5));
    expect(await getActivity(db, first.id)).toBeNull();
    expect(await listDailyActivity(db, 'u', '2026-12-03', '2026-12-03')).toEqual([
      { localDate: '2026-12-03', kcal: 150 },
    ]);
  });
});

describe('activity summary', () => {
  it('counts the days with activity and averages only those', () => {
    expect(activitySummary([])).toEqual({ activeDays: 0, totalKcal: 0, averageKcal: null });
    expect(activitySummary([{ kcal: 300 }, { kcal: 0 }, { kcal: 101 }])).toEqual({
      activeDays: 2,
      totalKcal: 401,
      averageKcal: 201,
    });
  });
});

describe('recent workouts', () => {
  it('lists distinct workouts newest first, ignoring case and ё in the name', () => {
    const rows = [
      { name: 'Бег', kcal: 320, minutes: 35 },
      { name: 'бег ', kcal: 320, minutes: 35 },
      { name: 'Бег', kcal: 320, minutes: null },
      { name: 'Ёга', kcal: 150, minutes: 60 },
      { name: 'Ега', kcal: 150, minutes: 60 },
      { name: 'Бег', kcal: 400, minutes: 35 },
    ];
    expect(recentActivities(rows)).toEqual([
      { name: 'Бег', kcal: 320, minutes: 35 },
      { name: 'Бег', kcal: 320, minutes: null },
      { name: 'Ёга', kcal: 150, minutes: 60 },
      { name: 'Бег', kcal: 400, minutes: 35 },
    ]);
    expect(recentActivities(rows, 2)).toHaveLength(2);
  });

  it('reads the latest live activities of the user, newest day first', async () => {
    const today = toLocalDate();
    const old = await addActivity(db, TEST_USER, addDays(today, -5), run, at(9));
    const a = await addActivity(db, TEST_USER, today, run, at(1));
    const b = await addActivity(db, TEST_USER, today, run, at(2));
    const gone = await addActivity(db, TEST_USER, today, run, at(3));
    await deleteActivity(db, gone.id);
    await addActivity(db, 'someone-else', today, run, at(4));
    expect((await listLatestActivities(db, TEST_USER)).map((r) => r.id)).toEqual([
      b.id,
      a.id,
      old.id,
    ]);
    expect(await listLatestActivities(db, TEST_USER, 1)).toHaveLength(1);
  });
});

describe('activity on the diary', () => {
  const today = toLocalDate();

  beforeEach(async () => {
    await saveProfile(db, {
      userId: TEST_USER,
      sex: 'male',
      birthDate: '1990-01-01',
      heightCm: 180,
      activityLevel: 'sedentary',
      goal: 'maintain',
      targetKcal: 2000,
      proteinG: 120,
      fatG: 60,
      carbsG: 240,
      macrosCustom: false,
    });
    await addEntry(db, {
      userId: TEST_USER,
      localDate: today,
      eatenAt: new Date().toISOString(),
      meal: 'lunch',
      foodRef: null,
      name: 'Обед',
      grams: null,
      kcal: 1500,
      protein: 60,
      fat: 50,
      carbs: 180,
      method: 'quick',
    });
  });

  it('explains itself when empty and adds an activity to the open day', async () => {
    await renderWithApp(<DiaryScreen />, db);
    expect(await screen.findByText(/Тренировки и прогулки/)).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Добавить активность' }));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/activity', params: { date: today } });
  });

  it('lists the burned calories without touching the norm by default', async () => {
    await addActivity(db, TEST_USER, today, run);
    await renderWithApp(<DiaryScreen />, db);

    expect(await screen.findByLabelText('Активность: сожжено 320 ккал')).toBeTruthy();
    expect(screen.getByTestId('target-kcal')).toHaveTextContent('2000');
    expect(screen.getByTestId('left-kcal')).toHaveTextContent('500');
    expect(screen.getByText('Не прибавляется к норме. Это можно включить в профиле.')).toBeTruthy();

    const row = screen.getByRole('button', { name: 'Бег, 35 мин: 320 ккал' });
    await fireEvent.press(row);
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/activity',
      params: { id: expect.any(String) },
    });
  });

  it('raises the norm of the day when the person chose so', async () => {
    await addActivity(db, TEST_USER, today, run);
    await addActivity(db, TEST_USER, addDays(today, -1), { name: 'Йога', kcal: 90, minutes: 30 });
    await setActivityToTarget(db, TEST_USER, true);
    await renderWithApp(<DiaryScreen />, db);

    expect(await screen.findByTestId('target-kcal')).toHaveTextContent('2320');
    expect(screen.getByTestId('left-kcal')).toHaveTextContent('820');
    expect(screen.getByText('Норма 2000 + активность 320 ккал')).toBeTruthy();
    expect(screen.queryByText(/Не прибавляется к норме/)).toBeNull();
  });
});

describe('ActivityScreen', () => {
  it('adds an activity to the given day', async () => {
    const day = addDays(toLocalDate(), -2);
    params.mockReturnValue({ date: day });
    await renderWithApp(<ActivityScreen />, db);

    await fireEvent.press(await screen.findByText('Добавить'));
    expect(screen.getByText('Укажите, сколько калорий сожжено.')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Что делали'), 'Плавание');
    await fireEvent.changeText(screen.getByLabelText('Сожжено, ккал'), '410');
    await fireEvent.changeText(screen.getByLabelText('Время, мин'), '45');
    await fireEvent.press(screen.getByText('Добавить'));

    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(await listActivities(db, TEST_USER, day)).toEqual([
      expect.objectContaining({ name: 'Плавание', kcal: 410, minutes: 45 }),
    ]);
  });

  it('edits and deletes an activity', async () => {
    const saved = await addActivity(db, TEST_USER, toLocalDate(), run);
    params.mockReturnValue({ id: saved.id });
    const alert = jest.spyOn(Alert, 'alert');
    await renderWithApp(<ActivityScreen />, db);

    const kcal = await screen.findByLabelText('Сожжено, ккал');
    expect(kcal.props.value).toBe('320');
    await fireEvent.changeText(kcal, '360');
    await fireEvent.changeText(screen.getByLabelText('Время, мин'), '');
    await fireEvent.press(screen.getByText('Сохранить'));
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(await getActivity(db, saved.id)).toMatchObject({ kcal: 360, minutes: null });

    await fireEvent.press(screen.getByText('Удалить'));
    expect(alert.mock.calls[0][1]).toBe('Бег, 360 ккал');
    alert.mock.calls[0][2]![1].onPress!();
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(2));
    expect(await getActivity(db, saved.id)).toBeNull();
  });

  it('fills the new form from a recent workout, and saves only on "Добавить"', async () => {
    const today = toLocalDate();
    await addActivity(db, TEST_USER, addDays(today, -3), run, at(0));
    await addActivity(db, TEST_USER, addDays(today, -1), { ...run, name: 'бег' }, at(1));
    await addActivity(
      db,
      TEST_USER,
      addDays(today, -1),
      { name: 'Йога', kcal: 150, minutes: null },
      at(2),
    );
    params.mockReturnValue({ date: today });
    await renderWithApp(<ActivityScreen />, db);

    expect(await screen.findByText('Недавние')).toBeTruthy();
    expect(screen.getAllByText(/^(Йога|бег|Бег)$/).map((n) => n.props.children)).toEqual([
      'Йога',
      'бег',
    ]);
    await fireEvent.press(screen.getByLabelText('Заполнить: бег, 320 ккал, 35 мин'));
    expect(screen.getByLabelText('Что делали').props.value).toBe('бег');
    expect(screen.getByLabelText('Сожжено, ккал').props.value).toBe('320');
    expect(screen.getByLabelText('Время, мин').props.value).toBe('35');
    expect(await listActivities(db, TEST_USER, today)).toEqual([]);

    await fireEvent.press(screen.getByLabelText('Заполнить: Йога, 150 ккал'));
    expect(screen.getByLabelText('Время, мин').props.value).toBe('');
    await fireEvent.press(screen.getByText('Добавить'));
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(await listActivities(db, TEST_USER, today)).toEqual([
      expect.objectContaining({ name: 'Йога', kcal: 150, minutes: null }),
    ]);
  });

  it('offers no recent workouts when editing one or before the first', async () => {
    params.mockReturnValue({ date: toLocalDate() });
    await renderWithApp(<ActivityScreen />, db);
    await screen.findByText('Добавить');
    expect(screen.queryByText('Недавние')).toBeNull();
  });

  it('says so when the activity is gone', async () => {
    params.mockReturnValue({ id: 'missing' });
    await renderWithApp(<ActivityScreen />, db);
    expect(await screen.findByText('Эта запись удалена.')).toBeTruthy();
  });
});

describe('the activity setting in the profile', () => {
  it('turns adding activity to the norm on and off', async () => {
    await saveProfile(db, {
      userId: TEST_USER,
      sex: 'female',
      birthDate: '1990-01-01',
      heightCm: 168,
      activityLevel: 'sedentary',
      goal: 'lose',
      targetKcal: 1700,
      proteinG: 110,
      fatG: 55,
      carbsG: 190,
      macrosCustom: false,
    });
    await renderWithApp(<ProfileScreen />, db);

    const toggle = await screen.findByLabelText('Прибавлять активность к норме');
    expect(toggle.props.value).toBe(false);
    await fireEvent(toggle, 'valueChange', true);
    await waitFor(async () =>
      expect(await getProfile(db, TEST_USER)).toMatchObject({ activityToTarget: true }),
    );
    await waitFor(() =>
      expect(screen.getByLabelText('Прибавлять активность к норме').props.value).toBe(true),
    );
  });
});
