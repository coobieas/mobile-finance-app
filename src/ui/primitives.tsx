import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextProps,
  type ViewProps,
  type ViewStyle,
} from 'react-native';

import { useColors } from './theme';

type TextVariant = 'title' | 'heading' | 'body' | 'muted' | 'caption' | 'big';

export function AppText({
  variant = 'body',
  style,
  ...rest
}: TextProps & { variant?: TextVariant }) {
  const c = useColors();
  const color = variant === 'muted' || variant === 'caption' ? c.muted : c.text;
  return <Text style={[textStyles[variant], { color }, style]} {...rest} />;
}

export function Card({ style, ...rest }: ViewProps) {
  const c = useColors();
  return <View style={[styles.card, { backgroundColor: c.card }, style]} {...rest} />;
}

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'destructive';

interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  testID?: string;
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
  style,
  accessibilityLabel,
  testID,
}: ButtonProps) {
  const c = useColors();
  const inactive = disabled || loading;
  const bg =
    variant === 'primary'
      ? c.primary
      : variant === 'danger'
        ? c.danger
        : variant === 'secondary'
          ? c.track
          : 'transparent';
  const fg =
    variant === 'primary' || variant === 'danger'
      ? c.onPrimary
      : variant === 'destructive'
        ? c.danger
        : c.primary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: inactive, busy: loading }}
      testID={testID}
      onPress={inactive ? undefined : onPress}
      style={({ pressed }) => [
        styles.button,
        (variant === 'ghost' || variant === 'destructive') && styles.ghost,
        { backgroundColor: bg, opacity: inactive ? 0.5 : pressed ? 0.75 : 1 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <Text style={[styles.buttonText, { color: fg }]}>{title}</Text>
      )}
    </Pressable>
  );
}

export function CenterMessage({ children, loading }: { children?: ReactNode; loading?: boolean }) {
  return (
    <View style={styles.center}>
      {loading ? <ActivityIndicator /> : null}
      {typeof children === 'string' ? (
        <AppText variant="muted" style={styles.centerText}>
          {children}
        </AppText>
      ) : (
        children
      )}
    </View>
  );
}

const textStyles = StyleSheet.create({
  title: { fontSize: 24, fontWeight: '700' },
  heading: { fontSize: 17, fontWeight: '600' },
  body: { fontSize: 16 },
  muted: { fontSize: 15 },
  caption: { fontSize: 13 },
  big: { fontSize: 28, fontWeight: '700', fontVariant: ['tabular-nums'] },
});

const styles = StyleSheet.create({
  card: { borderRadius: 14, padding: 16, gap: 10 },
  button: {
    minHeight: 48,
    borderRadius: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // 44 pt is the smallest comfortable touch target (Apple HIG; Material asks for 48 dp).
  ghost: { minHeight: 44, paddingHorizontal: 8 },
  buttonText: { fontSize: 16, fontWeight: '600' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  centerText: { textAlign: 'center' },
});
