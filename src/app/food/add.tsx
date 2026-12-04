import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAddEntry, useFoodDetails } from '@/data/hooks';
import { mealValues, type Meal } from '@/db/schema';
import { eatenAtFor } from '@/features/entry/model';
import { defaultGrams, entryName, nutritionFor, type FoodDetails } from '@/features/food/model';
import { defaultMealFor, formatNum, numToInput, parseNumber } from '@/lib/format';
import { isLocalDate, toLocalDate } from '@/lib/local-date';
import { Field, Segmented } from '@/ui/form';
import { AppText, Button, Card, CenterMessage } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

type Params = { ref?: string; meal?: string; date?: string; grams?: string };

const isMeal = (value: unknown): value is Meal =>
  typeof value === 'string' && (mealValues as readonly string[]).includes(value);

export default function AddFoodScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<Params>();
  const details = useFoodDetails(params.ref ?? '');

  if (details.isPending) return <CenterMessage loading />;
  if (details.isError) return <CenterMessage>{t('common.loadError')}</CenterMessage>;
  if (!details.data) return <CenterMessage>{t('food.notFound')}</CenterMessage>;
  return <AddFood details={details.data} params={params} />;
}

function AddFood({ details, params }: { details: FoodDetails; params: Params }) {
  const { t } = useTranslation();
  const c = useColors();
  const add = useAddEntry();
  const today = toLocalDate();
  const date = params.date && isLocalDate(params.date) ? params.date : today;
  const [meal, setMeal] = useState<Meal>(() =>
    isMeal(params.meal) ? params.meal : defaultMealFor(new Date()),
  );
  const [grams, setGrams] = useState(() =>
    numToInput(defaultGrams(details, parseNumber(params.grams ?? ''))),
  );

  const g = parseNumber(grams);
  const valid = g != null && g > 0 && g <= 5000;
  const n = nutritionFor(details, valid ? g : 0);
  const options = [
    { text: t('food.portion100'), grams: 100 },
    ...details.portions.map((p) => ({
      text: t('food.portionChip', { label: p.label, grams: formatNum(p.grams) }),
      grams: p.grams,
    })),
  ];

  const submit = () => {
    if (!valid) return;
    add.mutate(
      {
        localDate: date,
        eatenAt: eatenAtFor(date, today),
        meal,
        foodRef: details.ref,
        name: entryName(details),
        grams: g,
        ...n,
        method: 'search',
      },
      { onSuccess: () => router.dismissTo('/') },
    );
  };

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <View style={styles.header}>
        <AppText variant="title">{entryName(details)}</AppText>
        <AppText variant="muted">
          {t('food.per100', {
            kcal: formatNum(details.per100.kcal100),
            protein: formatNum(details.per100.protein100, 1),
            fat: formatNum(details.per100.fat100, 1),
            carbs: formatNum(details.per100.carbs100, 1),
          })}
        </AppText>
      </View>

      <Segmented
        options={mealValues.map((m) => ({ value: m, label: t(`diary.meals.${m}`) }))}
        value={meal}
        onChange={setMeal}
      />

      <View style={styles.chips}>
        {options.map((o) => {
          const selected = g === o.grams;
          return (
            <Pressable
              key={o.text}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => setGrams(numToInput(o.grams))}
              style={[
                styles.chip,
                { borderColor: selected ? c.primary : c.border, backgroundColor: c.card },
              ]}
            >
              <Text style={{ color: selected ? c.primary : c.text }}>{o.text}</Text>
            </Pressable>
          );
        })}
      </View>

      <Field
        label={t('food.grams')}
        value={grams}
        onChangeText={setGrams}
        keyboardType="decimal-pad"
        inputMode="decimal"
        error={grams.trim() !== '' && !valid ? t('entry.errors.grams_out_of_range') : null}
      />

      <Card>
        <AppText variant="caption">{t('food.inPortion')}</AppText>
        <AppText variant="big" testID="portion-kcal">
          {t('common.kcal', { value: formatNum(n.kcal) })}
        </AppText>
        <AppText variant="muted">
          {t('diary.macros.protein')} {formatNum(n.protein, 1)} · {t('diary.macros.fat')}{' '}
          {formatNum(n.fat, 1)} · {t('diary.macros.carbs')} {formatNum(n.carbs, 1)}
        </AppText>
      </Card>

      {add.isError ? <AppText style={{ color: c.danger }}>{t('common.saveError')}</AppText> : null}

      <Button title={t('entry.add')} onPress={submit} disabled={!valid} loading={add.isPending} />
      {details.foodId ? (
        <Button
          variant="ghost"
          title={t('food.edit')}
          onPress={() =>
            router.push({
              pathname: details.isRecipe ? '/recipe/edit' : '/food/edit',
              params: { id: details.foodId! },
            })
          }
        />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14, paddingBottom: 40 },
  header: { gap: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 12,
    minHeight: 36,
    justifyContent: 'center',
  },
});
