import { Platform } from 'react-native';

import type { PlannedReminder, PlannedSummary } from '@/features/reminders/model';
import {
  getReminderPermission,
  isSummaryTap,
  isWaterTap,
  isWeighTap,
  reminderTarget,
  requestReminderPermission,
  scheduleReminders,
  scheduleSummaries,
  type ReminderTexts,
  type SummaryTexts,
} from '@/services/reminders/notifications';

import {
  notifications,
  resetNotifications,
  setNotificationPermission,
  tapResponse,
} from '../test-utils/notifications-mock';

jest.mock('expo-notifications', () =>
  require('../test-utils/notifications-mock').notificationsMock(),
);

const texts: ReminderTexts = {
  channelName: 'Напоминания о еде',
  title: (meal) =>
    ({ breakfast: 'Завтрак', lunch: 'Обед', dinner: 'Ужин', snack: 'Перекус' })[meal],
  body: 'Запишите, что вы съели.',
  weighTitle: 'Взвешивание',
  weighBody: 'Пора взвеситься.',
  waterTitle: 'Вода',
  waterBody: 'Пора выпить воды.',
};
const lunch: PlannedReminder = {
  kind: 'meal',
  id: 'meal-lunch-2026-12-04',
  meal: 'lunch',
  localDate: '2026-12-04',
  at: new Date(2026, 11, 4, 13, 30),
};
const dinner: PlannedReminder = {
  kind: 'meal',
  id: 'meal-dinner-2026-12-04',
  meal: 'dinner',
  localDate: '2026-12-04',
  at: new Date(2026, 11, 4, 19, 0),
};
const otherApp = { identifier: 'something-else', content: { title: 'x' }, trigger: null };
const ids = () => notifications.scheduled.map((r) => r.identifier);

beforeEach(() => {
  resetNotifications();
});

describe('scheduleReminders', () => {
  it('schedules each reminder once, at its time, leading to its meal', async () => {
    await scheduleReminders([lunch, dinner], texts);
    await scheduleReminders([lunch, dinner], texts);

    expect(ids()).toEqual(['meal-lunch-2026-12-04', 'meal-dinner-2026-12-04']);
    expect(notifications.scheduled[0]).toEqual({
      identifier: 'meal-lunch-2026-12-04',
      content: {
        title: 'Обед',
        body: 'Запишите, что вы съели.',
        data: { meal: 'lunch', date: '2026-12-04' },
      },
      trigger: { type: 'date', date: lunch.at, channelId: 'meal-reminders' },
    });
  });

  it('schedules a weigh-in reminder with its own text, and replaces it too', async () => {
    const weigh: PlannedReminder = {
      kind: 'weigh',
      id: 'weigh-2026-12-07',
      localDate: '2026-12-07',
      at: new Date(2026, 11, 7, 8, 0),
    };
    notifications.scheduled = [otherApp];
    await scheduleReminders([lunch, weigh], texts);
    expect(notifications.scheduled.at(-1)).toEqual({
      identifier: 'weigh-2026-12-07',
      content: {
        title: 'Взвешивание',
        body: 'Пора взвеситься.',
        data: { weigh: true, date: '2026-12-07' },
      },
      trigger: { type: 'date', date: weigh.at, channelId: 'meal-reminders' },
    });
    await scheduleReminders([lunch], texts);
    expect(ids()).toEqual(['something-else', 'meal-lunch-2026-12-04']);
  });

  it('schedules water reminders with their own text, and replaces them too', async () => {
    const water: PlannedReminder = {
      kind: 'water',
      id: 'water-2026-12-07-1200',
      localDate: '2026-12-07',
      at: new Date(2026, 11, 7, 12, 0),
    };
    notifications.scheduled = [otherApp];
    await scheduleReminders([water], texts);
    expect(notifications.scheduled.at(-1)).toEqual({
      identifier: 'water-2026-12-07-1200',
      content: {
        title: 'Вода',
        body: 'Пора выпить воды.',
        data: { water: true, date: '2026-12-07' },
      },
      trigger: { type: 'date', date: water.at, channelId: 'meal-reminders' },
    });
    await scheduleReminders([], texts);
    expect(ids()).toEqual(['something-else']);
  });

  it('replaces only its own reminders', async () => {
    notifications.scheduled = [otherApp];
    await scheduleReminders([lunch, dinner], texts);
    await scheduleReminders([dinner], texts);
    expect(ids()).toEqual(['something-else', 'meal-dinner-2026-12-04']);

    await scheduleReminders([], texts);
    expect(ids()).toEqual(['something-else']);
  });

  it('only clears them when notifications are not allowed, and never asks', async () => {
    await scheduleReminders([lunch], texts);
    setNotificationPermission({ granted: false, canAskAgain: true });
    await scheduleReminders([lunch, dinner], texts);
    expect(ids()).toEqual([]);
    expect(notifications.permission.granted).toBe(false);
  });

  it('runs one call after another, so the last plan wins', async () => {
    const first = scheduleReminders([lunch, dinner], texts);
    const second = scheduleReminders([dinner], texts);
    await Promise.all([first, second]);
    expect(ids()).toEqual(['meal-dinner-2026-12-04']);
  });

  it('keeps going after a failed call', async () => {
    const { getAllScheduledNotificationsAsync } = jest.requireMock('expo-notifications') as {
      getAllScheduledNotificationsAsync: jest.Mock;
    };
    getAllScheduledNotificationsAsync.mockRejectedValueOnce(new Error('native'));
    await expect(scheduleReminders([lunch], texts)).rejects.toThrow('native');
    await scheduleReminders([dinner], texts);
    expect(ids()).toEqual(['meal-dinner-2026-12-04']);
  });

  it('creates the Android channel with its name', async () => {
    const os = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    try {
      await scheduleReminders([lunch], texts);
    } finally {
      Object.defineProperty(Platform, 'OS', { value: os, configurable: true });
    }
    expect(notifications.channels).toEqual([{ id: 'meal-reminders', name: 'Напоминания о еде' }]);
  });
});

describe('permission', () => {
  it('asks only when it may', async () => {
    expect(await requestReminderPermission()).toBe('granted');

    setNotificationPermission(
      { granted: false, canAskAgain: true },
      { granted: false, canAskAgain: false },
    );
    expect(await getReminderPermission()).toBe('denied');
    expect(await requestReminderPermission()).toBe('blocked');

    setNotificationPermission(
      { granted: false, canAskAgain: true },
      { granted: true, canAskAgain: true },
    );
    expect(await requestReminderPermission()).toBe('granted');
  });
});

describe('reminderTarget', () => {
  it('reads the meal and day of a tapped reminder', () => {
    const response = tapResponse('meal-lunch-2026-12-04', { meal: 'lunch', date: '2026-12-04' });
    expect(reminderTarget(response)).toEqual({ meal: 'lunch', date: '2026-12-04' });
  });

  it('ignores anything else', () => {
    const data = { meal: 'lunch', date: '2026-12-04' };
    expect(reminderTarget(null)).toBeNull();
    expect(reminderTarget(undefined)).toBeNull();
    expect(reminderTarget(tapResponse('something-else', data))).toBeNull();
    expect(reminderTarget(tapResponse('meal-lunch', data, 'dismiss'))).toBeNull();
    expect(
      reminderTarget(tapResponse('meal-x', { meal: 'brunch', date: '2026-12-04' })),
    ).toBeNull();
    expect(reminderTarget(tapResponse('meal-x', { meal: 'lunch', date: 'tomorrow' }))).toBeNull();
  });
});

describe('isWeighTap', () => {
  it('knows a tapped weigh-in reminder and nothing else', () => {
    expect(isWeighTap(tapResponse('weigh-2026-12-07', { weigh: true }))).toBe(true);
    expect(isWeighTap(tapResponse('weigh-2026-12-07', { weigh: true }, 'dismiss'))).toBe(false);
    expect(isWeighTap(tapResponse('meal-lunch-2026-12-04', {}))).toBe(false);
    expect(isWeighTap(null)).toBe(false);
  });
});

describe('isWaterTap', () => {
  it('knows a tapped water reminder and nothing else', () => {
    expect(isWaterTap(tapResponse('water-2026-12-07-1200', { water: true }))).toBe(true);
    expect(isWaterTap(tapResponse('water-2026-12-07-1200', { water: true }, 'dismiss'))).toBe(
      false,
    );
    expect(isWaterTap(tapResponse('weigh-2026-12-07', { weigh: true }))).toBe(false);
    expect(isWaterTap(null)).toBe(false);
  });
});

describe('scheduleSummaries', () => {
  const summaryTexts: SummaryTexts = {
    channelName: 'Напоминания',
    title: 'Итог дня',
    body: (s) => (s.today ? 'Сегодня записано 1650 ккал.' : 'Загляните в дневник.'),
  };
  const today: PlannedSummary = {
    id: 'summary-2026-12-04',
    localDate: '2026-12-04',
    at: new Date(2026, 11, 4, 21, 0),
    today: true,
  };
  const tomorrow: PlannedSummary = {
    id: 'summary-2026-12-05',
    localDate: '2026-12-05',
    at: new Date(2026, 11, 5, 21, 0),
    today: false,
  };

  it('schedules each day with its own text and leaves the other reminders alone', async () => {
    notifications.scheduled = [otherApp];
    await scheduleReminders([lunch], texts);
    await scheduleSummaries([today, tomorrow], summaryTexts);
    expect(ids()).toEqual([
      'something-else',
      'meal-lunch-2026-12-04',
      'summary-2026-12-04',
      'summary-2026-12-05',
    ]);
    expect(notifications.scheduled[2]).toEqual({
      identifier: 'summary-2026-12-04',
      content: {
        title: 'Итог дня',
        body: 'Сегодня записано 1650 ккал.',
        data: { summary: true, date: '2026-12-04' },
      },
      trigger: { type: 'date', date: today.at, channelId: 'meal-reminders' },
    });
    expect(notifications.scheduled[3].content.body).toBe('Загляните в дневник.');

    // Meal reminders replaced on their own keep the summaries, and the other way round.
    await scheduleReminders([], texts);
    expect(ids()).toEqual(['something-else', 'summary-2026-12-04', 'summary-2026-12-05']);
    await scheduleSummaries([tomorrow], summaryTexts);
    expect(ids()).toEqual(['something-else', 'summary-2026-12-05']);
  });

  it('only clears them when notifications are not allowed', async () => {
    await scheduleSummaries([today], summaryTexts);
    setNotificationPermission({ granted: false, canAskAgain: true });
    await scheduleSummaries([today, tomorrow], summaryTexts);
    expect(ids()).toEqual([]);
  });
});

describe('isSummaryTap', () => {
  it('knows a tapped day summary and nothing else', () => {
    expect(isSummaryTap(tapResponse('summary-2026-12-04', { summary: true }))).toBe(true);
    expect(isSummaryTap(tapResponse('summary-2026-12-04', { summary: true }, 'dismiss'))).toBe(
      false,
    );
    expect(isSummaryTap(tapResponse('water-2026-12-07-1200', { water: true }))).toBe(false);
    expect(isSummaryTap(null)).toBe(false);
  });
});
