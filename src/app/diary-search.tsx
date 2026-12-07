import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { useDiarySearch, useNoteSearch } from '@/data/hooks';
import { formatDay, formatNum } from '@/lib/format';
import { useToday } from '@/lib/use-today';
import { DIARY_SEARCH_LIMIT } from '@/repositories/diary';
import { NOTE_SEARCH_LIMIT } from '@/repositories/notes';
import { useSession } from '@/stores/session';
import { ListRow, SectionTitle } from '@/ui/list';
import { AppText, Button, Card } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

/**
 * Finds diary entries by name and day notes by text across all days, newest first, such as when
 * and how much of a dish was eaten or when a note mentioned something. Searches on "Найти" or
 * the keyboard's search key, not on every letter, since it reads every entry and note. An entry
 * opens the entry screen, where it can be edited or added to today; a note opens its day.
 */
export default function DiarySearchScreen() {
  const { t } = useTranslation();
  const c = useColors();
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const submit = () => setQuery(text.trim());

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <AppText variant="muted">{t('diarySearch.intro')}</AppText>
      <View style={styles.searchRow}>
        <TextInput
          accessibilityLabel={t('diarySearch.label')}
          placeholder={t('diarySearch.placeholder')}
          placeholderTextColor={c.muted}
          value={text}
          onChangeText={setText}
          autoCorrect={false}
          autoFocus
          clearButtonMode="while-editing"
          returnKeyType="search"
          onSubmitEditing={submit}
          style={[
            styles.search,
            { backgroundColor: c.input, color: c.text, borderColor: c.border },
          ]}
        />
        <Button title={t('diarySearch.find')} onPress={submit} disabled={text.trim() === ''} />
      </View>
      {query ? <Results query={query} /> : null}
    </ScrollView>
  );
}

function Results({ query }: { query: string }) {
  const { t, i18n } = useTranslation();
  const today = useToday();
  const setDate = useSession((s) => s.setSelectedDate);
  const entryResult = useDiarySearch(query);
  const noteResult = useNoteSearch(query);

  if (entryResult.isPending || noteResult.isPending) {
    return <ActivityIndicator style={styles.spinner} />;
  }
  if (entryResult.isError || noteResult.isError) {
    return <AppText variant="muted">{t('common.loadError')}</AppText>;
  }
  const { entries, more } = entryResult.data;
  const { notes, more: moreNotes } = noteResult.data;
  if (entries.length === 0 && notes.length === 0) {
    return (
      <AppText variant="muted" accessibilityLiveRegion="polite">
        {t('diarySearch.none', { query })}
      </AppText>
    );
  }
  // Section titles only when both kinds were found, so a plain entry search looks as before.
  const both = entries.length > 0 && notes.length > 0;
  return (
    <>
      {entries.length > 0 ? (
        <>
          {both ? <SectionTitle>{t('diarySearch.entriesTitle')}</SectionTitle> : null}
          <AppText variant="caption" accessibilityLiveRegion="polite">
            {more
              ? t('diarySearch.more', { limit: DIARY_SEARCH_LIMIT })
              : t('diarySearch.found', { n: entries.length })}
          </AppText>
          <Card style={styles.list}>
            {entries.map((e, i) => {
              const kcal = formatNum(e.kcal);
              return (
                <ListRow
                  key={e.id}
                  first={i === 0}
                  title={e.name}
                  subtitle={t('diarySearch.line', {
                    day: formatDay(e.localDate, today, i18n.language),
                    meal: t(`diary.meals.${e.meal}`),
                  })}
                  right={
                    <AppText>
                      {e.grams != null
                        ? t('diarySearch.valueGrams', { grams: formatNum(e.grams), kcal })
                        : t('diarySearch.value', { kcal })}
                    </AppText>
                  }
                  onPress={() => router.push({ pathname: '/entry/[id]', params: { id: e.id } })}
                />
              );
            })}
          </Card>
        </>
      ) : null}
      {notes.length > 0 ? (
        <>
          {both ? <SectionTitle>{t('diarySearch.notesTitle')}</SectionTitle> : null}
          <AppText variant="caption" accessibilityLiveRegion="polite">
            {moreNotes
              ? t('diarySearch.notesMore', { limit: NOTE_SEARCH_LIMIT })
              : t('diarySearch.notesFound', { n: notes.length })}
          </AppText>
          <Card style={styles.list}>
            {notes.map((note, i) => (
              <ListRow
                key={note.id}
                first={i === 0}
                title={note.text}
                subtitle={formatDay(note.localDate, today, i18n.language)}
                onPress={() => {
                  setDate(note.localDate);
                  router.dismissTo('/');
                }}
              />
            ))}
          </Card>
        </>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 40 },
  searchRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  search: {
    flex: 1,
    // Lets the field shrink beside the button instead of keeping its intrinsic width (web).
    minWidth: 0,
    minHeight: 48,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    fontSize: 17,
  },
  spinner: { marginTop: 16 },
  list: { paddingVertical: 4, gap: 0 },
});
