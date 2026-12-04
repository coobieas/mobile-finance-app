import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';

import { shareTextFile } from '../share-file';

/** Saves the backup through the share sheet, where the person chooses where to keep it. */
export function shareBackupFile(text: string, fileName: string, dialogTitle: string) {
  return shareTextFile(text, fileName, {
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
