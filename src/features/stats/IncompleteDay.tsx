import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { useDayIncomplete, useSetDayIncomplete } from '@/data/hooks';
import type { LocalDate } from '@/lib/local-date';
import { useToday } from '@/lib/use-today';
import { AppText, Button, Card } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

/**
 * At the end of a past diary day: lets the person say that not everything eaten that day was
 * logged, so its low total does not pull the statistics' averages down. Once marked, the day
 * says so and offers to take the mark off. Today has no button while it goes on, as its
 * entries are not averaged yet anyway.
 */
export function IncompleteDay({ date, hasEntries }: { date: LocalDate; hasEntries: boolean }) {
  const { t } = useTranslation();
  const c = useColors();
  const today = useToday();
  const marked = useDayIncomplete(date);
  const set = useSetDayIncomplete();
  if (!marked.isSuccess) return null;
  const error = set.isError ? (
    <AppText style={[styles.error, { color: c.danger }]}>{t('common.saveError')}</AppText>
  ) : null;

  if (!marked.data) {
    if (!hasEntries || date >= today) return null;
    return (
      <View>
        <Button
          variant="ghost"
          title={t('incomplete.mark')}
          accessibilityLabel={t('incomplete.markLabel')}
          loading={set.isPending}
          onPress={() => set.mutate({ date, incomplete: true })}
          testID="mark-incomplete"
        />
        {error}
      </View>
    );
  }

  return (
    <Card style={styles.card} testID="incomplete-day">
      <AppText variant="heading">{t('incomplete.title')}</AppText>
      <AppText variant="muted">{t('incomplete.text')}</AppText>
      <Button
        variant="secondary"
        title={t('incomplete.unmark')}
        accessibilityLabel={t('incomplete.unmarkLabel')}
        loading={set.isPending}
        onPress={() => set.mutate({ date, incomplete: false })}
        style={styles.unmark}
      />
      {error}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 8 },
  unmark: { alignSelf: 'flex-start' },
  error: { textAlign: 'center' },
});
