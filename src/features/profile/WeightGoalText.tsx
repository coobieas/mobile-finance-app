import { useTranslation } from 'react-i18next';

import { formatNum } from '@/lib/format';
import { AppText } from '@/ui/primitives';

import type { WeightGoalProgress } from './model';

/** "Цель: 65 кг, осталось 4,5 кг", or that the target is reached. */
export function WeightGoalText({ goal }: { goal: WeightGoalProgress }) {
  const { t } = useTranslation();
  const value = formatNum(goal.targetKg, 1);
  return (
    <AppText variant="muted">
      {goal.reached
        ? t('profile.targetReached', { value })
        : t('profile.target', { value, left: formatNum(goal.remainingKg, 1) })}
    </AppText>
  );
}
