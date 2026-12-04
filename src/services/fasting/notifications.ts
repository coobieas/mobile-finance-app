import {
  AndroidImportance,
  cancelScheduledNotificationAsync,
  DEFAULT_ACTION_IDENTIFIER,
  getPermissionsAsync,
  scheduleNotificationAsync,
  SchedulableTriggerInputTypes,
  setNotificationChannelAsync,
  type NotificationResponse,
} from 'expo-notifications';
import { Platform } from 'react-native';

/** One fast goes on at a time, so its notification has a fixed identifier. */
export const FAST_NOTIFICATION_ID = 'fast-end';
const CHANNEL = 'fasting';

export interface FastNotificationTexts {
  channelName: string;
  title: string;
  body: string;
}

/**
 * Schedules the "target reached" notification, replacing an earlier one. Never asks for
 * permission (the screen does that when the person turns it on); false without it.
 */
export async function scheduleFastEnd(at: Date, texts: FastNotificationTexts): Promise<boolean> {
  if (!(await getPermissionsAsync()).granted) return false;
  if (Platform.OS === 'android') {
    await setNotificationChannelAsync(CHANNEL, {
      name: texts.channelName,
      importance: AndroidImportance.DEFAULT,
    });
  }
  await cancelScheduledNotificationAsync(FAST_NOTIFICATION_ID);
  await scheduleNotificationAsync({
    identifier: FAST_NOTIFICATION_ID,
    content: { title: texts.title, body: texts.body },
    trigger: { type: SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL },
  });
  return true;
}

export async function cancelFastEnd(): Promise<void> {
  await cancelScheduledNotificationAsync(FAST_NOTIFICATION_ID);
}

/** Whether the person tapped the "target reached" notification. */
export function isFastEndTap(response: NotificationResponse | null | undefined): boolean {
  return (
    response?.actionIdentifier === DEFAULT_ACTION_IDENTIFIER &&
    response.notification.request.identifier === FAST_NOTIFICATION_ID
  );
}
