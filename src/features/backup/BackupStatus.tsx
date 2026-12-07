import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { useBackupState, useSnoozeBackupReminder } from '@/data/hooks';
import { formatDayMonth } from '@/lib/format';
import { toLocalDate, type LocalDate } from '@/lib/local-date';
import { formatTime } from '@/lib/time';
import { useToday } from '@/lib/use-today';
import { AppText, Button, Card } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

import { backupDue, parseSavedAt } from './reminder';

/** "5 декабря, 14:30": when the last backup was made, in the phone's time. */
function savedWhen(saved: Date, today: LocalDate, locale: string): string {
  return `${formatDayMonth(toLocalDate(saved), today, locale)}, ${formatTime({
    hour: saved.getHours(),
    minute: saved.getMinutes(),
  })}`;
}

/**
 * When a backup file was last made on this phone, or that none was. With `warn`, it is drawn in
 * the warning color once a new backup is due.
 */
export function BackupStatusText({ warn = false }: { warn?: boolean }) {
  const { t, i18n } = useTranslation();
  const c = useColors();
  const today = useToday();
  const state = useBackupState().data;
  if (!state) return null;
  const saved = parseSavedAt(state.savedAt);
  const due = warn && backupDue({ ...state, snoozedOn: null }, today);
  return (
    <AppText variant={due ? undefined : 'caption'} style={due ? { color: c.warning } : undefined}>
      {saved
        ? t('backup.lastSaved', { when: savedWhen(saved, today, i18n.language) })
        : t('backup.neverSaved')}
    </AppText>
  );
}

/**
 * On today's diary when a backup is due (see `backupDue`): the diary lives only on this phone.
 * "Сохранить копию" opens the backup screen, "Позже" hides the reminder for a week.
 */
export function BackupReminder({ date }: { date: LocalDate }) {
  const { t, i18n } = useTranslation();
  const today = useToday();
  const state = useBackupState().data;
  const snooze = useSnoozeBackupReminder();
  if (!state || date !== today || !backupDue(state, today)) return null;
  const saved = parseSavedAt(state.savedAt);

  return (
    <Card style={styles.card}>
      <AppText>
        {saved
          ? t('backup.reminderAgain', {
              when: formatDayMonth(toLocalDate(saved), today, i18n.language),
            })
          : t('backup.reminderFirst')}
      </AppText>
      <View style={styles.buttons}>
        <Button title={t('backup.save')} onPress={() => router.push('/backup')} />
        <Button
          variant="ghost"
          title={t('backup.later')}
          accessibilityLabel={t('backup.laterLabel')}
          loading={snooze.isPending}
          onPress={() => snooze.mutate()}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
});
