import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { useDiarySearch } from '@/data/hooks';
import { formatDay, formatNum } from '@/lib/format';
import { useToday } from '@/lib/use-today';
import { DIARY_SEARCH_LIMIT } from '@/repositories/diary';
import { ListRow } from '@/ui/list';
import { AppText, Button, Card } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

/**
 * Finds diary entries by name across all days, newest first, such as when and how much of a
 * dish was eaten. Searches on "Найти" or the keyboard's search key, not on every letter, since
 * it reads every entry's name. A result opens the entry, where it can be edited or added to
 * today.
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
  const result = useDiarySearch(query);

  if (result.isPending) return <ActivityIndicator style={styles.spinner} />;
  if (result.isError) return <AppText variant="muted">{t('common.loadError')}</AppText>;
  const { entries, more } = result.data;
  if (entries.length === 0) {
    return (
      <AppText variant="muted" accessibilityLiveRegion="polite">
        {t('diarySearch.none', { query })}
      </AppText>
    );
  }
  return (
    <>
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
