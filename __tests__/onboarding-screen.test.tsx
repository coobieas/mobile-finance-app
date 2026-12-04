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

/** Fills the four steps and opens the result. */
async function reachResult(a: {
  sex: string;
  age: number;
  height: string;
  weight: string;
  activity: string;
  goal: string;
}) {
  await fireEvent.press(await screen.findByLabelText(a.sex));
  await fireEvent.changeText(screen.getByLabelText('Дата рождения'), birthDateFor(a.age));
  await fireEvent.press(screen.getByText('Далее'));
  await fireEvent.changeText(screen.getByLabelText('Рост, см'), a.height);
  await fireEvent.changeText(screen.getByLabelText('Вес, кг'), a.weight);
  await fireEvent.press(screen.getByText('Далее'));
  await fireEvent.press(screen.getByLabelText(a.activity));
  await fireEvent.press(screen.getByText('Далее'));
  await fireEvent.press(screen.getByLabelText(a.goal));
  await fireEvent.press(screen.getByText('Рассчитать норму'));
}

const average = {
  sex: 'Мужской',
  age: 30,
  height: '180',
  weight: '80',
  activity: 'Средняя',
  goal: 'Поддерживать вес',
};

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

  it('takes an optional target weight when losing and checks its direction', async () => {
    await renderWithApp(<OnboardingScreen />, db);
    await fireEvent.press(await screen.findByLabelText('Женский'));
    await fireEvent.changeText(screen.getByLabelText('Дата рождения'), birthDateFor(35));
    await fireEvent.press(screen.getByText('Далее'));
    await fireEvent.changeText(screen.getByLabelText('Рост, см'), '165');
    await fireEvent.changeText(screen.getByLabelText('Вес, кг'), '72');
    await fireEvent.press(screen.getByText('Далее'));
    await fireEvent.press(screen.getByLabelText('Средняя'));
    await fireEvent.press(screen.getByText('Далее'));

    await fireEvent.press(screen.getByLabelText('Поддерживать вес'));
    expect(screen.queryByLabelText('Целевой вес, кг (необязательно)')).toBeNull();
    await fireEvent.press(screen.getByLabelText('Снизить вес'));
    const target = screen.getByLabelText('Целевой вес, кг (необязательно)');
    await fireEvent.changeText(target, '75');
    await fireEvent.press(screen.getByText('Рассчитать норму'));
    expect(
      screen.getByText('Чтобы снизить вес, цель должна быть меньше текущего веса.'),
    ).toBeTruthy();

    await fireEvent.changeText(target, '65,5');
    await fireEvent.press(screen.getByText('Рассчитать норму'));
    await fireEvent.press(screen.getByText('Сохранить'));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'));
    expect(await getProfile(db, TEST_USER)).toMatchObject({ goal: 'lose', targetWeightKg: 65.5 });
  });

  it('drops the target weight when the goal becomes maintaining', async () => {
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
      macrosCustom: false,
      targetWeightKg: 58,
    });
    await addWeight(db, TEST_USER, 62, '2026-11-01');
    (router.canGoBack as jest.Mock).mockReturnValue(true);
    await renderWithApp(<OnboardingScreen />, db);

    await screen.findByLabelText('Дата рождения');
    await fireEvent.press(screen.getByText('Далее'));
    await fireEvent.press(screen.getByText('Далее'));
    await fireEvent.press(screen.getByText('Далее'));
    expect(screen.getByLabelText('Целевой вес, кг (необязательно)').props.value).toBe('58');
    await fireEvent.press(screen.getByLabelText('Поддерживать вес'));
    await fireEvent.press(screen.getByText('Рассчитать норму'));
    await fireEvent.press(screen.getByText('Сохранить'));

    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(await getProfile(db, TEST_USER)).toMatchObject({
      goal: 'maintain',
      targetWeightKg: null,
    });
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

  it('goes back a step and keeps the answers', async () => {
    await renderWithApp(<OnboardingScreen />, db);
    await fireEvent.press(await screen.findByLabelText('Женский'));
    await fireEvent.changeText(screen.getByLabelText('Дата рождения'), birthDateFor(40));
    await fireEvent.press(screen.getByText('Далее'));
    expect(screen.getByText('Шаг 2 из 4')).toBeTruthy();

    await fireEvent.press(screen.getByText('Назад'));
    expect(screen.getByText('Шаг 1 из 4')).toBeTruthy();
    expect(screen.getByLabelText('Дата рождения').props.value).toBe(birthDateFor(40));
    expect(screen.getByLabelText('Женский').props.accessibilityState).toMatchObject({
      checked: true,
    });
  });

  it('lets the person set the norm by hand and return to the calculation', async () => {
    await renderWithApp(<OnboardingScreen />, db);
    await reachResult(average);

    await fireEvent.changeText(screen.getByLabelText('Калории, ккал'), '2500');
    expect(screen.getByText('Вы задали норму вручную.')).toBeTruthy();
    await fireEvent.press(screen.getByText('Вернуть расчётные значения'));
    expect(screen.getByLabelText('Калории, ккал').props.value).toBe('2760');
    expect(screen.queryByText('Вы задали норму вручную.')).toBeNull();

    await fireEvent.changeText(screen.getByLabelText('Белки, г'), '150');
    await fireEvent.press(screen.getByText('Сохранить'));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'));
    expect(await getProfile(db, TEST_USER)).toMatchObject({
      targetKcal: 2760,
      proteinG: 150,
      macrosCustom: true,
    });
  });

  it('refuses an impossible norm', async () => {
    await renderWithApp(<OnboardingScreen />, db);
    await reachResult(average);

    await fireEvent.changeText(screen.getByLabelText('Калории, ккал'), '300');
    await fireEvent.press(screen.getByText('Сохранить'));
    expect(screen.getByText(/калории от 500 до 10 000/)).toBeTruthy();
    expect(await getProfile(db, TEST_USER)).toBeNull();
  });

  it('raises a very low norm to the safe minimum and says so', async () => {
    await renderWithApp(<OnboardingScreen />, db);
    // Mifflin–St Jeor: 10·45 + 6.25·150 − 5·60 − 161 = 926.5; × 1.2 = 1112, minus 17% for weight loss.
    await reachResult({
      sex: 'Женский',
      age: 60,
      height: '150',
      weight: '45',
      activity: 'Минимальная',
      goal: 'Снизить вес',
    });

    expect(screen.getByLabelText('Калории, ккал').props.value).toBe('1200');
    expect(screen.getByText(/поднята до безопасного минимума 1200 ккал/)).toBeTruthy();
  });
});
