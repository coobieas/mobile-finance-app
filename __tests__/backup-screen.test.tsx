import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import BackupScreen from '@/app/backup';
import OnboardingScreen from '@/app/onboarding';
import ProfileScreen from '@/app/profile';
import { exportBackup } from '@/repositories/backup';
import { addEntry, listEntriesByDate } from '@/repositories/diary';
import { getProfile, saveProfile, type ProfileInput } from '@/repositories/profile';
import type { Db } from '@/repositories/types';
import { pickBackupText, shareBackupFile } from '@/services/backup/files';
import { toLocalDate } from '@/lib/local-date';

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
const profile = (userId: string): ProfileInput => ({
  userId,
  sex: 'female',
  birthDate: '1995-04-10',
  heightCm: 165,
  activityLevel: 'light',
  goal: 'lose',
  targetKcal: 1610,
  proteinG: 120,
  fatG: 50,
  carbsG: 170,
  macrosCustom: false,
});
const omelette = (userId: string) => ({
  userId,
  localDate: '2026-12-03',
  eatenAt: '2026-12-03T07:00:00.000Z',
  meal: 'breakfast' as const,
  foodRef: null,
  name: 'Омлет',
  grams: 150,
  kcal: 230,
  protein: 15,
  fat: 17,
  carbs: 2,
  method: 'manual' as const,
});
let db: Db;

/** A backup file made on another phone with a profile and one diary entry. */
async function otherPhoneBackup(): Promise<string> {
  const other = await createTestDb();
  await saveProfile(other, profile('other-user'));
  await addEntry(other, omelette('other-user'));
  return JSON.stringify(await exportBackup(other, 'other-user'));
}

beforeEach(async () => {
  db = await createTestDb();
  jest.clearAllMocks();
  resetRouterMock();
  share.mockReset().mockResolvedValue(undefined);
  pick.mockReset().mockResolvedValue(null);
});

describe('BackupScreen', () => {
  it('saves all data to a dated file through the share sheet', async () => {
    await addEntry(db, omelette(TEST_USER));
    await renderWithApp(<BackupScreen />, db);

    await fireEvent.press(screen.getByRole('button', { name: 'Сохранить копию' }));

    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    const [text, fileName, title] = share.mock.calls[0] as [string, string, string];
    expect(JSON.parse(text).data.diaryEntries).toEqual([
      expect.objectContaining({ name: 'Омлет' }),
    ]);
    expect(fileName).toBe(`calorie-diary-${toLocalDate()}.json`);
    expect(title).toBe('Сохранить резервную копию');
  });

  it('says when the copy could not be saved', async () => {
    share.mockRejectedValue(new Error('disk full'));
    await renderWithApp(<BackupScreen />, db);
    await fireEvent.press(screen.getByRole('button', { name: 'Сохранить копию' }));
    expect(await screen.findByText(/Не удалось сохранить копию/)).toBeTruthy();
  });

  it('restores a backup from another phone and goes to the diary', async () => {
    pick.mockResolvedValue(await otherPhoneBackup());
    await renderWithApp(<BackupScreen />, db);

    await fireEvent.press(screen.getByText('Выбрать файл копии'));

    expect(await screen.findByText(/записи дневника — 1/)).toBeTruthy();
    expect(screen.getByText('Профиль и норма взяты из копии.')).toBeTruthy();
    expect(await getProfile(db, TEST_USER)).toMatchObject({ targetKcal: 1610 });
    expect(await listEntriesByDate(db, TEST_USER, '2026-12-03')).toHaveLength(1);

    await fireEvent.press(screen.getByText('К дневнику'));
    expect(router.dismissAll).toHaveBeenCalled();
    expect(router.replace).toHaveBeenCalledWith('/');
  });

  it('says when a backup holds nothing new', async () => {
    const file = await otherPhoneBackup();
    pick.mockResolvedValue(file);
    await renderWithApp(<BackupScreen />, db);
    await fireEvent.press(screen.getByText('Выбрать файл копии'));
    await screen.findByText(/записи дневника — 1/);

    await fireEvent.press(screen.getByText('Выбрать файл копии'));
    expect(await screen.findByText(/В копии нет ничего нового/)).toBeTruthy();
  });

  it('refuses a file that is not a backup and changes nothing', async () => {
    pick.mockResolvedValue('{"hello": "world"}');
    await renderWithApp(<BackupScreen />, db);
    await fireEvent.press(screen.getByText('Выбрать файл копии'));
    expect(await screen.findByText(/Это не файл резервной копии/)).toBeTruthy();
    expect(await getProfile(db, TEST_USER)).toBeNull();
  });

  it('says when the picked file cannot be opened, and does nothing when nothing is picked', async () => {
    await renderWithApp(<BackupScreen />, db);
    await fireEvent.press(screen.getByText('Выбрать файл копии'));
    await waitFor(() => expect(pick).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(/Готово/)).toBeNull();

    pick.mockRejectedValue(new Error('permission'));
    await fireEvent.press(screen.getByText('Выбрать файл копии'));
    expect(await screen.findByText(/Не удалось открыть файл/)).toBeTruthy();
  });
});

describe('ways to the backup screen', () => {
  it('is linked from the profile', async () => {
    await saveProfile(db, profile(TEST_USER));
    await renderWithApp(<ProfileScreen />, db);
    await fireEvent.press(await screen.findByText('Резервная копия'));
    expect(router.push).toHaveBeenCalledWith('/backup');
  });

  it('is offered on the first run only', async () => {
    const view = await renderWithApp(<OnboardingScreen />, db);
    await fireEvent.press(await screen.findByText('Уже вели дневник? Восстановить из копии'));
    expect(router.push).toHaveBeenCalledWith('/backup');
    await view.unmount();

    await saveProfile(db, profile(TEST_USER));
    await renderWithApp(<OnboardingScreen />, db);
    await screen.findByText('Расскажите о себе');
    expect(screen.queryByText('Уже вели дневник? Восстановить из копии')).toBeNull();
  });
});
