import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet } from 'react-native';

import { useActiveFast } from '@/data/hooks';
import type { LocalDate } from '@/lib/local-date';
import { useNow } from '@/lib/use-now';
import { useToday } from '@/lib/use-today';
import { AppText, Card } from '@/ui/primitives';
import { ProgressBar } from '@/ui/progress';

import { fastState, splitDuration } from './model';

/** On today's diary while a fast goes on: how long it has lasted; opens the timer. */
export function FastBanner({ date }: { date: LocalDate }) {
  const { t } = useTranslation();
  const today = useToday();
  const fast = useActiveFast().data;
  const now = useNow(60_000);
  if (!fast || date !== today) return null;

  const state = fastState(fast, now);
  const text = t(state.reached ? 'fasting.bannerReached' : 'fasting.banner', {
    duration: t('fasting.duration', splitDuration(state.elapsedMs)),
    hours: fast.targetHours,
  });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={text}
      onPress={() => router.push('/fasting')}
    >
      <Card style={styles.banner}>
        <AppText>{text}</AppText>
        <ProgressBar value={state.progress * 100} max={100} height={6} />
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: { gap: 8 },
});
