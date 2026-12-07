import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet } from 'react-native';

import { useProfile, useSetWaterGoal } from '@/data/hooks';
import type { Profile } from '@/db/schema';
import {
  EFSA_DRINKS_ML,
  parseWaterGoal,
  waterAmount,
  waterGoalToInput,
} from '@/features/water/model';
import { Field } from '@/ui/form';
import { AppText, Button, CenterMessage } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

/** Sets, changes or removes the daily water goal shown on the diary's water card. */
export default function WaterGoalScreen() {
  const { t } = useTranslation();
  const profile = useProfile();
  if (profile.isPending) return <CenterMessage loading />;
  if (profile.isError || !profile.data)
    return <CenterMessage>{t('common.loadError')}</CenterMessage>;
  return <WaterGoalForm profile={profile.data} />;
}

function WaterGoalForm({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const c = useColors();
  const save = useSetWaterGoal();
  const current = profile.waterGoalMl;
  const [text, setText] = useState(current != null ? waterGoalToInput(current) : '');
  const [showError, setShowError] = useState(false);
  const ml = parseWaterGoal(text);
  const efsa = EFSA_DRINKS_ML[profile.sex];
  const efsaAmount = waterAmount(efsa);

  const write = (value: number | null) => save.mutate(value, { onSuccess: () => router.back() });
  const submit = () => {
    if (ml == null) setShowError(true);
    else write(ml);
  };

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <AppText variant="muted">{t('water.goalIntro')}</AppText>
      <Field
        label={t('water.goalField')}
        value={text}
        onChangeText={(value) => {
          setText(value);
          setShowError(false);
        }}
        keyboardType="decimal-pad"
        inputMode="decimal"
        placeholder={waterGoalToInput(efsa)}
        error={showError ? t('water.goalInvalid') : null}
      />
      <Button
        variant="secondary"
        title={t('water.goalEfsa', {
          goal: t(`water.${efsaAmount.unit}`, { value: efsaAmount.value }),
        })}
        onPress={() => {
          setText(waterGoalToInput(efsa));
          setShowError(false);
        }}
      />
      <AppText variant="caption">{t('water.goalHint')}</AppText>
      {save.isError ? <AppText style={{ color: c.danger }}>{t('common.saveError')}</AppText> : null}
      <Button title={t('water.goalSave')} onPress={submit} loading={save.isPending} />
      {current != null ? (
        <Button variant="ghost" title={t('water.goalRemove')} onPress={() => write(null)} />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 40 },
});
