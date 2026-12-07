import { Pressable, StyleSheet } from 'react-native';

import { AppText } from './primitives';
import { useColors } from './theme';

/** Round "‹" / "›" button for stepping through days or months. */
export function ArrowButton({
  label,
  glyph,
  onPress,
}: {
  label: string;
  glyph: string;
  onPress: () => void;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [
        styles.arrow,
        { backgroundColor: c.card, opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <AppText style={[styles.glyph, { color: c.primary }]}>{glyph}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  arrow: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glyph: { fontSize: 28, lineHeight: 32, fontWeight: '600' },
});
