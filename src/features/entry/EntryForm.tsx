import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Switch, View } from 'react-native';

import { mealValues } from '@/db/schema';
import { EXTRAS } from '@/domain/nutrition';
import { ExtrasLine } from '@/features/nutrients/ExtrasLine';
import { formatNum } from '@/lib/format';
import { Field, Segmented } from '@/ui/form';
import { AppText, Button, Card } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

import {
  macroMismatch,
  validateEntry,
  type Basis,
  type EntryDraft,
  type EntryField,
  type EntryValues,
} from './model';

interface EntryFormProps {
  initial: EntryDraft;
  submitLabel: string;
  submitting: boolean;
  submitError?: boolean;
  onSubmit: (values: EntryValues) => void;
  /** Extra actions under the main button, e.g. delete on the edit screen. */
  footer?: ReactNode;
  /** Shown above the form, e.g. the day of the entry on the edit screen. */
  header?: ReactNode;
}

export function EntryForm({
  initial,
  submitLabel,
  submitting,
  submitError,
  onSubmit,
  footer,
  header,
}: EntryFormProps) {
  const { t } = useTranslation();
  const c = useColors();
  const [draft, setDraft] = useState(initial);
  const [showErrors, setShowErrors] = useState(false);

  const result = validateEntry(draft, t('entry.quickDefaultName'));
  const errorFor = (field: EntryField) => {
    const code = showErrors ? result.errors[field] : undefined;
    return code ? t(`entry.errors.${code}`) : null;
  };
  const set = (patch: Partial<EntryDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const mismatch = macroMismatch(draft);
  const preview = !draft.quick && draft.basis === 'per100' ? result.values : null;

  const submit = () => {
    if (!result.values) {
      setShowErrors(true);
      return;
    }
    onSubmit(result.values);
  };

  const numeric = { keyboardType: 'decimal-pad', inputMode: 'decimal' } as const;

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      {header}
      <Segmented
        options={mealValues.map((m) => ({ value: m, label: t(`diary.meals.${m}`) }))}
        value={draft.meal}
        onChange={(meal) => set({ meal })}
      />

      <Card style={styles.quickRow}>
        <View style={styles.flex}>
          <AppText variant="heading">{t('entry.quick')}</AppText>
          <AppText variant="caption">{t('entry.quickHint')}</AppText>
        </View>
        <Switch
          accessibilityLabel={t('entry.quick')}
          value={draft.quick}
          onValueChange={(quick) => set({ quick })}
          trackColor={{ true: c.primary }}
        />
      </Card>

      <Field
        label={draft.quick ? t('entry.nameOptional') : t('entry.name')}
        placeholder={draft.quick ? t('entry.quickDefaultName') : t('entry.namePlaceholder')}
        value={draft.name}
        onChangeText={(name) => set({ name })}
        error={errorFor('name')}
        autoCapitalize="sentences"
        returnKeyType="next"
      />

      {draft.quick ? null : (
        <>
          <Segmented<Basis>
            options={[
              { value: 'portion', label: t('entry.basisPortion') },
              { value: 'per100', label: t('entry.basisPer100') },
            ]}
            value={draft.basis}
            onChange={(basis) => set({ basis })}
          />
          <Field
            label={t('entry.grams')}
            hint={draft.basis === 'portion' ? t('entry.gramsOptional') : undefined}
            value={draft.grams}
            onChangeText={(grams) => set({ grams })}
            error={errorFor('grams')}
            {...numeric}
          />
        </>
      )}

      <Field
        label={t('entry.kcal')}
        value={draft.kcal}
        onChangeText={(kcal) => set({ kcal })}
        error={errorFor('kcal')}
        {...numeric}
      />

      {draft.quick ? null : (
        <View style={styles.row}>
          {(['protein', 'fat', 'carbs'] as const).map((key) => (
            <Field
              key={key}
              label={t(`entry.${key}`)}
              value={draft[key]}
              onChangeText={(v) => set({ [key]: v })}
              error={errorFor(key)}
              {...numeric}
            />
          ))}
        </View>
      )}

      {draft.quick ? null : (
        <>
          <AppText variant="caption">{t('entry.extras')}</AppText>
          <View style={styles.row}>
            {EXTRAS.map((key) => (
              <Field
                key={key}
                label={t(`entry.${key}`)}
                value={draft[key]}
                onChangeText={(v) => set({ [key]: v })}
                error={errorFor(key)}
                {...numeric}
              />
            ))}
          </View>
        </>
      )}

      {preview ? (
        <AppText variant="muted">
          {t('entry.portionPreview', {
            kcal: formatNum(preview.kcal),
            protein: formatNum(preview.protein, 1),
            fat: formatNum(preview.fat, 1),
            carbs: formatNum(preview.carbs, 1),
          })}
        </AppText>
      ) : null}
      {preview ? <ExtrasLine values={preview} testID="entry-preview-extras" /> : null}

      {mismatch != null ? (
        <AppText style={{ color: c.warning }}>
          {t('entry.mismatch', { value: formatNum(mismatch) })}
        </AppText>
      ) : null}

      {submitError ? <AppText style={{ color: c.danger }}>{t('common.saveError')}</AppText> : null}

      <Button title={submitLabel} onPress={submit} loading={submitting} />
      {footer}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { padding: 16, gap: 14, paddingBottom: 40 },
  quickRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  row: { flexDirection: 'row', gap: 10 },
});
