import {
  AndroidImportance,
  cancelScheduledNotificationAsync,
  DEFAULT_ACTION_IDENTIFIER,
  getAllScheduledNotificationsAsync,
  getPermissionsAsync,
  requestPermissionsAsync,
  scheduleNotificationAsync,
  SchedulableTriggerInputTypes,
  setNotificationChannelAsync,
  type NotificationPermissionsStatus,
  type NotificationResponse,
} from 'expo-notifications';
import { Platform } from 'react-native';

import { mealValues, type Meal } from '@/db/schema';
import type { PlannedReminder, PlannedSummary } from '@/features/reminders/model';
import { isLocalDate, type LocalDate } from '@/lib/local-date';

/** One channel for meal, weigh-in and water reminders; the id stays from when it held only meals. */
const CHANNEL = 'meal-reminders';
/** Identifiers of this feature's notifications start with these (see planReminders). */
const PREFIX = 'meal-';
const WEIGH_PREFIX = 'weigh-';
const WATER_PREFIX = 'water-';
/** The day summary is replaced on its own, whenever today's diary changes. */
const SUMMARY_PREFIX = 'summary-';
const isOwn = (identifier: string) =>
  identifier.startsWith(PREFIX) ||
  identifier.startsWith(WEIGH_PREFIX) ||
  identifier.startsWith(WATER_PREFIX);

export type ReminderPermission = 'granted' | 'denied' | 'blocked';

function toPermission(status: NotificationPermissionsStatus): ReminderPermission {
  if (status.granted) return 'granted';
  return status.canAskAgain ? 'denied' : 'blocked';
}

/** Whether reminders can be shown now, without asking. */
export async function getReminderPermission(): Promise<ReminderPermission> {
  return toPermission(await getPermissionsAsync());
}

/** Asks for notifications if needed; 'blocked' means only the phone settings can allow them. */
export async function requestReminderPermission(): Promise<ReminderPermission> {
  const current = await getPermissionsAsync();
  if (current.granted || !current.canAskAgain) return toPermission(current);
  return toPermission(await requestPermissionsAsync());
}

export interface ReminderTexts {
  channelName: string;
  title: (meal: Meal) => string;
  body: string;
  weighTitle: string;
  weighBody: string;
  waterTitle: string;
  waterBody: string;
}

let queue: Promise<void> = Promise.resolve();

/**
 * Replaces the scheduled meal, weigh-in and water reminders with the planned ones. Without permission it only
 * clears them; it never asks, so it is safe to run at every start. Calls run one after
 * another, so a quick second call cannot interleave with the first and leave stale ones.
 */
export function scheduleReminders(planned: PlannedReminder[], texts: ReminderTexts) {
  const run = queue.then(() => replaceReminders(planned, texts));
  queue = run.catch(() => undefined);
  return run;
}

async function replaceReminders(planned: PlannedReminder[], texts: ReminderTexts) {
  const scheduled = await getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((request) => isOwn(request.identifier))
      .map((request) => cancelScheduledNotificationAsync(request.identifier)),
  );
  if (planned.length === 0) return;
  if (!(await getPermissionsAsync()).granted) return;

  if (Platform.OS === 'android') {
    await setNotificationChannelAsync(CHANNEL, {
      name: texts.channelName,
      importance: AndroidImportance.DEFAULT,
    });
  }
  for (const reminder of planned) {
    await scheduleNotificationAsync({
      identifier: reminder.id,
      content: contentOf(reminder, texts),
      trigger: {
        type: SchedulableTriggerInputTypes.DATE,
        date: reminder.at,
        channelId: CHANNEL,
      },
    });
  }
}

export interface SummaryTexts {
  channelName: string;
  title: string;
  body: (summary: PlannedSummary) => string;
}

/**
 * Replaces the scheduled day summaries with the planned ones, in the same queue as the other
 * reminders. Like them it never asks for permission and only clears them without it.
 */
export function scheduleSummaries(planned: PlannedSummary[], texts: SummaryTexts) {
  const run = queue.then(() => replaceSummaries(planned, texts));
  queue = run.catch(() => undefined);
  return run;
}

async function replaceSummaries(planned: PlannedSummary[], texts: SummaryTexts) {
  const scheduled = await getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((request) => request.identifier.startsWith(SUMMARY_PREFIX))
      .map((request) => cancelScheduledNotificationAsync(request.identifier)),
  );
  if (planned.length === 0) return;
  if (!(await getPermissionsAsync()).granted) return;

  if (Platform.OS === 'android') {
    await setNotificationChannelAsync(CHANNEL, {
      name: texts.channelName,
      importance: AndroidImportance.DEFAULT,
    });
  }
  for (const summary of planned) {
    await scheduleNotificationAsync({
      identifier: summary.id,
      content: {
        title: texts.title,
        body: texts.body(summary),
        data: { summary: true, date: summary.localDate },
      },
      trigger: {
        type: SchedulableTriggerInputTypes.DATE,
        date: summary.at,
        channelId: CHANNEL,
      },
    });
  }
}

function contentOf(reminder: PlannedReminder, texts: ReminderTexts) {
  switch (reminder.kind) {
    case 'meal':
      return {
        title: texts.title(reminder.meal),
        body: texts.body,
        data: { meal: reminder.meal, date: reminder.localDate },
      };
    case 'weigh':
      return {
        title: texts.weighTitle,
        body: texts.weighBody,
        data: { weigh: true, date: reminder.localDate },
      };
    case 'water':
      return {
        title: texts.waterTitle,
        body: texts.waterBody,
        data: { water: true, date: reminder.localDate },
      };
  }
}

/** The meal and day a tapped reminder is about; null for anything that is not one. */
export function reminderTarget(
  response: NotificationResponse | null | undefined,
): { meal: Meal; date: LocalDate } | null {
  if (!response || response.actionIdentifier !== DEFAULT_ACTION_IDENTIFIER) {
    return null;
  }
  const { identifier, content } = response.notification.request;
  const meal = content.data?.meal;
  const date = content.data?.date;
  if (!identifier.startsWith(PREFIX)) return null;
  if (typeof meal !== 'string' || !(mealValues as readonly string[]).includes(meal)) return null;
  if (typeof date !== 'string' || !isLocalDate(date)) return null;
  return { meal: meal as Meal, date };
}

/** Whether the person tapped a weigh-in reminder (it opens the profile, where weight is logged). */
export function isWeighTap(response: NotificationResponse | null | undefined): boolean {
  return (
    response?.actionIdentifier === DEFAULT_ACTION_IDENTIFIER &&
    response.notification.request.identifier.startsWith(WEIGH_PREFIX)
  );
}

/** Whether the person tapped a water reminder (it opens today's diary, where water is logged). */
export function isWaterTap(response: NotificationResponse | null | undefined): boolean {
  return (
    response?.actionIdentifier === DEFAULT_ACTION_IDENTIFIER &&
    response.notification.request.identifier.startsWith(WATER_PREFIX)
  );
}

/** Whether the person tapped a day summary (it opens today's diary). */
export function isSummaryTap(response: NotificationResponse | null | undefined): boolean {
  return (
    response?.actionIdentifier === DEFAULT_ACTION_IDENTIFIER &&
    response.notification.request.identifier.startsWith(SUMMARY_PREFIX)
  );
}
