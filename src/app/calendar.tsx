import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { useActivityBetween, useDailyTotals, useNotesBetween, useProfile } from '@/data/hooks';
import { addMonths, monthGrid, monthOf, monthRange, monthTitle } from '@/features/calendar/model';
import { countsForAverage, summarize } from '@/features/stats/model';
import { formatDay, formatNum, weekdayName } from '@/lib/format';
import { isLocalDate } from '@/lib/local-date';
import { useToday } from '@/lib/use-today';
import { useSession } from '@/stores/session';
import { ArrowButton } from '@/ui/arrow-button';
import { AppText, Button, Card } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

/** Monday first, as in Russian calendars (getDay() numbers). */
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0];

/**
 * A month of the diary at a glance: each day with its calories, so a day weeks ago is one tap
 * away instead of many taps on the diary's arrows. Opens at the month of the diary's day
 * (`date` param); picking a day opens it in the diary.
 */
export default function CalendarScreen() {
  const { t, i18n } = useTranslation();
  const c = useColors();
  const today = useToday();
  const { date } = useLocalSearchParams<{ date?: string }>();
  const selected = date && isLocalDate(date) ? date : today;
  const setDate = useSession((s) => s.setSelectedDate);
  const [month, setMonth] = useState(() => monthOf(selected));
  const { first, last } = monthRange(month);
  const totals = useDailyTotals(first, last);
  const kcalByDay = new Map((totals.data ?? []).map((d) => [d.localDate, d.kcal]));
  // Compared with the plain norm, as stats do; workouts added to the norm are left aside.
  const targetKcal = useProfile().data?.targetKcal ?? null;
  const isOver = (kcal: number | undefined) =>
    kcal != null && targetKcal != null && Math.round(kcal) > targetKcal;
  const overDays = (totals.data ?? []).filter(
    (d) => countsForAverage(d, today) && d.localDate < today && isOver(d.kcal),
  ).length;
  const activity = useActivityBetween(first, last);
  const burnedByDay = new Map(
    (activity.data ?? []).filter((a) => a.kcal > 0).map((a) => [a.localDate, a.kcal]),
  );
  const activeDays = [...burnedByDay.keys()].filter((d) => d <= today).length;
  const notes = useNotesBetween(first, last);
  const withNote = new Set((notes.data ?? []).map((n) => n.localDate));
  // Like the stats average: finished days with entries, so today and later days stay out.
  const summary = summarize(
    (totals.data ?? []).filter((d) => d.localDate <= today),
    today,
  );
  const pick = (day: string) => {
    setDate(day);
    router.back();
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.header}>
        <ArrowButton
          label={t('calendar.previous')}
          glyph="‹"
          onPress={() => setMonth(addMonths(month, -1))}
        />
        <AppText variant="heading" accessibilityRole="header" style={styles.title}>
          {monthTitle(month, i18n.language)}
        </AppText>
        <ArrowButton
          label={t('calendar.next')}
          glyph="›"
          onPress={() => setMonth(addMonths(month, 1))}
        />
      </View>
      <Card style={styles.grid}>
        <View style={styles.week} importantForAccessibility="no-hide-descendants">
          {WEEKDAYS.map((day) => (
            <AppText key={day} variant="caption" style={styles.weekday} accessibilityElementsHidden>
              {weekdayName(day, i18n.language, 'short')}
            </AppText>
          ))}
        </View>
        {monthGrid(month).map((week) => (
          <View key={week.find(Boolean)} style={styles.week}>
            {week.map((date, i) => {
              if (!date) return <View key={i} style={styles.cell} />;
              const kcal = kcalByDay.get(date);
              const isToday = date === today;
              const isSelected = date === selected;
              const over = isOver(kcal);
              const burned = burnedByDay.get(date);
              const label = [
                formatDay(date, today, i18n.language),
                kcal != null ? t('calendar.kcal', { value: formatNum(kcal) }) : t('calendar.empty'),
                over ? t('calendar.overMark') : null,
                burned != null ? t('calendar.activityMark', { kcal: formatNum(burned) }) : null,
                withNote.has(date) ? t('calendar.noteMark') : null,
                isToday ? t('calendar.todayMark') : null,
              ]
                .filter(Boolean)
                .join(', ');
              return (
                <Pressable
                  key={date}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => pick(date)}
                  style={({ pressed }) => [
                    styles.cell,
                    styles.day,
                    {
                      borderColor: isSelected ? c.primary : 'transparent',
                      backgroundColor: kcal != null ? c.track : 'transparent',
                      opacity: pressed ? 0.6 : 1,
                    },
                  ]}
                >
                  <AppText
                    style={[styles.number, isToday && { color: c.primary, fontWeight: '700' }]}
                  >
                    {Number(date.slice(8))}
                  </AppText>
                  <AppText
                    variant="caption"
                    style={[styles.kcal, over && { color: c.warning, fontWeight: '700' }]}
                    numberOfLines={1}
                  >
                    {kcal != null ? formatNum(kcal) : ' '}
                  </AppText>
                  {burned != null ? (
                    <View
                      style={[styles.activityDot, { backgroundColor: c.protein }]}
                      testID="activity-dot"
                    />
                  ) : null}
                  {withNote.has(date) ? (
                    <View
                      style={[styles.noteDot, { backgroundColor: c.primary }]}
                      testID="note-dot"
                    />
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        ))}
      </Card>
      {totals.isSuccess ? (
        <AppText testID="month-summary">
          {summary.loggedDays === 0
            ? t('calendar.summaryNone')
            : summary.average
              ? t('calendar.summary', {
                  days: summary.loggedDays,
                  kcal: formatNum(summary.average.kcal),
                })
              : t('calendar.summaryDays', { days: summary.loggedDays })}
        </AppText>
      ) : null}
      {totals.isSuccess && summary.average && targetKcal != null ? (
        <AppText variant="muted" testID="month-over">
          {t('calendar.overDays', {
            over: overDays,
            days: summary.averagedDays,
            target: formatNum(targetKcal),
          })}
        </AppText>
      ) : null}
      {activity.isSuccess && activeDays > 0 ? (
        <AppText variant="muted" testID="month-activity">
          {t('calendar.activityDays', { days: activeDays })}
        </AppText>
      ) : null}
      {totals.isSuccess && summary.incompleteDays > 0 ? (
        <AppText variant="caption" testID="month-incomplete">
          {t('stats.incompleteDays', { n: summary.incompleteDays })}
        </AppText>
      ) : null}
      <AppText variant="caption">{t('calendar.hint')}</AppText>
      <Button title={t('calendar.today')} variant="secondary" onPress={() => pick(today)} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { flex: 1, textAlign: 'center' },
  grid: { gap: 4, paddingHorizontal: 6 },
  week: { flexDirection: 'row', gap: 4 },
  weekday: { flex: 1, textAlign: 'center' },
  cell: { flex: 1, minWidth: 0, minHeight: 48 },
  day: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    borderWidth: 2,
    paddingVertical: 4,
  },
  number: { fontSize: 16, lineHeight: 20 },
  kcal: { fontSize: 11, lineHeight: 14 },
  activityDot: { position: 'absolute', top: 4, left: 4, width: 6, height: 6, borderRadius: 3 },
  noteDot: { position: 'absolute', top: 4, right: 4, width: 6, height: 6, borderRadius: 3 },
});
