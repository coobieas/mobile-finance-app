import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';

import {
  useActiveFast,
  useDeleteFast,
  useEndFast,
  useFastHistory,
  useLastMealAt,
  useSetFastNotify,
  useStartFast,
} from '@/data/hooks';
import type { Fast } from '@/db/schema';
import {
  FAST_PLANS,
  fastState,
  fastSummary,
  formatClock,
  lastPlan,
  parseStartTime,
  splitDuration,
  splitRemaining,
  type FastPlan,
} from '@/features/fasting/model';
import { formatDay } from '@/lib/format';
import { addDays, toLocalDate } from '@/lib/local-date';
import { useNow } from '@/lib/use-now';
import { cancelFastEnd, scheduleFastEnd } from '@/services/fasting/notifications';
import {
  requestReminderPermission,
  type ReminderPermission,
} from '@/services/reminders/notifications';
import { Field, Segmented } from '@/ui/form';
import { SectionTitle } from '@/ui/list';
import { AppText, Button, Card, CenterMessage } from '@/ui/primitives';
import { ProgressBar } from '@/ui/progress';
import { useColors } from '@/ui/theme';

/** A timer for intermittent fasting: start, follow and end a fast, and the past ones. */
export default function FastingScreen() {
  const { t } = useTranslation();
  const active = useActiveFast();
  const history = useFastHistory();
  if (active.isPending || history.isPending) return <CenterMessage loading />;
  if (active.isError || history.isError) {
    return <CenterMessage>{t('common.loadError')}</CenterMessage>;
  }
  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <AppText variant="muted">{t('fasting.intro')}</AppText>
      {active.data ? (
        <ActiveFast key={active.data.id} fast={active.data} />
      ) : (
        <StartFast plan={lastPlan(history.data)} />
      )}
      <AppText variant="caption">{t('fasting.caution')}</AppText>
      <History fasts={history.data} />
    </ScrollView>
  );
}

/** "13 ч 5 мин". */
function useDuration() {
  const { t } = useTranslation();
  return (parts: { hours: number; minutes: number }) => t('fasting.duration', parts);
}

function StartFast({ plan: initialPlan }: { plan: FastPlan }) {
  const { t } = useTranslation();
  const c = useColors();
  const start = useStartFast();
  const [plan, setPlan] = useState<FastPlan>(initialPlan);
  const [time, setTime] = useState('');
  const [showError, setShowError] = useState(false);
  const parsed = parseStartTime(time, new Date());
  const lastMeal = useLastMealAt().data;
  const lastMealTime = lastMeal ? formatClock(new Date(lastMeal)) : null;

  const submit = () => {
    const at = parseStartTime(time, new Date());
    if ('error' in at) {
      setShowError(true);
      return;
    }
    start.mutate({ startedAt: at.at, targetHours: plan });
  };

  return (
    <Card style={styles.gap}>
      <AppText variant="heading">{t('fasting.plan')}</AppText>
      <Segmented
        options={FAST_PLANS.map((hours) => ({
          value: String(hours),
          label: t('fasting.planOption', { hours }),
        }))}
        value={String(plan)}
        onChange={(value) => setPlan(Number(value) as FastPlan)}
      />
      <Field
        label={t('fasting.startTime')}
        value={time}
        onChangeText={(text) => {
          setTime(text);
          setShowError(false);
        }}
        keyboardType="numbers-and-punctuation"
        hint={t('fasting.startTimeHint')}
        error={showError && 'error' in parsed ? t('fasting.startTimeInvalid') : null}
      />
      {lastMealTime && time !== lastMealTime ? (
        <View style={styles.fromDiary}>
          <Button
            variant="secondary"
            title={t('fasting.fromDiary', { time: lastMealTime })}
            accessibilityLabel={t('fasting.fromDiaryLabel', { time: lastMealTime })}
            onPress={() => {
              setTime(lastMealTime);
              setShowError(false);
            }}
          />
          <AppText variant="caption">{t('fasting.fromDiaryHint')}</AppText>
        </View>
      ) : null}
      {start.isError ? (
        <AppText style={{ color: c.danger }}>{t('common.saveError')}</AppText>
      ) : null}
      <Button title={t('fasting.start')} onPress={submit} loading={start.isPending} />
    </Card>
  );
}

function ActiveFast({ fast }: { fast: Fast }) {
  const { t, i18n } = useTranslation();
  const c = useColors();
  const duration = useDuration();
  const now = useNow();
  const end = useEndFast();
  const notify = useSetFastNotify();
  const [permission, setPermission] = useState<ReminderPermission | null>(null);
  const [scheduling, setScheduling] = useState(false);
  const state = fastState(fast, now);
  const today = toLocalDate(now);
  const started = new Date(fast.startedAt);
  const elapsed = duration(splitDuration(state.elapsedMs));
  const hours = fast.targetHours;

  const startDay = toLocalDate(started);
  const lines = [
    startDay === today
      ? t('fasting.startedToday', { time: formatClock(started) })
      : startDay === addDays(today, -1)
        ? t('fasting.startedYesterday', { time: formatClock(started) })
        : t('fasting.startedOn', {
            day: formatDay(startDay, today, i18n.language),
            time: formatClock(started),
          }),
    state.reached
      ? t('fasting.reached', { hours })
      : t(
          toLocalDate(state.targetAt) === addDays(today, 1)
            ? 'fasting.goalTomorrow'
            : 'fasting.goalToday',
          { hours, time: formatClock(state.targetAt) },
        ),
    state.reached
      ? null
      : t('fasting.left', { duration: duration(splitRemaining(state.remainingMs)) }),
  ].filter((line): line is string => line != null);

  const finish = () =>
    end.mutate(fast.id, { onSuccess: () => void cancelFastEnd().catch(() => undefined) });
  const confirmEnd = () => {
    if (state.reached) {
      finish();
      return;
    }
    Alert.alert(t('fasting.endEarlyTitle'), t('fasting.endEarlyMessage', { elapsed, hours }), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('fasting.end'), style: 'destructive', onPress: finish },
    ]);
  };

  const toggleNotify = async (on: boolean) => {
    setPermission(null);
    setScheduling(true);
    try {
      if (!on) {
        await cancelFastEnd();
        notify.mutate({ id: fast.id, notify: false });
        return;
      }
      const granted = await requestReminderPermission();
      if (granted !== 'granted') {
        setPermission(granted);
        return;
      }
      const scheduled = await scheduleFastEnd(state.targetAt, {
        channelName: t('fasting.notificationChannel'),
        title: t('fasting.notificationTitle'),
        body: t('fasting.notificationBody', { hours }),
      });
      if (!scheduled) {
        setPermission('denied');
        return;
      }
      notify.mutate({ id: fast.id, notify: true });
    } catch {
      setPermission('denied');
    } finally {
      setScheduling(false);
    }
  };

  return (
    <Card style={styles.gap}>
      <View
        accessible
        accessibilityLabel={[`${t('fasting.elapsed')}: ${elapsed}`, ...lines].join('. ')}
        style={styles.timer}
      >
        <AppText variant="caption">{t('fasting.elapsed')}</AppText>
        <AppText variant="big" testID="fast-elapsed">
          {elapsed}
        </AppText>
        <ProgressBar value={state.progress * 100} max={100} />
        {lines.map((line) => (
          <AppText key={line} variant="muted">
            {line}
          </AppText>
        ))}
      </View>
      {state.reached ? null : (
        <View style={styles.switchRow}>
          <AppText style={styles.flex}>{t('fasting.notify')}</AppText>
          <Switch
            accessibilityLabel={t('fasting.notify')}
            value={notify.isPending ? notify.variables.notify : fast.notify}
            disabled={scheduling}
            onValueChange={(on) => void toggleNotify(on)}
            trackColor={{ true: c.primary }}
          />
        </View>
      )}
      {permission ? (
        <AppText style={{ color: c.danger }}>
          {t(permission === 'blocked' ? 'fasting.notifyBlocked' : 'fasting.notifyDenied')}
        </AppText>
      ) : null}
      {end.isError || notify.isError ? (
        <AppText style={{ color: c.danger }}>{t('common.saveError')}</AppText>
      ) : null}
      <Button
        title={t('fasting.end')}
        variant={state.reached ? 'primary' : 'secondary'}
        onPress={confirmEnd}
        loading={end.isPending}
      />
    </Card>
  );
}

function History({ fasts }: { fasts: Fast[] }) {
  const { t, i18n } = useTranslation();
  const c = useColors();
  const duration = useDuration();
  const remove = useDeleteFast();
  const today = toLocalDate();

  const describe = (fast: Fast) => {
    const state = fastState(fast, new Date());
    return {
      day: formatDay(toLocalDate(new Date(fast.startedAt)), today, i18n.language),
      duration: duration(splitDuration(state.elapsedMs)),
      hours: fast.targetHours,
      status: t(state.reached ? 'fasting.rowReached' : 'fasting.rowEarly'),
    };
  };
  const confirmDelete = (fast: Fast) => {
    const d = describe(fast);
    Alert.alert(t('fasting.deleteTitle'), t('fasting.deleteMessage', d), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.delete'), style: 'destructive', onPress: () => remove.mutate(fast) },
    ]);
  };

  return (
    <>
      <SectionTitle>{t('fasting.history')}</SectionTitle>
      {remove.isError ? (
        <AppText style={{ color: c.danger }}>{t('common.saveError')}</AppText>
      ) : null}
      <FastSummaryCard fasts={fasts} />
      {fasts.length === 0 ? (
        <AppText variant="muted">{t('fasting.none')}</AppText>
      ) : (
        <Card style={styles.list}>
          {fasts.map((fast, i) => {
            const d = describe(fast);
            return (
              <View
                key={fast.id}
                style={[
                  styles.row,
                  i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
                ]}
              >
                <View accessible accessibilityLabel={t('fasting.rowLabel', d)} style={styles.flex}>
                  <AppText>{d.day}</AppText>
                  <AppText variant="caption">
                    {t('fasting.row', d)} · {d.status}
                  </AppText>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('fasting.delete', { day: d.day })}
                  onPress={() => confirmDelete(fast)}
                  hitSlop={8}
                >
                  <AppText style={{ color: c.muted, fontSize: 20 }}>×</AppText>
                </Pressable>
              </View>
            );
          })}
        </Card>
      )}
    </>
  );
}

/** Count, reached targets, average and longest of the journal's fasts. */
function FastSummaryCard({ fasts }: { fasts: Fast[] }) {
  const { t } = useTranslation();
  const duration = useDuration();
  const summary = fastSummary(fasts);
  if (!summary) return null;
  const values = {
    count: summary.count,
    reached: summary.reached,
    average: duration(splitDuration(summary.averageMs)),
    longest: duration(splitDuration(summary.longestMs)),
  };
  return (
    <Card accessible accessibilityLabel={t('fasting.summaryLabel', values)} testID="fast-summary">
      <AppText>{t('fasting.summaryCount', values)}</AppText>
      <AppText variant="muted">{t('fasting.summaryAverage', values)}</AppText>
      <AppText variant="muted">{t('fasting.summaryLongest', values)}</AppText>
    </Card>
  );
}

const styles = StyleSheet.create({
  fromDiary: { gap: 4, alignItems: 'flex-start' },
  container: { padding: 16, gap: 12, paddingBottom: 40 },
  gap: { gap: 12 },
  timer: { gap: 4 },
  list: { paddingVertical: 4, gap: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  flex: { flex: 1, gap: 2 },
});
