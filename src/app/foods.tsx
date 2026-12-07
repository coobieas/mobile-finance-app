import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, StyleSheet, View } from 'react-native';

import { useUserFoods } from '@/data/hooks';
import type { Food } from '@/db/schema';
import { per100Line } from '@/features/food/per100-line';
import { matchesWords } from '@/lib/search';
import { Field } from '@/ui/form';
import { ListRow } from '@/ui/list';
import { AppText, Button, CenterMessage } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

/**
 * Every food of the person by name, from the profile: their own, recipes and the Open Food
 * Facts products they opened. A row opens the food's or the recipe's editor, where it can be
 * changed or deleted. The filter works on the loaded list as the person types, since it
 * needs no request.
 */
export default function FoodsScreen() {
  const { t } = useTranslation();
  const c = useColors();
  const foods = useUserFoods();
  const [query, setQuery] = useState('');

  if (foods.isPending) return <CenterMessage loading />;
  if (foods.isError) return <CenterMessage>{t('common.loadError')}</CenterMessage>;

  const all = foods.data;
  const filtered = query.trim() !== '';
  const shown = filtered ? all.filter((f) => matchesWords(f.searchName, query)) : all;
  const open = (f: Food) =>
    router.push({
      pathname: f.source === 'recipe' ? '/recipe/edit' : '/food/edit',
      params: { id: f.id },
    });
  const subtitle = (f: Food) => {
    const badge =
      f.source === 'recipe' ? t('recipe.badge') : f.source === 'off' ? t('foods.offBadge') : null;
    return [badge, per100Line(t, f)].filter(Boolean).join(' · ');
  };

  const header = (
    <View style={styles.header}>
      <AppText variant="muted">{t('foods.intro')}</AppText>
      <View style={styles.actions}>
        <Button
          variant="secondary"
          title={t('search.newFood')}
          onPress={() => router.push('/food/edit')}
          style={styles.action}
        />
        <Button
          variant="secondary"
          title={t('search.newRecipe')}
          onPress={() => router.push('/recipe/edit')}
          style={styles.action}
        />
      </View>
      {all.length > 0 ? (
        <>
          <Field
            label={t('foods.filter')}
            placeholder={t('foods.filterPlaceholder')}
            value={query}
            onChangeText={setQuery}
            autoCorrect={false}
            returnKeyType="done"
          />
          <AppText variant="caption" accessibilityLiveRegion="polite" testID="foods-count">
            {filtered
              ? t('foods.found', { n: shown.length, total: all.length })
              : t('foods.total', { n: all.length })}
          </AppText>
        </>
      ) : null}
    </View>
  );

  return (
    <FlatList
      data={shown}
      keyExtractor={(f) => f.id}
      renderItem={({ item, index }) => (
        <View
          style={[
            styles.item,
            { backgroundColor: c.card },
            index === 0 && styles.firstItem,
            index === shown.length - 1 && styles.lastItem,
          ]}
        >
          <ListRow
            first={index === 0}
            title={item.brand ? `${item.name}, ${item.brand}` : item.name}
            subtitle={subtitle(item)}
            onPress={() => open(item)}
          />
        </View>
      )}
      ListHeaderComponent={header}
      ListEmptyComponent={
        <AppText variant="muted" style={styles.empty}>
          {all.length === 0 ? t('foods.empty') : t('foods.nothingFound')}
        </AppText>
      }
      ListFooterComponent={
        shown.some((f) => f.source === 'off') ? (
          <AppText variant="caption" style={styles.footer}>
            {t('search.offAttribution')}
          </AppText>
        ) : undefined
      }
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      automaticallyAdjustKeyboardInsets
    />
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingBottom: 40 },
  header: { gap: 12, marginBottom: 12 },
  actions: { flexDirection: 'row', gap: 10 },
  action: { flex: 1 },
  item: { paddingHorizontal: 16 },
  firstItem: { borderTopLeftRadius: 14, borderTopRightRadius: 14, paddingTop: 4 },
  lastItem: { borderBottomLeftRadius: 14, borderBottomRightRadius: 14, paddingBottom: 4 },
  empty: { marginTop: 8 },
  footer: { marginTop: 12 },
});
