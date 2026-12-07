import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import type { Profile } from '@/db/schema';
import { formatNum } from '@/lib/format';
import type { LocalDate } from '@/lib/local-date';
import { AppText, Button } from '@/ui/primitives';

import { normBreakdown } from './norm';

/**
 * "How the norm is counted", folded under the norm: basal metabolism, activity, goal and how
 * the macros are split, with the numbers of this person. Hidden for a norm set by hand.
 */
export function NormBreakdownText({
  profile,
  weightKg,
  today,
}: {
  profile: Profile;
  weightKg: number | null;
  today: LocalDate;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const steps = normBreakdown(profile, weightKg, today);
  if (!steps) return null;
  const goalPercent = Math.round((steps.goalFactor - 1) * 1000) / 10;
  const goal = t(`onboarding.goal.${profile.goal}`);

  return (
    <View>
      <Button
        variant="ghost"
        title={t(open ? 'profile.normSteps.hide' : 'profile.normSteps.show')}
        onPress={() => setOpen(!open)}
        style={styles.start}
      />
      {open ? (
        <View accessible accessibilityLiveRegion="polite" style={styles.steps}>
          <AppText variant="muted">
            {t('profile.normSteps.bmr', { kcal: formatNum(steps.bmr) })}
          </AppText>
          <AppText variant="muted">
            {t('profile.normSteps.activity', {
              level: t(`onboarding.activity.${profile.activityLevel}`),
              factor: formatNum(steps.activityFactor, 3),
              kcal: formatNum(steps.tdee),
            })}
          </AppText>
          <AppText variant="muted">
            {goalPercent === 0
              ? t('profile.normSteps.goalSame', { goal, kcal: formatNum(steps.kcal) })
              : t('profile.normSteps.goal', {
                  goal,
                  percent: `${goalPercent < 0 ? '−' : '+'}${formatNum(Math.abs(goalPercent), 1)}`,
                  kcal: formatNum(steps.kcal),
                })}
          </AppText>
          {steps.clamped ? (
            <AppText variant="muted">
              {t('profile.normSteps.clamped', { kcal: formatNum(steps.kcal) })}
            </AppText>
          ) : null}
          <AppText variant="muted">
            {t('profile.normSteps.macros', {
              protein: formatNum(steps.proteinGPerKg, 1),
              fat: steps.fatPercent,
            })}
          </AppText>
          <AppText variant="caption">{t('onboarding.result.disclaimer')}</AppText>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  start: { alignSelf: 'flex-start' },
  steps: { gap: 4 },
});
