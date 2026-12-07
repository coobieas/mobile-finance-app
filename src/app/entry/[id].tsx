import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, StyleSheet } from 'react-native';

import {
  useCopyEntries,
  useDeleteEntry,
  useEntry,
  useFoodDetails,
  useUpdateEntry,
} from '@/data/hooks';
import type { DiaryEntry } from '@/db/schema';
import type { DiaryEntryPatch } from '@/repositories/diary';
import { EntryForm } from '@/features/entry/EntryForm';
import { DayStepper } from '@/features/entry/DayStepper';
import { draftFromEntry, entryTime, entryWhen } from '@/features/entry/model';
import { canSaveAsFood, type FoodDetails } from '@/features/food/model';
import { PortionForm } from '@/features/food/PortionForm';
import { maskTimeInput, parseTime } from '@/lib/time';
import { useToday } from '@/lib/use-today';
import { useSession } from '@/stores/session';
import { Field } from '@/ui/form';
import { Button, Card, CenterMessage } from '@/ui/primitives';

export default function EditEntryScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const entry = useEntry(id);
  // Entries made from a food are edited by portion, so a new weight rescales the nutrition.
  const details = useFoodDetails(entry.data?.foodRef ?? '');

  if (entry.isPending || (entry.data?.foodRef && details.isPending)) {
    return <CenterMessage loading />;
  }
  if (entry.isError) return <CenterMessage>{t('common.loadError')}</CenterMessage>;
  if (!entry.data) return <CenterMessage>{t('entry.notFound')}</CenterMessage>;
  return <EditEntry entry={entry.data} details={details.data ?? null} />;
}

function EditEntry({ entry, details }: { entry: DiaryEntry; details: FoodDetails | null }) {
  const { t } = useTranslation();
  const update = useUpdateEntry();
  const remove = useDeleteEntry();
  const copy = useCopyEntries();
  const today = useToday();
  const setDate = useSession((s) => s.setSelectedDate);
  const setDeleted = useSession((s) => s.setDeletedEntry);
  const [manual, setManual] = useState(!details || entry.grams == null);
  // The day and time the entry is saved with; arrows above the form move it to another day.
  const [date, setDay] = useState(entry.localDate);
  const [time, setTime] = useState(() => entryTime(entry.eatenAt));
  const [timeInvalid, setTimeInvalid] = useState(false);
  const failed = update.isError || remove.isError || copy.isError;
  const save = (patch: DiaryEntryPatch) => {
    const parsed = parseTime(time);
    if (!parsed) {
      setTimeInvalid(true);
      return;
    }
    update.mutate(
      { id: entry.id, patch: { ...patch, ...entryWhen(entry, date, parsed) } },
      {
        onSuccess: () => {
          // Show the day the entry is now on, not the one it left.
          setDate(date);
          router.back();
        },
      },
    );
  };
  const header = (
    <Card style={styles.when}>
      <DayStepper bare value={date} today={today} onChange={setDay} />
      <Field
        label={t('entry.time')}
        value={time}
        onChangeText={(text) => {
          setTime(maskTimeInput(text));
          setTimeInvalid(false);
        }}
        keyboardType="number-pad"
        maxLength={5}
        error={timeInvalid ? t('entry.timeInvalid') : undefined}
        hint={t('entry.timeHint')}
      />
    </Card>
  );

  const confirmDelete = () =>
    Alert.alert(t('entry.deleteTitle'), t('entry.deleteMessage', { name: entry.name }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () =>
          remove.mutate(entry.id, {
            onSuccess: () => {
              // The diary offers to bring it back.
              setDeleted({ id: entry.id, name: entry.name, localDate: entry.localDate });
              router.back();
            },
          }),
      },
    ]);

  // A copy of the entry as saved, in today's diary under the same meal; the diary then shows
  // today, where the copy is.
  const againButton = (
    <Button
      variant="secondary"
      title={t(entry.localDate === today ? 'entry.again' : 'entry.againToday')}
      accessibilityLabel={t('entry.againLabel', { name: entry.name })}
      onPress={() =>
        copy.mutate(
          { entries: [entry], toDate: today },
          {
            onSuccess: () => {
              setDate(today);
              router.back();
            },
          },
        )
      }
      loading={copy.isPending}
    />
  );
  const deleteButton = (
    <Button
      variant="destructive"
      title={t('common.delete')}
      onPress={confirmDelete}
      loading={remove.isPending}
    />
  );

  if (!manual && details) {
    return (
      <PortionForm
        details={details}
        initialMeal={entry.meal}
        initialGrams={entry.grams!}
        submitLabel={t('common.save')}
        submitting={update.isPending}
        submitError={failed}
        onSubmit={save}
        header={header}
        footer={
          <>
            {againButton}
            <Button
              variant="ghost"
              title={t('entry.editManually')}
              onPress={() => setManual(true)}
            />
            {deleteButton}
          </>
        }
      />
    );
  }

  // A dish typed by hand or estimated from a photo, kept for search next time. The food editor
  // starts from the entry as saved and links the entry to the new food.
  const saveAsFoodButton = canSaveAsFood(entry, details != null) ? (
    <Button
      variant="ghost"
      title={t('entry.saveAsFood')}
      accessibilityLabel={t('entry.saveAsFoodLabel', { name: entry.name })}
      onPress={() => router.push({ pathname: '/food/edit', params: { fromEntry: entry.id } })}
    />
  ) : null;

  return (
    <EntryForm
      initial={draftFromEntry(entry)}
      submitLabel={t('common.save')}
      submitting={update.isPending}
      submitError={failed}
      onSubmit={save}
      header={header}
      footer={
        <>
          {againButton}
          {saveAsFoodButton}
          {deleteButton}
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  when: { gap: 12 },
});
