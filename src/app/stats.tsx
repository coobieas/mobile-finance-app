import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import {
  useDailyTotals,
  useEntriesBetween,
  useLatestWeight,
  useProfile,
  useActivityBetween,
  useMeasurementsBetween,
  useWaterBetween,
  useWeightsBetween,
} from '@/data/hooks';
import type { Profile } from '@/db/schema';
import {
  EFSA_ENERGY_RANGES,
  EFSA_PROTEIN_PRI_G_PER_KG,
  PROTEIN_PRI_MIN_AGE,
  macroEnergyShares,
  proteinPerKg,
} from '@/domain/nutrition';
import {
  barScale,
  dayMetrics,
  eatingWindow,
  fillPeriod,
  kcalRange,
  incompleteDates,
  periodRange,
  previousPeriodRange,
  periodValues,
  streak,
  STREAK_WINDOW_DAYS,
  mealShares,
  metricTarget,
  summarize,
  topFoods,
  type TopFoodsBy,
  weekBudget,
  weekdayAverages,
  weeklyAverages,
  weekStart,
  weightChart,
  withoutDays,
  type DayMetric,
  type Period,
  type KcalRange,
  type PeriodSummary,
} from '@/features/stats/model';
import { activitySummary } from '@/features/activity/model';
import { SharePeriod } from '@/features/export/SharePeriod';
import { changesSinceFirst, measureKeys } from '@/features/measurements/model';
import { formatChange, weightGoalProgress } from '@/features/profile/model';
import { WeightGoalText } from '@/features/profile/WeightGoalText';
import { waterAmount, waterSummary } from '@/features/water/model';
import {
  formatDayMonth,
  formatNum,
  formatShortDate,
  formatShortDay,
  relativeDay,
  weekdayName,
} from '@/lib/format';
import { addDays, ageOn, type LocalDate } from '@/lib/local-date';
import type { DayTotals } from '@/repositories/diary';
import { useToday } from '@/lib/use-today';
import { useSession } from '@/stores/session';
import { Segmented } from '@/ui/form';
import { SectionTitle } from '@/ui/list';
import { LineChart } from '@/ui/line-chart';
import { AppText, Button, Card, CenterMessage } from '@/ui/primitives';
import { MacroProgress, ProgressBar } from '@/ui/progress';
import { useColors } from '@/ui/theme';

/** Calories by day against the target, and average calories and macros, for 7, 30 or 90 days. */
export default function StatsScreen() {
  const { t } = useTranslation();
  const profile = useProfile();

  if (profile.isPending) return <CenterMessage loading />;
  if (profile.isError || !profile.data)
    return <CenterMessage>{t('common.loadError')}</CenterMessage>;
  return <Stats profile={profile.data} />;
}

function Stats({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const today = useToday();
  const [period, setPeriod] = useState<Period>('7');
  const { from, to } = periodRange(today, period);
  const totals = useDailyTotals(from, to);
  const days = fillPeriod(totals.data ?? [], today, period);
  const summary = summarize(days, today);
  const before = previousPeriodRange(today, period);
  const previousTotals = useDailyTotals(before.from, before.to);
  // Hidden while the old period's numbers stand in, so they never show under the new label.
  const previous =
    previousTotals.isSuccess && !previousTotals.isPlaceholderData
      ? summarize(previousTotals.data, today)
      : null;

  return (
    <ScrollView contentContainerStyle={styles.container} contentInsetAdjustmentBehavior="automatic">
      <WeekCard profile={profile} today={today} />
      <Segmented
        options={periodValues.map((value) => ({ value, label: t(`stats.periods.${value}`) }))}
        value={period}
        onChange={setPeriod}
      />
      {totals.isError ? <AppText variant="muted">{t('common.loadError')}</AppText> : null}
      {totals.isPending ? (
        <ActivityIndicator style={styles.spinner} />
      ) : (
        <>
          <Average
            profile={profile}
            summary={summary}
            previous={previous}
            period={period}
            total={days.length}
            range={kcalRange(days, today)}
            today={today}
          />
          <EnergySharesCard profile={profile} summary={summary} today={today} />
          <StreakCard today={today} />
          <WeightCard profile={profile} from={from} to={to} />
          <WaterStatsCard profile={profile} from={from} to={to} today={today} total={days.length} />
          <ActivityStatsCard from={from} to={to} total={days.length} />
          <MeasureStatsCard from={from} to={to} />
          <SectionTitle>{t('stats.daysTitle')}</SectionTitle>
          {summary.loggedDays > 0 ? (
            <>
              <DayBars days={days} profile={profile} today={today} />
              <AppText variant="caption">{t('stats.daysHint')}</AppText>
              {profile.activityToTarget ? (
                <AppText variant="caption">{t('stats.activityNote')}</AppText>
              ) : null}
              <SharePeriod
                days={days}
                today={today}
                targetKcal={profile.targetKcal}
                summary={summary}
              />
              {period !== '7' ? (
                <>
                  <WeekBars days={days} today={today} targetKcal={profile.targetKcal} />
                  <WeekdayBars days={days} today={today} targetKcal={profile.targetKcal} />
                </>
              ) : null}
              <MealSharesCard from={from} to={to} skip={incompleteDates(days)} />
              <EatingWindowCard from={from} to={to} today={today} skip={incompleteDates(days)} />
              <TopFoodsCard from={from} to={to} />
            </>
          ) : (
            // A column of empty bars would only say "nothing" thirty times over.
            <AppText variant="muted">{t('stats.daysNone')}</AppText>
          )}
        </>
      )}
    </ScrollView>
  );
}

function Average({
  profile,
  summary,
  previous,
  period,
  total,
  range,
  today,
}: {
  profile: Profile;
  summary: PeriodSummary;
  /** The lightest and heaviest averaged days; null below two different ones. */
  range: KcalRange | null;
  today: LocalDate;
  /** The same number of days before the period, to compare with; null while loading. */
  previous: PeriodSummary | null;
  period: Period;
  total: number;
}) {
  const { t, i18n } = useTranslation();
  const c = useColors();
  const { average } = summary;
  const dayName = (date: LocalDate) => formatDayMonth(date, today, i18n.language);
  const diff = average ? Math.round(average.kcal - profile.targetKcal) : 0;
  const before = previous?.average;
  const change = average && before ? Math.round(average.kcal) - Math.round(before.kcal) : 0;

  return (
    <Card>
      <AppText variant="caption">{t('stats.averageTitle')}</AppText>
      {average ? (
        <>
          <AppText variant="big" testID="average-kcal">
            {t('stats.averageKcal', { kcal: formatNum(average.kcal) })}
          </AppText>
          <AppText variant="muted">
            {t('stats.target', { kcal: formatNum(profile.targetKcal) })}
            {' · '}
            {diff === 0
              ? t('stats.onTarget')
              : t(diff < 0 ? 'stats.belowTarget' : 'stats.aboveTarget', {
                  kcal: formatNum(Math.abs(diff)),
                })}
          </AppText>
          {before ? (
            <AppText variant="muted" testID="previous-period">
              {t('stats.previous', {
                period: t(`stats.periods.${period}`),
                kcal: formatNum(before.kcal),
                change:
                  change === 0
                    ? t('stats.previousSame')
                    : t(change < 0 ? 'stats.previousLess' : 'stats.previousMore', {
                        kcal: formatNum(Math.abs(change)),
                      }),
              })}
            </AppText>
          ) : null}
          {range ? (
            <AppText variant="muted" testID="kcal-range">
              {t('stats.range', {
                min: formatNum(range.min.kcal),
                minDay: dayName(range.min.localDate),
                max: formatNum(range.max.kcal),
                maxDay: dayName(range.max.localDate),
              })}
            </AppText>
          ) : null}
          <View style={styles.macros}>
            <MacroProgress
              label={t('diary.macros.protein')}
              eaten={average.protein}
              target={profile.proteinG}
              color={c.protein}
            />
            <MacroProgress
              label={t('diary.macros.fat')}
              eaten={average.fat}
              target={profile.fatG}
              color={c.fat}
            />
            <MacroProgress
              label={t('diary.macros.carbs')}
              eaten={average.carbs}
              target={profile.carbsG}
              color={c.carbs}
            />
          </View>
          <AppText variant="caption">
            {t('stats.averagedDays', { days: summary.averagedDays })}
          </AppText>
        </>
      ) : (
        <AppText variant="muted">{t('stats.notEnough')}</AppText>
      )}
      {summary.incompleteDays > 0 ? (
        <AppText variant="caption" testID="incomplete-days">
          {t('stats.incompleteDays', { n: summary.incompleteDays })}
        </AppText>
      ) : null}
      <AppText variant="caption">
        {t('stats.loggedDays', { logged: summary.loggedDays, total })}
      </AppText>
    </Card>
  );
}

/**
 * This calendar week's calories so far against seven days of the norm, apart from the period
 * switch, for people who balance a big day with lighter ones. Hidden until the week has an
 * entry.
 */
function WeekCard({ profile, today }: { profile: Profile; today: LocalDate }) {
  const { t, i18n } = useTranslation();
  const totals = useDailyTotals(weekStart(today), today);
  if (!totals.data?.some((d) => d.entries > 0)) return null;
  const week = weekBudget(totals.data, today, profile.targetKcal);
  const left = Math.round(week.budget - week.eaten);
  const from = formatDayMonth(week.from, today, i18n.language);
  const to = formatDayMonth(week.to, today, i18n.language);
  const eaten = formatNum(week.eaten);
  const budget = formatNum(week.budget);

  return (
    <Card>
      <View accessible accessibilityLabel={t('stats.week.label', { from, to, eaten, budget })}>
        <AppText variant="caption">{t('stats.week.title')}</AppText>
        <AppText variant="heading">{t('stats.week.eaten', { eaten, budget })}</AppText>
        <AppText variant="caption">{t('stats.week.range', { from, to })}</AppText>
      </View>
      <ProgressBar value={week.eaten} max={week.budget} />
      <AppText>
        {left > 0
          ? t('stats.week.left', { kcal: formatNum(left) })
          : left < 0
            ? t('stats.week.over', { kcal: formatNum(-left) })
            : t('stats.week.exact')}
      </AppText>
      {week.emptyDays > 0 ? (
        <AppText variant="caption">{t('stats.week.empty', { n: week.emptyDays })}</AppText>
      ) : null}
      {week.incompleteDays > 0 ? (
        <AppText variant="caption">
          {t('stats.week.incomplete', { n: week.incompleteDays })}
        </AppText>
      ) : null}
      <AppText variant="caption">{t('stats.week.hint')}</AppText>
    </Card>
  );
}

/**
 * Where the average day's calories come from: the shares of protein, fat and carbs, with
 * EFSA's reference intake ranges for fat and carbs. Hidden until there is an average.
 */
function EnergySharesCard({
  profile,
  summary,
  today,
}: {
  profile: Profile;
  summary: PeriodSummary;
  today: LocalDate;
}) {
  const { t } = useTranslation();
  const c = useColors();
  const weight = useLatestWeight();
  const shares = summary.average ? macroEnergyShares(summary.average) : null;
  if (!shares || !summary.average) return null;
  const perKg =
    ageOn(profile.birthDate, today) >= PROTEIN_PRI_MIN_AGE
      ? proteinPerKg(summary.average.protein, weight.data?.weightKg ?? null)
      : null;
  const rows = [
    { key: 'protein', color: c.protein, range: null },
    { key: 'fat', color: c.fat, range: EFSA_ENERGY_RANGES.fat },
    { key: 'carbs', color: c.carbs, range: EFSA_ENERGY_RANGES.carbs },
  ] as const;

  return (
    <Card>
      <AppText variant="caption">{t('stats.energy.title')}</AppText>
      <View
        accessible
        accessibilityLabel={t('stats.energy.label', { ...shares })}
        style={[styles.shareBar, { backgroundColor: c.card }]}
      >
        {rows.map(({ key, color }) =>
          shares[key] > 0 ? (
            <View key={key} style={{ flex: shares[key], backgroundColor: color }} />
          ) : null,
        )}
      </View>
      {rows.map(({ key, color, range }) => {
        const share = shares[key];
        const position =
          key === 'protein'
            ? perKg != null && perKg < EFSA_PROTEIN_PRI_G_PER_KG
              ? t('stats.energy.below')
              : null
            : share < range[0]
              ? t('stats.energy.below')
              : share > range[1]
                ? t('stats.energy.above')
                : null;
        const reference = range
          ? t('stats.energy.range', { from: range[0], to: range[1] })
          : perKg != null
            ? t('stats.energy.proteinRange', { value: formatNum(EFSA_PROTEIN_PRI_G_PER_KG, 2) })
            : null;
        return (
          <View key={key} style={styles.shareRow}>
            <View style={[styles.shareDot, { backgroundColor: color }]} />
            <AppText style={styles.flex}>
              {t('stats.energy.row', { label: t(`diary.macros.${key}`), share })}
              {key === 'protein' && perKg != null
                ? `, ${t('stats.energy.perKg', { value: formatNum(perKg, 1) })}`
                : ''}
              {position ? `, ${position}` : ''}
            </AppText>
            {reference ? <AppText variant="muted">{reference}</AppText> : null}
          </View>
        );
      })}
      <AppText variant="caption">{t('stats.energy.hint')}</AppText>
    </Card>
  );
}

/** Days in a row with entries, now and the year's record. Hidden until there is a first entry. */
function StreakCard({ today }: { today: LocalDate }) {
  const { t } = useTranslation();
  const totals = useDailyTotals(addDays(today, -STREAK_WINDOW_DAYS), today);
  if (!totals.data || totals.data.length === 0) return null;
  const { current, best, loggedToday } = streak(
    totals.data.map((d) => d.localDate),
    today,
  );
  const title = t('stats.streak.title');
  const hint = t('stats.streak.hint');

  return (
    <Card>
      <View
        accessible
        accessibilityLabel={t('stats.streak.label', { title, current, best, hint })}
        style={styles.streak}
      >
        <AppText variant="caption">{title}</AppText>
        <View style={styles.streakRow}>
          <View style={styles.streakStat}>
            <AppText variant="caption">{t('stats.streak.current')}</AppText>
            <AppText variant="big" testID="streak-current">
              {formatNum(current)}
            </AppText>
          </View>
          <View style={styles.streakStat}>
            <AppText variant="caption">{t('stats.streak.best')}</AppText>
            <AppText variant="big" testID="streak-best">
              {formatNum(best)}
            </AppText>
          </View>
        </View>
        <AppText variant="caption">{hint}</AppText>
      </View>
      {current === 0 ? (
        <AppText variant="muted">{t('stats.streak.start')}</AppText>
      ) : !loggedToday ? (
        <AppText variant="muted">{t('stats.streak.keepGoing')}</AppText>
      ) : null}
    </Card>
  );
}

/**
 * Weight over the period as a line on a scale that fits the values, so a change of a kilo is
 * visible. Tapping the chart shows a point's day and value; the full log is in the profile.
 */
function WeightCard({ profile, from, to }: { profile: Profile; from: string; to: string }) {
  const { t, i18n } = useTranslation();
  const weights = useWeightsBetween(from, to);
  const [picked, setPicked] = useState<string | null>(null);
  const targetKg = profile.goal === 'maintain' ? null : profile.targetWeightKg;
  const chart = weightChart(weights.data ?? [], from, to, targetKg);
  const points = chart?.points ?? [];
  const pickedIndex = points.findIndex((p) => p.localDate === picked);
  // The latest weighing until the person taps another point.
  const index = pickedIndex >= 0 ? pickedIndex : points.length - 1;
  const current = points[index];
  const first = points[0];
  const last = points[points.length - 1];
  const kg = (value: number) => formatNum(value, 1);
  const day = (date: string) => formatShortDay(date, i18n.language);
  const goal = last ? weightGoalProgress(profile, last.weightKg) : null;

  if (weights.isPending) return null;
  return (
    <Card>
      {chart && first && last && current ? (
        <>
          <View
            accessible
            accessibilityLabel={`${t('stats.weightTitle')}: ${t('profile.current', { value: kg(last.weightKg) })}`}
          >
            <AppText variant="caption">{t('stats.weightTitle')}</AppText>
            <AppText variant="big">{t('profile.current', { value: kg(last.weightKg) })}</AppText>
          </View>
          <AppText variant="muted">
            {t('stats.weightChange', { change: formatChange(chart.change) })}
          </AppText>
          {goal ? <WeightGoalText goal={goal} /> : null}
          <LineChart
            testID="weight-chart"
            points={points}
            reference={
              chart.target != null ? { y: chart.target, label: t('stats.weightTargetLine') } : null
            }
            grid={chart.ticks.map((tick, i) => ({
              y: i / (chart.ticks.length - 1),
              label: kg(tick),
            }))}
            selected={index}
            onSelect={(i) => setPicked(points[i]?.localDate ?? null)}
            accessibilityLabel={[
              t('stats.weightChartLabel', {
                first: kg(first.weightKg),
                firstDay: day(first.localDate),
                last: kg(last.weightKg),
                lastDay: day(last.localDate),
                min: kg(Math.min(...points.map((p) => p.weightKg))),
                max: kg(Math.max(...points.map((p) => p.weightKg))),
              }),
              targetKg != null ? t('stats.weightChartTarget', { value: kg(targetKg) }) : '',
            ]
              .join(' ')
              .trim()}
          />
          <AppText variant="caption" accessibilityLiveRegion="polite">
            {t('stats.weightPoint', { day: day(current.localDate), value: kg(current.weightKg) })}
          </AppText>
        </>
      ) : (
        <>
          <AppText variant="caption">{t('stats.weightTitle')}</AppText>
          <AppText variant="muted">{t('stats.weightNotEnough')}</AppText>
        </>
      )}
      <Button
        variant="ghost"
        title={t('stats.weightLog')}
        onPress={() => router.push('/profile')}
        style={styles.start}
      />
    </Card>
  );
}

/**
 * Average water a day and, with a goal, on how many days it was reached. Hidden for a period
 * without water, so people who do not track it see nothing new.
 */
function WaterStatsCard({
  profile,
  from,
  to,
  today,
  total,
}: {
  profile: Profile;
  from: LocalDate;
  to: LocalDate;
  today: LocalDate;
  total: number;
}) {
  const { t } = useTranslation();
  const water = useWaterBetween(from, to);
  const goalMl = profile.waterGoalMl;
  const summary = waterSummary(water.data ?? [], today, goalMl);
  if (!water.isSuccess || summary.loggedDays === 0) return null;
  const liters = (ml: number) => {
    const amount = waterAmount(ml);
    return t(`water.${amount.unit}`, { value: amount.value });
  };
  // Rounded to 10 ml: the average of glasses is not more exact than that.
  const average =
    summary.averageMl != null ? liters(Math.round(summary.averageMl / 10) * 10) : null;

  return (
    <Card testID="water-stats">
      <View
        accessible
        accessibilityLabel={
          average
            ? t('stats.water.label', { amount: average })
            : `${t('stats.water.title')}. ${t('stats.water.notEnough')}`
        }
      >
        <AppText variant="caption">{t('stats.water.title')}</AppText>
        {average ? (
          <AppText variant="big">{average}</AppText>
        ) : (
          <AppText variant="muted">{t('stats.water.notEnough')}</AppText>
        )}
      </View>
      {goalMl != null && summary.goalDays != null ? (
        <AppText variant="muted">
          {t('stats.water.goalDays', { goal: liters(goalMl), reached: summary.goalDays, total })}
        </AppText>
      ) : null}
      {average ? (
        <AppText variant="caption">
          {t('stats.water.averagedDays', { days: summary.averagedDays })}
        </AppText>
      ) : null}
      <AppText variant="caption">
        {t('stats.water.loggedDays', { logged: summary.loggedDays, total })}
      </AppText>
      {goalMl == null ? (
        <Button
          variant="ghost"
          title={t('stats.water.setGoal')}
          onPress={() => router.push('/water-goal')}
          style={styles.start}
        />
      ) : null}
    </Card>
  );
}

/**
 * Burned kcal of the period, the days with activity and the average of those days. Hidden for a
 * period without activity, so people who do not log workouts see nothing new.
 */
function ActivityStatsCard({ from, to, total }: { from: LocalDate; to: LocalDate; total: number }) {
  const { t } = useTranslation();
  const activity = useActivityBetween(from, to);
  const summary = activitySummary(activity.data ?? []);
  if (!activity.isSuccess || summary.activeDays === 0) return null;
  return (
    <Card testID="activity-stats">
      <View accessible accessibilityLabel={t('stats.activity.label', { kcal: summary.totalKcal })}>
        <AppText variant="caption">{t('stats.activity.title')}</AppText>
        <AppText variant="big">{t('stats.activity.total', { kcal: summary.totalKcal })}</AppText>
      </View>
      <AppText variant="muted">
        {t('stats.activity.days', { active: summary.activeDays, total })}
      </AppText>
      <AppText variant="muted">
        {t('stats.activity.average', { kcal: summary.averageKcal })}
      </AppText>
      <AppText variant="caption">{t('stats.activity.hint')}</AppText>
    </Card>
  );
}

/**
 * How each body measurement changed from its first to its last value in the period. Hidden
 * until one of them was taken twice in it.
 */
function MeasureStatsCard({ from, to }: { from: LocalDate; to: LocalDate }) {
  const { t } = useTranslation();
  const rows = useMeasurementsBetween(from, to);
  // changesSinceFirst takes the log's order, newest first.
  const changes = changesSinceFirst([...(rows.data ?? [])].reverse());
  const keys = measureKeys.filter((key) => changes[key] != null);
  if (!rows.isSuccess || keys.length === 0) return null;
  return (
    <Card testID="measure-stats">
      <AppText variant="caption">{t('stats.measurements.title')}</AppText>
      {keys.map((key) => (
        <AppText key={key}>
          {t(`measurements.change.${key}`, { change: formatChange(changes[key]!) })}
        </AppText>
      ))}
      <AppText variant="caption">{t('stats.measurements.hint')}</AppText>
      <Button
        variant="ghost"
        title={t('stats.measurements.open')}
        onPress={() => router.push('/measurements')}
        style={styles.start}
      />
    </Card>
  );
}

/** Percent of the period's calories; a sliver shows as "<1" rather than a misleading 0. */
function percent(share: number): string {
  if (share === 0) return '0';
  const value = Math.round(share * 100);
  return value < 1 ? '<1' : String(value);
}

/** Each meal's part of the period's calories, in the diary's order, with bars on a 0–100% scale. */
const clock = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;

/**
 * When the day's eating usually starts and ends, from the times entries were logged on their
 * own day, and the night break that leaves. Hidden until enough finished days have entries.
 */
function EatingWindowCard({
  from,
  to,
  today,
  skip,
}: {
  from: LocalDate;
  to: LocalDate;
  today: LocalDate;
  /** Days logged only in part: a missing dinner would move the window. */
  skip: ReadonlySet<LocalDate>;
}) {
  const { t } = useTranslation();
  const entries = useEntriesBetween(from, to);
  const eating = eatingWindow(withoutDays(entries.data ?? [], skip), today);
  if (!eating) return null;
  const span = eating.lastMinute - eating.firstMinute;
  const duration = (minutes: number) =>
    t('stats.window.duration', { hours: Math.floor(minutes / 60), minutes: minutes % 60 });
  const first = clock(eating.firstMinute);
  const last = clock(eating.lastMinute);

  return (
    <>
      <SectionTitle>{t('stats.window.title')}</SectionTitle>
      <Card>
        <View
          accessible
          accessibilityLabel={t('stats.window.label', {
            first,
            last,
            window: duration(span),
            gap: duration(24 * 60 - span),
          })}
        >
          <AppText variant="heading">{t('stats.window.range', { first, last })}</AppText>
          <AppText>{t('stats.window.window', { duration: duration(span) })}</AppText>
          <AppText>{t('stats.window.gap', { duration: duration(24 * 60 - span) })}</AppText>
        </View>
        <AppText variant="caption">{t('stats.window.hint', { days: eating.days })}</AppText>
      </Card>
    </>
  );
}

function MealSharesCard({
  from,
  to,
  skip,
}: {
  from: LocalDate;
  to: LocalDate;
  /** Days logged only in part: their missing meals would skew the shares. */
  skip: ReadonlySet<LocalDate>;
}) {
  const { t } = useTranslation();
  const c = useColors();
  const entries = useEntriesBetween(from, to);
  const shares = mealShares(withoutDays(entries.data ?? [], skip));
  if (!shares) return null;

  return (
    <>
      <SectionTitle>{t('stats.meals.title')}</SectionTitle>
      <Card style={styles.topFoods}>
        {shares.map((m) => {
          const values = {
            meal: t(`diary.meals.${m.meal}`),
            kcal: formatNum(m.kcal),
            share: percent(m.share),
          };
          return (
            <View
              key={m.meal}
              accessible
              accessibilityLabel={t('stats.meals.label', values)}
              style={styles.topFood}
              testID="meal-share"
            >
              <View style={styles.topFoodLine}>
                <AppText style={styles.topFoodName}>{values.meal}</AppText>
                <AppText style={styles.topFoodValue}>{t('stats.meals.value', values)}</AppText>
              </View>
              <ProgressBar value={m.share} max={1} color={c.primary} height={6} />
            </View>
          );
        })}
        <AppText variant="caption">{t('stats.meals.hint')}</AppText>
      </Card>
    </>
  );
}

/**
 * The foods that gave the most calories, or protein, in the period, biggest first. The bars
 * share one scale with the top food at full width; the numbers next to them carry the values.
 */
function TopFoodsCard({ from, to }: { from: LocalDate; to: LocalDate }) {
  const { t } = useTranslation();
  const c = useColors();
  const entries = useEntriesBetween(from, to);
  const [by, setBy] = useState<TopFoodsBy>('kcal');
  const calories = topFoods(entries.data ?? []);
  const { items } = by === 'kcal' ? calories : topFoods(entries.data ?? [], undefined, by);
  // Nothing at all to rank; a period with calories but no protein still shows the switch.
  if (calories.items.length === 0) return null;
  const top = items[0];

  return (
    <>
      <SectionTitle>{t(`stats.topFoods.title.${by}`)}</SectionTitle>
      <Card style={styles.topFoods}>
        <Segmented
          options={(['kcal', 'protein'] as const).map((value) => ({
            value,
            label: t(`stats.topFoods.by.${value}`),
            accessibilityLabel: t(`stats.topFoods.title.${value}`),
          }))}
          value={by}
          onChange={setBy}
        />
        {top ? null : <AppText variant="muted">{t('stats.topFoods.noProtein')}</AppText>}
        {items.map((food) => {
          const values = {
            name: food.name,
            value: formatNum(food.value, by === 'kcal' ? 0 : 1),
            share: percent(food.share),
            n: food.entries,
          };
          return (
            <View
              key={food.key}
              accessible
              accessibilityLabel={t(`stats.topFoods.label.${by}`, values)}
              style={styles.topFood}
              testID="top-food"
            >
              <View style={styles.topFoodLine}>
                <AppText style={styles.topFoodName} numberOfLines={2}>
                  {food.name}
                </AppText>
                <AppText style={styles.topFoodValue}>
                  {t(`stats.topFoods.value.${by}`, values)}
                </AppText>
              </View>
              <ProgressBar value={food.value} max={top!.value} color={c.primary} height={6} />
              <AppText variant="caption">{t('stats.topFoods.entries', values)}</AppText>
            </View>
          );
        })}
        <AppText variant="caption">{t('stats.topFoods.hint')}</AppText>
      </Card>
    </>
  );
}

/**
 * One horizontal bar per day, newest first, on a shared scale with a mark at the target, for
 * calories or, with the switch above, grams of protein, fat or carbs against their targets.
 * Each row is also the day's line in a table (date and number), so nothing relies on the bar.
 */
function DayBars({ days, profile, today }: { days: DayTotals[]; profile: Profile; today: string }) {
  const { t, i18n } = useTranslation();
  const c = useColors();
  const setDate = useSession((s) => s.setSelectedDate);
  const [metric, setMetric] = useState<DayMetric>('kcal');
  const target = metricTarget(profile, metric);
  const scale = barScale(days, target, metric);
  // "1700 ккал" or "85 г" next to the bar; the spoken label names the macro.
  const shown = (amount: string, incomplete: boolean) =>
    metric === 'kcal'
      ? t(incomplete ? 'stats.dayValueIncomplete' : 'stats.dayValue', { kcal: amount })
      : t(incomplete ? 'stats.dayGramsIncomplete' : 'stats.dayGrams', { value: amount });
  const spoken = (amount: string) =>
    metric === 'kcal'
      ? t('stats.dayValue', { kcal: amount })
      : t(`stats.dayGramsLabel.${metric}`, { value: amount });

  return (
    <>
      <Segmented
        options={dayMetrics.map((value) => ({
          value,
          label: t(`stats.dayMetric.${value}`),
          accessibilityLabel: t(`stats.dayMetricLabel.${value}`),
        }))}
        value={metric}
        onChange={setMetric}
      />
      <Card style={styles.days}>
        {days.map((d) => {
          const rel = relativeDay(d.localDate, today);
          const label = rel ? t(`days.${rel}`) : formatShortDay(d.localDate, i18n.language);
          const amount = formatNum(d[metric]);
          const incomplete = !!d.incomplete;
          const value = d.entries === 0 ? null : shown(amount, incomplete);
          return (
            <Pressable
              key={d.localDate}
              accessibilityRole="button"
              accessibilityLabel={t('stats.dayLabel', {
                day: label,
                value:
                  d.entries === 0
                    ? t('stats.dayEmpty')
                    : spoken(amount) + (incomplete ? t('stats.incompleteSuffix') : ''),
              })}
              onPress={() => {
                setDate(d.localDate);
                router.dismissTo('/');
              }}
              style={({ pressed }) => [styles.day, pressed && { opacity: 0.6 }]}
            >
              <AppText variant="caption" style={styles.dayLabel} numberOfLines={1}>
                {label}
              </AppText>
              <AmountBar value={d[metric]} scale={scale} target={target} faded={incomplete} />
              <AppText
                variant="caption"
                style={[styles.dayValue, value ? { color: c.text } : null]}
                numberOfLines={1}
              >
                {value ?? '—'}
              </AppText>
            </Pressable>
          );
        })}
        {days.some((d) => d.incomplete && d.entries > 0) ? (
          <AppText variant="caption" style={styles.daysNote}>
            {t('stats.daysIncompleteHint')}
          </AppText>
        ) : null}
      </Card>
    </>
  );
}

/**
 * A day's amount (calories or grams) as a bar on a shared scale, with a mark at the target. A
 * faded bar is a day logged only in part; the number next to it says so too, so the fading is
 * never the only sign.
 */
function AmountBar({
  value,
  scale,
  target,
  faded = false,
}: {
  value: number;
  scale: number;
  target: number;
  faded?: boolean;
}) {
  const c = useColors();
  return (
    <View style={[styles.track, { backgroundColor: c.track }]}>
      {value > 0 ? (
        <View
          style={[
            styles.fill,
            { width: `${(value / scale) * 100}%`, backgroundColor: c.primary },
            faded && styles.faded,
          ]}
        />
      ) : null}
      <View
        style={[styles.targetMark, { left: `${(target / scale) * 100}%`, backgroundColor: c.text }]}
      />
    </View>
  );
}

/**
 * Average calories of each calendar week in the period, newest first, on the same kind of scale
 * as the day bars, so a trend shows without reading ninety rows. Shown for 30 and 90 days.
 */
function WeekBars({
  days,
  today,
  targetKcal,
}: {
  days: DayTotals[];
  today: LocalDate;
  targetKcal: number;
}) {
  const { t, i18n } = useTranslation();
  const c = useColors();
  const weeks = weeklyAverages(days, today);
  if (!weeks) return null;
  const scale = Math.max(targetKcal * 1.25, ...weeks.map((w) => w.kcal ?? 0), 1);

  return (
    <>
      <SectionTitle>{t('stats.weeks.title')}</SectionTitle>
      <Card style={styles.days}>
        {weeks.map((w) => {
          const value = w.kcal != null ? t('stats.dayValue', { kcal: formatNum(w.kcal) }) : null;
          const range = {
            from: formatDayMonth(w.from, today, i18n.language),
            to: formatDayMonth(w.to, today, i18n.language),
          };
          return (
            <View
              key={w.from}
              accessible
              accessibilityLabel={
                value
                  ? t('stats.weeks.label', { ...range, value, days: w.days })
                  : t('stats.weeks.labelNone', range)
              }
              style={styles.day}
              testID="week-average"
            >
              <AppText variant="caption" style={styles.dayLabel} numberOfLines={1}>
                {t('stats.weeks.start', { day: formatShortDate(w.from, i18n.language) })}
              </AppText>
              <AmountBar value={w.kcal ?? 0} scale={scale} target={targetKcal} />
              <AppText
                variant="caption"
                style={[styles.dayValue, value ? { color: c.text } : null]}
                numberOfLines={1}
              >
                {value ?? '—'}
              </AppText>
            </View>
          );
        })}
        <AppText variant="caption" style={styles.weekdayHint}>
          {t('stats.weeks.hint')}
        </AppText>
      </Card>
    </>
  );
}

/**
 * Average calories for each day of the week over the period, Monday first, on the same kind of
 * scale as the day bars. Shown for 30 and 90 days, where each weekday has several days.
 */
function WeekdayBars({
  days,
  today,
  targetKcal,
}: {
  days: DayTotals[];
  today: LocalDate;
  targetKcal: number;
}) {
  const { t, i18n } = useTranslation();
  const c = useColors();
  const averages = weekdayAverages(days, today);
  if (!averages) return null;
  const scale = Math.max(targetKcal * 1.25, ...averages.map((a) => a.kcal ?? 0), 1);

  return (
    <>
      <SectionTitle>{t('stats.weekdays.title')}</SectionTitle>
      <Card style={styles.days}>
        {averages.map((a) => {
          const value = a.kcal != null ? t('stats.dayValue', { kcal: formatNum(a.kcal) }) : null;
          const day = weekdayName(a.weekday, i18n.language, 'long');
          return (
            <View
              key={a.weekday}
              accessible
              accessibilityLabel={
                value
                  ? t('stats.weekdays.label', { day, value, days: a.days })
                  : t('stats.weekdays.labelNone', { day })
              }
              style={styles.day}
              testID="weekday-average"
            >
              <AppText variant="caption" style={styles.weekdayLabel}>
                {weekdayName(a.weekday, i18n.language, 'short')}
              </AppText>
              <AmountBar value={a.kcal ?? 0} scale={scale} target={targetKcal} />
              <AppText
                variant="caption"
                style={[styles.dayValue, value ? { color: c.text } : null]}
                numberOfLines={1}
              >
                {value ?? '—'}
              </AppText>
            </View>
          );
        })}
        <AppText variant="caption" style={styles.weekdayHint}>
          {t('stats.weekdays.hint')}
        </AppText>
      </Card>
    </>
  );
}

const BAR = 8;

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 40 },
  spinner: { marginVertical: 24 },
  start: { alignSelf: 'flex-start' },
  macros: { flexDirection: 'row', gap: 12, marginTop: 4 },
  flex: { flex: 1 },
  shareBar: { flexDirection: 'row', height: 12, gap: 2, borderRadius: 6, overflow: 'hidden' },
  shareRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  shareDot: { width: 10, height: 10, borderRadius: 5 },
  streak: { gap: 4 },
  streakRow: { flexDirection: 'row', gap: 12 },
  streakStat: { flex: 1 },
  days: { gap: 0, paddingVertical: 6 },
  day: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 36 },
  dayLabel: { width: 96 },
  weekdayLabel: { width: 28 },
  weekdayHint: { marginTop: 6, marginBottom: 4 },
  track: { flex: 1, height: BAR, justifyContent: 'center' },
  fill: {
    height: BAR,
    borderTopRightRadius: BAR / 2,
    borderBottomRightRadius: BAR / 2,
  },
  targetMark: { position: 'absolute', width: 2, height: BAR * 2, marginLeft: -1 },
  dayValue: { width: 84, textAlign: 'right', fontVariant: ['tabular-nums'] },
  daysNote: { marginTop: 6, marginBottom: 2 },
  faded: { opacity: 0.4 },
  topFoods: { gap: 14 },
  topFood: { gap: 4 },
  topFoodLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  topFoodName: { flex: 1 },
  topFoodValue: { fontVariant: ['tabular-nums'] },
});
