import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { useDeleteFood, useEditableFood, useEntry, useSaveFood } from '@/data/hooks';
import { usePhotoClient } from '@/data/photo-context';
import { EXTRAS } from '@/domain/nutrition';
import {
  applyLabel,
  draftFromFood,
  emptyFoodDraft,
  foodDraftFromEntry,
  foodMacroMismatch,
  sameFoodName,
  validateFood,
  type FoodDraft,
  type FoodField,
} from '@/features/food/model';
import { LabelPhotoCard } from '@/features/food/LabelPhotoCard';
import { normalizeBarcode } from '@/lib/barcode';
import { formatNum } from '@/lib/format';
import { userFoodRef } from '@/lib/food-ref';
import type { LabelReading } from '@/services/photo/parse';
import { Field } from '@/ui/form';
import { SectionTitle } from '@/ui/list';
import { AppText, Button, Card, CenterMessage } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

type Params = {
  id?: string;
  name?: string;
  meal?: string;
  date?: string;
  /** Set when the food is created for a scanned barcode nobody knew, so the next scan finds it. */
  barcode?: string;
  /** A diary entry to make the new food from; the entry then refers to the food. */
  fromEntry?: string;
};

/** What the numbers of a food made from an entry were counted from, for the note under them. */
type EntryBasis = { grams: number; kcal: number };

export default function FoodEditScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<Params>();
  const existing = useEditableFood(params.id);
  const fromEntry = (!params.id && params.fromEntry) || '';
  const source = useEntry(fromEntry);

  if (existing.isPending || (fromEntry && source.isPending)) return <CenterMessage loading />;
  if (existing.isError || source.isError)
    return <CenterMessage>{t('common.loadError')}</CenterMessage>;
  if (params.id && !existing.data) return <CenterMessage>{t('food.notFound')}</CenterMessage>;
  if (fromEntry && !source.data) return <CenterMessage>{t('entry.notFound')}</CenterMessage>;
  if (source.data) {
    const { grams, kcal } = source.data;
    return (
      <FoodEditor
        initial={foodDraftFromEntry(source.data, t('food.portionFromEntry'))}
        params={params}
        entryBasis={grams ? { grams, kcal } : null}
      />
    );
  }
  const initial = existing.data
    ? draftFromFood(existing.data.food, existing.data.portions)
    : emptyFoodDraft(params.name ?? '');
  return <FoodEditor initial={initial} params={params} />;
}

function FoodEditor({
  initial,
  params,
  entryBasis = null,
}: {
  initial: FoodDraft;
  params: Params;
  entryBasis?: EntryBasis | null;
}) {
  const { t } = useTranslation();
  const c = useColors();
  const save = useSaveFood();
  const remove = useDeleteFood();
  const [draft, setDraft] = useState(initial);
  const [showErrors, setShowErrors] = useState(false);
  // Set when "save as new" was pressed with the name and producer of the food it came from.
  const [sameName, setSameName] = useState(false);
  // How the last label photo was read, for the note under the numbers it filled in.
  const [label, setLabel] = useState<{ reading: LabelReading; demo: boolean } | null>(null);
  const photo = usePhotoClient();
  const result = validateFood(draft);
  const mismatch = foodMacroMismatch(draft);
  const isNew = !params.id;
  const barcode = (isNew && params.barcode && normalizeBarcode(params.barcode)) || null;
  // Opened from search while adding to a meal: continue to the portion screen after saving.
  const addingToMeal = isNew && !!params.meal;

  const set = (patch: Partial<FoodDraft>) => {
    if ('name' in patch || 'brand' in patch) setSameName(false);
    setDraft((d) => ({ ...d, ...patch }));
  };
  const errorFor = (field: FoodField) => {
    const code = showErrors ? result.errors[field] : undefined;
    return code ? t(`food.errors.${code}`) : null;
  };
  const setPortion = (index: number, patch: Partial<FoodDraft['portions'][number]>) =>
    set({ portions: draft.portions.map((p, i) => (i === index ? { ...p, ...patch } : p)) });

  const submit = () => {
    if (!result.value) {
      setShowErrors(true);
      return;
    }
    const food = isNew && barcode ? { ...result.value.food, barcode } : result.value.food;
    save.mutate(
      {
        id: params.id,
        food,
        portions: result.value.portions,
        fromEntryId: (isNew && params.fromEntry) || undefined,
      },
      {
        onSuccess: (id) => {
          if (addingToMeal) {
            router.replace({
              pathname: '/food/add',
              params: {
                ref: userFoodRef(id),
                meal: params.meal,
                date: params.date ?? '',
                ...(barcode ? { method: 'barcode' } : {}),
              },
            });
          } else {
            router.back();
          }
        },
      },
    );
  };

  // A variant of an existing food (another fat content, another producer): the form as it is
  // now becomes a new food, and the one it came from stays as saved.
  const saveAsNew = () => {
    if (!result.value) {
      setShowErrors(true);
      return;
    }
    if (sameFoodName(draft, initial)) {
      setSameName(true);
      return;
    }
    save.mutate(
      { food: result.value.food, portions: result.value.portions },
      { onSuccess: () => router.back() },
    );
  };

  const confirmDelete = () =>
    Alert.alert(t('food.deleteTitle'), t('food.deleteMessage', { name: initial.name }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () => remove.mutate(params.id!, { onSuccess: () => router.dismissTo('/') }),
      },
    ]);

  const numeric = { keyboardType: 'decimal-pad', inputMode: 'decimal' } as const;

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <Field
        label={t('food.name')}
        placeholder={t('food.namePlaceholder')}
        value={draft.name}
        onChangeText={(name) => set({ name })}
        error={errorFor('name') ?? (sameName ? t('food.saveAsNewSameName') : null)}
        autoCapitalize="sentences"
      />
      <Field label={t('food.brand')} value={draft.brand} onChangeText={(brand) => set({ brand })} />
      {barcode ? <AppText variant="caption">{t('food.barcode', { barcode })}</AppText> : null}

      <LabelPhotoCard
        onRead={(reading) => {
          setDraft((d) => applyLabel(d, reading));
          setLabel({ reading, demo: photo.demo });
        }}
      />

      <SectionTitle>{t('food.nutritionPer100')}</SectionTitle>
      {entryBasis && !label ? (
        <AppText testID="entry-basis-note">
          {t('food.fromEntry', {
            grams: formatNum(entryBasis.grams, 1),
            kcal: formatNum(entryBasis.kcal),
          })}
        </AppText>
      ) : null}
      {label ? (
        <AppText
          accessibilityLiveRegion="polite"
          style={label.demo ? { color: c.warning } : undefined}
          testID="label-note"
        >
          {[
            label.demo ? t('food.label.demo') : null,
            t('food.label.filled'),
            label.reading.per === '100ml' ? t('food.label.perMl') : null,
            label.reading.servingGrams
              ? t('food.label.perServing', { grams: formatNum(label.reading.servingGrams) })
              : null,
          ]
            .filter(Boolean)
            .join(' ')}
        </AppText>
      ) : null}
      <Field
        label={t('food.kcal')}
        value={draft.kcal}
        onChangeText={(kcal) => set({ kcal })}
        error={errorFor('kcal')}
        {...numeric}
      />
      <View style={styles.row}>
        {(['protein', 'fat', 'carbs'] as const).map((key) => (
          <Field
            key={key}
            label={t(`food.${key}`)}
            value={draft[key]}
            onChangeText={(v) => set({ [key]: v })}
            error={errorFor(key)}
            {...numeric}
          />
        ))}
      </View>
      {errorFor('macros') ? (
        <AppText style={{ color: c.danger }}>{errorFor('macros')}</AppText>
      ) : null}
      {mismatch != null ? (
        <AppText style={{ color: c.warning }}>
          {t('entry.mismatch', { value: formatNum(mismatch) })}
        </AppText>
      ) : null}
      <AppText variant="caption">{t('food.extrasHint')}</AppText>
      <View style={styles.row}>
        {EXTRAS.map((key) => (
          <Field
            key={key}
            label={t(`food.${key}`)}
            value={draft[key]}
            onChangeText={(v) => set({ [key]: v })}
            error={errorFor(key)}
            {...numeric}
          />
        ))}
      </View>

      <SectionTitle>{t('food.portions')}</SectionTitle>
      <AppText variant="caption">{t('food.portionsHint')}</AppText>
      {draft.portions.map((p, i) => (
        <Card key={i} style={styles.portion}>
          <View style={styles.flex2}>
            <Field
              label={t('food.portionLabel')}
              placeholder={t('food.portionLabelPlaceholder')}
              value={p.label}
              onChangeText={(label) => setPortion(i, { label })}
            />
          </View>
          <View style={styles.flex1}>
            <Field
              label={t('food.portionGrams')}
              value={p.grams}
              onChangeText={(grams) => setPortion(i, { grams })}
              {...numeric}
            />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('food.removePortion')}
            onPress={() => set({ portions: draft.portions.filter((_, j) => j !== i) })}
            hitSlop={8}
            style={styles.remove}
          >
            <AppText style={{ color: c.danger, fontSize: 22 }}>×</AppText>
          </Pressable>
        </Card>
      ))}
      {errorFor('portions') ? (
        <AppText style={{ color: c.danger }}>{errorFor('portions')}</AppText>
      ) : null}
      <Button
        variant="ghost"
        title={t('food.addPortion')}
        onPress={() => set({ portions: [...draft.portions, { label: '', grams: '' }] })}
        style={styles.start}
      />

      {save.isError || remove.isError ? (
        <AppText style={{ color: c.danger }}>{t('common.saveError')}</AppText>
      ) : null}
      <Button
        title={addingToMeal ? t('food.saveAndAdd') : t('food.save')}
        onPress={submit}
        loading={save.isPending}
      />
      {sameName ? (
        <AppText accessibilityLiveRegion="polite" style={{ color: c.danger }}>
          {t('food.saveAsNewSameName')}
        </AppText>
      ) : null}
      {isNew ? null : (
        <Button
          variant="secondary"
          title={t('food.saveAsNew')}
          accessibilityLabel={t('food.saveAsNewLabel')}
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
  row: { flexDirection: 'row', gap: 10 },
  portion: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, padding: 12 },
  flex2: { flex: 2 },
  flex1: { flex: 1 },
  remove: { height: 48, justifyContent: 'center', paddingHorizontal: 4 },
  start: { alignSelf: 'flex-start' },
});
