import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, Linking, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { useReminderSettings, useSaveReminderSettings } from '@/data/hooks';
import { mealValues, type Meal } from '@/db/schema';
import {
  invalidTimes,
  maskTimeInput,
  normalizeReminders,
  type MealReminder,
  type ReminderSettings,
} from '@/features/reminders/model';
import {
  getReminderPermission,
  requestReminderPermission,
  type ReminderPermission,
} from '@/services/reminders/notifications';
import { Field } from '@/ui/form';
import { AppText, Button, Card, CenterMessage } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

/** Meal reminders: on or off, and the time for each meal. Off until the person turns them on. */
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

  const submit = async () => {
    setProblem(null);
    if (draft.enabled && invalidTimes(draft.meals).length > 0) {
      setShowErrors(true);
      return;
    }
    if (draft.enabled) {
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
});
