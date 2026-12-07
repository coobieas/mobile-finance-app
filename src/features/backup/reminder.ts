import { daysBetween, toLocalDate, type LocalDate } from '@/lib/local-date';

/** app_meta key: when a backup file was last made on this device (ISO UTC). Not in backups. */
export const BACKUP_SAVED_META_KEY = 'backup_saved_at';
/** app_meta key: the local day "Позже" was pressed on the reminder. Not in backups. */
export const BACKUP_SNOOZED_META_KEY = 'backup_reminder_snoozed';

/** Days of diary before the first reminder, so a new user is not asked on day one. */
export const BACKUP_FIRST_AFTER_DAYS = 7;
/** Days after the last backup before the next reminder. */
export const BACKUP_AGAIN_AFTER_DAYS = 30;
/** Days "Позже" hides the reminder for. */
export const BACKUP_SNOOZE_DAYS = 7;

export interface BackupState {
  /** When a backup file was last made (ISO UTC), or null. */
  savedAt: string | null;
  /** The local day the reminder was put off, or null. */
  snoozedOn: LocalDate | null;
  /** The earliest day with a diary entry, or null for an empty diary. */
  firstEntryDate: LocalDate | null;
}

/** The stored backup time as a Date, or null when missing or unreadable. */
export function parseSavedAt(value: string | null): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Whether the diary should remind to save a backup: the diary has been kept for
 * BACKUP_FIRST_AFTER_DAYS with no backup yet, or the last one is BACKUP_AGAIN_AFTER_DAYS old,
 * and "Позже" was not pressed in the last BACKUP_SNOOZE_DAYS.
 */
export function backupDue(state: BackupState, today: LocalDate): boolean {
  if (state.snoozedOn && daysBetween(state.snoozedOn, today) < BACKUP_SNOOZE_DAYS) return false;
  const saved = parseSavedAt(state.savedAt);
  if (saved) return daysBetween(toLocalDate(saved), today) >= BACKUP_AGAIN_AFTER_DAYS;
  return (
    state.firstEntryDate != null &&
    daysBetween(state.firstEntryDate, today) >= BACKUP_FIRST_AFTER_DAYS
  );
}

/**
 * The backup time to keep after restoring a file made at `exportedAt`: the phone's data now holds
 * everything in that file, so it counts as a backup unless a later one was made here. Null when
 * nothing changes (the stored one is later, or the file's time is unreadable or in the future).
 */
export function savedAtAfterRestore(
  current: string | null,
  exportedAt: string,
  now: Date = new Date(),
): string | null {
  const exported = parseSavedAt(exportedAt);
  if (!exported || exported.getTime() > now.getTime()) return null;
  const saved = parseSavedAt(current);
  if (saved && saved.getTime() >= exported.getTime()) return null;
  return exported.toISOString();
}
