import { useTranslation } from 'react-i18next';
import { StyleSheet, View, type ColorValue } from 'react-native';

import { formatNum } from '@/lib/format';

import { AppText } from './primitives';
import { useColors } from './theme';

interface ProgressBarProps {
  value: number;
  max: number;
  color?: ColorValue;
  height?: number;
}

/** Horizontal bar; turns to the warning color once the value passes the maximum. */
export function ProgressBar({ value, max, color, height = 8 }: ProgressBarProps) {
  const c = useColors();
  const ratio = max > 0 ? value / max : 0;
  const width = `${Math.min(100, Math.max(0, ratio * 100))}%` as const;
  const fill = ratio > 1 ? c.warning : (color ?? c.primary);
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: Math.round(max), now: Math.round(value) }}
      style={[styles.track, { height, borderRadius: height / 2, backgroundColor: c.track }]}
    >
      <View style={{ width, height, borderRadius: height / 2, backgroundColor: fill }} />
    </View>
  );
}

/** One macronutrient against its target: name, bar, "eaten / target г". */
export function MacroProgress({
  label,
  eaten,
  target,
  color,
}: {
  label: string;
  eaten: number;
  target: number;
  color: ColorValue;
}) {
  const { t } = useTranslation();
  const amounts = { eaten: formatNum(eaten), target: formatNum(target) };
  return (
    // Read as one sentence ("Белки: 95 из 120 г") instead of three separate pieces.
    <View
      accessible
      accessibilityLabel={t('diary.macroLabel', { label, ...amounts })}
      style={styles.macro}
    >
      <AppText variant="caption">{label}</AppText>
      <ProgressBar value={eaten} max={target} color={color} height={6} />
      <AppText variant="caption">{t('diary.macroProgress', amounts)}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  track: { overflow: 'hidden', width: '100%' },
  macro: { flex: 1, gap: 4 },
});
