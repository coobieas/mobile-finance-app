import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Linking } from 'react-native';

import ProfileScreen from '@/app/profile';
import RemindersScreen from '@/app/reminders';
import { DEFAULT_REMINDERS, REMINDERS_META_KEY } from '@/features/reminders/model';
import { ReminderSync } from '@/features/reminders/ReminderSync';
import { addEntry } from '@/repositories/diary';
import { getMeta, setMeta } from '@/repositories/meta';
import { saveProfile, setWaterGoal } from '@/repositories/profile';
import type { Db } from '@/repositories/types';
import { addWater } from '@/repositories/water';
import { setWeightForDay } from '@/repositories/weight';
import { useSession } from '@/stores/session';

import {
  notifications,
  resetNotifications,
  setLastResponse,
  setNotificationPermission,
  tapResponse,
} from '../test-utils/notifications-mock';
import { renderWithApp, TEST_USER } from '../test-utils/render';
import { resetRouterMock } from '../test-utils/router-mock';
import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));
jest.mock('expo-router', () => require('../test-utils/router-mock').routerMock());
jest.mock('expo-notifications', () =>
  require('../test-utils/notifications-mock').notificationsMock(),
);

let db: Db;
const stored = async () => JSON.parse((await getMeta(db, REMINDERS_META_KEY)) ?? 'null');
const saveSettings = (enabled: boolean) =>
  setMeta(db, REMINDERS_META_KEY, JSON.stringify({ ...DEFAULT_REMINDERS, enabled }));
const master = () => screen.getByRole('switch', { name: 'Напоминать о еде' });

beforeEach(async () => {
  db = await createTestDb();
  resetRouterMock();
  resetNotifications();
});

describe('RemindersScreen', () => {
  it('is off at first and shows meal times once switched on', async () => {
    await renderWithApp(<RemindersScreen />, db);
    expect(await screen.findByRole('switch', { name: 'Напоминать о еде' })).toHaveProp(
      'value',
      false,
    );
    expect(screen.queryByLabelText('Время напоминания: Обед')).toBeNull();

    await fireEvent(master(), 'valueChange', true);
    expect(screen.getByLabelText('Время напоминания: Завтрак')).toHaveProp('value', '09:00');
    expect(screen.getByLabelText('Время напоминания: Обед')).toHaveProp('value', '13:30');
    expect(screen.getByRole('switch', { name: 'Напоминать: Перекус' })).toHaveProp('value', false);
    expect(screen.queryByLabelText('Время напоминания: Перекус')).toBeNull();
  });

  it('asks for notifications and saves the times', async () => {
    setNotificationPermission(
      { granted: false, canAskAgain: true },
      { granted: true, canAskAgain: true },
    );
    await renderWithApp(<RemindersScreen />, db);
    await fireEvent(
      await screen.findByRole('switch', { name: 'Напоминать о еде' }),
      'valueChange',
      true,
    );
    await fireEvent.changeText(screen.getByLabelText('Время напоминания: Обед'), '1245');
    expect(screen.getByLabelText('Время напоминания: Обед')).toHaveProp('value', '12:45');
    await fireEvent(
      screen.getByRole('switch', { name: 'Напоминать: Перекус' }),
      'valueChange',
      true,
    );
    await fireEvent.changeText(screen.getByLabelText('Время напоминания: Перекус'), '17');

    await fireEvent.press(screen.getByText('Сохранить'));

    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(notifications.permission.granted).toBe(true);
    expect(await stored()).toEqual({
      enabled: true,
      meals: {
        breakfast: { on: true, time: '09:00' },
        lunch: { on: true, time: '12:45' },
        dinner: { on: true, time: '19:00' },
        snack: { on: true, time: '17:00' },
      },
      weigh: DEFAULT_REMINDERS.weigh,
      water: DEFAULT_REMINDERS.water,
      summary: DEFAULT_REMINDERS.summary,
    });
  });

  it('saves a weigh-in reminder on its own, with its time and day', async () => {
    setNotificationPermission(
      { granted: false, canAskAgain: true },
      { granted: true, canAskAgain: true },
    );
    await renderWithApp(<RemindersScreen />, db);
    const weigh = await screen.findByRole('switch', { name: 'Напоминать взвеситься' });
    expect(weigh).toHaveProp('value', false);
    expect(screen.queryByLabelText('Время напоминания о взвешивании')).toBeNull();

    await fireEvent(weigh, 'valueChange', true);
    expect(screen.getByRole('radio', { name: 'Понедельник' })).toHaveProp('accessibilityState', {
      checked: true,
    });
    await fireEvent.changeText(screen.getByLabelText('Время напоминания о взвешивании'), '730');
    await fireEvent.press(screen.getByRole('radio', { name: 'Воскресенье' }));
    expect(screen.getByRole('radio', { name: 'Воскресенье' })).toHaveProp('accessibilityState', {
      checked: true,
    });
    await fireEvent.press(screen.getByText('Сохранить'));

    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(notifications.permission.granted).toBe(true);
    expect(await stored()).toMatchObject({
      enabled: false,
      weigh: { on: true, time: '07:30', day: '0' },
    });
  });

  it('saves the day summary on its own, with its time', async () => {
    setNotificationPermission(
      { granted: false, canAskAgain: true },
      { granted: true, canAskAgain: true },
    );
    await renderWithApp(<RemindersScreen />, db);
    const summary = await screen.findByRole('switch', { name: 'Итог дня вечером' });
    expect(summary).toHaveProp('value', false);
    expect(screen.queryByLabelText('Время итога дня')).toBeNull();

    await fireEvent(summary, 'valueChange', true);
    expect(screen.getByLabelText('Время итога дня')).toHaveProp('value', '21:00');
    await fireEvent.changeText(screen.getByLabelText('Время итога дня'), '99');
    await fireEvent.press(screen.getByText('Сохранить'));
    expect(await screen.findByText('Укажите время, например 09:00.')).toBeTruthy();
    expect(router.back).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText('Время итога дня'), '2045');
    await fireEvent.press(screen.getByText('Сохранить'));

    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(notifications.permission.granted).toBe(true);
    expect(await stored()).toMatchObject({
      enabled: false,
      summary: { on: true, time: '20:45' },
    });
  });

  it('points out a weigh-in time it cannot read', async () => {
    await renderWithApp(<RemindersScreen />, db);
    await fireEvent(
      await screen.findByRole('switch', { name: 'Напоминать взвеситься' }),
      'valueChange',
      true,
    );
    await fireEvent.changeText(screen.getByLabelText('Время напоминания о взвешивании'), '');
    await fireEvent.press(screen.getByText('Сохранить'));
    expect(await screen.findByText('Укажите время, например 09:00.')).toBeTruthy();
    expect(router.back).not.toHaveBeenCalled();
    expect(await stored()).toBeNull();
  });

  it('points out a time it cannot read and saves nothing', async () => {
    await renderWithApp(<RemindersScreen />, db);
    await fireEvent(
      await screen.findByRole('switch', { name: 'Напоминать о еде' }),
      'valueChange',
      true,
    );
    await fireEvent.changeText(screen.getByLabelText('Время напоминания: Ужин'), '2590');
    await fireEvent.press(screen.getByText('Сохранить'));

    expect(await screen.findByText('Укажите время, например 09:00.')).toBeTruthy();
    expect(await stored()).toBeNull();
    expect(router.back).not.toHaveBeenCalled();
  });

  it('does not turn reminders on without permission', async () => {
    setNotificationPermission({ granted: false, canAskAgain: true });
    await renderWithApp(<RemindersScreen />, db);
    await fireEvent(
      await screen.findByRole('switch', { name: 'Напоминать о еде' }),
      'valueChange',
      true,
    );
    await fireEvent.press(screen.getByText('Сохранить'));

    expect(
      await screen.findByText('Без разрешения на уведомления напоминания не придут.'),
    ).toBeTruthy();
    expect(await stored()).toBeNull();
  });

  it('sends the person to the phone settings when notifications are blocked', async () => {
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    setNotificationPermission({ granted: false, canAskAgain: false });
    await renderWithApp(<RemindersScreen />, db);
    await fireEvent(
      await screen.findByRole('switch', { name: 'Напоминать о еде' }),
      'valueChange',
      true,
    );
    await fireEvent.press(screen.getByText('Сохранить'));

    await fireEvent.press(await screen.findByText('Открыть настройки'));
    expect(openSettings).toHaveBeenCalled();
    openSettings.mockRestore();
  });

  it('turns reminders off without asking anything', async () => {
    await saveSettings(true);
    setNotificationPermission({ granted: false, canAskAgain: false });
    await renderWithApp(<RemindersScreen />, db);

    // Reminders that the phone no longer allows say so when the screen opens.
    expect(await screen.findByText(/выключены в настройках телефона/)).toBeTruthy();

    await fireEvent(master(), 'valueChange', false);
    await fireEvent.press(screen.getByText('Сохранить'));
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(await stored()).toMatchObject({ enabled: false });
  });

  it('saves water reminders with their times and interval', async () => {
    setNotificationPermission(
      { granted: false, canAskAgain: true },
      { granted: true, canAskAgain: true },
    );
    await renderWithApp(<RemindersScreen />, db);
    const water = await screen.findByRole('switch', { name: 'Напоминать пить воду' });
    expect(water).toHaveProp('value', false);
    expect(screen.queryByLabelText('Время первого напоминания о воде')).toBeNull();

    await fireEvent(water, 'valueChange', true);
    expect(screen.getByText('Напоминания: 10:00, 12:00, 14:00, 16:00, 18:00, 20:00')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Каждые 2 часа' })).toHaveProp('accessibilityState', {
      checked: true,
    });
    await fireEvent.changeText(screen.getByLabelText('Время первого напоминания о воде'), '9');
    await fireEvent.changeText(
      screen.getByLabelText('Время последнего напоминания о воде'),
      '2100',
    );
    await fireEvent.press(screen.getByRole('radio', { name: 'Каждые полтора часа' }));
    expect(
      screen.getByText(
        'Напоминания: 09:00, 10:30, 12:00, 13:30, 15:00, 16:30, 18:00, 19:30, 21:00',
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/не больше/)).toBeNull();
    await fireEvent.press(screen.getByText('Сохранить'));

    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(notifications.permission.granted).toBe(true);
    expect(await stored()).toMatchObject({
      enabled: false,
      water: { on: true, from: '09:00', to: '21:00', every: '90' },
    });
  });

  it('says when water reminders are cut to the daily limit', async () => {
    await renderWithApp(<RemindersScreen />, db);
    await fireEvent(
      await screen.findByRole('switch', { name: 'Напоминать пить воду' }),
      'valueChange',
      true,
    );
    await fireEvent.changeText(screen.getByLabelText('Время первого напоминания о воде'), '6');
    await fireEvent.changeText(screen.getByLabelText('Время последнего напоминания о воде'), '23');
    await fireEvent.press(screen.getByRole('radio', { name: 'Каждый час' }));
    expect(screen.getByText(/^Напоминания: 06:00, 07:00, .* 17:00$/)).toBeTruthy();
    expect(
      screen.getByText('Напоминаний в день: не больше 12, поэтому последнее в 17:00.'),
    ).toBeTruthy();
  });

  it('points out water times in the wrong order and saves nothing', async () => {
    await renderWithApp(<RemindersScreen />, db);
    await fireEvent(
      await screen.findByRole('switch', { name: 'Напоминать пить воду' }),
      'valueChange',
      true,
    );
    await fireEvent.changeText(screen.getByLabelText('Время первого напоминания о воде'), '2000');
    await fireEvent.changeText(screen.getByLabelText('Время последнего напоминания о воде'), '10');
    expect(screen.queryByText(/^Напоминания:/)).toBeNull();
    await fireEvent.press(screen.getByText('Сохранить'));

    expect(
      await screen.findByText('Последнее напоминание должно быть позже первого.'),
    ).toBeTruthy();
    expect(router.back).not.toHaveBeenCalled();
    expect(await stored()).toBeNull();
  });

  it('is linked from the profile', async () => {
    await saveProfile(db, {
      userId: TEST_USER,
      sex: 'female',
      birthDate: '1995-04-10',
      heightCm: 165,
      activityLevel: 'light',
      goal: 'lose',
      targetKcal: 1610,
      proteinG: 120,
      fatG: 50,
      carbsG: 170,
      macrosCustom: false,
    });
    await renderWithApp(<ProfileScreen />, db);
    await fireEvent.press(await screen.findByText('Напоминания'));
    expect(router.push).toHaveBeenCalledWith('/reminders');
  });
});

describe('ReminderSync', () => {
  beforeEach(() => {
    // Only the clock is fake: 3 December 2026, 10:00.
    jest.useFakeTimers({
      now: new Date(2026, 11, 3, 10, 0),
      doNotFake: [
        'hrtime',
        'nextTick',
        'performance',
        'queueMicrotask',
        'requestAnimationFrame',
        'cancelAnimationFrame',
        'requestIdleCallback',
        'cancelIdleCallback',
        'setImmediate',
        'clearImmediate',
        'setInterval',
        'clearInterval',
        'setTimeout',
        'clearTimeout',
      ],
    });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  const ids = () => notifications.scheduled.map((r) => r.identifier);

  it('schedules nothing while reminders are off', async () => {
    notifications.scheduled = [
      { identifier: 'meal-lunch-2026-12-03', content: { title: 'Обед' }, trigger: null },
    ];
    await renderWithApp(<ReminderSync />, db);
    await waitFor(() => expect(ids()).toEqual([]));
  });

  it('plans a week ahead and leaves out a meal already logged today', async () => {
    await saveSettings(true);
    const first = await renderWithApp(<ReminderSync />, db);
    await waitFor(() => expect(ids()).toContain('meal-lunch-2026-12-03'));
    expect(ids()).toHaveLength(2 + 3 * 6);
    expect(ids()).not.toContain('meal-breakfast-2026-12-03');
    expect(notifications.scheduled[0].content).toMatchObject({ title: 'Обед' });
    await first.unmount();

    await addEntry(db, {
      userId: TEST_USER,
      localDate: '2026-12-03',
      eatenAt: new Date().toISOString(),
      meal: 'lunch',
      foodRef: null,
      name: 'Суп',
      grams: 300,
      kcal: 150,
      protein: 6,
      fat: 5,
      carbs: 20,
      method: 'manual',
    });
    const view = await renderWithApp(<ReminderSync />, db);
    await waitFor(() => expect(ids()).not.toContain('meal-lunch-2026-12-03'));
    expect(ids()).toContain('meal-lunch-2026-12-04');
    await view.unmount();
  });

  it('plans the weigh-in and leaves out today once the weight is logged', async () => {
    await setMeta(
      db,
      REMINDERS_META_KEY,
      JSON.stringify({ ...DEFAULT_REMINDERS, weigh: { on: true, time: '20:00', day: 'daily' } }),
    );
    const first = await renderWithApp(<ReminderSync />, db);
    await waitFor(() => expect(ids()).toContain('weigh-2026-12-03'));
    expect(ids()).toHaveLength(7);
    expect(notifications.scheduled[0].content).toMatchObject({ title: 'Взвешивание' });
    await first.unmount();

    await setWeightForDay(db, TEST_USER, 71.4, '2026-12-03');
    const view = await renderWithApp(<ReminderSync />, db);
    await waitFor(() => expect(ids()).not.toContain('weigh-2026-12-03'));
    expect(ids()).toContain('weigh-2026-12-04');
    await view.unmount();
  });

  it('plans water from the last glass and stops for today at the goal', async () => {
    await setMeta(
      db,
      REMINDERS_META_KEY,
      JSON.stringify({ ...DEFAULT_REMINDERS, water: { ...DEFAULT_REMINDERS.water, on: true } }),
    );
    await saveProfile(db, {
      userId: TEST_USER,
      sex: 'female',
      birthDate: '1990-01-01',
      heightCm: 165,
      activityLevel: 'moderate',
      goal: 'maintain',
      targetKcal: 1800,
      proteinG: 100,
      fatG: 60,
      carbsG: 200,
      macrosCustom: false,
    });
    await setWaterGoal(db, TEST_USER, 500);
    await addWater(db, TEST_USER, '2026-12-03', 250, new Date(2026, 11, 3, 9, 30));
    const first = await renderWithApp(<ReminderSync />, db);
    await waitFor(() => expect(ids()).toContain('water-2026-12-03-1130'));
    expect(ids()).not.toContain('water-2026-12-03-1200');
    expect(ids()).toContain('water-2026-12-04-1000');
    expect(notifications.scheduled[0].content).toMatchObject({ title: 'Вода' });
    await first.unmount();

    await addWater(db, TEST_USER, '2026-12-03', 250, new Date(2026, 11, 3, 9, 50));
    const view = await renderWithApp(<ReminderSync />, db);
    await waitFor(() => expect(ids()).not.toContain('water-2026-12-03-1130'));
    expect(ids().some((id) => String(id).startsWith('water-2026-12-03'))).toBe(false);
    expect(ids()).toHaveLength(6);
    await view.unmount();
  });

  it("plans the day summary with today's calories and follows the diary", async () => {
    await setMeta(
      db,
      REMINDERS_META_KEY,
      JSON.stringify({ ...DEFAULT_REMINDERS, summary: { on: true, time: '21:00' } }),
    );
    const first = await renderWithApp(<ReminderSync />, db);
    await waitFor(() => expect(ids()).toEqual(['summary-2026-12-03', 'summary-2026-12-04']));
    expect(notifications.scheduled.map((r) => r.content.body)).toEqual([
      'Сегодня в дневнике пока нет записей.',
      'Загляните в дневник: всё ли записано за день?',
    ]);
    expect(notifications.scheduled[0].content.title).toBe('Итог дня');
    await first.unmount();

    for (const kcal of [420.4, 1230]) {
      await addEntry(db, {
        userId: TEST_USER,
        localDate: '2026-12-03',
        eatenAt: new Date().toISOString(),
        meal: 'lunch',
        foodRef: null,
        name: 'Обед',
        grams: 300,
        kcal,
        protein: 20,
        fat: 15,
        carbs: 40,
        method: 'manual',
      });
    }
    const view = await renderWithApp(<ReminderSync />, db);
    await waitFor(() =>
      expect(notifications.scheduled.find((r) => r.identifier === 'summary-2026-12-03')).toEqual(
        expect.objectContaining({
          content: expect.objectContaining({
            body: 'Сегодня записано 1650 ккал. Всё ли внесено в дневник?',
          }),
        }),
      ),
    );
    expect(ids()).toHaveLength(2);
    await view.unmount();
  });

  it("opens today's diary for a tapped day summary", async () => {
    useSession.setState({ selectedDate: '2026-12-01' });
    setLastResponse(tapResponse('summary-2026-12-03', { summary: true, date: '2026-12-03' }));
    await renderWithApp(<ReminderSync />, db);
    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith('/'));
    expect(useSession.getState().selectedDate).toBeNull();
  });

  it("opens today's diary for a tapped water reminder", async () => {
    setLastResponse(tapResponse('water-2026-12-03-1200', { water: true, date: '2026-12-03' }));
    await renderWithApp(<ReminderSync />, db);
    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith('/'));
    expect(useSession.getState().selectedDate).toBeNull();
  });

  it('opens the profile for a tapped weigh-in reminder', async () => {
    setLastResponse(tapResponse('weigh-2026-12-03', { weigh: true, date: '2026-12-03' }));
    await renderWithApp(<ReminderSync />, db);
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/profile'));
  });

  it('opens food search for the meal of a tapped reminder', async () => {
    const { clearLastNotificationResponse } = jest.requireMock('expo-notifications') as {
      clearLastNotificationResponse: jest.Mock;
    };
    setLastResponse(tapResponse('meal-dinner-2026-12-03', { meal: 'dinner', date: '2026-12-03' }));
    await renderWithApp(<ReminderSync />, db);
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith({
        pathname: '/food/search',
        params: { meal: 'dinner', date: '2026-12-03' },
      }),
    );
    expect(clearLastNotificationResponse).toHaveBeenCalled();
  });

  it('opens the fasting timer for a tapped "target reached" notification', async () => {
    setLastResponse(tapResponse('fast-end', {}));
    await renderWithApp(<ReminderSync />, db);
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/fasting'));
  });

  it('ignores other actions on the fasting notification', async () => {
    setLastResponse(tapResponse('fast-end', {}, 'expo.modules.notifications.actions.DISMISS'));
    await renderWithApp(<ReminderSync />, db);
    // Effects have run once render resolves.
    expect(router.push).not.toHaveBeenCalled();
  });
});
