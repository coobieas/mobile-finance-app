import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { useActivityBetween, useNotesBetween } from '@/data/hooks';
import type { PeriodSummary } from '@/features/stats/model';
import type { LocalDate } from '@/lib/local-date';
import type { DayTotals } from '@/repositories/diary';
import { shareText } from '@/services/share-file';
import { AppText, Button } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

import { periodText } from './period-text';

/**
 * Sends the statistics period, day by day, as text through the share sheet (a messenger,
 * notes, e-mail), for example to a dietitian.
 */
export function SharePeriod({
  days,
  today,
  targetKcal,
  summary,
}: {
  days: DayTotals[];
  today: LocalDate;
  targetKcal: number;
  summary: PeriodSummary;
}) {
  const { t, i18n } = useTranslation();
  const c = useColors();
  const [failed, setFailed] = useState(false);
  const oldest = days.at(-1)?.localDate ?? today;
  const newest = days[0]?.localDate ?? today;
  const activity = useActivityBetween(oldest, newest);
  const notes = useNotesBetween(oldest, newest);
  if (days.length === 0) return null;

  const share = () => {
    setFailed(false);
    const text = periodText(
      {
        days,
        today,
        locale: i18n.language,
        targetKcal,
        summary,
        activity: activity.data,
        notes: notes.data,
      },
      t,
    );
    // The first line names the period, which suits an e-mail subject.
    const subject = text.split('\n', 1)[0];
    shareText(text, { subject, dialogTitle: t('sharePeriod.button') }).catch(() => setFailed(true));
  };

  return (
    <View>
      <Button
        variant="ghost"
        title={t('sharePeriod.button')}
        accessibilityLabel={t('sharePeriod.label')}
        onPress={share}
      />
      {failed ? (
        <AppText style={{ color: c.danger, textAlign: 'center' }} accessibilityLiveRegion="polite">
          {t('shareDay.error')}
        </AppText>
      ) : null}
    </View>
  );
}
