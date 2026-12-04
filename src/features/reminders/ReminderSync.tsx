import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useEffectEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { useDiary, useLatestWeight, useReminderSettings } from '@/data/hooks';
import { mealValues } from '@/db/schema';
import { useToday } from '@/lib/use-today';
import { isFastEndTap } from '@/services/fasting/notifications';
import { isWeighTap, reminderTarget, scheduleReminders } from '@/services/reminders/notifications';

import { planReminders } from './model';

/**
 * Keeps the scheduled meal and weigh-in reminders in step with the settings, today's diary
 * and today's weight (what is already logged gets no reminder), and opens food search for
 * the meal of a tapped reminder, the profile for a weigh-in, or the fasting timer for the
 * "target reached" notification. Renders nothing; mounted once in the root layout.
 */
export function ReminderSync() {
  const { t } = useTranslation();
  const today = useToday();
  const settings = useReminderSettings().data;
  const entries = useDiary(today).data;
  const latest = useLatestWeight();
  const logged = entries ? mealValues.filter((m) => entries.some((e) => e.meal === m)) : null;
  const weighed = latest.isSuccess ? latest.data?.localDate === today : null;
  // Only a change that alters the plan reschedules, not every refetch of the diary.
  const planKey =
    settings && logged && weighed != null
      ? JSON.stringify([settings, today, logged, weighed])
      : null;

  const sync = useEffectEvent(() => {
    if (!settings || !logged || weighed == null) return;
    const planned = planReminders(settings, new Date(), new Set(logged), weighed);
    scheduleReminders(planned, {
      channelName: t('reminders.channel'),
      title: (meal) => t(`diary.meals.${meal}`),
      body: t('reminders.body'),
      weighTitle: t('reminders.weighTitle'),
      weighBody: t('reminders.weighBody'),
    }).catch(() => {
      // The earlier schedule stays; the next start or change tries again.
    });
  });
  useEffect(() => {
    if (planKey) sync();
  }, [planKey]);

  const response = Notifications.useLastNotificationResponse();
  useEffect(() => {
    const target = reminderTarget(response);
    if (target) {
      Notifications.clearLastNotificationResponse();
      router.push({ pathname: '/food/search', params: target });
    } else if (isWeighTap(response)) {
      Notifications.clearLastNotificationResponse();
      router.push('/profile');
    } else if (isFastEndTap(response)) {
      Notifications.clearLastNotificationResponse();
      router.push('/fasting');
    }
  }, [response]);

  return null;
}
