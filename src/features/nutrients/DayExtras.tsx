import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { EXTRAS, sumExtras, type Extras } from '@/domain/nutrition';
import { AppText } from '@/ui/primitives';

import { formatExtra } from './format';

/**
 * Fiber, sugars and salt eaten in the day. Hidden while no entry has any of them; says so
 * when some entries lack them, since the sums are then too low.
 */
export function DayExtras({ entries }: { entries: Extras[] }) {
  const { t } = useTranslation();
  const totals = sumExtras(entries);
  if (EXTRAS.every((extra) => totals[extra].value == null)) return null;

  const shown = EXTRAS.map((extra) => {
    const name = t(`nutrients.${extra}`);
    const { value } = totals[extra];
    if (value == null) {
      return {
        text: t('nutrients.unknown', { name }),
        label: t('nutrients.unknownLabel', { name }),
      };
    }
    const text = t('nutrients.amount', { name, value: formatExtra(extra, value) });
    return { text, label: text };
  });
  const partial = EXTRAS.some((extra) => totals[extra].partial);

  return (
    <View
      accessible
      accessibilityLabel={[
        shown.map((s) => s.label).join(', '),
        partial ? t('diary.extrasPartial') : null,
      ]
        .filter(Boolean)
        .join('. ')}
      testID="day-extras"
    >
      <AppText variant="muted">{shown.map((s) => s.text).join(' · ')}</AppText>
      {partial ? <AppText variant="caption">{t('diary.extrasPartial')}</AppText> : null}
    </View>
  );
}
