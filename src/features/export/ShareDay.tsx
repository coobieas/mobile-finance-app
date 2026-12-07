import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { useDayNote, useWater } from '@/data/hooks';
import type { DiaryEntry } from '@/db/schema';
import type { LocalDate } from '@/lib/local-date';
import { useToday } from '@/lib/use-today';
import { shareText } from '@/services/share-file';
import { AppText, Button } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

import { dayText } from './day-text';

/**
 * Sends the diary day as text through the share sheet (a messenger, notes, e-mail), for
 * example to a dietitian. Shown only for a day with entries.
 */
export function ShareDay({
  date,
  entries,
  targetKcal,
  burnedKcal,
}: {
  date: LocalDate;
  entries: DiaryEntry[];
  targetKcal: number;
  burnedKcal: number;
}) {
  const { t, i18n } = useTranslation();
  const c = useColors();
  const today = useToday();
  const water = useWater(date);
  const note = useDayNote(date);
  const [failed, setFailed] = useState(false);
  if (entries.length === 0) return null;

  const share = () => {
    setFailed(false);
    const text = dayText(
      {
        date,
        today,
        locale: i18n.language,
        entries,
        targetKcal,
        burnedKcal,
        waterMl: water.data ?? 0,
        note: note.data?.text ?? null,
      },
      t,
    );
    // The first line names the day, which suits an e-mail subject.
    const subject = text.split('\n', 1)[0];
    shareText(text, { subject, dialogTitle: t('shareDay.button') }).catch(() => setFailed(true));
  };

  return (
    <View>
      <Button
        variant="ghost"
        title={t('shareDay.button')}
        accessibilityLabel={t('shareDay.label')}
        disabled={water.isPending || note.isPending}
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
