import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import {
  useAddMealSet,
  useDeleteMealSet,
  useFavoriteFoods,
  useFoodSearch,
  useMealSets,
  useOffSearch,
  useRecentEntries,
  useSaveOffProduct,
} from '@/data/hooks';
import { isMeal, type Food } from '@/db/schema';
import type { Per100 } from '@/domain/nutrition';
import { setMatches } from '@/features/meal-sets/model';
import { SetRow } from '@/features/meal-sets/SetRow';
import { defaultMealFor, formatNum } from '@/lib/format';
import { userFoodRef } from '@/lib/food-ref';
import { isLocalDate, toLocalDate } from '@/lib/local-date';
import { usePhotoClient } from '@/data/photo-context';
import { useDebounced } from '@/lib/use-debounced';
import type { RecentEntry } from '@/repositories/diary';
import type { MealSetWithItems } from '@/repositories/meal-sets';
import { OffRequestError } from '@/services/off/client';
import type { OffProduct } from '@/services/off/parse';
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
  const favorites = useFavoriteFoods();
  const sets = useMealSets();
  const addSet = useAddMealSet();
  const removeSet = useDeleteMealSet();
  // Open Food Facts allows 10 searches a minute, so it runs only on an explicit action.
  const [offQuery, setOffQuery] = useState('');
  const off = useOffSearch(offQuery);
  const saveOff = useSaveOffProduct();
  const photo = usePhotoClient();
  const trimmed = query.trim();
  const canSearchOff = trimmed.length >= 2 && trimmed !== offQuery;
  const searchOff = () => {
    if (trimmed.length >= 2) setOffQuery(trimmed);
  };
  const openOff = (product: OffProduct) =>
    saveOff.mutate(
      { product, fallbackName: t('search.offUnnamed', { barcode: product.barcode }) },
      {
        onSuccess: (food) =>
          router.push({ pathname: '/food/add', params: { ...target, ref: userFoodRef(food.id) } }),
      },
    );
  const offError =
    off.error instanceof OffRequestError ? t(`search.offErrors.${off.error.error.kind}`) : null;

  // Starred foods head the list until the person starts typing; then search covers them.
  const favoriteRows = debounced ? [] : (favorites.data ?? []);
  const starred = new Set(favoriteRows.map((f) => f.id));
  const recentRows = recent.data ?? [];
  const foodRows = (foods.data ?? []).filter((f) => !starred.has(f.id));
  const setRows = (sets.data ?? []).filter(({ set }) => setMatches(set.name, debounced));
  const loaded = recent.isSuccess && foods.isSuccess && favorites.isSuccess && sets.isSuccess;
  const nothing =
    loaded &&
    favoriteRows.length === 0 &&
    setRows.length === 0 &&
    recentRows.length === 0 &&
    foodRows.length === 0;
  const openFood = (f: Food) =>
    router.push({ pathname: '/food/add', params: { ...target, ref: userFoodRef(f.id) } });
  const foodRow = (f: Food, i: number) => (
    <ListRow
      key={f.id}
      first={i === 0}
      title={f.brand ? `${f.name}, ${f.brand}` : f.name}
      subtitle={
        f.source === 'recipe' ? `${t('recipe.badge')} · ${per100Line(t, f)}` : per100Line(t, f)
      }
      onPress={() => openFood(f)}
    />
  );

  const addSetToMeal = ({ set }: MealSetWithItems) =>
    addSet.mutate(
      {
        setId: set.id,
        meal: isMeal(params.meal) ? params.meal : defaultMealFor(new Date()),
        date: params.date && isLocalDate(params.date) ? params.date : toLocalDate(),
      },
      { onSuccess: () => router.dismissTo('/') },
    );
  const confirmDeleteSet = ({ set }: MealSetWithItems) =>
    Alert.alert(t('sets.deleteTitle'), t('sets.deleteMessage', { name: set.name }), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.delete'), style: 'destructive', onPress: () => removeSet.mutate(set.id) },
    ]);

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
        onSubmitEditing={searchOff}
        style={[styles.search, { backgroundColor: c.input, color: c.text, borderColor: c.border }]}
      />

      <View style={styles.actions}>
        <Button
          variant="secondary"
          title={t('search.scan')}
          onPress={() => router.push({ pathname: '/food/scan', params: target })}
          style={styles.action}
        />
        {photo.available ? (
          <Button
            variant="secondary"
            title={t('search.photo')}
            onPress={() => router.push({ pathname: '/food/photo', params: target })}
            style={styles.action}
          />
        ) : null}
        <Button
          variant="secondary"
          title={t('search.manual')}
          onPress={() => router.push({ pathname: '/entry/new', params: target })}
          style={styles.action}
        />
        <Button
          variant="secondary"
          title={t('search.newFood')}
          onPress={() =>
            router.push({ pathname: '/food/edit', params: { ...target, name: query.trim() } })
          }
          style={styles.action}
        />
        <Button
          variant="secondary"
          title={t('search.newRecipe')}
          onPress={() =>
            router.push({ pathname: '/recipe/edit', params: { ...target, name: query.trim() } })
          }
          style={styles.action}
        />
      </View>

      {favoriteRows.length > 0 ? (
        <>
          <SectionTitle>{t('search.favorites')}</SectionTitle>
          <Card style={styles.list}>{favoriteRows.map(foodRow)}</Card>
        </>
      ) : null}

      {setRows.length > 0 ? (
        <>
          <SectionTitle>{t('sets.section')}</SectionTitle>
          <Card style={styles.list}>
            {setRows.map((s, i) => (
              <SetRow
                key={s.set.id}
                value={s}
                first={i === 0}
                onAdd={() => addSetToMeal(s)}
                onDelete={() => confirmDeleteSet(s)}
              />
            ))}
          </Card>
          {addSet.isError || removeSet.isError ? (
            <AppText style={{ color: c.danger }}>{t('common.saveError')}</AppText>
          ) : null}
        </>
      ) : null}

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
          <Card style={styles.list}>{foodRows.map(foodRow)}</Card>
        </>
      ) : null}

      {nothing && !offQuery ? (
        <AppText variant="muted" style={styles.empty}>
          {debounced ? t('search.empty') : t('search.firstRun')}
        </AppText>
      ) : null}

      {canSearchOff ? (
        <Button
          variant="ghost"
          title={t('search.offButton', { query: trimmed })}
          onPress={searchOff}
        />
      ) : null}

      {offQuery ? (
        <>
          <SectionTitle>{t('search.offTitle')}</SectionTitle>
          {off.isFetching ? <ActivityIndicator style={styles.spinner} /> : null}
          {offError ? <AppText style={{ color: c.danger }}>{offError}</AppText> : null}
          {off.isSuccess && off.data.length === 0 ? (
            <AppText variant="muted">{t('search.offEmpty')}</AppText>
          ) : null}
          {off.data && off.data.length > 0 ? (
            <Card style={styles.list}>
              {off.data.map((p, i) => (
                <ListRow
                  key={p.barcode}
                  first={i === 0}
                  title={offTitle(t, p)}
                  subtitle={
                    per100Line(t, p.per100) +
                    (p.incomplete ? ` · ${t('search.offIncomplete')}` : '')
                  }
                  onPress={() => openOff(p)}
                />
              ))}
            </Card>
          ) : null}
          {saveOff.isError ? (
            <AppText style={{ color: c.danger }}>{t('common.saveError')}</AppText>
          ) : null}
          <AppText variant="caption">{t('search.offAttribution')}</AppText>
        </>
      ) : null}
    </ScrollView>
  );
}

/** i18next's own type: the one inferred from useTranslation gets too deep for tsc. */
type T = TFunction;

function per100Line(t: T, f: Per100) {
  return t('search.per100', {
    kcal: formatNum(f.kcal100),
    protein: formatNum(f.protein100, 1),
    fat: formatNum(f.fat100, 1),
    carbs: formatNum(f.carbs100, 1),
  });
}

function offTitle(t: T, p: OffProduct) {
  const name = p.name ?? t('search.offUnnamed', { barcode: p.barcode });
  return p.brand ? `${name}, ${p.brand}` : name;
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
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  action: { flexGrow: 1, flexBasis: '45%' },
  flex: { flex: 1 },
  list: { paddingVertical: 4, gap: 0 },
  empty: { textAlign: 'center', marginTop: 16 },
  spinner: { marginVertical: 8 },
});
