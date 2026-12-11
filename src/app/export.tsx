import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet } from 'react-native';

import { useDiaryExport } from '@/data/hooks';
import { mealValues, type Meal } from '@/db/schema';
import {
  daysCsv,
  entriesCsv,
  exportFileName,
  exportPeriods,
  exportRange,
  type ExportKind,
  type ExportLabels,
  type ExportPeriod,
} from '@/features/export/model';
import { useToday } from '@/lib/use-today';
import { shareCsvFile } from '@/services/share-file';
import { Segmented } from '@/ui/form';
import { AppText, Button, Card } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

/** The diary as a CSV table, by day or entry by entry, for a doctor, a dietitian or oneself. */
export default function ExportScreen() {
  const { t } = useTranslation();
  const c = useColors();
  const today = useToday();
  const load = useDiaryExport();
  const [period, setPeriod] = useState<ExportPeriod>('30');
  const [busy, setBusy] = useState<ExportKind | null>(null);
  const [problem, setProblem] = useState<'empty' | 'error' | null>(null);

  const labels = (): ExportLabels => ({
    date: t('export.columns.date'),
    meal: t('export.columns.meal'),
    food: t('export.columns.food'),
    grams: t('export.columns.grams'),
    kcal: t('export.columns.kcal'),
    protein: t('export.columns.protein'),
    fat: t('export.columns.fat'),
    carbs: t('export.columns.carbs'),
    fiber: t('export.columns.fiber'),
    sugar: t('export.columns.sugar'),
    salt: t('export.columns.salt'),
    count: t('export.columns.count'),
    incomplete: t('export.columns.incomplete'),
    yes: t('export.columns.yes'),
    weight: t('export.columns.weight'),
    water: t('export.columns.water'),
    activity: t('export.columns.activity'),
    waist: t('export.columns.waist'),
    hips: t('export.columns.hips'),
    chest: t('export.columns.chest'),
    note: t('export.columns.note'),
    meals: Object.fromEntries(mealValues.map((m) => [m, t(`diary.meals.${m}`)])) as Record<
      Meal,
      string
    >,
  });

  const run = async (kind: ExportKind) => {
    setProblem(null);
    setBusy(kind);
    try {
      const range = exportRange(today, period);
      const data = await load.mutateAsync(range);
      const { entries, weights, water, activity, measurements, notes } = data;
      const otherDays =
        weights.length + water.length + activity.length + measurements.length + notes.length;
      if (entries.length === 0 && (kind === 'entries' || otherDays === 0)) {
        setProblem('empty');
        return;
      }
      const first =
        [...entries, ...weights, ...water, ...activity, ...measurements, ...notes]
          .map((r) => r.localDate)
          .sort()[0] ?? range.to;
      const text = kind === 'days' ? daysCsv(data, labels()) : entriesCsv(entries, labels());
      await shareCsvFile(
        text,
        exportFileName(kind, range.from ?? first, range.to),
        t('export.shareDialog'),
      );
    } catch {
      setProblem('error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <AppText variant="muted">{t('export.intro')}</AppText>
      <Segmented
        options={exportPeriods.map((value) => ({ value, label: t(`export.periods.${value}`) }))}
        value={period}
        onChange={(value) => {
          setPeriod(value);
          setProblem(null);
        }}
      />

      <Card>
        <AppText variant="heading">{t('export.daysTitle')}</AppText>
        <AppText variant="muted">{t('export.daysHint')}</AppText>
        <Button
          title={t('export.days')}
          onPress={() => run('days')}
          loading={busy === 'days'}
          disabled={busy != null}
        />
      </Card>

      <Card>
        <AppText variant="heading">{t('export.entriesTitle')}</AppText>
        <AppText variant="muted">{t('export.entriesHint')}</AppText>
        <Button
          variant="secondary"
          title={t('export.entries')}
          onPress={() => run('entries')}
          loading={busy === 'entries'}
          disabled={busy != null}
        />
      </Card>

      {problem ? (
        <AppText
          style={problem === 'error' ? { color: c.danger } : undefined}
          variant={problem === 'empty' ? 'muted' : 'body'}
          accessibilityLiveRegion="polite"
        >
          {t(`export.${problem}`)}
        </AppText>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 40 },
});
