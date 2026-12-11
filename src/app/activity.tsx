import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, ScrollView, StyleSheet } from 'react-native';

import { useActivity, useDeleteActivity, useRecentActivities, useSaveActivity } from '@/data/hooks';
import {
  draftFromActivity,
  draftFromRecent,
  emptyActivityDraft,
  validateActivity,
  type ActivityDraft,
  type ActivityField,
  type RecentActivity,
} from '@/features/activity/model';
import { isLocalDate, toLocalDate, type LocalDate } from '@/lib/local-date';
import { Field } from '@/ui/form';
import { ListRow, SectionTitle } from '@/ui/list';
import { AppText, Button, Card, CenterMessage } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

type Params = { id?: string; date?: string };

/** Adds an activity to a day (`date`) or edits one (`id`). */
export default function ActivityScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<Params>();
  const id = params.id ?? '';
  const existing = useActivity(id);

  if (id && existing.isPending) return <CenterMessage loading />;
  if (id && existing.isError) return <CenterMessage>{t('common.loadError')}</CenterMessage>;
  if (id && !existing.data) return <CenterMessage>{t('activity.notFound')}</CenterMessage>;
  const activity = existing.data ?? null;
  const date: LocalDate =
    activity?.localDate ?? (params.date && isLocalDate(params.date) ? params.date : toLocalDate());
  return (
    <ActivityForm
      id={activity?.id}
      date={date}
      initial={activity ? draftFromActivity(activity) : emptyActivityDraft()}
    />
  );
}

function ActivityForm({
  id,
  date,
  initial,
}: {
  id?: string;
  date: LocalDate;
  initial: ActivityDraft;
}) {
  const { t } = useTranslation();
  const c = useColors();
  const save = useSaveActivity();
  const remove = useDeleteActivity();
  const [draft, setDraft] = useState(initial);
  const [showErrors, setShowErrors] = useState(false);

  const result = validateActivity(draft, t('activity.defaultName'));
  const set = (patch: Partial<ActivityDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const errorFor = (field: ActivityField) => {
    const code = showErrors ? result.errors[field] : undefined;
    return code ? t(`activity.errors.${code}`) : null;
  };

  const submit = () => {
    if (!result.value) {
      setShowErrors(true);
      return;
    }
    save.mutate({ id, date, values: result.value }, { onSuccess: () => router.back() });
  };

  const confirmDelete = () =>
    Alert.alert(
      t('activity.deleteTitle'),
      t('activity.deleteMessage', { name: initial.name, kcal: initial.kcal }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: () => remove.mutate(id!, { onSuccess: () => router.back() }),
        },
      ],
    );

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      {id ? null : (
        <RecentActivities
          onPick={(a) => {
            setDraft(draftFromRecent(a));
            setShowErrors(false);
          }}
        />
      )}
      <Field
        label={t('activity.name')}
        placeholder={t('activity.namePlaceholder')}
        value={draft.name}
        onChangeText={(name) => set({ name })}
        autoCapitalize="sentences"
        returnKeyType="next"
      />
      <Field
        label={t('activity.kcal')}
        hint={t('activity.kcalHint')}
        value={draft.kcal}
        onChangeText={(kcal) => set({ kcal })}
        error={errorFor('kcal')}
        keyboardType="number-pad"
        inputMode="numeric"
      />
      <Field
        label={t('activity.time')}
        hint={t('activity.timeHint')}
        value={draft.minutes}
        onChangeText={(minutes) => set({ minutes })}
        error={errorFor('minutes')}
        keyboardType="number-pad"
        inputMode="numeric"
      />
      {save.isError || remove.isError ? (
        <AppText style={{ color: c.danger }}>{t('common.saveError')}</AppText>
      ) : null}
      <Button
        title={id ? t('activity.save') : t('activity.create')}
        onPress={submit}
        loading={save.isPending}
      />
      {id ? (
        <Button
          variant="destructive"
          title={t('activity.delete')}
          onPress={confirmDelete}
          loading={remove.isPending}
        />
      ) : null}
    </ScrollView>
  );
}

/** The latest distinct workouts; a tap fills the form, which still needs "Добавить". */
function RecentActivities({ onPick }: { onPick: (a: RecentActivity) => void }) {
  const { t } = useTranslation();
  const recent = useRecentActivities();
  const items = recent.data ?? [];
  if (items.length === 0) return null;
  return (
    <>
      <SectionTitle>{t('activity.recent')}</SectionTitle>
      <Card style={styles.list}>
        {items.map((a, i) => {
          const details =
            a.minutes == null
              ? t('activity.recentKcal', { kcal: a.kcal })
              : t('activity.recentKcalMinutes', { kcal: a.kcal, minutes: a.minutes });
          return (
            <ListRow
              key={`${a.name}|${a.kcal}|${a.minutes ?? ''}`}
              first={i === 0}
              title={a.name}
              subtitle={details}
              accessibilityLabel={t('activity.recentLabel', { name: a.name, details })}
              onPress={() => onPick(a)}
            />
          );
        })}
      </Card>
      <AppText variant="caption">{t('activity.recentHint')}</AppText>
    </>
  );
}

const styles = StyleSheet.create({
  list: { paddingVertical: 4, gap: 0 },
  container: { padding: 16, gap: 16, paddingBottom: 32 },
});
