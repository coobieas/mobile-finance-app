import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { useDeleteMeasurement, useMeasurements, useSaveMeasurements } from '@/data/hooks';
import type { Measurement } from '@/db/schema';
import {
  changesSinceFirst,
  draftFromMeasurement,
  measureKeys,
  validateMeasurements,
  type MeasureDraft,
} from '@/features/measurements/model';
import { formatChange } from '@/features/profile/model';
import { formatDay, formatNum } from '@/lib/format';
import { toLocalDate } from '@/lib/local-date';
import { Field } from '@/ui/form';
import { SectionTitle } from '@/ui/list';
import { AppText, Button, Card, CenterMessage } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

/** Waist, hips and chest: today's measurements, the change since the first ones and the log. */
export default function MeasurementsScreen() {
  const { t } = useTranslation();
  const rows = useMeasurements();
  if (rows.isPending) return <CenterMessage loading />;
  if (rows.isError) return <CenterMessage>{t('common.loadError')}</CenterMessage>;
  return <Measurements rows={rows.data} />;
}

function Measurements({ rows }: { rows: Measurement[] }) {
  const { t, i18n } = useTranslation();
  const c = useColors();
  const save = useSaveMeasurements();
  const remove = useDeleteMeasurement();
  const today = toLocalDate();
  const todayRow = rows.find((r) => r.localDate === today) ?? null;
  const [draft, setDraft] = useState(() => draftFromMeasurement(todayRow));
  const [showErrors, setShowErrors] = useState(false);
  const [saved, setSaved] = useState(false);

  const result = validateMeasurements(draft);
  const changes = changesSinceFirst(rows);
  const changeKeys = measureKeys.filter((key) => changes[key] != null);
  const day = (r: Measurement) => formatDay(r.localDate, today, i18n.language);
  const values = (r: Measurement) =>
    measureKeys
      .flatMap((key) => {
        const v = r[key];
        return v == null ? [] : [t(`measurements.value.${key}`, { value: formatNum(v, 1) })];
      })
      .join(', ');

  const set = (patch: Partial<MeasureDraft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setSaved(false);
  };
  const submit = () => {
    if (!result.value) {
      setShowErrors(true);
      return;
    }
    setShowErrors(false);
    save.mutate(result.value, { onSuccess: () => setSaved(true) });
  };
  const confirmDelete = (r: Measurement) =>
    Alert.alert(
      t('measurements.deleteTitle'),
      t('measurements.deleteMessage', { date: day(r), values: values(r) }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('common.delete'), style: 'destructive', onPress: () => remove.mutate(r.id) },
      ],
    );

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <AppText variant="muted">{t('measurements.intro')}</AppText>

      <Card style={styles.form}>
        <AppText variant="heading">{t('measurements.today')}</AppText>
        {measureKeys.map((key) => (
          <Field
            key={key}
            label={t(`measurements.fields.${key}`)}
            value={draft[key]}
            onChangeText={(text) => set({ [key]: text })}
            error={showErrors && result.errors[key] ? t('measurements.outOfRange') : null}
            keyboardType="decimal-pad"
            inputMode="decimal"
          />
        ))}
        <AppText variant="caption">{t('measurements.hint')}</AppText>
        {showErrors && result.empty ? (
          <AppText style={{ color: c.danger }}>{t('measurements.empty')}</AppText>
        ) : null}
        {save.isError || remove.isError ? (
          <AppText style={{ color: c.danger }}>{t('common.saveError')}</AppText>
        ) : null}
        {saved ? (
          <AppText style={{ color: c.primary }} accessibilityLiveRegion="polite">
            {t('measurements.saved')}
          </AppText>
        ) : null}
        <Button title={t('measurements.save')} onPress={submit} loading={save.isPending} />
      </Card>

      {changeKeys.length > 0 ? (
        <Card>
          <AppText variant="caption">{t('measurements.changesTitle')}</AppText>
          {changeKeys.map((key) => (
            <AppText key={key} testID={`change-${key}`}>
              {t(`measurements.change.${key}`, { change: formatChange(changes[key]!) })}
            </AppText>
          ))}
        </Card>
      ) : null}

      <SectionTitle>{t('measurements.history')}</SectionTitle>
      {rows.length === 0 ? (
        <AppText variant="muted">{t('measurements.none')}</AppText>
      ) : (
        <Card style={styles.list}>
          {rows.map((r, i) => (
            <View
              key={r.id}
              style={[
                styles.row,
                i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
              ]}
            >
              <View
                accessible
                accessibilityLabel={t('measurements.rowLabel', { date: day(r), values: values(r) })}
                style={styles.flex}
              >
                <AppText>{day(r)}</AppText>
                <AppText variant="caption">{values(r)}</AppText>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('measurements.delete', { date: day(r) })}
                onPress={() => confirmDelete(r)}
                hitSlop={8}
              >
                <AppText style={{ color: c.muted, fontSize: 20 }}>×</AppText>
              </Pressable>
            </View>
          ))}
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 40 },
  form: { gap: 12 },
  list: { paddingVertical: 4, gap: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  flex: { flex: 1, gap: 2 },
});
