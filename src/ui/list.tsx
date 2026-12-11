import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from './primitives';
import { useColors } from './theme';

/**
 * Small capitals heading for a group. The text stays in normal case so screen readers say
 * the words instead of spelling them as an abbreviation.
 */
export function SectionTitle({ children }: { children: string }) {
  return (
    <AppText variant="caption" accessibilityRole="header" style={styles.section}>
      {children}
    </AppText>
  );
}

interface ListRowProps {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  onPress: () => void;
  first?: boolean;
  /** Read instead of the title and subtitle, when they need words around them. */
  accessibilityLabel?: string;
}

/** Tappable row with a title and an optional second line, for lists inside a Card. */
export function ListRow({
  title,
  subtitle,
  right,
  onPress,
  first,
  accessibilityLabel,
}: ListRowProps) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
        { opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <View style={styles.text}>
        <AppText numberOfLines={2}>{title}</AppText>
        {subtitle ? <AppText variant="caption">{subtitle}</AppText> : null}
      </View>
      {right}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 8, marginLeft: 4, letterSpacing: 0.5, textTransform: 'uppercase' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  text: { flex: 1, gap: 2 },
});
