import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { formatDay, relativeDay } from '@/lib/format';
import { addDays, type LocalDate } from '@/lib/local-date';
import { AppText, Card } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

/** The day of an entry with arrows a day back and forward; the edit screen moves entries with it. */
export function DayStepper({
  value,
  today,
  onChange,
}: {
  value: LocalDate;
  today: LocalDate;
  onChange: (date: LocalDate) => void;
}) {
  const { t, i18n } = useTranslation();
  const c = useColors();
  const rel = relativeDay(value, today);
  const date = formatDay(value, today, i18n.language);
  const day = rel ? `${t(`days.${rel}`)}, ${date}` : date;

  const arrow = (label: string, glyph: string, days: number) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => onChange(addDays(value, days))}
      hitSlop={8}
      style={({ pressed }) => [
        styles.arrow,
        { backgroundColor: c.track, opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <AppText style={[styles.glyph, { color: c.primary }]}>{glyph}</AppText>
    </Pressable>
  );

  return (
    <Card style={styles.row}>
      {arrow(t('days.previous'), '‹', -1)}
      <View
        accessible
        accessibilityLabel={t('entry.dayLabel', { day })}
        accessibilityLiveRegion="polite"
        style={styles.day}
      >
        <AppText variant="caption">{t('entry.day')}</AppText>
        <AppText testID="entry-day">{day}</AppText>
      </View>
      {arrow(t('days.next'), '›', 1)}
    </Card>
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
