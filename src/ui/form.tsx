import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { AppText } from './primitives';
import { useColors } from './theme';

interface FieldProps extends Omit<TextInputProps, 'style'> {
  label: string;
  error?: string | null;
  hint?: string;
}

/** Labelled text input. The label doubles as the accessibility label. */
export function Field({ label, error, hint, ...input }: FieldProps) {
  const c = useColors();
  return (
    <View style={styles.field}>
      <AppText variant="caption">{label}</AppText>
      <TextInput
        accessibilityLabel={label}
        // Read after the label, so a screen reader user hears what is wrong with the field.
        accessibilityHint={error ?? hint}
        placeholderTextColor={c.muted}
        style={[
          styles.input,
          input.multiline && styles.multiline,
          { color: c.text, backgroundColor: c.input, borderColor: error ? c.danger : c.border },
        ]}
        {...input}
      />
      {error ? (
        <Text accessibilityLiveRegion="polite" style={[styles.message, { color: c.danger }]}>
          {error}
        </Text>
      ) : hint ? (
        <AppText variant="caption">{hint}</AppText>
      ) : null}
    </View>
  );
}

interface ChoiceProps {
  title: string;
  subtitle?: string;
  selected: boolean;
  onPress: () => void;
}

/** One option of a single-choice list. */
export function Choice({ title, subtitle, selected, onPress }: ChoiceProps) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={title}
      onPress={onPress}
      style={[
        styles.choice,
        {
          backgroundColor: c.card,
          borderColor: selected ? c.primary : c.border,
          borderWidth: selected ? 2 : StyleSheet.hairlineWidth,
        },
      ]}
    >
      <AppText variant="heading">{title}</AppText>
      {subtitle ? <AppText variant="caption">{subtitle}</AppText> : null}
    </Pressable>
  );
}

interface SegmentedProps<T extends string> {
  /** `accessibilityLabel` reads a short label in full, such as "2 ч" as "Каждые 2 часа". */
  options: readonly { value: T; label: string; accessibilityLabel?: string }[];
  value: T;
  onChange: (value: T) => void;
}

/** Compact row of mutually exclusive options. */
export function Segmented<T extends string>({ options, value, onChange }: SegmentedProps<T>) {
  const c = useColors();
  return (
    <View accessibilityRole="radiogroup" style={[styles.segmented, { backgroundColor: c.track }]}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            accessibilityLabel={o.accessibilityLabel ?? o.label}
            onPress={() => onChange(o.value)}
            style={[styles.segment, selected && { backgroundColor: c.card }]}
          >
            <Text
              numberOfLines={1}
              style={[styles.segmentText, { color: selected ? c.text : c.muted }]}
            >
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6, flex: 1 },
  input: {
    minHeight: 48,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    fontSize: 17,
  },
  multiline: { minHeight: 120, paddingVertical: 10, textAlignVertical: 'top' },
  message: { fontSize: 13 },
  choice: { borderRadius: 12, padding: 14, gap: 2 },
  segmented: { flexDirection: 'row', borderRadius: 10, padding: 3, gap: 3 },
  segment: {
    flex: 1,
    minHeight: 36,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  segmentText: { fontSize: 14, fontWeight: '600' },
});
