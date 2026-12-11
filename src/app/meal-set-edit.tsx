import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { useDeleteMealSet, useMealSets, useUpdateMealSet } from '@/data/hooks';
import type { MealSetItem } from '@/db/schema';
import {
  scaleSetItem,
  setSummary,
  validateSetEdit,
  type SetEditErrors,
} from '@/features/meal-sets/model';
import { formatNum, parseNumber } from '@/lib/format';
import type { MealSetWithItems } from '@/repositories/meal-sets';
import { Field } from '@/ui/form';
import { SectionTitle } from '@/ui/list';
import { AppText, Button, Card, CenterMessage } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

/** Changes a saved set: its name, which foods stay in it and how much of each. */
export default function EditMealSetScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const sets = useMealSets();

  if (sets.isPending) return <CenterMessage loading />;
  if (sets.isError) return <CenterMessage>{t('common.loadError')}</CenterMessage>;
  const found = sets.data.find((s) => s.set.id === id);
  if (!found) return <CenterMessage>{t('sets.notFound')}</CenterMessage>;
  return <EditSet value={found} />;
}

const gramsText = (item: MealSetItem) => (item.grams == null ? '' : formatNum(item.grams, 1));

function EditSet({ value: { set, items: saved } }: { value: MealSetWithItems }) {
  const { t } = useTranslation();
  const c = useColors();
  const update = useUpdateMealSet();
  const remove = useDeleteMealSet();
  const [name, setName] = useState(set.name);
  const [items, setItems] = useState(saved);
  const [grams, setGrams] = useState<Record<string, string>>(() =>
    Object.fromEntries(saved.map((i) => [i.id, gramsText(i)])),
  );
  const [errors, setErrors] = useState<SetEditErrors | null>(null);

  // What each food comes to at the weight typed so far, for the row and the total.
  const current = items.map((item) => {
    const typed = parseNumber(grams[item.id] ?? '');
    return typed != null && typed > 0 ? scaleSetItem(item, typed) : item;
  });
  const total = setSummary(current).kcal;

  const submit = () => {
    const checked = validateSetEdit(name, items, grams);
    if ('errors' in checked) {
      setErrors(checked.errors);
      return;
    }
    update.mutate(
      { id: set.id, name: checked.value.name, items: checked.value.items },
      { onSuccess: () => router.back() },
    );
  };

  const confirmDelete = () =>
    Alert.alert(t('sets.deleteTitle'), t('sets.deleteMessage', { name: set.name }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () => remove.mutate(set.id, { onSuccess: () => router.back() }),
      },
    ]);

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <AppText variant="muted">{t('sets.editIntro')}</AppText>
      <Field
        label={t('sets.name')}
        placeholder={t('sets.namePlaceholder')}
        value={name}
        onChangeText={setName}
        error={errors?.name ? t(`sets.errors.${errors.name}`) : null}
        autoCapitalize="sentences"
      />
      <SectionTitle>{t('sets.contents')}</SectionTitle>
      {current.map((item) => (
        <Card key={item.id} style={styles.item} testID="set-item">
          <View style={styles.itemName}>
            <AppText numberOfLines={2}>{item.name}</AppText>
            <AppText variant="caption">{t('common.kcal', { value: formatNum(item.kcal) })}</AppText>
          </View>
          {item.grams != null ? (
            <View style={styles.itemGrams}>
              <Field
                label={t('sets.grams')}
                accessibilityLabel={t('sets.gramsLabel', { name: item.name })}
                value={grams[item.id] ?? ''}
                onChangeText={(text) => setGrams((g) => ({ ...g, [item.id]: text }))}
                error={errors?.grams.includes(item.id) ? t('sets.errors.grams') : null}
                keyboardType="decimal-pad"
                inputMode="decimal"
              />
            </View>
          ) : (
            <AppText variant="caption" style={styles.noGrams}>
              {t('sets.noGrams')}
            </AppText>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('sets.removeItem', { name: item.name })}
            onPress={() => setItems((list) => list.filter((i) => i.id !== item.id))}
            hitSlop={8}
            style={styles.remove}
          >
            <AppText style={{ color: c.danger, fontSize: 22 }}>×</AppText>
          </Pressable>
        </Card>
      ))}
      {errors?.items ? (
        <AppText style={{ color: c.danger }}>{t('sets.errors.items_required')}</AppText>
      ) : null}
      <AppText variant="muted" testID="set-total">
        {t('sets.total', { kcal: formatNum(total) })}
      </AppText>
      {update.isError || remove.isError ? (
        <AppText style={{ color: c.danger }}>{t('common.saveError')}</AppText>
      ) : null}
      <Button title={t('sets.saveChanges')} onPress={submit} loading={update.isPending} />
      <Button
        title={t('sets.deleteSet')}
        variant="destructive"
        onPress={confirmDelete}
        loading={remove.isPending}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 32 },
  item: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, padding: 12 },
  itemName: { flex: 2, gap: 2, paddingBottom: 12 },
  itemGrams: { flex: 1 },
  noGrams: { flex: 1, paddingBottom: 12 },
  remove: { height: 48, justifyContent: 'center', paddingHorizontal: 4 },
});
