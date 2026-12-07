import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import BackupScreen from '@/app/backup';
import DiaryScreen from '@/app/index';
import ProfileScreen from '@/app/profile';
import {
  BACKUP_AGAIN_AFTER_DAYS,
  BACKUP_FIRST_AFTER_DAYS,
  BACKUP_SAVED_META_KEY,
  BACKUP_SNOOZE_DAYS,
  BACKUP_SNOOZED_META_KEY,
  backupDue,
  parseSavedAt,
  savedAtAfterRestore,
} from '@/features/backup/reminder';
import { addDays, toLocalDate } from '@/lib/local-date';
import { addEntry, deleteEntry, firstEntryDate } from '@/repositories/diary';
import { getMeta, setMeta } from '@/repositories/meta';
import { saveProfile } from '@/repositories/profile';
import type { Db } from '@/repositories/types';
import { exportBackup } from '@/repositories/backup';
import { pickBackupText, shareBackupFile } from '@/services/backup/files';
import { useSession } from '@/stores/session';

import { renderWithApp, TEST_USER } from '../test-utils/render';
import { resetRouterMock } from '../test-utils/router-mock';
import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));
jest.mock('expo-router', () => require('../test-utils/router-mock').routerMock());
jest.mock('@/services/backup/files', () => ({
  shareBackupFile: jest.fn(),
  pickBackupText: jest.fn(),
}));

const share = shareBackupFile as jest.Mock;
const pick = pickBackupText as jest.Mock;
const REMINDER = /Дневник хранится только на этом телефоне/;
let db: Db;

function entry(localDate: string, userId = TEST_USER) {
  return addEntry(db, {
    userId,
    localDate,
    eatenAt: `${localDate}T09:00:00.000Z`,
    meal: 'breakfast',
    foodRef: null,
    name: 'Каша',
    grams: 200,
    kcal: 300,
    protein: 10,
    fat: 5,
    carbs: 50,
    method: 'manual',
  });
}

beforeEach(async () => {
  db = await createTestDb();
  jest.clearAllMocks();
  resetRouterMock();
  share.mockReset().mockResolvedValue(undefined);
  pick.mockReset().mockResolvedValue(null);
  useSession.setState({ selectedDate: null, deletedEntry: null });
  await saveProfile(db, {
    userId: TEST_USER,
    sex: 'female',
    birthDate: '1990-05-01',
    heightCm: 168,
    activityLevel: 'light',
    goal: 'maintain',
    targetKcal: 1900,
    proteinG: 100,
    fatG: 60,
    carbsG: 240,
    macrosCustom: false,
  });
});

describe('backupDue', () => {
  const today = '2026-12-20';
  const none = { savedAt: null, snoozedOn: null, firstEntryDate: null };

  it('waits for a week of diary before the first reminder', () => {
    expect(backupDue(none, today)).toBe(false);
    const first = (days: number) => ({ ...none, firstEntryDate: addDays(today, -days) });
    expect(backupDue(first(BACKUP_FIRST_AFTER_DAYS - 1), today)).toBe(false);
    expect(backupDue(first(BACKUP_FIRST_AFTER_DAYS), today)).toBe(true);
  });

  it('asks again a month after the last backup', () => {
    const saved = (days: number) => ({
      ...none,
      firstEntryDate: '2026-01-01',
      savedAt: new Date(2026, 11, 20 - days, 12).toISOString(),
    });
    expect(backupDue(saved(0), today)).toBe(false);
    expect(backupDue(saved(BACKUP_AGAIN_AFTER_DAYS - 1), today)).toBe(false);
    expect(backupDue(saved(BACKUP_AGAIN_AFTER_DAYS), today)).toBe(true);
  });

  it('stays quiet for a week after "Позже"', () => {
    const state = { ...none, firstEntryDate: '2026-01-01' };
    expect(backupDue({ ...state, snoozedOn: today }, today)).toBe(false);
    expect(
      backupDue({ ...state, snoozedOn: addDays(today, -(BACKUP_SNOOZE_DAYS - 1)) }, today),
    ).toBe(false);
    expect(backupDue({ ...state, snoozedOn: addDays(today, -BACKUP_SNOOZE_DAYS) }, today)).toBe(
      true,
    );
  });

  it('treats an unreadable stored time as no backup', () => {
    expect(parseSavedAt('вчера')).toBeNull();
    expect(parseSavedAt(null)).toBeNull();
    expect(parseSavedAt('2026-12-01T10:00:00.000Z')?.toISOString()).toBe(
      '2026-12-01T10:00:00.000Z',
    );
    expect(
      backupDue({ savedAt: 'вчера', snoozedOn: null, firstEntryDate: '2026-12-01' }, today),
    ).toBe(true);
  });
});

describe('savedAtAfterRestore', () => {
  const now = new Date('2026-12-20T10:00:00.000Z');

  it('takes the date of a restored file when it is later than the last backup here', () => {
    expect(savedAtAfterRestore(null, '2026-12-01T08:00:00.000Z', now)).toBe(
      '2026-12-01T08:00:00.000Z',
    );
    expect(savedAtAfterRestore('2026-11-01T08:00:00.000Z', '2026-12-01T08:00:00.000Z', now)).toBe(
      '2026-12-01T08:00:00.000Z',
    );
  });

  it('keeps a later backup made here and ignores odd file times', () => {
    expect(
      savedAtAfterRestore('2026-12-10T08:00:00.000Z', '2026-12-01T08:00:00.000Z', now),
    ).toBeNull();
    expect(savedAtAfterRestore(null, 'вчера', now)).toBeNull();
    expect(savedAtAfterRestore(null, '2027-01-01T00:00:00.000Z', now)).toBeNull();
  });
});

describe('firstEntryDate', () => {
  it('is the earliest day with a live entry of this person', async () => {
    expect(await firstEntryDate(db, TEST_USER)).toBeNull();
    const old = await entry('2026-11-02');
    await entry('2026-11-05');
    await entry('2026-10-01', 'someone-else');
    expect(await firstEntryDate(db, TEST_USER)).toBe('2026-11-02');
    await deleteEntry(db, old.id);
    expect(await firstEntryDate(db, TEST_USER)).toBe('2026-11-05');
  });
});

describe('backup reminder on screens', () => {
  it('reminds on today\'s diary and stays away for a week after "Позже"', async () => {
    const today = toLocalDate();
    await entry(addDays(today, -BACKUP_FIRST_AFTER_DAYS));
    await renderWithApp(<DiaryScreen />, db);

    expect(await screen.findByText(REMINDER)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Напомнить о копии через неделю'));
    await waitFor(() => expect(screen.queryByText(REMINDER)).toBeNull());
    expect(await getMeta(db, BACKUP_SNOOZED_META_KEY)).toBe(today);
  });

  it('opens the backup screen from the reminder', async () => {
    await entry(addDays(toLocalDate(), -30));
    await renderWithApp(<DiaryScreen />, db);
    await screen.findByText(REMINDER);
    await fireEvent.press(screen.getByRole('button', { name: 'Сохранить копию' }));
    expect(router.push).toHaveBeenCalledWith('/backup');
  });

  it('shows the reminder on today only', async () => {
    const today = toLocalDate();
    await entry(addDays(today, -10));
    await renderWithApp(<DiaryScreen />, db);
    await screen.findByText(REMINDER);

    await fireEvent.press(screen.getByLabelText('Предыдущий день'));
    await waitFor(() => expect(screen.queryByText(REMINDER)).toBeNull());
  });

  it('notes when the backup was made and stops the reminder', async () => {
    await entry(addDays(toLocalDate(), -40));
    await renderWithApp(<BackupScreen />, db);

    expect(await screen.findByText('Копию на этом телефоне ещё не сохраняли.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Сохранить копию' }));
    expect(await screen.findByText(/^Последняя копия: /)).toBeTruthy();
    const saved = parseSavedAt(await getMeta(db, BACKUP_SAVED_META_KEY));
    expect(saved && Date.now() - saved.getTime()).toBeLessThan(60_000);
  });

  it('marks nothing when the file could not be made', async () => {
    share.mockRejectedValueOnce(new Error('no space'));
    await renderWithApp(<BackupScreen />, db);
    await fireEvent.press(await screen.findByRole('button', { name: 'Сохранить копию' }));
    expect(await screen.findByText('Не удалось сохранить копию. Попробуйте ещё раз.')).toBeTruthy();
    expect(await getMeta(db, BACKUP_SAVED_META_KEY)).toBeNull();
  });

  it('reminds again a month later, naming the day of the last copy', async () => {
    const today = toLocalDate();
    await entry(addDays(today, -90));
    const saved = new Date();
    saved.setDate(saved.getDate() - BACKUP_AGAIN_AFTER_DAYS);
    await setMeta(db, BACKUP_SAVED_META_KEY, saved.toISOString());
    await renderWithApp(<DiaryScreen />, db);
    expect(await screen.findByText(/^Последняя копия сделана .+\. Сохраните новую/)).toBeTruthy();
  });

  it('counts a restored file as the last backup', async () => {
    const exportedAt = new Date();
    exportedAt.setDate(exportedAt.getDate() - 3);
    const other = await createTestDb();
    await saveProfile(other, {
      userId: 'other-user',
      sex: 'male',
      birthDate: '1985-02-02',
      heightCm: 180,
      activityLevel: 'moderate',
      goal: 'maintain',
      targetKcal: 2500,
      proteinG: 120,
      fatG: 80,
      carbsG: 320,
      macrosCustom: false,
    });
    pick.mockResolvedValueOnce(JSON.stringify(await exportBackup(other, 'other-user', exportedAt)));
    await entry(addDays(toLocalDate(), -40));
    await renderWithApp(<BackupScreen />, db);

    await fireEvent.press(await screen.findByText('Выбрать файл копии'));
    expect(await screen.findByText(/^Последняя копия: /)).toBeTruthy();
    expect(await getMeta(db, BACKUP_SAVED_META_KEY)).toBe(exportedAt.toISOString());
  });

  it('shows the state of backups in the profile', async () => {
    await setMeta(db, BACKUP_SAVED_META_KEY, new Date(2026, 11, 5, 14, 30).toISOString());
    await renderWithApp(<ProfileScreen />, db);
    expect(
      await screen.findByText(/^Последняя копия: 5 декабря( 2026 г\.)?, 14:30\.$/),
    ).toBeTruthy();
  });
});
