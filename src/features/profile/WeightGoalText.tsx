import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { formatNum } from '@/lib/format';
import { AppText } from '@/ui/primitives';
import { ProgressBar } from '@/ui/progress';

import type { WeightGoalProgress } from './model';

/**
 * "Цель: 65 кг, осталось 4,5 кг", or that the target is reached; with a start weight also a
 * bar of the way covered since the first weighing, read out as one sentence.
 */
export function WeightGoalText({ goal }: { goal: WeightGoalProgress }) {
  const { t } = useTranslation();
  const value = formatNum(goal.targetKg, 1);
  const done =
    goal.donePercent != null && goal.startKg != null
      ? t('profile.targetDone', { percent: goal.donePercent, start: formatNum(goal.startKg, 1) })
      : null;
  return (
    <>
      <AppText variant="muted">
        {goal.reached
          ? t('profile.targetReached', { value })
          : t('profile.target', { value, left: formatNum(goal.remainingKg, 1) })}
      </AppText>
      {done != null ? (
        <View accessible accessibilityLabel={done} style={styles.done} testID="weight-goal-done">
          <ProgressBar value={goal.donePercent!} max={100} height={6} />
          <AppText variant="caption">{done}</AppText>
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  done: { gap: 4 },
});
