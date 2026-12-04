import { StyleSheet, View, type ColorValue } from 'react-native';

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

const styles = StyleSheet.create({
  track: { overflow: 'hidden', width: '100%' },
});
