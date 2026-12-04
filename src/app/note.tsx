import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, ScrollView, StyleSheet } from 'react-native';

import { useDayNote, useSaveNote } from '@/data/hooks';
import { NOTE_MAX, validateNote } from '@/features/notes/model';
import { formatDay } from '@/lib/format';
import { isLocalDate, toLocalDate, type LocalDate } from '@/lib/local-date';
import { Field } from '@/ui/form';
import { AppText, Button, CenterMessage } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

/** Writes, edits or removes the note to a diary day (`date`). */
export default function NoteScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ date?: string }>();
  const date: LocalDate = params.date && isLocalDate(params.date) ? params.date : toLocalDate();
  const note = useDayNote(date);
  if (note.isPending) return <CenterMessage loading />;
  if (note.isError) return <CenterMessage>{t('common.loadError')}</CenterMessage>;
  return <NoteForm date={date} initial={note.data?.text ?? null} />;
}

function NoteForm({ date, initial }: { date: LocalDate; initial: string | null }) {
  const { t, i18n } = useTranslation();
  const c = useColors();
  const save = useSaveNote();
  const [text, setText] = useState(initial ?? '');
  const result = validateNote(text);
  const day = formatDay(date, toLocalDate(), i18n.language);
  const length = text.trim().length;

  const write = (value: string | null) =>
    save.mutate({ date, text: value }, { onSuccess: () => router.back() });
  const submit = () => {
    if ('value' in result) write(result.value);
  };
  const confirmDelete = () =>
    Alert.alert(t('notes.deleteTitle'), t('notes.deleteMessage', { date: day }), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.delete'), style: 'destructive', onPress: () => write(null) },
    ]);

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <Field
        label={t('notes.field', { date: day })}
        value={text}
        onChangeText={setText}
        multiline
        autoFocus={initial == null}
        placeholder={t('notes.addHint')}
        error={'error' in result ? t('notes.tooLong', { max: NOTE_MAX }) : null}
      />
      <AppText variant="caption" style={{ color: length > NOTE_MAX ? c.danger : c.muted }}>
        {t('notes.counter', { length, max: NOTE_MAX })}
      </AppText>
      {save.isError ? <AppText style={{ color: c.danger }}>{t('common.saveError')}</AppText> : null}
      <Button
        title={t('notes.save')}
        onPress={submit}
        disabled={'error' in result}
        loading={save.isPending}
      />
      {initial != null ? (
        <Button variant="destructive" title={t('notes.delete')} onPress={confirmDelete} />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 40 },
});
