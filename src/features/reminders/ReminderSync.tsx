import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useEffectEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { useDiary, useReminderSettings } from '@/data/hooks';
import { mealValues } from '@/db/schema';
import { useToday } from '@/lib/use-today';
import { isFastEndTap } from '@/services/fasting/notifications';
import { reminderTarget, scheduleReminders } from '@/services/reminders/notifications';

import { planReminders } from './model';

/**
 * Keeps the scheduled meal reminders in step with the settings and today's diary (a meal
 * that is already logged gets no reminder), and opens food search for the meal of a tapped
 * reminder, or the fasting timer for the "target reached" notification. Renders nothing;
 * mounted once in the root layout.
 */
export function ReminderSync() {
  const { t } = useTranslation();
  const today = useToday();
  const settings = useReminderSettings().data;
  const entries = useDiary(today).data;
  const logged = entries ? mealValues.filter((m) => entries.some((e) => e.meal === m)) : null;
  // Only a change that alters the plan reschedules, not every refetch of the diary.
  const planKey = settings && logged ? JSON.stringify([settings, today, logged]) : null;

  const sync = useEffectEvent(() => {
    if (!settings || !logged) return;
    const planned = planReminders(settings, new Date(), new Set(logged));
    scheduleReminders(planned, {
      channelName: t('reminders.channel'),
      title: (meal) => t(`diary.meals.${meal}`),
      body: t('reminders.body'),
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
    } else if (isFastEndTap(response)) {
      Notifications.clearLastNotificationResponse();
      router.push('/fasting');
    }
  }, [response]);

  return null;
}
