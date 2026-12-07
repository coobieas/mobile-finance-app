import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { mealValues, type Meal } from '@/db/schema';
import { allExtras, type Extra, type Nutrients } from '@/domain/nutrition';
import { formatNum, numToInput, parseNumber } from '@/lib/format';
import { Field, Segmented } from '@/ui/form';
import { AppText, Button, Card } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

import { ExtrasLine } from '@/features/nutrients/ExtrasLine';
import { entryName, nutritionFor, type FoodDetails } from './model';

export interface PortionValues extends Omit<Nutrients, Extra>, Record<Extra, number | null> {
  meal: Meal;
  grams: number;
}

interface PortionFormProps {
  details: FoodDetails;
  initialMeal: Meal;
  initialGrams: number;
  submitLabel: string;
  submitting: boolean;
  submitError: boolean;
  onSubmit: (values: PortionValues) => void;
  footer?: ReactNode;
  /** Shown above the form, e.g. the day of the entry on the edit screen. */
  header?: ReactNode;
}

/** Meal, portion and weight for a food; nutrition is scaled from its per-100 g values. */
export function PortionForm({
  details,
  initialMeal,
  initialGrams,
  submitLabel,
  submitting,
  submitError,
  onSubmit,
  footer,
  header,
}: PortionFormProps) {
  const { t } = useTranslation();
  const c = useColors();
  const [meal, setMeal] = useState(initialMeal);
  const [grams, setGrams] = useState(() => numToInput(initialGrams));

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

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      {header}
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
        <ExtrasLine values={n} testID="portion-extras" />
      </Card>

      {submitError ? <AppText style={{ color: c.danger }}>{t('common.saveError')}</AppText> : null}

      <Button
        title={submitLabel}
        onPress={() => valid && onSubmit({ meal, grams: g, ...n, ...allExtras(n) })}
        disabled={!valid}
        loading={submitting}
      />
      {footer}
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
