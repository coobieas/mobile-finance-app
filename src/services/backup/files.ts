import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/**
 * Writes the backup to a file in the cache and opens the share sheet, where the person
 * chooses where to keep it: Files, Google Drive, a messenger, e-mail.
 */
export async function shareBackupFile(
  text: string,
  fileName: string,
  dialogTitle: string,
): Promise<void> {
  const file = new File(Paths.cache, fileName);
  file.create({ overwrite: true });
  await file.write(text);
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/json',
    UTI: 'public.json',
    dialogTitle,
  });
}

/** Text of the file the person picks, or null if they close the picker. */
export async function pickBackupText(): Promise<string | null> {
  // Cloud drives often label JSON as a generic file, so any file can be picked; the
  // contents decide whether it is a backup.
  const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
  const asset = result.canceled ? null : result.assets[0];
  if (!asset) return null;
  return new File(asset.uri).text();
}
