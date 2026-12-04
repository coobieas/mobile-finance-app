import { useState } from 'react';
import { Pressable, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';

import { AppText } from './primitives';
import { useColors } from './theme';

export interface LinePoint {
  /** 0 at the left edge of the plot, 1 at the right. */
  x: number;
  /** 0 at the bottom of the plot, 1 at the top. */
  y: number;
}

interface Props {
  points: LinePoint[];
  /** Horizontal gridlines with their axis labels, at heights from 0 to 1. */
  grid: { y: number; label: string }[];
  selected: number | null;
  /** Tapping the chart selects the point nearest to the finger across. */
  onSelect: (index: number) => void;
  /** The chart's content in words, for screen readers. */
  accessibilityLabel: string;
  height?: number;
  testID?: string;
}

const AXIS = 44;
/** Room for the markers at the plot edges. */
const PAD = 8;

/** A single-series line with end markers, hairline gridlines and labels on the left axis. */
export function LineChart({
  points,
  grid,
  selected,
  onSelect,
  accessibilityLabel,
  height = 140,
  testID,
}: Props) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const plotWidth = Math.max(width - AXIS - PAD * 2, 1);
  const plotHeight = height - PAD * 2;
  const px = (x: number) => AXIS + PAD + x * plotWidth;
  const py = (y: number) => PAD + (1 - y) * plotHeight;

  const pick = (event: GestureResponderEvent) => {
    const at = event.nativeEvent.locationX;
    const distances = points.map((p) => Math.abs(px(p.x) - at));
    const best = distances.indexOf(Math.min(...distances));
    if (best >= 0) onSelect(best);
  };

  return (
    <Pressable
      onPress={pick}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      style={{ height }}
      testID={testID}
    >
      {width > 0 ? (
        <Svg width={width} height={height}>
          {grid.map((g) => (
            <Line
              key={g.label}
              x1={AXIS}
              x2={width}
              y1={py(g.y)}
              y2={py(g.y)}
              stroke={c.border}
              strokeWidth={1}
            />
          ))}
          <Polyline
            points={points.map((p) => `${px(p.x)},${py(p.y)}`).join(' ')}
            fill="none"
            stroke={c.primary}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {points.map((p, i) => (
            <Circle
              key={`${p.x}-${i}`}
              cx={px(p.x)}
              cy={py(p.y)}
              r={i === selected ? 6 : 4}
              fill={c.primary}
              stroke={c.card}
              strokeWidth={2}
            />
          ))}
        </Svg>
      ) : null}
      {grid.map((g) => (
        <View key={g.label} style={[styles.tick, { top: py(g.y) - 9 }]} pointerEvents="none">
          <AppText variant="caption" style={styles.tickText} numberOfLines={1}>
            {g.label}
          </AppText>
        </View>
      ))}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tick: { position: 'absolute', left: 0, width: AXIS - 8, height: 18, justifyContent: 'center' },
  tickText: { textAlign: 'right', fontVariant: ['tabular-nums'] },
});
