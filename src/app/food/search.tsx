import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { useFoodSearch, useRecentEntries } from '@/data/hooks';
import type { Food } from '@/db/schema';
import { formatNum } from '@/lib/format';
import { userFoodRef } from '@/lib/food-ref';
import { useDebounced } from '@/lib/use-debounced';
import type { RecentEntry } from '@/repositories/diary';
import { ListRow, SectionTitle } from '@/ui/list';
import { AppText, Button, Card } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

type Params = { meal?: string; date?: string };

/** First step of adding food: recent items, own foods, or a manual entry. */
export default function FoodSearchScreen() {
  const { t } = useTranslation();
  const c = useColors();
  const params = useLocalSearchParams<Params>();
  const target = { meal: params.meal ?? '', date: params.date ?? '' };
  const [query, setQuery] = useState('');
  const debounced = useDebounced(query.trim(), 200);
  const recent = useRecentEntries(debounced);
  const foods = useFoodSearch(debounced);

  const recentRows = recent.data ?? [];
  const foodRows = foods.data ?? [];
  const loaded = recent.isSuccess && foods.isSuccess;
  const nothing = loaded && recentRows.length === 0 && foodRows.length === 0;

  const openRecent = ({ entry, foodId }: RecentEntry) => {
    if (foodId) {
      router.push({
        pathname: '/food/add',
        params: { ...target, ref: userFoodRef(foodId), grams: String(entry.grams ?? '') },
      });
    } else {
      router.push({ pathname: '/entry/new', params: { ...target, copy: entry.id } });
    }
  };

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <TextInput
        accessibilityLabel={t('search.label')}
        placeholder={t('search.placeholder')}
        placeholderTextColor={c.muted}
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
        clearButtonMode="while-editing"
        returnKeyType="search"
        style={[styles.search, { backgroundColor: c.input, color: c.text, borderColor: c.border }]}
      />

      <View style={styles.actions}>
        <Button
          variant="secondary"
          title={t('search.manual')}
          onPress={() => router.push({ pathname: '/entry/new', params: target })}
          style={styles.flex}
        />
        <Button
          variant="secondary"
          title={t('search.newFood')}
          onPress={() =>
            router.push({ pathname: '/food/edit', params: { ...target, name: query.trim() } })
          }
          style={styles.flex}
        />
      </View>

      {recentRows.length > 0 ? (
        <>
          <SectionTitle>{debounced ? t('search.fromDiary') : t('search.recent')}</SectionTitle>
          <Card style={styles.list}>
            {recentRows.map((r, i) => (
              <ListRow
                key={r.entry.id}
                first={i === 0}
                title={r.entry.name}
                subtitle={
                  r.entry.grams != null
                    ? t('search.recentLine', {
                        grams: formatNum(r.entry.grams),
                        kcal: formatNum(r.entry.kcal),
                      })
                    : t('search.recentLineNoGrams', { kcal: formatNum(r.entry.kcal) })
                }
                onPress={() => openRecent(r)}
              />
            ))}
          </Card>
        </>
      ) : null}

      {foodRows.length > 0 ? (
        <>
          <SectionTitle>{t('search.myFoods')}</SectionTitle>
          <Card style={styles.list}>
            {foodRows.map((f, i) => (
              <ListRow
                key={f.id}
                first={i === 0}
                title={f.brand ? `${f.name}, ${f.brand}` : f.name}
                subtitle={per100Line(t, f)}
                onPress={() =>
                  router.push({
                    pathname: '/food/add',
                    params: { ...target, ref: userFoodRef(f.id) },
                  })
                }
              />
            ))}
          </Card>
        </>
      ) : null}

      {nothing ? (
        <AppText variant="muted" style={styles.empty}>
          {debounced ? t('search.empty') : t('search.firstRun')}
        </AppText>
      ) : null}
    </ScrollView>
  );
}

function per100Line(t: ReturnType<typeof useTranslation>['t'], f: Food) {
  return t('search.per100', {
    kcal: formatNum(f.kcal100),
    protein: formatNum(f.protein100, 1),
    fat: formatNum(f.fat100, 1),
    carbs: formatNum(f.carbs100, 1),
  });
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 10, paddingBottom: 40 },
  search: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    fontSize: 17,
  },
  actions: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
  list: { paddingVertical: 4, gap: 0 },
  empty: { textAlign: 'center', marginTop: 16 },
});
