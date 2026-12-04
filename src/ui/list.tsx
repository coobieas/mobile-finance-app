import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from './primitives';
import { useColors } from './theme';

export function SectionTitle({ children }: { children: string }) {
  return (
    <AppText variant="caption" style={styles.section}>
      {children.toUpperCase()}
    </AppText>
  );
}

interface ListRowProps {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  onPress: () => void;
  first?: boolean;
}

/** Tappable row with a title and an optional second line, for lists inside a Card. */
export function ListRow({ title, subtitle, right, onPress, first }: ListRowProps) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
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
  section: { marginTop: 8, marginLeft: 4, letterSpacing: 0.5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  text: { flex: 1, gap: 2 },
});
