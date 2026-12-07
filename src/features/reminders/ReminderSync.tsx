import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useEffectEvent } from 'react';
import { useTranslation } from 'react-i18next';

import {
  useDiary,
  useLastWater,
  useLatestWeight,
  useProfile,
  useReminderSettings,
  useWater,
} from '@/data/hooks';
import { mealValues } from '@/db/schema';
import { useToday } from '@/lib/use-today';
import { isFastEndTap } from '@/services/fasting/notifications';
import {
  isWaterTap,
  isWeighTap,
  reminderTarget,
  scheduleReminders,
} from '@/services/reminders/notifications';
import { useSession } from '@/stores/session';

import { planReminders } from './model';

/**
 * Keeps the scheduled meal, weigh-in and water reminders in step with the settings, today's
 * diary, weight and water (what is already logged gets no reminder, and water reminders
 * count from the last glass), and opens food search for the meal of a tapped reminder, the
 * profile for a weigh-in, today's diary for water, or the fasting timer for the "target
 * reached" notification. Renders nothing; mounted once in the root layout.
 */
export function ReminderSync() {
  const { t } = useTranslation();
  const today = useToday();
  const settings = useReminderSettings().data;
  const entries = useDiary(today).data;
  const latest = useLatestWeight();
  const profile = useProfile();
  const waterMl = useWater(today).data;
  const lastWater = useLastWater(today);
  const logged = entries ? mealValues.filter((m) => entries.some((e) => e.meal === m)) : null;
  const weighed = latest.isSuccess ? latest.data?.localDate === today : null;
  const goal = profile.data?.waterGoalMl ?? null;
  const water =
    profile.isSuccess && waterMl != null && lastWater.isSuccess
      ? { lastAt: lastWater.data, goalReached: goal != null && waterMl >= goal }
      : null;
  // Only a change that alters the plan reschedules, not every refetch of the diary.
  const planKey =
    settings && logged && weighed != null && water
      ? JSON.stringify([settings, today, logged, weighed, water])
      : null;

  const sync = useEffectEvent(() => {
    if (!settings || !logged || weighed == null || !water) return;
    const planned = planReminders(settings, new Date(), new Set(logged), weighed, {
      lastAt: water.lastAt ? new Date(water.lastAt) : null,
      goalReached: water.goalReached,
    });
    scheduleReminders(planned, {
      channelName: t('reminders.channel'),
      title: (meal) => t(`diary.meals.${meal}`),
      body: t('reminders.body'),
      weighTitle: t('reminders.weighTitle'),
      weighBody: t('reminders.weighBody'),
      waterTitle: t('reminders.waterTitle'),
      waterBody: t('reminders.waterBody'),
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
    } else if (isWaterTap(response)) {
      Notifications.clearLastNotificationResponse();
      // No selected day means today's diary.
      useSession.setState({ selectedDate: null });
      router.dismissTo('/');
    } else if (isFastEndTap(response)) {
      Notifications.clearLastNotificationResponse();
      router.push('/fasting');
    }
  }, [response]);

  return null;
}
