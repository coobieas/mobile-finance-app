import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';

import { useDeleteEntry, useEntry, useUpdateEntry } from '@/data/hooks';
import type { DiaryEntry } from '@/db/schema';
import { EntryForm } from '@/features/entry/EntryForm';
import { draftFromEntry } from '@/features/entry/model';
import { Button, CenterMessage } from '@/ui/primitives';

export default function EditEntryScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const entry = useEntry(id);

  if (entry.isPending) return <CenterMessage loading />;
  if (entry.isError) return <CenterMessage>{t('common.loadError')}</CenterMessage>;
  if (!entry.data) return <CenterMessage>{t('entry.notFound')}</CenterMessage>;
  return <EditEntry entry={entry.data} />;
}

function EditEntry({ entry }: { entry: DiaryEntry }) {
  const { t } = useTranslation();
  const update = useUpdateEntry();
  const remove = useDeleteEntry();

  const confirmDelete = () =>
    Alert.alert(t('entry.deleteTitle'), t('entry.deleteMessage', { name: entry.name }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () => remove.mutate(entry.id, { onSuccess: () => router.back() }),
      },
    ]);

  return (
    <EntryForm
      initial={draftFromEntry(entry)}
      submitLabel={t('common.save')}
      submitting={update.isPending}
      submitError={update.isError || remove.isError}
      onSubmit={(patch) =>
        update.mutate({ id: entry.id, patch }, { onSuccess: () => router.back() })
      }
      footer={
        <Button
          variant="destructive"
          title={t('common.delete')}
          onPress={confirmDelete}
          loading={remove.isPending}
        />
      }
    />
  );
}
