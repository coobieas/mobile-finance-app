import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { useDeleteFood, useFoodSearch, useRecipe, useSaveRecipe } from '@/data/hooks';
import { forGrams } from '@/domain/nutrition';
import { sameFoodName } from '@/features/food/model';
import { ExtrasLine } from '@/features/nutrients/ExtrasLine';
import {
  draftFromRecipe,
  emptyRecipeDraft,
  ingredientFromFood,
  previewTotals,
  validateRecipe,
  type RecipeDraft,
  type RecipeField,
} from '@/features/recipe/model';
import { formatNum, parseNumber } from '@/lib/format';
import { userFoodRef } from '@/lib/food-ref';
import { useDebounced } from '@/lib/use-debounced';
import { Field } from '@/ui/form';
import { ListRow, SectionTitle } from '@/ui/list';
import { AppText, Button, Card, CenterMessage } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

type Params = { id?: string; name?: string; meal?: string; date?: string };

export default function RecipeEditScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<Params>();
  const existing = useRecipe(params.id);

  if (existing.isPending) return <CenterMessage loading />;
  if (existing.isError) return <CenterMessage>{t('common.loadError')}</CenterMessage>;
  if (params.id && !existing.data) return <CenterMessage>{t('food.notFound')}</CenterMessage>;
  const initial = existing.data
    ? draftFromRecipe(existing.data.recipe, existing.data.ingredients, t('recipe.missing'))
    : emptyRecipeDraft(params.name ?? '');
  return <RecipeEditor initial={initial} params={params} />;
}

function RecipeEditor({ initial, params }: { initial: RecipeDraft; params: Params }) {
  const { t } = useTranslation();
  const c = useColors();
  const save = useSaveRecipe();
  const remove = useDeleteFood();
  const [draft, setDraft] = useState(initial);
  const [showErrors, setShowErrors] = useState(false);
  // Set when "save as new" was pressed with the name of the recipe it came from.
  const [sameName, setSameName] = useState(false);
  const [picking, setPicking] = useState(initial.items.length === 0);
  const [query, setQuery] = useState('');
  const debounced = useDebounced(query.trim(), 200);
  const candidates = useFoodSearch(debounced);
  const isNew = !params.id;
  const addingToMeal = isNew && !!params.meal;

  const labels = { serving: t('recipe.portionServing'), whole: t('recipe.portionWhole') };
  const result = validateRecipe(draft, labels);
  const totals = previewTotals(draft);
  const set = (patch: Partial<RecipeDraft>) => {
    if ('name' in patch) setSameName(false);
    setDraft((d) => ({ ...d, ...patch }));
  };
  const errorFor = (field: RecipeField) => {
    const code = showErrors ? result.errors[field] : undefined;
    return code ? t(`recipe.errors.${code}`) : null;
  };
  // Recipes inside recipes are not supported yet, and a recipe can't contain itself.
  const pickable = (candidates.data ?? []).filter((f) => f.source !== 'recipe');

  const submit = () => {
    if (!result.value) {
      setShowErrors(true);
      return;
    }
    save.mutate(
      { id: params.id, recipe: result.value },
      {
        onSuccess: (id) =>
          addingToMeal
            ? router.replace({
                pathname: '/food/add',
                params: { ref: userFoodRef(id), meal: params.meal, date: params.date ?? '' },
              })
            : router.back(),
      },
    );
  };

  // A variant of the dish (another portion of meat, no oil): the form as it is now becomes a
  // new recipe, and the one it came from stays as saved.
  const saveAsNew = () => {
    if (!result.value) {
      setShowErrors(true);
      return;
    }
    if (sameFoodName({ name: draft.name, brand: '' }, { name: initial.name, brand: '' })) {
      setSameName(true);
      return;
    }
    save.mutate({ recipe: result.value }, { onSuccess: () => router.back() });
  };

  const confirmDelete = () =>
    Alert.alert(t('recipe.deleteTitle'), t('recipe.deleteMessage', { name: initial.name }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () => remove.mutate(params.id!, { onSuccess: () => router.dismissTo('/') }),
      },
    ]);

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <Field
        label={t('recipe.name')}
        placeholder={t('recipe.namePlaceholder')}
        value={draft.name}
        onChangeText={(name) => set({ name })}
        error={errorFor('name') ?? (sameName ? t('recipe.saveAsNewSameName') : null)}
        autoCapitalize="sentences"
      />

      <SectionTitle>{t('recipe.ingredients')}</SectionTitle>
      {draft.items.map((item, i) => {
        const g = parseNumber(item.grams);
        const kcal = item.per100 && g ? forGrams(item.per100, g).kcal : null;
        return (
          <Card key={`${item.foodId ?? 'missing'}-${i}`} style={styles.item}>
            <View style={styles.itemName}>
              <AppText numberOfLines={2} style={!item.per100 ? { color: c.danger } : undefined}>
                {item.name}
              </AppText>
              {kcal != null ? (
                <AppText variant="caption">
                  {t('recipe.itemKcal', { kcal: formatNum(kcal) })}
                </AppText>
              ) : null}
            </View>
            <View style={styles.itemGrams}>
              <Field
                label={t('recipe.grams')}
                value={item.grams}
                onChangeText={(grams) =>
                  set({ items: draft.items.map((x, j) => (j === i ? { ...x, grams } : x)) })
                }
                keyboardType="decimal-pad"
                inputMode="decimal"
              />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('recipe.removeIngredient')}
              onPress={() => set({ items: draft.items.filter((_, j) => j !== i) })}
              hitSlop={8}
              style={styles.remove}
            >
              <AppText style={{ color: c.danger, fontSize: 22 }}>×</AppText>
            </Pressable>
          </Card>
        );
      })}
      {errorFor('items') ? (
        <AppText style={{ color: c.danger }}>{errorFor('items')}</AppText>
      ) : null}

      {picking ? (
        <Card>
          <TextInput
            accessibilityLabel={t('recipe.pickerLabel')}
            placeholder={t('recipe.pickerPlaceholder')}
            placeholderTextColor={c.muted}
            value={query}
            onChangeText={setQuery}
            autoCorrect={false}
            style={[
              styles.search,
              { color: c.text, borderColor: c.border, backgroundColor: c.input },
            ]}
          />
          {pickable.map((f, i) => (
            <ListRow
              key={f.id}
              first={i === 0}
              title={f.brand ? `${f.name}, ${f.brand}` : f.name}
              subtitle={t('recipe.pickerItem', { kcal: formatNum(f.kcal100) })}
              onPress={() => {
                set({ items: [...draft.items, ingredientFromFood(f)] });
                setQuery('');
                setPicking(false);
              }}
            />
          ))}
          {candidates.isSuccess && pickable.length === 0 ? (
            <AppText variant="muted">{t('recipe.pickerEmpty')}</AppText>
          ) : null}
        </Card>
      ) : (
        <Button
          variant="ghost"
          title={t('recipe.addIngredient')}
          onPress={() => setPicking(true)}
          style={styles.start}
        />
      )}

      <Field
        label={t('recipe.yield')}
        hint={
          totals && draft.yieldGrams.trim() === ''
            ? t('recipe.yieldHint', { grams: formatNum(totals.totalGrams) })
            : t('recipe.yieldHintEmpty')
        }
        value={draft.yieldGrams}
        onChangeText={(yieldGrams) => set({ yieldGrams })}
        error={errorFor('yieldGrams')}
        keyboardType="decimal-pad"
        inputMode="decimal"
      />
      <Field
        label={t('recipe.servings')}
        hint={t('recipe.servingsHint')}
        value={draft.servings}
        onChangeText={(servings) => set({ servings })}
        error={errorFor('servings')}
        keyboardType="number-pad"
        inputMode="numeric"
      />

      {totals ? (
        <Card>
          <AppText testID="recipe-total">
            {t('recipe.total', {
              grams: formatNum(totals.totalGrams),
              kcal: formatNum(totals.total.kcal),
            })}
          </AppText>
          <AppText variant="muted" testID="recipe-per100">
            {t('recipe.per100', {
              kcal: formatNum(totals.per100.kcal100),
              protein: formatNum(totals.per100.protein100, 1),
              fat: formatNum(totals.per100.fat100, 1),
              carbs: formatNum(totals.per100.carbs100, 1),
            })}
          </AppText>
          <ExtrasLine values={forGrams(totals.per100, 100)} testID="recipe-extras" />
          {totals.servingGrams ? (
            <AppText variant="muted">
              {t('recipe.serving', {
                grams: formatNum(totals.servingGrams),
                kcal: formatNum(forGrams(totals.per100, totals.servingGrams).kcal),
              })}
            </AppText>
          ) : null}
        </Card>
      ) : null}

      {save.isError || remove.isError ? (
        <AppText style={{ color: c.danger }}>{t('common.saveError')}</AppText>
      ) : null}
      <Button
        title={addingToMeal ? t('recipe.saveAndAdd') : t('recipe.save')}
        onPress={submit}
        loading={save.isPending}
      />
      {sameName ? (
        <AppText accessibilityLiveRegion="polite" style={{ color: c.danger }}>
          {t('recipe.saveAsNewSameName')}
        </AppText>
      ) : null}
      {isNew ? null : (
        <Button
          variant="secondary"
          title={t('recipe.saveAsNew')}
          accessibilityLabel={t('recipe.saveAsNewLabel')}
          onPress={saveAsNew}
          disabled={save.isPending}
        />
      )}
      {isNew ? null : (
        <Button
          variant="destructive"
          title={t('common.delete')}
          onPress={confirmDelete}
          loading={remove.isPending}
        />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 40 },
  item: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, padding: 12 },
  itemName: { flex: 2, gap: 2, paddingBottom: 12 },
  itemGrams: { flex: 1 },
  remove: { height: 48, justifyContent: 'center', paddingHorizontal: 4 },
  start: { alignSelf: 'flex-start' },
  search: {
    minHeight: 44,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    fontSize: 16,
  },
});
