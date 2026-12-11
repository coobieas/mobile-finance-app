import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AppState,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';

import { useReminderSettings, useSaveReminderSettings } from '@/data/hooks';
import { mealValues, type Meal } from '@/db/schema';
import {
  invalidTimes,
  maskTimeInput,
  normalizeReminders,
  summaryTimeInvalid,
  WATER_MAX_PER_DAY,
  waterEveryValues,
  waterTimes,
  waterTimesProblem,
  weighDayValues,
  weighTimeInvalid,
  type MealReminder,
  type ReminderSettings,
  type SummaryReminder,
  type WaterReminder,
  type WeighReminder,
} from '@/features/reminders/model';
import {
  getReminderPermission,
  requestReminderPermission,
  type ReminderPermission,
} from '@/services/reminders/notifications';
import { Field, Segmented } from '@/ui/form';
import { AppText, Button, Card, CenterMessage } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

/**
 * Meal reminders (on or off, and the time for each meal), the weigh-in reminder (time, and
 * every day or one weekday) and water reminders (first and last time, and how often). Off
 * until the person turns them on.
 */
export default function RemindersScreen() {
  const { t } = useTranslation();
  const settings = useReminderSettings();
  if (settings.isPending) return <CenterMessage loading />;
  if (settings.isError) return <CenterMessage>{t('common.loadError')}</CenterMessage>;
  return <RemindersForm initial={settings.data} />;
}

type Problem = Exclude<ReminderPermission, 'granted'> | 'save';

function RemindersForm({ initial }: { initial: ReminderSettings }) {
  const { t } = useTranslation();
  const c = useColors();
  const save = useSaveReminderSettings();
  const [draft, setDraft] = useState(initial);
  const [showErrors, setShowErrors] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [asking, setAsking] = useState(false);

  // Reminders that are on but no longer allowed by the phone say so, and the warning goes
  // away when the person comes back from the settings with notifications allowed.
  useEffect(() => {
    if (!initial.enabled) return;
    const check = () =>
      getReminderPermission().then(
        (permission) => setProblem(permission === 'granted' ? null : permission),
        () => undefined,
      );
    check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => sub.remove();
  }, [initial.enabled]);

  const invalid = showErrors && draft.enabled ? invalidTimes(draft.meals) : [];
  const setMeal = (meal: Meal, change: Partial<MealReminder>) =>
    setDraft((d) => ({ ...d, meals: { ...d.meals, [meal]: { ...d.meals[meal], ...change } } }));
  const setWeigh = (change: Partial<WeighReminder>) =>
    setDraft((d) => ({ ...d, weigh: { ...d.weigh, ...change } }));
  const setWater = (change: Partial<WaterReminder>) =>
    setDraft((d) => ({ ...d, water: { ...d.water, ...change } }));
  const setSummary = (change: Partial<SummaryReminder>) =>
    setDraft((d) => ({ ...d, summary: { ...d.summary, ...change } }));
  const summary = draft.summary;
  const weigh = draft.weigh;
  const water = draft.water;
  const waterProblem = showErrors ? waterTimesProblem(water) : null;
  const waterPlan = waterTimes(water);

  const submit = async () => {
    setProblem(null);
    if (
      (draft.enabled && invalidTimes(draft.meals).length > 0) ||
      weighTimeInvalid(draft.weigh) ||
      waterTimesProblem(draft.water) ||
      summaryTimeInvalid(draft.summary)
    ) {
      setShowErrors(true);
      return;
    }
    if (draft.enabled || draft.weigh.on || draft.water.on || draft.summary.on) {
      setAsking(true);
      let permission: ReminderPermission;
      try {
        permission = await requestReminderPermission();
      } catch {
        permission = 'denied';
      } finally {
        setAsking(false);
      }
      if (permission !== 'granted') {
        setProblem(permission);
        return;
      }
    }
    save.mutate(normalizeReminders(draft), {
      onSuccess: () => router.back(),
      onError: () => setProblem('save'),
    });
  };

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <AppText variant="muted">{t('reminders.intro')}</AppText>

      <Card style={styles.row}>
        <AppText style={styles.flex}>{t('reminders.enabled')}</AppText>
        <Switch
          accessibilityLabel={t('reminders.enabled')}
          value={draft.enabled}
          onValueChange={(enabled) => setDraft((d) => ({ ...d, enabled }))}
          trackColor={{ true: c.primary }}
        />
      </Card>

      {draft.enabled ? (
        <Card style={styles.list}>
          {mealValues.map((meal, i) => {
            const name = t(`diary.meals.${meal}`);
            const reminder = draft.meals[meal];
            return (
              <View
                key={meal}
                style={[
                  styles.meal,
                  i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
                ]}
              >
                <View style={styles.row}>
                  <AppText style={styles.flex}>{name}</AppText>
                  <Switch
                    accessibilityLabel={t('reminders.meal', { meal: name })}
                    value={reminder.on}
                    onValueChange={(on) => setMeal(meal, { on })}
                    trackColor={{ true: c.primary }}
                  />
                </View>
                {reminder.on ? (
                  <Field
                    label={t('reminders.time')}
                    accessibilityLabel={t('reminders.timeLabel', { meal: name })}
                    value={reminder.time}
                    onChangeText={(text) => setMeal(meal, { time: maskTimeInput(text) })}
                    keyboardType="number-pad"
                    placeholder="09:00"
                    maxLength={5}
                    error={invalid.includes(meal) ? t('reminders.timeInvalid') : null}
                  />
                ) : null}
              </View>
            );
          })}
        </Card>
      ) : null}

      <Card style={styles.list}>
        <View style={[styles.row, styles.weighRow]}>
          <AppText style={styles.flex}>{t('reminders.weigh')}</AppText>
          <Switch
            accessibilityLabel={t('reminders.weigh')}
            value={weigh.on}
            onValueChange={(on) => setWeigh({ on })}
            trackColor={{ true: c.primary }}
          />
        </View>
        {weigh.on ? (
          <View style={styles.weigh}>
            <Field
              label={t('reminders.time')}
              accessibilityLabel={t('reminders.weighTimeLabel')}
              value={weigh.time}
              onChangeText={(text) => setWeigh({ time: maskTimeInput(text) })}
              keyboardType="number-pad"
              placeholder="08:00"
              maxLength={5}
              error={showErrors && weighTimeInvalid(weigh) ? t('reminders.timeInvalid') : null}
            />
            <AppText variant="caption">{t('reminders.weighDay')}</AppText>
            <View style={styles.days} accessibilityRole="radiogroup">
              {weighDayValues.map((day) => {
                const selected = weigh.day === day;
                return (
                  <Pressable
                    key={day}
                    accessibilityRole="radio"
                    accessibilityLabel={t(`reminders.weighDayNames.${day}`)}
                    accessibilityState={{ checked: selected }}
                    onPress={() => setWeigh({ day })}
                    style={[
                      styles.day,
                      {
                        borderColor: selected ? c.primary : c.border,
                        backgroundColor: c.card,
                      },
                    ]}
                  >
                    <Text style={{ color: selected ? c.primary : c.text }}>
                      {t(`reminders.weighDays.${day}`)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <AppText variant="caption">{t('reminders.weighHint')}</AppText>
          </View>
        ) : null}
      </Card>

      <Card style={styles.list}>
        <View style={[styles.row, styles.weighRow]}>
          <AppText style={styles.flex}>{t('reminders.water')}</AppText>
          <Switch
            accessibilityLabel={t('reminders.water')}
            value={water.on}
            onValueChange={(on) => setWater({ on })}
            trackColor={{ true: c.primary }}
          />
        </View>
        {water.on ? (
          <View style={styles.weigh}>
            <View style={styles.fields}>
              <Field
                label={t('reminders.waterFrom')}
                accessibilityLabel={t('reminders.waterFromLabel')}
                value={water.from}
                onChangeText={(text) => setWater({ from: maskTimeInput(text) })}
                keyboardType="number-pad"
                placeholder="10:00"
                maxLength={5}
                error={waterProblem === 'from' ? t('reminders.timeInvalid') : null}
              />
              <Field
                label={t('reminders.waterTo')}
                accessibilityLabel={t('reminders.waterToLabel')}
                value={water.to}
                onChangeText={(text) => setWater({ to: maskTimeInput(text) })}
                keyboardType="number-pad"
                placeholder="20:00"
                maxLength={5}
                error={waterProblem === 'to' ? t('reminders.timeInvalid') : null}
              />
            </View>
            {waterProblem === 'order' ? (
              <AppText style={{ color: c.danger }}>{t('reminders.waterOrder')}</AppText>
            ) : null}
            <AppText variant="caption">{t('reminders.waterEvery')}</AppText>
            <Segmented
              options={waterEveryValues.map((every) => ({
                value: every,
                label: t(`reminders.waterEveryShort.${every}`),
                accessibilityLabel: t(`reminders.waterEveryNames.${every}`),
              }))}
              value={water.every}
              onChange={(every) => setWater({ every })}
            />
            {waterPlan.times.length > 0 ? (
              <AppText>{t('reminders.waterTimes', { times: waterPlan.times.join(', ') })}</AppText>
            ) : null}
            {waterPlan.capped ? (
              <AppText variant="caption">
                {t('reminders.waterMax', {
                  max: WATER_MAX_PER_DAY,
                  last: waterPlan.times.at(-1),
                })}
              </AppText>
            ) : null}
            <AppText variant="caption">{t('reminders.waterHint')}</AppText>
          </View>
        ) : null}
      </Card>

      <Card style={styles.list}>
        <View style={[styles.row, styles.weighRow]}>
          <AppText style={styles.flex}>{t('reminders.summary')}</AppText>
          <Switch
            accessibilityLabel={t('reminders.summary')}
            value={summary.on}
            onValueChange={(on) => setSummary({ on })}
            trackColor={{ true: c.primary }}
          />
        </View>
        {summary.on ? (
          <View style={styles.weigh}>
            <Field
              label={t('reminders.time')}
              accessibilityLabel={t('reminders.summaryTimeLabel')}
              value={summary.time}
              onChangeText={(text) => setSummary({ time: maskTimeInput(text) })}
              keyboardType="number-pad"
              placeholder="21:00"
              maxLength={5}
              error={showErrors && summaryTimeInvalid(summary) ? t('reminders.timeInvalid') : null}
            />
            <AppText variant="caption">{t('reminders.summaryHint')}</AppText>
          </View>
        ) : null}
      </Card>

      <AppText variant="caption">{t('reminders.hint')}</AppText>

      {problem ? (
        <View style={styles.problem}>
          <AppText style={{ color: c.danger }} accessibilityLiveRegion="polite">
            {problem === 'save' ? t('common.saveError') : t(`reminders.${problem}`)}
          </AppText>
          {problem === 'blocked' ? (
            <Button
              variant="secondary"
              title={t('reminders.openSettings')}
              onPress={() => Linking.openSettings()}
            />
          ) : null}
        </View>
      ) : null}

      <Button title={t('common.save')} onPress={submit} loading={asking || save.isPending} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 40 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  flex: { flex: 1 },
  list: { paddingVertical: 4, gap: 0 },
  meal: { gap: 8, paddingVertical: 10 },
  problem: { gap: 8 },
  weighRow: { paddingVertical: 10 },
  weigh: { gap: 8, paddingBottom: 12 },
  fields: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  day: {
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 12,
    minHeight: 36,
    minWidth: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
