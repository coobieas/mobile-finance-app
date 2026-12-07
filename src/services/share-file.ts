import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Share } from 'react-native';

/**
 * Opens the share sheet with plain text, for a messenger, notes or e-mail. `subject` becomes
 * the e-mail subject; `dialogTitle` heads Android's chooser.
 */
export async function shareText(
  message: string,
  { subject, dialogTitle }: { subject: string; dialogTitle: string },
): Promise<void> {
  await Share.share({ message, title: subject }, { dialogTitle, subject });
}

/**
 * Writes text to a file in the cache and opens the share sheet, where the person chooses
 * where it goes: Files, Google Drive, a messenger, e-mail.
 */
export async function shareTextFile(
  text: string,
  fileName: string,
  options: { mimeType: string; UTI: string; dialogTitle: string },
): Promise<void> {
  const file = new File(Paths.cache, fileName);
  file.create({ overwrite: true });
  await file.write(text);
  await Sharing.shareAsync(file.uri, options);
}

/** A table for Excel, Numbers or Google Sheets. */
export function shareCsvFile(text: string, fileName: string, dialogTitle: string) {
  return shareTextFile(text, fileName, {
    mimeType: 'text/csv',
    UTI: 'public.comma-separated-values-text',
    dialogTitle,
  });
}
