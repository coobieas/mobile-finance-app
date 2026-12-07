import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { formatDay, relativeDay } from '@/lib/format';
import { addDays, type LocalDate } from '@/lib/local-date';
import { AppText, Card } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

/**
 * A day with arrows a day back and forward: the entry screen moves entries with it, the profile
 * logs a forgotten weighing. `max` stops the forward arrow (no weighing in the future); `bare`
 * leaves out the card for use inside another one.
 */
export function DayStepper({
  value,
  today,
  onChange,
  max,
  title,
  labelFor,
  bare = false,
  testID = 'entry-day',
}: {
  value: LocalDate;
  today: LocalDate;
  onChange: (date: LocalDate) => void;
  max?: LocalDate;
  /** Caption above the day; "День" by default. */
  title?: string;
  /** Screen reader text for the day; "День записи: …" by default. */
  labelFor?: (day: string) => string;
  bare?: boolean;
  testID?: string;
}) {
  const { t, i18n } = useTranslation();
  const c = useColors();
  const rel = relativeDay(value, today);
  const date = formatDay(value, today, i18n.language);
  const day = rel ? `${t(`days.${rel}`)}, ${date}` : date;
  const atMax = max != null && value >= max;

  const arrow = (label: string, glyph: string, days: number, disabled = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => onChange(addDays(value, days))}
      hitSlop={8}
      style={({ pressed }) => [
        styles.arrow,
        { backgroundColor: c.track, opacity: disabled ? 0.4 : pressed ? 0.6 : 1 },
      ]}
    >
      <AppText style={[styles.glyph, { color: c.primary }]}>{glyph}</AppText>
    </Pressable>
  );

  const content = (
    <>
      {arrow(t('days.previous'), '‹', -1)}
      <View
        accessible
        accessibilityLabel={labelFor ? labelFor(day) : t('entry.dayLabel', { day })}
        accessibilityLiveRegion="polite"
        style={styles.day}
      >
        <AppText variant="caption">{title ?? t('entry.day')}</AppText>
        <AppText testID={testID}>{day}</AppText>
      </View>
      {arrow(t('days.next'), '›', 1, atMax)}
    </>
  );
  return bare ? (
    <View style={styles.row}>{content}</View>
  ) : (
    <Card style={styles.row}>{content}</Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  day: { flex: 1, alignItems: 'center', gap: 2 },
  arrow: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glyph: { fontSize: 28, lineHeight: 32, fontWeight: '600' },
});
