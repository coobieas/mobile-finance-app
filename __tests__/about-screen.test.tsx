import { fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';

import AboutScreen from '@/app/about';
import ProfileScreen from '@/app/profile';
import { saveProfile } from '@/repositories/profile';
import type { Db } from '@/repositories/types';

import { renderWithApp, TEST_USER } from '../test-utils/render';
import { resetRouterMock } from '../test-utils/router-mock';
import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));
jest.mock('expo-router', () => require('../test-utils/router-mock').routerMock());
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn() }));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { version: '1.0.0' } },
}));

let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  resetRouterMock();
  jest.clearAllMocks();
});

describe('AboutScreen', () => {
  it('says where the data lives, what is sent and where numbers come from', async () => {
    await renderWithApp(<AboutScreen />, db);

    expect(screen.getByText('Версия 1.0.0')).toBeTruthy();
    expect(screen.getByText(/хранятся только на этом телефоне/)).toBeTruthy();
    expect(screen.getByText(/только текст запроса или код/)).toBeTruthy();
    expect(screen.getByText(/лицензия ODbL/)).toBeTruthy();
    expect(screen.getByText(/Миффлина — Сан Жеора/)).toBeTruthy();

    await fireEvent.press(screen.getByText('Сайт Open Food Facts'));
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith('https://world.openfoodfacts.org');
    await fireEvent.press(screen.getByText('Резервная копия'));
    expect(router.push).toHaveBeenCalledWith('/backup');
  });

  it('is linked from the profile', async () => {
    await saveProfile(db, {
      userId: TEST_USER,
      sex: 'female',
      birthDate: '1995-04-10',
      heightCm: 165,
      activityLevel: 'light',
      goal: 'maintain',
      targetKcal: 1900,
      proteinG: 100,
      fatG: 60,
      carbsG: 240,
      macrosCustom: false,
    });
    await renderWithApp(<ProfileScreen />, db);
    await fireEvent.press(await screen.findByText('О приложении'));
    expect(router.push).toHaveBeenCalledWith('/about');
  });
});
