import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';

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
import { draftFromEntry, movedToDay } from '@/features/entry/model';
import type { FoodDetails } from '@/features/food/model';
import { PortionForm } from '@/features/food/PortionForm';
import { useToday } from '@/lib/use-today';
import { useSession } from '@/stores/session';
import { Button, CenterMessage } from '@/ui/primitives';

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
  // The day the entry is saved to; arrows above the form move it to another day.
  const [date, setDay] = useState(entry.localDate);
  const failed = update.isError || remove.isError || copy.isError;
  const moved = date === entry.localDate ? {} : movedToDay(entry, date);
  const save = (patch: DiaryEntryPatch) =>
    update.mutate(
      { id: entry.id, patch: { ...patch, ...moved } },
      {
        onSuccess: () => {
          // Show the day the entry is now on, not the one it left.
          setDate(date);
          router.back();
        },
      },
    );
  const header = <DayStepper value={date} today={today} onChange={setDay} />;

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
          {deleteButton}
        </>
      }
    />
  );
}
