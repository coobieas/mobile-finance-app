import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import OnboardingScreen from '@/app/onboarding';
import { toLocalDate } from '@/lib/local-date';
import { getProfile, saveProfile } from '@/repositories/profile';
import type { Db } from '@/repositories/types';
import { addWeight, latestWeight } from '@/repositories/weight';

import { renderWithApp, TEST_USER } from '../test-utils/render';
import { resetRouterMock } from '../test-utils/router-mock';
import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));
jest.mock('expo-router', () => require('../test-utils/router-mock').routerMock());

let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  jest.clearAllMocks();
  resetRouterMock();
});

/** Birth date that makes the person exactly `age` years old today. */
function birthDateFor(age: number) {
  const [y, m, d] = toLocalDate().split('-');
  return `${d}.${m}.${Number(y) - age}`;
}

describe('OnboardingScreen', () => {
  it('walks through four steps, shows the norm and saves the profile', async () => {
    await renderWithApp(<OnboardingScreen />, db);

    expect(await screen.findByText('Шаг 1 из 4')).toBeTruthy();
    await fireEvent.press(screen.getByText('Далее'));
    expect(screen.getByText('Выберите пол.')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('Мужской'));
    await fireEvent.changeText(screen.getByLabelText('Дата рождения'), birthDateFor(30));
    await fireEvent.press(screen.getByText('Далее'));

    expect(screen.getByText('Шаг 2 из 4')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Рост, см'), '180');
    await fireEvent.changeText(screen.getByLabelText('Вес, кг'), '80');
    await fireEvent.press(screen.getByText('Далее'));

    await fireEvent.press(screen.getByLabelText('Средняя'));
    await fireEvent.press(screen.getByText('Далее'));

    await fireEvent.press(screen.getByLabelText('Поддерживать вес'));
    await fireEvent.press(screen.getByText('Рассчитать норму'));

    // Mifflin–St Jeor: 10·80 + 6.25·180 − 5·30 + 5 = 1780; × 1.55 = 2759 → 2760.
    expect(screen.getByText('Ваша норма в день')).toBeTruthy();
    expect(screen.getByLabelText('Калории, ккал').props.value).toBe('2760');
    expect(screen.getByText('Базовый обмен: 1780 ккал')).toBeTruthy();

    await fireEvent.press(screen.getByText('Сохранить'));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'));

    expect(await getProfile(db, TEST_USER)).toMatchObject({
      sex: 'male',
      heightCm: 180,
      activityLevel: 'moderate',
      goal: 'maintain',
      targetKcal: 2760,
      macrosCustom: false,
    });
    expect(await latestWeight(db, TEST_USER)).toMatchObject({ weightKg: 80 });
  });

  it('does not let a minor through', async () => {
    await renderWithApp(<OnboardingScreen />, db);
    await fireEvent.press(await screen.findByLabelText('Женский'));
    await fireEvent.changeText(screen.getByLabelText('Дата рождения'), birthDateFor(16));
    await fireEvent.press(screen.getByText('Далее'));
    expect(screen.getByText('Приложение рассчитано на взрослых от 18 лет.')).toBeTruthy();
    expect(screen.getByText('Шаг 1 из 4')).toBeTruthy();
  });

  it('edits an existing profile and keeps a hand-set norm', async () => {
    await saveProfile(db, {
      userId: TEST_USER,
      sex: 'female',
      birthDate: '1995-07-09',
      heightCm: 165,
      activityLevel: 'light',
      goal: 'lose',
      targetKcal: 1700,
      proteinG: 110,
      fatG: 55,
      carbsG: 190,
      macrosCustom: true,
    });
    await addWeight(db, TEST_USER, 62, '2026-11-01');
    (router.canGoBack as jest.Mock).mockReturnValue(true);
    await renderWithApp(<OnboardingScreen />, db);

    expect((await screen.findByLabelText('Дата рождения')).props.value).toBe('09.07.1995');
    await fireEvent.press(screen.getByText('Далее'));
    expect(screen.getByLabelText('Вес, кг').props.value).toBe('62');
    await fireEvent.changeText(screen.getByLabelText('Вес, кг'), '60,5');
    await fireEvent.press(screen.getByText('Далее'));
    await fireEvent.press(screen.getByText('Далее'));
    await fireEvent.press(screen.getByText('Рассчитать норму'));

    expect(screen.getByLabelText('Калории, ккал').props.value).toBe('1700');
    expect(screen.getByText('Вы задали норму вручную.')).toBeTruthy();
    await fireEvent.press(screen.getByText('Сохранить'));

    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(await getProfile(db, TEST_USER)).toMatchObject({ targetKcal: 1700, macrosCustom: true });
    expect(await latestWeight(db, TEST_USER)).toMatchObject({ weightKg: 60.5 });
  });
});
