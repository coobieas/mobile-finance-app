import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';

import { useProfile, useSetWaterGlass, useSetWaterGoal } from '@/data/hooks';
import type { Profile } from '@/db/schema';
import {
  EFSA_DRINKS_ML,
  GLASS_SIZES_ML,
  parseWaterGoal,
  waterAmount,
  waterGoalToInput,
} from '@/features/water/model';
import { Field, Segmented } from '@/ui/form';
import { AppText, Button, CenterMessage } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

/**
 * Water settings: the size of the glass that the diary's water card adds, and the daily goal it
 * shows.
 */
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
      <GlassSize current={profile.waterGlassMl} />
      <AppText variant="heading" accessibilityRole="header" style={styles.section}>
        {t('water.goalSection')}
      </AppText>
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

/** The glass size, saved as soon as it is picked: the goal below has its own save button. */
function GlassSize({ current }: { current: number }) {
  const { t } = useTranslation();
  const c = useColors();
  const save = useSetWaterGlass();
  // Shown at once, before the saved profile comes back.
  const [picked, setPicked] = useState(current);

  return (
    <View style={styles.glass}>
      <AppText variant="heading" accessibilityRole="header">
        {t('water.glassTitle')}
      </AppText>
      <Segmented
        options={GLASS_SIZES_ML.map((ml) => ({
          value: String(ml),
          label: t('water.glassOption', { ml }),
        }))}
        value={String(picked)}
        onChange={(value) => {
          const ml = Number(value);
          setPicked(ml);
          save.mutate(ml);
        }}
      />
      <AppText variant="caption">{t('water.glassHint')}</AppText>
      {save.isError ? <AppText style={{ color: c.danger }}>{t('common.saveError')}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 40 },
  glass: { gap: 8 },
  section: { marginTop: 12 },
});
