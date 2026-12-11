import { Redirect, router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ColorValue,
} from 'react-native';

import {
  useActivities,
  useAddWater,
  useCopyEntries,
  useDayNote,
  useDiary,
  useProfile,
  useRemoveLastWater,
  useRestoreEntry,
  useWater,
} from '@/data/hooks';
import {
  mealValues,
  type ActivityLog,
  type DiaryEntry,
  type Meal,
  type Profile,
} from '@/db/schema';
import { sumNutrients } from '@/domain/nutrition';
import { burnedKcal, dayTarget } from '@/features/activity/model';
import { BackupReminder } from '@/features/backup/BackupStatus';
import { ShareDay } from '@/features/export/ShareDay';
import { FastBanner } from '@/features/fasting/FastBanner';
import { DayExtras } from '@/features/nutrients/DayExtras';
import { IncompleteDay } from '@/features/stats/IncompleteDay';
import { waterAmount } from '@/features/water/model';
import { formatDay, formatNum, relativeDay } from '@/lib/format';
import { addDays, type LocalDate } from '@/lib/local-date';
import { useToday } from '@/lib/use-today';
import { useSelectedDate, useSession } from '@/stores/session';
import { ArrowButton } from '@/ui/arrow-button';
import { AppText, Button, Card, CenterMessage } from '@/ui/primitives';
import { MacroProgress, ProgressBar } from '@/ui/progress';
import { useColors } from '@/ui/theme';

export default function DiaryScreen() {
  const { t } = useTranslation();
  const profile = useProfile();

  if (profile.isPending) return <CenterMessage loading />;
  if (profile.isError) return <CenterMessage>{t('common.loadError')}</CenterMessage>;
  if (!profile.data) return <Redirect href="/onboarding" />;
  return <Diary profile={profile.data} />;
}

function Diary({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const date = useSelectedDate();
  const diary = useDiary(date);
  const previous = useDiary(addDays(date, -1));
  const activities = useActivities(date);
  const entries = diary.data ?? [];
  const previousEntries = previous.data ?? [];
  const burned = burnedKcal(activities.data ?? []);

  // Until the day's entries arrive, zero totals and empty meals would be wrong for a moment;
  // the same goes for the norm while burned calories that raise it are loading.
  if (diary.isPending || activities.isPending) {
    return (
      <ScrollView
        contentContainerStyle={styles.container}
        contentInsetAdjustmentBehavior="automatic"
      >
        <DayHeader date={date} />
        <ActivityIndicator style={styles.dayLoading} />
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container} contentInsetAdjustmentBehavior="automatic">
      <DayHeader date={date} />
      <UndoDelete date={date} />
      <Summary profile={profile} entries={entries} burned={burned} />
      <FastBanner date={date} />
      <BackupReminder date={date} />
      {diary.isError ? <AppText variant="muted">{t('common.loadError')}</AppText> : null}
      {mealValues.map((meal) => (
        <MealSection
          key={meal}
          meal={meal}
          date={date}
          entries={entries.filter((e) => e.meal === meal)}
          previous={diary.isSuccess ? previousEntries.filter((e) => e.meal === meal) : []}
        />
      ))}
      <ActivityCard
        date={date}
        activities={activities.data ?? []}
        addedToTarget={profile.activityToTarget}
      />
      <WaterCard date={date} goalMl={profile.waterGoalMl} glassMl={profile.waterGlassMl} />
      <NoteCard date={date} />
      <IncompleteDay date={date} hasEntries={entries.length > 0} />
      <ShareDay
        date={date}
        entries={entries}
        targetKcal={dayTarget(profile, burned)}
        burnedKcal={burned}
      />
      <RepeatDay date={date} entries={entries} />
    </ScrollView>
  );
}

/**
 * After an entry is deleted, its day offers to bring it back. It stays until the person
 * restores or hides it (no timer, so nobody has to be quick), or deletes another entry.
 */
function UndoDelete({ date }: { date: LocalDate }) {
  const { t } = useTranslation();
  const c = useColors();
  const deleted = useSession((s) => s.deletedEntry);
  const setDeleted = useSession((s) => s.setDeletedEntry);
  const restore = useRestoreEntry();
  if (!deleted || deleted.localDate !== date) return null;

  return (
    <Card style={styles.undo}>
      <AppText accessibilityLiveRegion="polite" style={styles.flex}>
        {t('diary.deleted', { name: deleted.name })}
      </AppText>
      {restore.isError ? (
        <AppText style={{ color: c.danger }}>{t('common.saveError')}</AppText>
      ) : null}
      <View style={styles.undoActions}>
        <Button
          variant="ghost"
          title={t('diary.undoHide')}
          accessibilityLabel={t('diary.undoHideLabel')}
          onPress={() => setDeleted(null)}
        />
        <Button
          variant="secondary"
          title={t('diary.undo')}
          accessibilityLabel={t('diary.undoLabel', { name: deleted.name })}
          loading={restore.isPending}
          onPress={() => restore.mutate(deleted.id, { onSuccess: () => setDeleted(null) })}
        />
      </View>
    </Card>
  );
}

/** Workouts of the day with the calories they burned; each opens for editing. */
function ActivityCard({
  date,
  activities,
  addedToTarget,
}: {
  date: LocalDate;
  activities: ActivityLog[];
  addedToTarget: boolean;
}) {
  const { t } = useTranslation();
  const c = useColors();
  const burned = burnedKcal(activities);
  const kcal = (value: number) => t('common.kcal', { value: formatNum(value) });

  return (
    <Card style={styles.meal}>
      <View
        style={styles.mealHeader}
        accessible={activities.length > 0}
        accessibilityLabel={
          activities.length > 0 ? t('activity.totalLabel', { kcal: formatNum(burned) }) : undefined
        }
      >
        <AppText variant="heading">{t('activity.title')}</AppText>
        {activities.length > 0 ? <AppText variant="muted">{kcal(burned)}</AppText> : null}
      </View>
      {activities.length === 0 ? <AppText variant="caption">{t('activity.hint')}</AppText> : null}
      {activities.map((a) => (
        <Pressable
          key={a.id}
          accessibilityRole="button"
          accessibilityLabel={
            a.minutes != null
              ? t('activity.rowLabelMinutes', {
                  name: a.name,
                  minutes: a.minutes,
                  kcal: formatNum(a.kcal),
                })
              : t('activity.rowLabel', { name: a.name, kcal: formatNum(a.kcal) })
          }
          onPress={() => router.push({ pathname: '/activity', params: { id: a.id } })}
          style={({ pressed }) => [
            styles.entry,
            { borderTopColor: c.border, opacity: pressed ? 0.6 : 1 },
          ]}
        >
          <View style={styles.entryText}>
            <AppText numberOfLines={2}>{a.name}</AppText>
            {a.minutes != null ? (
              <AppText variant="caption">{t('activity.minutes', { value: a.minutes })}</AppText>
            ) : null}
          </View>
          <AppText>{kcal(a.kcal)}</AppText>
        </Pressable>
      ))}
      {activities.length > 0 && !addedToTarget ? (
        <AppText variant="caption">{t('activity.notInTarget')}</AppText>
      ) : null}
      <View style={styles.mealActions}>
        <Button
          variant="ghost"
          title={t('activity.add')}
          accessibilityLabel={t('activity.addLabel')}
          onPress={() => router.push({ pathname: '/activity', params: { date } })}
        />
      </View>
    </Card>
  );
}

/** The note to the day; opens the note screen to write or edit it. */
function NoteCard({ date }: { date: LocalDate }) {
  const { t } = useTranslation();
  const note = useDayNote(date);
  const open = () => router.push({ pathname: '/note', params: { date } });
  if (!note.isSuccess) return null;
  if (!note.data) {
    return <Button variant="ghost" title={t('notes.add')} onPress={open} style={styles.noteAdd} />;
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('notes.edit', { text: note.data.text })}
      onPress={open}
    >
      <Card style={styles.note}>
        <AppText variant="caption">{t('notes.cardTitle')}</AppText>
        <AppText numberOfLines={6}>{note.data.text}</AppText>
      </Card>
    </Pressable>
  );
}

/**
 * Water drunk on the day: the plus adds a glass of the size chosen in the water settings, the
 * minus takes the last drink back. Tapping the amount opens those settings and the daily goal;
 * with a goal set the card shows how much of it is done.
 */
function WaterCard({
  date,
  goalMl,
  glassMl,
}: {
  date: LocalDate;
  goalMl: number | null;
  glassMl: number;
}) {
  const { t } = useTranslation();
  const c = useColors();
  const water = useWater(date);
  const add = useAddWater();
  const remove = useRemoveLastWater();
  const ml = water.data ?? 0;
  const liters = (value: number) => {
    const amount = waterAmount(value);
    return t(`water.${amount.unit}`, { value: amount.value });
  };
  // No amount until it is known: a "0" would be wrong for a moment.
  const text = water.isSuccess ? liters(ml) : null;
  const goal = goalMl != null ? liters(goalMl) : null;

  return (
    <Card style={styles.waterCard}>
      <View style={styles.water}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            text
              ? goal
                ? t('water.labelGoal', { amount: text, goal })
                : t('water.label', { amount: text })
              : t('water.title')
          }
          accessibilityHint={t('water.openGoal')}
          onPress={() => router.push('/water-goal')}
          style={({ pressed }) => [styles.flex, pressed && { opacity: 0.6 }]}
        >
          <AppText variant="caption">{t('water.title')}</AppText>
          <AppText variant="heading">
            {text ? (goal ? t('water.ofGoal', { amount: text, goal }) : text) : '…'}
          </AppText>
        </Pressable>
        <Button
          variant="secondary"
          title="−"
          accessibilityLabel={t('water.remove')}
          disabled={!water.isSuccess || ml === 0}
          loading={remove.isPending}
          onPress={() => remove.mutate(date)}
          style={styles.waterButton}
        />
        <Button
          variant="secondary"
          title={t('water.add', { ml: glassMl })}
          accessibilityLabel={t('water.addLabel', { ml: glassMl })}
          loading={add.isPending}
          onPress={() => add.mutate({ date, ml: glassMl })}
        />
      </View>
      {goalMl != null && water.isSuccess ? (
        <ProgressBar value={ml} max={goalMl} color={c.primary} height={6} />
      ) : null}
    </Card>
  );
}

function DayHeader({ date }: { date: LocalDate }) {
  const { t, i18n } = useTranslation();
  const c = useColors();
  const setDate = useSession((s) => s.setSelectedDate);
  const today = useToday();
  const rel = relativeDay(date, today);
  const title = rel ? t(`days.${rel}`) : formatDay(date, today, i18n.language);
  const subtitle = rel ? formatDay(date, today, i18n.language) : null;

  return (
    <View style={styles.dayHeader}>
      <ArrowButton
        label={t('days.previous')}
        glyph="‹"
        onPress={() => setDate(addDays(date, -1))}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('calendar.open', { day: subtitle ? `${title}, ${subtitle}` : title })}
        onPress={() => router.push({ pathname: '/calendar', params: { date } })}
        style={styles.dayTitle}
      >
        <AppText variant="heading">{title}</AppText>
        {subtitle ? (
          <AppText variant="caption" style={{ color: c.muted }}>
            {subtitle}
          </AppText>
        ) : null}
      </Pressable>
      <ArrowButton label={t('days.next')} glyph="›" onPress={() => setDate(addDays(date, 1))} />
    </View>
  );
}

function Summary({
  profile,
  entries,
  burned,
}: {
  profile: Profile;
  entries: DiaryEntry[];
  /** Calories burned in the day's activities. */
  burned: number;
}) {
  const { t } = useTranslation();
  const c = useColors();
  const total = sumNutrients(entries);
  const target = dayTarget(profile, burned);
  const left = target - total.kcal;
  const over = left < 0;

  return (
    <Card>
      <View style={styles.summaryRow}>
        <Stat label={t('diary.eaten')} value={formatNum(total.kcal)} testID="eaten-kcal" />
        <Stat
          label={over ? t('diary.over') : t('diary.remaining')}
          value={formatNum(Math.abs(left))}
          color={over ? c.warning : c.primary}
          testID="left-kcal"
        />
        <Stat label={t('diary.target')} value={formatNum(target)} testID="target-kcal" />
      </View>
      <ProgressBar value={total.kcal} max={target} height={10} />
      {target !== profile.targetKcal ? (
        <AppText variant="caption">
          {t('activity.targetWith', {
            target: formatNum(profile.targetKcal),
            burned: formatNum(burned),
          })}
        </AppText>
      ) : null}
      <View style={styles.macros}>
        <MacroProgress
          label={t('diary.macros.protein')}
          eaten={total.protein}
          target={profile.proteinG}
          color={c.protein}
        />
        <MacroProgress
          label={t('diary.macros.fat')}
          eaten={total.fat}
          target={profile.fatG}
          color={c.fat}
        />
        <MacroProgress
          label={t('diary.macros.carbs')}
          eaten={total.carbs}
          target={profile.carbsG}
          color={c.carbs}
        />
      </View>
      <DayExtras entries={entries} />
    </Card>
  );
}

function Stat({
  label,
  value,
  color,
  testID,
}: {
  label: string;
  value: string;
  color?: ColorValue;
  testID?: string;
}) {
  const { t } = useTranslation();
  return (
    <View
      accessible
      accessibilityLabel={t('diary.statLabel', { label, value })}
      style={styles.stat}
    >
      <AppText variant="caption">{label}</AppText>
      <AppText variant="big" style={color ? { color } : undefined} testID={testID}>
        {value}
      </AppText>
    </View>
  );
}

/**
 * On a past day with entries: adds all of them to today, in the same meals, after asking (a
 * whole day is a lot to take back by hand), then opens today.
 */
function RepeatDay({ date, entries }: { date: LocalDate; entries: DiaryEntry[] }) {
  const { t } = useTranslation();
  const c = useColors();
  const today = useToday();
  const setDate = useSession((s) => s.setSelectedDate);
  const copy = useCopyEntries();
  if (date >= today || entries.length === 0) return null;
  const kcal = formatNum(sumNutrients(entries).kcal);

  const confirm = () =>
    Alert.alert(t('diary.repeatDayTitle'), t('diary.repeatDayMessage', { kcal }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('diary.repeatDayConfirm'),
        onPress: () => copy.mutate({ entries, toDate: today }, { onSuccess: () => setDate(today) }),
      },
    ]);

  return (
    <View>
      <Button
        variant="ghost"
        title={t('diary.repeatDay', { kcal })}
        accessibilityLabel={t('diary.repeatDayLabel', { kcal })}
        loading={copy.isPending}
        onPress={confirm}
      />
      {copy.isError ? (
        <AppText style={{ color: c.danger, textAlign: 'center' }}>{t('common.saveError')}</AppText>
      ) : null}
    </View>
  );
}

function MealSection({
  meal,
  date,
  entries,
  previous,
}: {
  meal: Meal;
  date: LocalDate;
  entries: DiaryEntry[];
  /** The same meal on the day before; offered for repeating while this one is empty. */
  previous: DiaryEntry[];
}) {
  const { t } = useTranslation();
  const c = useColors();
  const today = useToday();
  const setDate = useSession((s) => s.setSelectedDate);
  const copy = useCopyEntries();
  const toToday = useCopyEntries();
  const kcal = sumNutrients(entries).kcal;
  const title = t(`diary.meals.${meal}`);
  const canRepeat = entries.length === 0 && previous.length > 0;
  // A meal of a past day, once more in today's same meal; the diary then shows today.
  const canCopyToToday = date < today && entries.length > 0;

  return (
    <Card style={styles.meal}>
      <View style={styles.mealHeader}>
        <AppText variant="heading">{title}</AppText>
        {entries.length > 0 ? (
          <AppText variant="muted">{t('common.kcal', { value: formatNum(kcal) })}</AppText>
        ) : null}
      </View>
      {entries.map((e) => (
        <Pressable
          key={e.id}
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/entry/[id]', params: { id: e.id } })}
          style={({ pressed }) => [
            styles.entry,
            { borderTopColor: c.border, opacity: pressed ? 0.6 : 1 },
          ]}
        >
          <View style={styles.entryText}>
            <AppText numberOfLines={2}>{e.name}</AppText>
            {e.grams != null ? (
              <AppText variant="caption">
                {t('common.grams', { value: formatNum(e.grams) })}
              </AppText>
            ) : null}
          </View>
          <AppText>{t('common.kcal', { value: formatNum(e.kcal) })}</AppText>
        </Pressable>
      ))}
      <View style={styles.mealActions}>
        <Button
          variant="ghost"
          title={t('diary.add')}
          accessibilityLabel={t('diary.addTo', { meal: title })}
          onPress={() => router.push({ pathname: '/food/search', params: { meal, date } })}
        />
        {canRepeat ? (
          <Button
            variant="ghost"
            title={t('diary.repeat', { kcal: formatNum(sumNutrients(previous).kcal) })}
            accessibilityLabel={t('diary.repeatLabel', { meal: title.toLowerCase() })}
            onPress={() => copy.mutate({ entries: previous, toDate: date })}
            loading={copy.isPending}
          />
        ) : null}
        {canCopyToToday ? (
          <Button
            variant="ghost"
            title={t('diary.mealToToday')}
            accessibilityLabel={t('diary.mealToTodayLabel', {
              meal: title.toLowerCase(),
              kcal: formatNum(kcal),
            })}
            onPress={() =>
              toToday.mutate({ entries, toDate: today }, { onSuccess: () => setDate(today) })
            }
            loading={toToday.isPending}
          />
        ) : null}
        {entries.length > 0 ? (
          <Button
            variant="ghost"
            title={t('sets.save')}
            accessibilityLabel={t('sets.saveLabel', { meal: title.toLowerCase() })}
            onPress={() => router.push({ pathname: '/meal-set', params: { meal, date } })}
          />
        ) : null}
      </View>
      {copy.isError || toToday.isError ? (
        <AppText style={{ color: c.danger }}>{t('common.saveError')}</AppText>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 32 },
  flex: { flex: 1 },
  waterCard: { gap: 10 },
  undo: { gap: 8 },
  undoActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  water: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  waterButton: { minWidth: 48 },
  note: { gap: 4 },
  noteAdd: { alignSelf: 'center' },
  dayHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  dayTitle: { flex: 1, alignItems: 'center' },
  dayLoading: { marginTop: 24 },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between' },
  stat: { alignItems: 'center', flex: 1, gap: 2 },
  macros: { flexDirection: 'row', gap: 12, marginTop: 4 },
  meal: { gap: 4 },
  mealHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  entryText: { flex: 1, gap: 2 },
  mealActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginTop: 4,
  },
});
