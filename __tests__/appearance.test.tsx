import { useTheme } from 'expo-router';

import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Appearance, Text } from 'react-native';

import ProfileScreen from '@/app/profile';
import { AppTheme } from '@/features/appearance/AppTheme';
import { isDarkTheme, parseThemePreference, THEME_META_KEY } from '@/features/appearance/model';
import { ThemeChoice } from '@/features/appearance/ThemeChoice';
import { getMeta, setMeta } from '@/repositories/meta';
import { saveProfile } from '@/repositories/profile';
import type { Db } from '@/repositories/types';

import { renderWithApp, TEST_USER } from '../test-utils/render';
import { resetRouterMock } from '../test-utils/router-mock';
import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));
jest.mock('expo-router', () => require('../test-utils/router-mock').routerMock());

let db: Db;
let setColorScheme: jest.SpyInstance;

beforeEach(async () => {
  db = await createTestDb();
  jest.clearAllMocks();
  resetRouterMock();
  setColorScheme = jest.spyOn(Appearance, 'setColorScheme').mockImplementation(() => {});
});

afterEach(() => setColorScheme.mockRestore());

describe('theme preference', () => {
  it('follows the phone unless light or dark was chosen', () => {
    expect(parseThemePreference(null)).toBe('auto');
    expect(parseThemePreference('dark')).toBe('dark');
    expect(parseThemePreference('light')).toBe('light');
    expect(parseThemePreference('purple')).toBe('auto');

    expect(isDarkTheme('auto', true)).toBe(true);
    expect(isDarkTheme('auto', false)).toBe(false);
    expect(isDarkTheme('dark', false)).toBe(true);
    expect(isDarkTheme('light', true)).toBe(false);
  });
});

function Probe() {
  return <Text>{useTheme().dark ? 'тёмная' : 'светлая'}</Text>;
}

describe('AppTheme', () => {
  it('uses the stored choice and hands it to the native side', async () => {
    await setMeta(db, THEME_META_KEY, 'dark');
    await renderWithApp(
      <AppTheme>
        <Probe />
      </AppTheme>,
      db,
    );
    expect(await screen.findByText('тёмная')).toBeTruthy();
    expect(setColorScheme).toHaveBeenCalledWith('dark');
  });

  it('switches as soon as another theme is picked', async () => {
    await setMeta(db, THEME_META_KEY, 'light');
    await renderWithApp(
      <AppTheme>
        <Probe />
        <ThemeChoice />
      </AppTheme>,
      db,
    );
    expect(await screen.findByText('светлая')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Светлая' })).toBeChecked();

    await fireEvent.press(screen.getByRole('radio', { name: 'Тёмная' }));
    expect(await screen.findByText('тёмная')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Тёмная' })).toBeChecked();
    await waitFor(async () => expect(await getMeta(db, THEME_META_KEY)).toBe('dark'));
    expect(setColorScheme).toHaveBeenLastCalledWith('dark');

    await fireEvent.press(screen.getByRole('radio', { name: 'Авто' }));
    await waitFor(async () => expect(await getMeta(db, THEME_META_KEY)).toBe('auto'));
    expect(setColorScheme).toHaveBeenLastCalledWith('auto');
  });
});

describe('theme on the profile', () => {
  it('is offered at the bottom of the profile, following the phone by default', async () => {
    await saveProfile(db, {
      userId: TEST_USER,
      sex: 'female',
      birthDate: '1990-01-01',
      heightCm: 168,
      activityLevel: 'light',
      goal: 'maintain',
      targetKcal: 1900,
      proteinG: 100,
      fatG: 60,
      carbsG: 230,
      macrosCustom: false,
    });
    await renderWithApp(<ProfileScreen />, db);
    expect(await screen.findByText('Оформление')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Авто' })).toBeChecked();
    expect(screen.getByText(/не попадает в резервную копию/)).toBeTruthy();
  });
});
