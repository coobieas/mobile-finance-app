import { useTranslation } from 'react-i18next';

import type { Profile, WeightLog } from '@/db/schema';
import { formatDayMonth } from '@/lib/format';
import type { LocalDate } from '@/lib/local-date';
import { AppText } from '@/ui/primitives';

import { formatChange, type WeightGoalProgress } from './model';
import { goalForecast, STABLE_KG_PER_WEEK, weightTrend } from './trend';

/**
 * The pace of the last four weeks and, with a target, the day it would be reached at that
 * pace; a hint while there are too few weighings. `weights` are newest first.
 */
export function WeightTrendText({
  weights,
  goal,
  direction,
  today,
}: {
  weights: WeightLog[];
  goal: WeightGoalProgress | null;
  direction: Profile['goal'];
  today: LocalDate;
}) {
  const { t, i18n } = useTranslation();
  const latest = weights[0];
  if (!latest) return null;
  const perWeek = weightTrend(weights, today);
  if (perWeek == null) {
    return goal?.reached ? null : (
      <AppText variant="caption" testID="weight-trend-hint">
        {t('profile.trendHint')}
      </AppText>
    );
  }

  const forecast = goalForecast(goal, direction, perWeek, latest.localDate);
  const rounded = Math.round(perWeek * 10) / 10;
  return (
    <>
      <AppText variant="muted" testID="weight-pace">
        {Math.abs(perWeek) < STABLE_KG_PER_WEEK || rounded === 0
          ? t('profile.paceStable')
          : t('profile.pace', { change: formatChange(rounded) })}
      </AppText>
      {forecast ? (
        <AppText variant="muted" testID="weight-forecast">
          {forecast.kind === 'date'
            ? t('profile.forecastDate', {
                date: formatDayMonth(forecast.date, today, i18n.language),
              })
            : forecast.kind === 'far'
              ? t('profile.forecastFar')
              : t('profile.forecastNotCloser')}
        </AppText>
      ) : null}
      {forecast?.kind === 'date' ? (
        <AppText variant="caption">{t('profile.forecastNote')}</AppText>
      ) : null}
    </>
  );
}
