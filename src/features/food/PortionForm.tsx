import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { mealValues, type Meal } from '@/db/schema';
import { allExtras, type Extra, type Nutrients } from '@/domain/nutrition';
import { formatNum, numToInput, parseNumber } from '@/lib/format';
import { ArrowButton } from '@/ui/arrow-button';
import { Field, Segmented } from '@/ui/form';
import { AppText, Button, Card } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

import { ExtrasLine } from '@/features/nutrients/ExtrasLine';
import {
  entryName,
  gramsForCount,
  nutritionFor,
  PORTION_COUNT_MAX,
  portionCountFor,
  stepPortionCount,
  type FoodDetails,
} from './model';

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
  // The chosen portion and how many of it; the weight field stays the source of truth.
  const [start] = useState(() => portionCountFor(initialGrams, details.portions));
  const [unit, setUnit] = useState<number | null>(start?.index ?? null);
  const [countText, setCountText] = useState(() => countToInput(start?.count ?? 1));

  const g = parseNumber(grams);
  const count = parseNumber(countText);
  const portion = unit != null ? details.portions[unit] : undefined;
  const countValid = !portion || (count != null && count > 0 && count <= PORTION_COUNT_MAX);
  const valid = g != null && g > 0 && g <= 5000 && countValid;
  const n = nutritionFor(details, valid ? g : 0);

  const pickHundred = () => {
    setUnit(null);
    setGrams(numToInput(100));
  };
  const pickPortion = (index: number) => {
    setUnit(index);
    setCountText(countToInput(1));
    setGrams(numToInput(details.portions[index].grams));
  };
  const changeGrams = (text: string) => {
    setGrams(text);
    if (!portion) return;
    const value = parseNumber(text);
    setCountText(value != null && value > 0 ? countToInput(value / portion.grams) : '');
  };
  const changeCount = (text: string) => {
    setCountText(text);
    const value = parseNumber(text);
    if (portion && value != null && value > 0 && value <= PORTION_COUNT_MAX) {
      setGrams(numToInput(gramsForCount(value, portion.grams)));
    }
  };
  const step = (direction: 1 | -1) => {
    if (!portion) return;
    const next = stepPortionCount(count, direction);
    setCountText(countToInput(next));
    setGrams(numToInput(gramsForCount(next, portion.grams)));
  };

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
        <Chip
          text={t('food.portion100')}
          selected={unit == null && g === 100}
          onPress={pickHundred}
        />
        {details.portions.map((p, i) => (
          <Chip
            key={`${i}-${p.label}`}
            text={t('food.portionChip', { label: p.label, grams: formatNum(p.grams) })}
            selected={unit === i}
            onPress={() => pickPortion(i)}
          />
        ))}
      </View>

      {portion ? (
        <View style={styles.countBlock}>
          <View style={styles.countRow}>
            <View style={styles.countButton}>
              <ArrowButton label={t('food.countLess')} glyph="−" onPress={() => step(-1)} />
            </View>
            <Field
              label={t('food.count', { label: portion.label })}
              value={countText}
              onChangeText={changeCount}
              keyboardType="decimal-pad"
              inputMode="decimal"
              maxLength={5}
              testID="portion-count"
            />
            <View style={styles.countButton}>
              <ArrowButton label={t('food.countMore')} glyph="+" onPress={() => step(1)} />
            </View>
          </View>
          {countText.trim() !== '' && !countValid ? (
            <Text accessibilityLiveRegion="polite" style={[styles.error, { color: c.danger }]}>
              {t('food.countInvalid', { max: PORTION_COUNT_MAX })}
            </Text>
          ) : null}
        </View>
      ) : null}

      <Field
        label={t('food.grams')}
        value={grams}
        onChangeText={changeGrams}
        keyboardType="decimal-pad"
        inputMode="decimal"
        error={
          grams.trim() !== '' && !(g != null && g > 0 && g <= 5000)
            ? t('entry.errors.grams_out_of_range')
            : null
        }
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

/** Count of a portion as typed in the field: "2", "0,5", "1,25". */
function countToInput(count: number): string {
  return numToInput(count, false, 2);
}

function Chip({
  text,
  selected,
  onPress,
}: {
  text: string;
  selected: boolean;
  onPress: () => void;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.chip,
        { borderColor: selected ? c.primary : c.border, backgroundColor: c.card },
      ]}
    >
      <Text style={{ color: selected ? c.primary : c.text }}>{text}</Text>
    </Pressable>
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
  countBlock: { gap: 6 },
  countRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  // Centres the 44 pt button on the 48 pt input beside it.
  countButton: { paddingBottom: 2 },
  error: { fontSize: 13 },
});
