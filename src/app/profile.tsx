import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';

import {
  useDeleteWeight,
  useFirstWeight,
  useLogWeight,
  useProfile,
  useSetActivityToTarget,
  useWeights,
} from '@/data/hooks';
import type { Profile, WeightLog } from '@/db/schema';
import { validateBody } from '@/domain/nutrition';
import {
  formatChange,
  totalChange,
  weightGoalProgress,
  withChanges,
} from '@/features/profile/model';
import { BackupStatusText } from '@/features/backup/BackupStatus';
import { NormBreakdownText } from '@/features/profile/NormBreakdownText';
import { ThemeChoice } from '@/features/appearance/ThemeChoice';
import { DayStepper } from '@/features/entry/DayStepper';
import { profileBmi } from '@/features/profile/bmi';
import { WeightGoalText } from '@/features/profile/WeightGoalText';
import { WeightTrendText } from '@/features/profile/WeightTrendText';
import { formatDay, formatDayMonth, formatNum, numToInput, parseNumber } from '@/lib/format';
import { addDays, toLocalDate, type LocalDate } from '@/lib/local-date';
import { Field } from '@/ui/form';
import { SectionTitle } from '@/ui/list';
import { AppText, Button, Card, CenterMessage } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

export default function ProfileScreen() {
  const { t } = useTranslation();
  const profile = useProfile();
  const weights = useWeights();
  const first = useFirstWeight();
  if (profile.isPending || weights.isPending || first.isPending) return <CenterMessage loading />;
  if (profile.isError || weights.isError || first.isError || !profile.data) {
    return <CenterMessage>{t('common.loadError')}</CenterMessage>;
  }
  return <ProfileView profile={profile.data} weights={weights.data} first={first.data} />;
}

function ProfileView({
  profile,
  weights,
  first,
}: {
  profile: Profile;
  weights: WeightLog[];
  first: WeightLog | null;
}) {
  const { t, i18n } = useTranslation();
  const c = useColors();
  const log = useLogWeight();
  const activityToTarget = useSetActivityToTarget();
  const remove = useDeleteWeight();
  const today = toLocalDate();
  const latest = weights[0] ?? null;
  const [input, setInput] = useState(() => numToInput(latest?.weightKg));
  const [notice, setNotice] = useState<string | null>(null);
  // null: today. A forgotten weighing can be logged for an earlier day.
  const [day, setDay] = useState<LocalDate | null>(null);
  const logDay = day ?? today;
  const [showError, setShowError] = useState(false);

  const kg = parseNumber(input);
  const valid =
    kg != null && validateBody({ ageYears: 30, heightCm: 170, weightKg: kg }).length === 0;
  const total = totalChange(latest, first);
  const goal = weightGoalProgress(profile, latest?.weightKg ?? null, first?.weightKg ?? null);
  const bmi = profileBmi(profile, latest?.weightKg ?? null, today);

  const submit = () => {
    if (!valid) {
      setShowError(true);
      return;
    }
    setShowError(false);
    log.mutate(
      { weightKg: kg, date: logDay },
      {
        onSuccess: ({ newKcal }) =>
          setNotice(
            newKcal != null
              ? t('profile.recalculated', { kcal: formatNum(newKcal) })
              : logDay === today
                ? t('profile.logged')
                : t('profile.loggedDay', { date: formatDayMonth(logDay, today, i18n.language) }),
          ),
      },
    );
  };

  const confirmDelete = (w: WeightLog) =>
    Alert.alert(
      t('profile.deleteTitle'),
      t('profile.deleteMessage', {
        value: formatNum(w.weightKg, 1),
        date: formatDay(w.localDate, today, i18n.language),
      }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('common.delete'), style: 'destructive', onPress: () => remove.mutate(w.id) },
      ],
    );

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <Card>
        <AppText variant="caption">
          {t('profile.norm')} ·{' '}
          {profile.macrosCustom ? t('profile.normCustom') : t('profile.normCalculated')}
        </AppText>
        <AppText variant="big" testID="profile-kcal">
          {t('common.kcal', { value: formatNum(profile.targetKcal) })}
        </AppText>
        <AppText variant="muted">
          {t('profile.macros', {
            protein: profile.proteinG,
            fat: profile.fatG,
            carbs: profile.carbsG,
          })}
        </AppText>
        <NormBreakdownText profile={profile} weightKg={latest?.weightKg ?? null} today={today} />
        <Button
          variant="ghost"
          title={t('profile.editData')}
          onPress={() => router.push('/onboarding')}
          style={styles.start}
        />
      </Card>

      <Card style={styles.switchRow}>
        <View style={styles.flex}>
          <AppText>{t('activity.toTarget')}</AppText>
          <AppText variant="caption">{t('activity.toTargetHint')}</AppText>
          {activityToTarget.isError ? (
            <AppText style={{ color: c.danger }}>{t('common.saveError')}</AppText>
          ) : null}
        </View>
        <Switch
          accessibilityLabel={t('activity.toTarget')}
          accessibilityHint={t('activity.toTargetHint')}
          value={activityToTarget.isPending ? activityToTarget.variables : profile.activityToTarget}
          onValueChange={(on) => activityToTarget.mutate(on)}
          trackColor={{ true: c.primary }}
        />
      </Card>

      <Card>
        <AppText variant="caption">{t('profile.weight')}</AppText>
        {latest ? (
          <>
            <AppText variant="big">
              {t('profile.current', { value: formatNum(latest.weightKg, 1) })}
            </AppText>
            {total != null ? (
              <AppText variant="muted">
                {t('profile.since', { change: formatChange(total) })}
              </AppText>
            ) : null}
            {bmi ? (
              <>
                <AppText variant="muted">
                  {t('profile.bmi.value', {
                    value: formatNum(bmi.value, 1),
                    class: t(`profile.bmi.classes.${bmi.class}`),
                  })}
                </AppText>
                <AppText variant="caption">{t('profile.bmi.hint')}</AppText>
              </>
            ) : null}
            {goal ? <WeightGoalText goal={goal} /> : null}
            <WeightTrendText weights={weights} goal={goal} direction={profile.goal} today={today} />
          </>
        ) : (
          <AppText variant="muted">{t('profile.noWeight')}</AppText>
        )}
        {day ? (
          <DayStepper
            bare
            value={day}
            today={today}
            max={today}
            onChange={(next) => {
              setDay(next);
              setNotice(null);
            }}
            title={t('profile.weightDay')}
            labelFor={(value) => t('profile.weightDayLabel', { day: value })}
            testID="weight-day"
          />
        ) : null}
        <View style={styles.logRow}>
          <Field
            label={logDay === today ? t('profile.newWeight') : t('profile.newWeightDay')}
            value={input}
            onChangeText={(v) => {
              setInput(v);
              setNotice(null);
            }}
            keyboardType="decimal-pad"
            inputMode="decimal"
            error={showError ? t('profile.weightInvalid') : null}
          />
          <Button
            title={t('profile.log')}
            onPress={submit}
            loading={log.isPending}
            style={styles.logButton}
          />
        </View>
        {day ? null : (
          <Button
            variant="ghost"
            title={t('profile.otherDay')}
            onPress={() => {
              setDay(addDays(today, -1));
              setNotice(null);
            }}
            style={styles.start}
          />
        )}
        {notice ? <AppText style={{ color: c.primary }}>{notice}</AppText> : null}
        {log.isError || remove.isError ? (
          <AppText style={{ color: c.danger }}>{t('common.saveError')}</AppText>
        ) : null}
      </Card>

      {weights.length > 0 ? (
        <>
          <SectionTitle>{t('profile.history')}</SectionTitle>
          <Card style={styles.list}>
            {withChanges(weights).map(({ log: w, change }, i) => (
              <View
                key={w.id}
                style={[
                  styles.historyRow,
                  i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
                ]}
              >
                <AppText style={styles.flex}>
                  {formatDay(w.localDate, today, i18n.language)}
                </AppText>
                <AppText>{t('profile.current', { value: formatNum(w.weightKg, 1) })}</AppText>
                <AppText variant="caption" style={styles.change}>
                  {change != null ? t('profile.change', { change: formatChange(change) }) : ''}
                </AppText>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('profile.deleteWeight')}
                  onPress={() => confirmDelete(w)}
                  hitSlop={8}
                >
                  <AppText style={{ color: c.muted, fontSize: 20 }}>×</AppText>
                </Pressable>
              </View>
            ))}
          </Card>
        </>
      ) : null}

      <Button
        variant="secondary"
        title={t('profile.foods')}
        onPress={() => router.push('/foods')}
      />
      <Button
        variant="secondary"
        title={t('profile.water')}
        onPress={() => router.push('/water-goal')}
      />
      <Button
        variant="secondary"
        title={t('profile.measurements')}
        onPress={() => router.push('/measurements')}
      />
      <Button
        variant="secondary"
        title={t('profile.fasting')}
        onPress={() => router.push('/fasting')}
      />
      <Button
        variant="secondary"
        title={t('profile.reminders')}
        onPress={() => router.push('/reminders')}
      />
      <Button
        variant="secondary"
        title={t('profile.export')}
        onPress={() => router.push('/export')}
      />
      <Button
        variant="secondary"
        title={t('profile.backup')}
        onPress={() => router.push('/backup')}
      />
      <BackupStatusText warn />
      <ThemeChoice />
      <Button variant="ghost" title={t('profile.about')} onPress={() => router.push('/about')} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 40 },
  start: { alignSelf: 'flex-start' },
  logRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  logButton: { marginBottom: 0 },
  list: { paddingVertical: 4, gap: 0 },
  historyRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  flex: { flex: 1 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  change: { minWidth: 64, textAlign: 'right' },
});
