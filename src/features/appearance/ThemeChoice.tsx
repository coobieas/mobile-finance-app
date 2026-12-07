import { useTranslation } from 'react-i18next';

import { useSetThemePreference, useThemePreference } from '@/data/hooks';
import { Segmented } from '@/ui/form';
import { AppText, Card } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

import { themeValues } from './model';

/** Light, dark or as on the phone; the app switches as soon as one is picked. */
export function ThemeChoice() {
  const { t } = useTranslation();
  const c = useColors();
  const theme = useThemePreference();
  const save = useSetThemePreference();
  if (!theme.data) return null;

  return (
    <Card>
      <AppText variant="caption" accessibilityRole="header">
        {t('profile.theme.title')}
      </AppText>
      <Segmented
        options={themeValues.map((value) => ({ value, label: t(`profile.theme.${value}`) }))}
        value={theme.data}
        onChange={(value) => save.mutate(value)}
      />
      <AppText variant="caption">{t('profile.theme.hint')}</AppText>
      {save.isError ? <AppText style={{ color: c.danger }}>{t('common.saveError')}</AppText> : null}
    </Card>
  );
}
