import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet } from 'react-native';

import {
  BackupFileError,
  useExportBackup,
  useMarkBackupSaved,
  useRestoreBackup,
} from '@/data/hooks';
import { BackupStatusText } from '@/features/backup/BackupStatus';
import { backupFileName, type BackupProblem, type RestoreSummary } from '@/features/backup/model';
import { toLocalDate } from '@/lib/local-date';
import { pickBackupText, shareBackupFile } from '@/services/backup/files';
import { AppText, Button, Card } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

type Problem = BackupProblem | 'save' | 'read' | 'restore';

/**
 * Saves all data to a file through the share sheet, and merges a backup file back in. While
 * the app keeps data only on the phone, this is how it survives a reinstall or a new phone.
 */
export default function BackupScreen() {
  const { t } = useTranslation();
  const c = useColors();
  const exportBackup = useExportBackup();
  const restore = useRestoreBackup();
  const markSaved = useMarkBackupSaved();
  const [sharing, setSharing] = useState(false);
  const [picking, setPicking] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [summary, setSummary] = useState<RestoreSummary | null>(null);

  const save = async () => {
    setProblem(null);
    setSharing(true);
    try {
      const text = await exportBackup.mutateAsync();
      await shareBackupFile(text, backupFileName(toLocalDate()), t('backup.shareDialog'));
      // The share sheet does not say where the file went, so this is when it was made.
      markSaved.mutate();
    } catch {
      setProblem('save');
    } finally {
      setSharing(false);
    }
  };

  const pick = async () => {
    setProblem(null);
    setSummary(null);
    setPicking(true);
    let text: string | null;
    try {
      text = await pickBackupText();
    } catch {
      setProblem('read');
      return;
    } finally {
      setPicking(false);
    }
    if (text == null) return;
    restore.mutate(text, {
      onSuccess: setSummary,
      onError: (error) => setProblem(error instanceof BackupFileError ? error.problem : 'restore'),
    });
  };

  const changed =
    summary &&
    (summary.profile ||
      summary.entries +
        summary.foods +
        summary.weights +
        summary.favorites +
        summary.water +
        summary.activity +
        summary.sets +
        summary.measurements +
        summary.fasts +
        summary.notes +
        summary.incompleteDays >
        0);

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <AppText variant="muted">{t('backup.intro')}</AppText>

      <Card>
        <AppText variant="heading">{t('backup.saveTitle')}</AppText>
        <AppText variant="muted">{t('backup.saveHint')}</AppText>
        <BackupStatusText />
        <Button
          title={t('backup.save')}
          onPress={save}
          loading={sharing}
          disabled={picking || restore.isPending}
        />
      </Card>

      <Card>
        <AppText variant="heading">{t('backup.restoreTitle')}</AppText>
        <AppText variant="muted">{t('backup.restoreHint')}</AppText>
        <Button
          variant="secondary"
          title={t('backup.restore')}
          onPress={pick}
          loading={picking || restore.isPending}
          disabled={sharing}
        />
      </Card>

      {problem ? (
        <AppText style={{ color: c.danger }} accessibilityLiveRegion="polite">
          {t(`backup.problems.${problem}`)}
        </AppText>
      ) : null}

      {summary ? (
        <Card>
          <AppText accessibilityLiveRegion="polite">
            {changed ? t('backup.restored', { ...summary }) : t('backup.nothingNew')}
          </AppText>
          {summary.profile ? (
            <AppText variant="muted">{t('backup.restoredProfile')}</AppText>
          ) : null}
          <Button
            title={t('backup.toDiary')}
            onPress={() => {
              router.dismissAll();
              router.replace('/');
            }}
          />
        </Card>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 40 },
});
