import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import {
  EXTRAS,
  sumExtras,
  WHO_FIBER_MIN_G,
  WHO_SALT_MAX_G,
  type Extras,
} from '@/domain/nutrition';
import { formatNum } from '@/lib/format';
import { AppText } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

import { formatExtra } from './format';

/**
 * Fiber, sugars and salt eaten in the day, next to the WHO references for fiber and salt.
 * Hidden while no entry has any of them; says so when some entries lack them, since the sums
 * are then too low.
 */
export function DayExtras({ entries }: { entries: Extras[] }) {
  const { t } = useTranslation();
  const c = useColors();
  const totals = sumExtras(entries);
  if (EXTRAS.every((extra) => totals[extra].value == null)) return null;

  const shown = EXTRAS.map((extra) => {
    const name = t(`nutrients.${extra}`);
    const { value } = totals[extra];
    if (value == null) {
      const text = t('nutrients.unknown', { name });
      return { extra, text, label: t('nutrients.unknownLabel', { name }), over: false };
    }
    const text = t('nutrients.amount', { name, value: formatExtra(extra, value) });
    const over = extra === 'salt' && value > WHO_SALT_MAX_G;
    return { extra, text, label: over ? t('nutrients.overLabel', { text }) : text, over };
  });
  const partial = EXTRAS.some((extra) => totals[extra].partial);
  const reference = t('nutrients.reference', {
    fiber: formatNum(WHO_FIBER_MIN_G),
    salt: formatNum(WHO_SALT_MAX_G),
  });

  return (
    <View
      accessible
      accessibilityLabel={[
        shown.map((s) => s.label).join(', '),
        reference,
        partial ? t('diary.extrasPartial') : null,
      ]
        .filter(Boolean)
        .join('. ')}
      testID="day-extras"
    >
      <AppText variant="muted">
        {shown.map((s, i) => (
          <Fragment key={s.extra}>
            {i > 0 ? ' · ' : ''}
            <Text style={s.over ? { color: c.warning } : undefined}>{s.text}</Text>
          </Fragment>
        ))}
      </AppText>
      <AppText variant="caption">
        {partial ? `${reference} ${t('diary.extrasPartial')}` : reference}
      </AppText>
    </View>
  );
}
