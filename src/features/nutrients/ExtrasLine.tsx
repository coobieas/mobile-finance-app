import { useTranslation } from 'react-i18next';

import { EXTRAS, type Extras } from '@/domain/nutrition';
import { AppText } from '@/ui/primitives';

import { formatExtra } from './format';

/** "Клетчатка 2,1 г · Сахар 5 г · Соль 0,35 г" for the known values; nothing when none is. */
export function ExtrasLine({ values, testID }: { values: Extras; testID?: string }) {
  const { t } = useTranslation();
  const parts = EXTRAS.flatMap((extra) => {
    const value = values[extra];
    return value == null
      ? []
      : [
          t('nutrients.amount', {
            name: t(`nutrients.${extra}`),
            value: formatExtra(extra, value),
          }),
        ];
  });
  if (parts.length === 0) return null;
  return (
    <AppText variant="muted" testID={testID}>
      {parts.join(' · ')}
    </AppText>
  );
}
