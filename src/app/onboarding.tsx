import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';

import { useLatestWeight, useProfile, useSaveProfile } from '@/data/hooks';
import { activityValues, goalValues, type Profile } from '@/db/schema';
import { calculateTargets, MIN_KCAL, type Targets } from '@/domain/nutrition';
import {
  draftFromProfile,
  emptyDraft,
  ONBOARDING_STEPS,
  parseTargets,
  stepErrors,
  targetsDraftFrom,
  targetsDraftFromProfile,
  toBodyParams,
  type OnboardingDraft,
  type TargetField,
  type TargetsDraft,
  parseTargetWeight,
} from '@/features/onboarding/model';
import { formatNum, maskDateInput, parseRuDate } from '@/lib/format';
import { toLocalDate } from '@/lib/local-date';
import { Choice, Field } from '@/ui/form';
import { AppText, Button, Card, CenterMessage } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

export default function OnboardingScreen() {
  const profile = useProfile();
  const weight = useLatestWeight();
  if (profile.isPending || weight.isPending) return <CenterMessage loading />;
  return <OnboardingFlow profile={profile.data ?? null} weightKg={weight.data?.weightKg ?? null} />;
}

/** Number of question steps, shown as "Шаг N из 4"; the result step is not counted. */
const QUESTION_STEPS = ONBOARDING_STEPS.length - 1;

function OnboardingFlow({
  profile,
  weightKg,
}: {
  profile: Profile | null;
  weightKg: number | null;
}) {
  const { t } = useTranslation();
  const c = useColors();
  const today = toLocalDate();
  const save = useSaveProfile();
  const [draft, setDraft] = useState<OnboardingDraft>(() =>
    profile ? draftFromProfile(profile, weightKg) : emptyDraft,
  );
  const [stepIndex, setStepIndex] = useState(0);
  const [showErrors, setShowErrors] = useState(false);
  const [calc, setCalc] = useState<Targets | null>(null);
  const [targets, setTargets] = useState<TargetsDraft | null>(null);
  const [custom, setCustom] = useState(false);

  const step = ONBOARDING_STEPS[stepIndex];
  const errors = stepErrors(step, draft, today);
  const visibleErrors = showErrors ? errors : [];
  const set = (patch: Partial<OnboardingDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const errorText = (codes: readonly string[]) => {
    const code = visibleErrors.find((e) => codes.includes(e));
    return code ? t(`onboarding.errors.${code}`) : null;
  };

  const enterResult = () => {
    const params = toBodyParams(draft, today);
    if (!params) return;
    const next = calculateTargets(params);
    setCalc(next);
    if (custom && targets) return; // keep numbers the person typed in this session
    if (!targets && profile?.macrosCustom) {
      setTargets(targetsDraftFromProfile(profile));
      setCustom(true);
      return;
    }
    setTargets(targetsDraftFrom(next));
    setCustom(false);
  };

  const goNext = () => {
    if (errors.length > 0) {
      setShowErrors(true);
      return;
    }
    setShowErrors(false);
    if (ONBOARDING_STEPS[stepIndex + 1] === 'result') enterResult();
    setStepIndex((i) => i + 1);
  };

  const goBack = () => {
    setShowErrors(false);
    setStepIndex((i) => Math.max(0, i - 1));
  };

  const parsedTargets = targets ? parseTargets(targets) : null;

  const finish = () => {
    const params = toBodyParams(draft, today);
    if (!params || !parsedTargets?.value) {
      setShowErrors(true);
      return;
    }
    save.mutate(
      {
        profile: {
          sex: params.sex,
          birthDate: parseRuDate(draft.birthDate)!,
          heightCm: params.heightCm,
          activityLevel: params.activity,
          goal: params.goal,
          ...parsedTargets.value,
          macrosCustom: custom,
          targetWeightKg: parseTargetWeight(draft),
        },
        weightKg: params.weightKg,
        today,
      },
      {
        onSuccess: () => (router.canGoBack() ? router.back() : router.replace('/')),
      },
    );
  };

  const editTarget = (field: TargetField, value: string) => {
    setTargets((prev) => (prev ? { ...prev, [field]: value } : prev));
    setCustom(true);
  };

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      {step !== 'result' ? (
        <AppText variant="caption">
          {t('onboarding.stepOf', { step: stepIndex + 1, total: QUESTION_STEPS })}
        </AppText>
      ) : null}

      {step === 'about' ? (
        <>
          <Header title={t('onboarding.about.title')} subtitle={t('onboarding.about.subtitle')} />
          <View style={styles.row}>
            {(['male', 'female'] as const).map((sex) => (
              <View key={sex} style={styles.flex}>
                <Choice
                  title={t(`onboarding.about.${sex}`)}
                  selected={draft.sex === sex}
                  onPress={() => set({ sex })}
                />
              </View>
            ))}
          </View>
          <ErrorText text={errorText(['sex_required'])} />
          <Field
            label={t('onboarding.about.birthDate')}
            placeholder={t('onboarding.about.birthDatePlaceholder')}
            value={draft.birthDate}
            onChangeText={(text) => set({ birthDate: maskDateInput(text) })}
            keyboardType="number-pad"
            inputMode="numeric"
            maxLength={10}
            error={errorText(['birth_date_invalid', 'age_under_min', 'age_out_of_range'])}
          />
        </>
      ) : null}

      {step === 'body' ? (
        <>
          <Header title={t('onboarding.body.title')} subtitle={t('onboarding.body.subtitle')} />
          <Field
            label={t('onboarding.body.height')}
            value={draft.height}
            onChangeText={(height) => set({ height })}
            keyboardType="decimal-pad"
            inputMode="decimal"
            error={errorText(['height_out_of_range'])}
          />
          <Field
            label={t('onboarding.body.weight')}
            value={draft.weight}
            onChangeText={(weight) => set({ weight })}
            keyboardType="decimal-pad"
            inputMode="decimal"
            error={errorText(['weight_out_of_range'])}
          />
        </>
      ) : null}

      {step === 'activity' ? (
        <>
          <Header
            title={t('onboarding.activity.title')}
            subtitle={t('onboarding.activity.subtitle')}
          />
          {activityValues.map((a) => (
            <Choice
              key={a}
              title={t(`onboarding.activity.${a}`)}
              subtitle={t(`onboarding.activity.${a}Hint`)}
              selected={draft.activity === a}
              onPress={() => set({ activity: a })}
            />
          ))}
          <ErrorText text={errorText(['activity_required'])} />
        </>
      ) : null}

      {step === 'goal' ? (
        <>
          <Header title={t('onboarding.goal.title')} />
          {goalValues.map((g) => (
            <Choice
              key={g}
              title={t(`onboarding.goal.${g}`)}
              subtitle={t(`onboarding.goal.${g}Hint`)}
              selected={draft.goal === g}
              onPress={() => set({ goal: g })}
            />
          ))}
          <ErrorText text={errorText(['goal_required'])} />
          {draft.goal && draft.goal !== 'maintain' ? (
            <Field
              label={t('onboarding.goal.targetWeight')}
              hint={t('onboarding.goal.targetWeightHint')}
              value={draft.targetWeight}
              onChangeText={(targetWeight) => set({ targetWeight })}
              keyboardType="decimal-pad"
              inputMode="decimal"
              error={errorText([
                'target_weight_out_of_range',
                'target_weight_not_below',
                'target_weight_not_above',
              ])}
            />
          ) : null}
        </>
      ) : null}

      {step === 'result' && calc && targets ? (
        <>
          <Header title={t('onboarding.result.title')} subtitle={t('onboarding.result.subtitle')} />
          <Card>
            <Field
              label={t('onboarding.result.kcal')}
              value={targets.kcal}
              onChangeText={(v) => editTarget('kcal', v)}
              keyboardType="number-pad"
              inputMode="numeric"
            />
            <View style={styles.row}>
              {(['protein', 'fat', 'carbs'] as const).map((key) => (
                <Field
                  key={key}
                  label={t(`onboarding.result.${key}`)}
                  value={targets[key]}
                  onChangeText={(v) => editTarget(key, v)}
                  keyboardType="number-pad"
                  inputMode="numeric"
                />
              ))}
            </View>
            {showErrors && parsedTargets?.invalid.length ? (
              <ErrorText text={t('onboarding.result.invalid')} />
            ) : null}
          </Card>
          <AppText variant="muted">
            {t('onboarding.result.bmr', { value: formatNum(calc.bmr) })}
          </AppText>
          <AppText variant="muted">
            {t('onboarding.result.tdee', { value: formatNum(calc.tdee) })}
          </AppText>
          {calc.clampedToMinimum && !custom ? (
            <AppText style={{ color: c.warning }}>
              {t('onboarding.result.clamped', { value: MIN_KCAL[draft.sex ?? 'female'] })}
            </AppText>
          ) : null}
          {custom ? (
            <View style={styles.customRow}>
              <AppText variant="muted">{t('onboarding.result.custom')}</AppText>
              <Button
                variant="ghost"
                title={t('onboarding.result.recalculate')}
                onPress={() => {
                  setTargets(targetsDraftFrom(calc));
                  setCustom(false);
                }}
              />
            </View>
          ) : null}
          <AppText variant="caption">{t('onboarding.result.disclaimer')}</AppText>
          {save.isError ? <ErrorText text={t('common.saveError')} /> : null}
        </>
      ) : null}

      <View style={styles.actions}>
        {stepIndex > 0 ? (
          <Button
            variant="secondary"
            title={t('common.back')}
            onPress={goBack}
            style={styles.flex}
          />
        ) : null}
        {step === 'result' ? (
          <Button
            title={t('common.save')}
            onPress={finish}
            loading={save.isPending}
            style={styles.flex}
          />
        ) : (
          <Button
            title={
              ONBOARDING_STEPS[stepIndex + 1] === 'result'
                ? t('onboarding.finish')
                : t('common.next')
            }
            onPress={goNext}
            style={styles.flex}
          />
        )}
      </View>

      {!profile && stepIndex === 0 ? (
        <Button
          variant="ghost"
          title={t('onboarding.restore')}
          onPress={() => router.push('/backup')}
          style={styles.restore}
        />
      ) : null}
    </ScrollView>
  );
}

function Header({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <View style={styles.header}>
      <AppText variant="title">{title}</AppText>
      {subtitle ? <AppText variant="muted">{subtitle}</AppText> : null}
    </View>
  );
}

function ErrorText({ text }: { text: string | null }) {
  const c = useColors();
  if (!text) return null;
  return <AppText style={[styles.error, { color: c.danger }]}>{text}</AppText>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { padding: 16, gap: 12, paddingBottom: 40 },
  header: { gap: 4, marginBottom: 4 },
  row: { flexDirection: 'row', gap: 10 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 8 },
  customRow: { gap: 4, alignItems: 'flex-start' },
  restore: { alignSelf: 'flex-start' },
  error: { fontSize: 14 },
});
