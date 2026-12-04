import type { ImagePickerAsset } from 'expo-image-picker';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Linking, StyleSheet, View } from 'react-native';

import { useReadLabel } from '@/data/hooks';
import { usePhotoClient } from '@/data/photo-context';
import { usePhotoPicker } from '@/features/photo/use-photo-picker';
import { PhotoRequestError, type PhotoError } from '@/services/photo/client';
import type { LabelReading } from '@/services/photo/parse';
import { preparePhoto } from '@/services/photo/prepare';
import { AppText, Button, Card } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

type Problem = PhotoError['kind'] | 'read';

/**
 * Photo of a package's nutrition table → the printed numbers for the food editor. Hidden
 * when the app has no recognition server; nothing is saved until the person saves the form.
 */
export function LabelPhotoCard({ onRead }: { onRead: (label: LabelReading) => void }) {
  const { t } = useTranslation();
  const c = useColors();
  const client = usePhotoClient();
  const read = useReadLabel();
  const [preparing, setPreparing] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);

  const recognize = async (asset: ImagePickerAsset) => {
    setProblem(null);
    setPreparing(true);
    let photo;
    try {
      photo = await preparePhoto(asset.uri);
    } catch {
      setProblem('read');
      return;
    } finally {
      setPreparing(false);
    }
    read.mutate(
      { base64: photo.base64, mimeType: photo.mimeType },
      {
        onSuccess: onRead,
        onError: (error) =>
          setProblem(error instanceof PhotoRequestError ? error.error.kind : 'server'),
      },
    );
  };
  const picker = usePhotoPicker(recognize);

  if (!client.available) return null;
  const busy = preparing || read.isPending;
  const shown = picker.problem ?? problem;
  const message =
    shown === 'nothing_found'
      ? t('food.label.notFound')
      : shown
        ? t(`photo.problems.${shown}`)
        : null;

  return (
    <Card style={styles.card}>
      <AppText variant="heading">{t('food.label.title')}</AppText>
      <AppText variant="caption">{t('food.label.hint')}</AppText>
      <View style={styles.row}>
        <Button
          variant="secondary"
          title={t('food.label.camera')}
          onPress={picker.takePhoto}
          disabled={busy}
          style={styles.flex}
        />
        <Button
          variant="secondary"
          title={t('food.label.gallery')}
          onPress={picker.pickPhoto}
          disabled={busy}
          style={styles.flex}
        />
      </View>
      {busy ? (
        <View style={styles.row} accessibilityLiveRegion="polite">
          <ActivityIndicator />
          <AppText variant="muted">{t('food.label.reading')}</AppText>
        </View>
      ) : null}
      {message ? <AppText style={{ color: c.danger }}>{message}</AppText> : null}
      {shown === 'camera_blocked' ? (
        <Button
          variant="ghost"
          title={t('photo.openSettings')}
          onPress={() => Linking.openSettings()}
        />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  flex: { flex: 1 },
});
