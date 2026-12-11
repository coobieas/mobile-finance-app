import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Alert } from 'react-native';

import FastingScreen from '@/app/fasting';
import DiaryScreen from '@/app/index';
import ProfileScreen from '@/app/profile';
import {
  fastState,
  fastSummary,
  formatClock,
  lastPlan,
  parseStartTime,
  splitDuration,
  splitRemaining,
} from '@/features/fasting/model';
import {
  deleteFast,
  endFast,
  getActiveFast,
  listFinishedFasts,
  startFast,
} from '@/repositories/fasting';
import { addEntry, deleteEntry, lastMealAt } from '@/repositories/diary';
import { toLocalDate } from '@/lib/local-date';
import { saveProfile } from '@/repositories/profile';
import type { Db } from '@/repositories/types';

import {
  notifications,
  resetNotifications,
  setNotificationPermission,
} from '../test-utils/notifications-mock';
import { renderWithApp, TEST_USER } from '../test-utils/render';
import { resetRouterMock } from '../test-utils/router-mock';
import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));
jest.mock('expo-router', () => require('../test-utils/router-mock').routerMock());
jest.mock('expo-notifications', () =>
  require('../test-utils/notifications-mock').notificationsMock(),
);

const HOUR = 3_600_000;
const utc = (hour: number, minute = 0) => new Date(Date.UTC(2026, 11, 3, hour, minute));
const hoursAgo = (hours: number) => new Date(Date.now() - hours * HOUR);
let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  jest.clearAllMocks();
  resetRouterMock();
  resetNotifications();
});

describe('fasting model', () => {
  it('starts with the plan of the last fast', () => {
    expect(lastPlan([])).toBe(16);
    expect(lastPlan([{ targetHours: 18 }, { targetHours: 14 }])).toBe(18);
    expect(lastPlan([{ targetHours: 13 }])).toBe(16);
  });

  it('measures a fast against its target', () => {
    const fast = { startedAt: utc(8).toISOString(), endedAt: null, targetHours: 16 };
    expect(fastState(fast, utc(20))).toEqual({
      elapsedMs: 12 * HOUR,
      remainingMs: 4 * HOUR,
      progress: 0.75,
      reached: false,
      targetAt: new Date(Date.UTC(2026, 11, 4, 0, 0)),
    });
    expect(fastState(fast, utc(23, 30))).toMatchObject({ reached: false, progress: 15.5 / 16 });
    // A finished fast is measured to its end, however late it is now.
    const done = { ...fast, endedAt: new Date(Date.UTC(2026, 11, 4, 1, 0)).toISOString() };
    expect(fastState(done, new Date(Date.UTC(2026, 11, 9)))).toMatchObject({
      elapsedMs: 17 * HOUR,
      remainingMs: 0,
      progress: 1,
      reached: true,
    });
  });

  it('shows passed time rounded down and time left rounded up', () => {
    expect(splitDuration(12 * HOUR + 5 * 60_000 + 59_000)).toEqual({ hours: 12, minutes: 5 });
    expect(splitRemaining(59_000)).toEqual({ hours: 0, minutes: 1 });
    expect(splitRemaining(2 * HOUR)).toEqual({ hours: 2, minutes: 0 });
    expect(formatClock(new Date(2026, 11, 3, 7, 5))).toBe('07:05');
  });

  it('reads the start time, taking a later time for yesterday', () => {
    const now = new Date(2026, 11, 3, 22, 0, 30);
    expect(parseStartTime('  ', now)).toEqual({ at: now });
    expect(parseStartTime('20:30', now)).toEqual({ at: new Date(2026, 11, 3, 20, 30) });
    expect(parseStartTime('7.05', now)).toEqual({ at: new Date(2026, 11, 3, 7, 5) });
    expect(parseStartTime('23:15', now)).toEqual({ at: new Date(2026, 11, 2, 23, 15) });
    expect(parseStartTime('25:00', now)).toEqual({ error: 'invalid' });
    expect(parseStartTime('20:75', now)).toEqual({ error: 'invalid' });
    expect(parseStartTime('восемь', now)).toEqual({ error: 'invalid' });
  });
});

describe('fasting summary', () => {
  const fast = (start: number, end: number | null, targetHours = 16) => ({
    startedAt: utc(start).toISOString(),
    endedAt: end == null ? null : utc(end, 30).toISOString(),
    targetHours,
  });

  it('counts finished fasts, the reached targets, the average and the longest', () => {
    expect(fastSummary([fast(0, 16), fast(1, 13), fast(2, 20, 18)])).toEqual({
      count: 3,
      reached: 2,
      averageMs: ((16.5 + 12.5 + 18.5) / 3) * HOUR,
      longestMs: 18.5 * HOUR,
    });
  });

  it('needs two finished fasts, and leaves one going on out', () => {
    expect(fastSummary([])).toBeNull();
    expect(fastSummary([fast(0, 16)])).toBeNull();
    expect(fastSummary([fast(0, 16), fast(5, null)])).toBeNull();
  });
});

describe('fasting repository', () => {
  it('keeps one fast going at a time and lists the finished ones', async () => {
    const first = await startFast(db, 'u', utc(0), 16, utc(0));
    expect(await startFast(db, 'u', utc(1), 18, utc(1))).toEqual(first);
    await startFast(db, 'other', utc(1), 12, utc(1));
    expect(await getActiveFast(db, 'u')).toMatchObject({ id: first.id, targetHours: 16 });

    await endFast(db, first.id, utc(17), utc(17));
    expect(await getActiveFast(db, 'u')).toBeNull();
    const second = await startFast(db, 'u', utc(20), 14, utc(20));
    await endFast(db, second.id, utc(23), utc(23));

    expect((await listFinishedFasts(db, 'u')).map((f) => f.targetHours)).toEqual([14, 16]);
    await deleteFast(db, second.id, utc(23, 30));
    expect((await listFinishedFasts(db, 'u')).map((f) => f.id)).toEqual([first.id]);
  });
});

function meal(
  eatenAt: Date,
  { loggedAt = eatenAt, localDate = toLocalDate(eatenAt), userId = TEST_USER } = {},
) {
  return addEntry(
    db,
    {
      userId,
      localDate,
      eatenAt: eatenAt.toISOString(),
      meal: 'dinner',
      foodRef: null,
      name: 'Ужин',
      grams: null,
      kcal: 500,
      protein: 20,
      fat: 20,
      carbs: 50,
      method: 'manual',
    },
    loggedAt,
  );
}

describe('last meal from the diary', () => {
  const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute);
  const since = at(2, 22);
  const until = at(3, 22);

  it('takes the latest entry logged on its own day within the window', async () => {
    // Added to yesterday this evening: its time is yesterday's midday, no meal time.
    await meal(at(3, 12), { loggedAt: at(3, 21), localDate: '2026-12-02' });
    expect(await lastMealAt(db, TEST_USER, since, until)).toBeNull();

    await meal(at(3, 8, 30));
    const dinner = await meal(at(3, 19, 40));
    const deleted = await meal(at(3, 21));
    await deleteEntry(db, deleted.id);
    await meal(at(3, 21, 30), { userId: 'someone-else' });
    await meal(at(3, 23)); // after the window
    await meal(at(2, 20)); // before it

    expect(await lastMealAt(db, TEST_USER, since, until)).toBe(dinner.eatenAt);
  });
});

describe('FastingScreen', () => {
  it('offers the time of the last meal in the diary as the start', async () => {
    const eaten = hoursAgo(3);
    await meal(eaten);
    await renderWithApp(<FastingScreen />, db);
    const clock = formatClock(eaten);
    const offer = await screen.findByRole('button', {
      name: `Подставить время последней записи в дневнике, ${clock}`,
    });
    expect(screen.getByText(`Из дневника: ${clock}`)).toBeTruthy();

    await fireEvent.press(offer);
    expect(screen.getByLabelText('Последний приём пищи, ЧЧ:ММ')).toHaveProp('value', clock);
    expect(screen.queryByText(`Из дневника: ${clock}`)).toBeNull();
    await fireEvent.press(screen.getByText('Начать'));
    expect(await screen.findByTestId('fast-elapsed')).toHaveTextContent(/^[23] ч \d+ мин$/);
    const started = (await getActiveFast(db, TEST_USER))!.startedAt;
    expect(formatClock(new Date(started))).toBe(clock);
  });

  it('offers nothing without a meal in the last day', async () => {
    await meal(hoursAgo(30));
    await renderWithApp(<FastingScreen />, db);
    expect(await screen.findByText('Завершённых голоданий пока нет.')).toBeTruthy();
    expect(screen.queryByText(/^Из дневника:/)).toBeNull();
  });

  it('starts a fast with the chosen plan from the time of the last meal', async () => {
    await renderWithApp(<FastingScreen />, db);
    expect(await screen.findByText('Завершённых голоданий пока нет.')).toBeTruthy();
    expect(screen.getByRole('radio', { name: '16 ч' }).props.accessibilityState.checked).toBe(true);

    await fireEvent.press(screen.getByRole('radio', { name: '18 ч' }));
    const time = screen.getByLabelText('Последний приём пищи, ЧЧ:ММ');
    await fireEvent.changeText(time, '8 вечера');
    await fireEvent.press(screen.getByText('Начать'));
    expect(screen.getByText('Укажите время в виде 20:30.')).toBeTruthy();

    await fireEvent.changeText(time, formatClock(new Date(Date.now() - 2 * HOUR - 5 * 60_000)));
    await fireEvent.press(screen.getByText('Начать'));

    // The typed time has no seconds, so a minute may tick over before the screen shows it.
    expect(await screen.findByTestId('fast-elapsed')).toHaveTextContent(/^2 ч [56] мин$/);
    expect(screen.getByText(/^Цель 18 ч: /)).toBeTruthy();
    expect(screen.getByText(/^Осталось 15 ч 5[45] мин$/)).toBeTruthy();
    expect(await getActiveFast(db, TEST_USER)).toMatchObject({ targetHours: 18, endedAt: null });
  });

  it('reminds at the target and ends early after asking', async () => {
    const fast = await startFast(db, TEST_USER, hoursAgo(10), 16);
    const alert = jest.spyOn(Alert, 'alert');
    await renderWithApp(<FastingScreen />, db);

    expect(await screen.findByTestId('fast-elapsed')).toHaveTextContent('10 ч 0 мин');
    expect(screen.getByText('Осталось 6 ч 0 мин')).toBeTruthy();

    await fireEvent(
      screen.getByLabelText('Напомнить, когда цель будет достигнута'),
      'valueChange',
      true,
    );
    await waitFor(async () =>
      expect(await getActiveFast(db, TEST_USER)).toMatchObject({ notify: true }),
    );
    expect(notifications.scheduled).toEqual([
      expect.objectContaining({
        identifier: 'fast-end',
        content: expect.objectContaining({ title: 'Цель голодания достигнута' }),
        trigger: expect.objectContaining({ date: fastState(fast, new Date()).targetAt }),
      }),
    ]);

    await fireEvent.press(screen.getByText('Завершить'));
    expect(alert.mock.calls[0][0]).toBe('Завершить раньше цели?');
    expect(alert.mock.calls[0][1]).toBe(
      'Прошло 10 ч 0 мин из 16 ч. Голодание сохранится в журнале как есть.',
    );
    alert.mock.calls[0][2]![1].onPress!();

    expect(await screen.findByText(/завершено раньше цели/)).toBeTruthy();
    expect(screen.getByText('Начать')).toBeTruthy();
    expect(await getActiveFast(db, TEST_USER)).toBeNull();
    await waitFor(() => expect(notifications.scheduled).toEqual([]));
  });

  it('says so when notifications are blocked', async () => {
    await startFast(db, TEST_USER, hoursAgo(1), 16);
    setNotificationPermission({ granted: false, canAskAgain: false });
    await renderWithApp(<FastingScreen />, db);

    await fireEvent(
      await screen.findByLabelText('Напомнить, когда цель будет достигнута'),
      'valueChange',
      true,
    );
    expect(await screen.findByText(/запрещены в настройках телефона/)).toBeTruthy();
    expect(notifications.scheduled).toEqual([]);
    expect(await getActiveFast(db, TEST_USER)).toMatchObject({ notify: false });
  });

  it('ends a fast that reached its target without asking, and deletes it from the log', async () => {
    await startFast(db, TEST_USER, hoursAgo(17), 16);
    const alert = jest.spyOn(Alert, 'alert');
    await renderWithApp(<FastingScreen />, db);

    expect(await screen.findByText('Цель 16 ч достигнута')).toBeTruthy();
    expect(screen.queryByLabelText('Напомнить, когда цель будет достигнута')).toBeNull();
    await fireEvent.press(screen.getByText('Завершить'));
    expect(alert).not.toHaveBeenCalled();

    const row = await screen.findByLabelText(/: 17 ч 0 мин из 16 ч, цель достигнута$/);
    expect(row).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: /^Удалить голодание за / }));
    expect(alert.mock.calls[0][0]).toBe('Удалить голодание?');
    alert.mock.calls[0][2]![1].onPress!();
    expect(await screen.findByText('Завершённых голоданий пока нет.')).toBeTruthy();
    // The next fast starts with the same plan.
    expect(screen.getByRole('radio', { name: '16 ч' }).props.accessibilityState.checked).toBe(true);
  });
});

describe('fasting journal summary', () => {
  it('sums up the journal from two finished fasts', async () => {
    const first = await startFast(db, TEST_USER, hoursAgo(60), 16);
    await endFast(db, first.id, hoursAgo(42));
    const second = await startFast(db, TEST_USER, hoursAgo(30), 16);
    await endFast(db, second.id, hoursAgo(16));
    await renderWithApp(<FastingScreen />, db);

    expect(
      await screen.findByLabelText(
        'Голоданий в журнале: 2, цель достигнута: 1. В среднем 16 ч 0 мин, самое долгое 18 ч 0 мин.',
      ),
    ).toBeTruthy();
  });

  it('shows no summary for a single fast', async () => {
    const only = await startFast(db, TEST_USER, hoursAgo(30), 16);
    await endFast(db, only.id, hoursAgo(13));
    await renderWithApp(<FastingScreen />, db);
    expect(await screen.findByText('Журнал голоданий')).toBeTruthy();
    expect(screen.queryByTestId('fast-summary')).toBeNull();
  });
});

describe('fasting elsewhere', () => {
  beforeEach(async () => {
    await saveProfile(db, {
      userId: TEST_USER,
      sex: 'male',
      birthDate: '1990-01-01',
      heightCm: 180,
      activityLevel: 'moderate',
      goal: 'maintain',
      targetKcal: 2000,
      proteinG: 120,
      fatG: 60,
      carbsG: 240,
      macrosCustom: false,
    });
  });

  it('shows a fast going on at the top of today’s diary', async () => {
    await startFast(db, TEST_USER, hoursAgo(10), 16);
    await renderWithApp(<DiaryScreen />, db);

    await fireEvent.press(
      await screen.findByRole('button', { name: 'Голодание: 10 ч 0 мин из 16 ч' }),
    );
    expect(router.push).toHaveBeenCalledWith('/fasting');
  });

  it('shows nothing in the diary without a fast', async () => {
    await renderWithApp(<DiaryScreen />, db);
    expect(await screen.findByText('Завтрак')).toBeTruthy();
    expect(screen.queryByText(/^Голодание:/)).toBeNull();
  });

  it('opens from the profile', async () => {
    await renderWithApp(<ProfileScreen />, db);
    await fireEvent.press(await screen.findByText('Интервальное голодание'));
    expect(router.push).toHaveBeenCalledWith('/fasting');
  });
});
