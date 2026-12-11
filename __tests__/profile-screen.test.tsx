import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Alert } from 'react-native';

import ProfileScreen from '@/app/profile';
import { formatDayMonth } from '@/lib/format';
import { addDays, toLocalDate } from '@/lib/local-date';
import { getProfile, saveProfile, type ProfileInput } from '@/repositories/profile';
import type { Db } from '@/repositories/types';
import { listWeights, setWeightForDay } from '@/repositories/weight';

import { renderWithApp, TEST_USER } from '../test-utils/render';
import { resetRouterMock } from '../test-utils/router-mock';
import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));
jest.mock('expo-router', () => require('../test-utils/router-mock').routerMock());

let db: Db;
const today = toLocalDate();
const [y, m, d] = today.split('-');

/** A 30-year-old man, 180 cm, moderate activity, maintaining: 80 kg gives 2760 kcal. */
const base: ProfileInput = {
  userId: TEST_USER,
  sex: 'male',
  birthDate: `${Number(y) - 30}-${m}-${d}`,
  heightCm: 180,
  activityLevel: 'moderate',
  goal: 'maintain',
  targetKcal: 2760,
  proteinG: 128,
  fatG: 86,
  carbsG: 369,
  macrosCustom: false,
};

beforeEach(async () => {
  db = await createTestDb();
  jest.clearAllMocks();
  resetRouterMock();
});

describe('ProfileScreen', () => {
  it('shows the norm, the weight trend and the history', async () => {
    await saveProfile(db, base);
    await setWeightForDay(db, TEST_USER, 81, addDays(today, -7));
    await setWeightForDay(db, TEST_USER, 80, today);
    await renderWithApp(<ProfileScreen />, db);

    expect(await screen.findByTestId('profile-kcal')).toHaveTextContent('2760 ккал');
    expect(screen.getByText(/рассчитана по вашим данным/)).toBeTruthy();
    expect(screen.getByText('С первой записи: −1 кг')).toBeTruthy();
    expect(screen.getByText('−1 кг')).toBeTruthy();

    await fireEvent.press(screen.getByText('Изменить данные и норму'));
    expect(router.push).toHaveBeenCalledWith('/onboarding');
    await fireEvent.press(screen.getByText('Мои продукты и рецепты'));
    expect(router.push).toHaveBeenCalledWith('/foods');
  });

  it('explains how the norm is counted, and not for a norm set by hand', async () => {
    await saveProfile(db, base);
    await setWeightForDay(db, TEST_USER, 80, today);
    const first = await renderWithApp(<ProfileScreen />, db);

    await fireEvent.press(await screen.findByText('Как считается норма'));
    expect(
      screen.getByText(
        'Базовый обмен по формуле Миффлина — Сан Жеора (пол, возраст, рост и вес): 1780 ккал.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('С активностью «Средняя» (× 1,55): 2759 ккал в день.')).toBeTruthy();
    expect(
      screen.getByText(
        'Цель «Поддерживать вес»: норма равна расходу, с округлением до 10: 2760 ккал.',
      ),
    ).toBeTruthy();
    expect(
      screen.getByText('Белки: 1,6 г на кг веса, жиры: 28% калорий, углеводы: остальные калории.'),
    ).toBeTruthy();
    await fireEvent.press(screen.getByText('Скрыть расчёт'));
    expect(screen.queryByText(/Базовый обмен/)).toBeNull();
    await first.unmount();

    await saveProfile(db, { ...base, goal: 'lose', targetKcal: 2280 });
    const second = await renderWithApp(<ProfileScreen />, db);
    await fireEvent.press(await screen.findByText('Как считается норма'));
    expect(
      screen.getByText('Цель «Снизить вес» (−17,5%), с округлением до 10: 2280 ккал.'),
    ).toBeTruthy();
    await second.unmount();

    await saveProfile(db, { ...base, targetKcal: 2500, macrosCustom: true });
    await renderWithApp(<ProfileScreen />, db);
    expect(await screen.findByText(/задана вручную/)).toBeTruthy();
    expect(screen.queryByText('Как считается норма')).toBeNull();
  });

  it('counts the change from the very first weighing, beyond the shown history', async () => {
    await saveProfile(db, base);
    await setWeightForDay(db, TEST_USER, 90, addDays(today, -100));
    for (let i = 70; i >= 0; i--) await setWeightForDay(db, TEST_USER, 80, addDays(today, -i));
    await renderWithApp(<ProfileScreen />, db);

    expect(await screen.findByText('С первой записи: −10 кг')).toBeTruthy();
  });

  it('shows how far the target weight is, and when it is reached', async () => {
    await saveProfile(db, { ...base, goal: 'lose', targetWeightKg: 76 });
    await setWeightForDay(db, TEST_USER, 80, today);
    const view = await renderWithApp(<ProfileScreen />, db);
    expect(await screen.findByText('Цель: 76 кг, осталось 4 кг')).toBeTruthy();
    await view.unmount();

    await setWeightForDay(db, TEST_USER, 75.8, today);
    await renderWithApp(<ProfileScreen />, db);
    expect(await screen.findByText('Цель 76 кг достигнута')).toBeTruthy();
  });

  it('shows the share of the way to the target since the first weighing', async () => {
    await saveProfile(db, { ...base, goal: 'lose', targetWeightKg: 72 });
    await setWeightForDay(db, TEST_USER, 82, addDays(today, -30));
    await setWeightForDay(db, TEST_USER, 78, today);
    await renderWithApp(<ProfileScreen />, db);

    expect(await screen.findByText('Цель: 72 кг, осталось 6 кг')).toBeTruthy();
    const done = screen.getByTestId('weight-goal-done');
    expect(done.props.accessibilityLabel).toBe('Пройдено 40% пути от первого взвешивания (82 кг)');
    expect(done).toHaveTextContent('Пройдено 40% пути от первого взвешивания (82 кг)');
  });

  it('logs a new weight and recalculates a calculated norm', async () => {
    await saveProfile(db, base);
    await setWeightForDay(db, TEST_USER, 80, addDays(today, -1));
    await renderWithApp(<ProfileScreen />, db);

    await fireEvent.changeText(await screen.findByLabelText('Вес сегодня, кг'), '76');
    await fireEvent.press(screen.getByText('Записать'));

    expect(await screen.findByText('Вес записан, норма пересчитана: 2700 ккал.')).toBeTruthy();
    expect(await getProfile(db, TEST_USER)).toMatchObject({
      targetKcal: 2700,
      macrosCustom: false,
    });
    expect((await listWeights(db, TEST_USER)).map((w) => w.weightKg)).toEqual([76, 80]);
    await waitFor(() => expect(screen.getByTestId('profile-kcal')).toHaveTextContent('2700 ккал'));
  });

  it('logs a forgotten weighing for an earlier day and leaves the norm to the latest one', async () => {
    await saveProfile(db, base);
    await setWeightForDay(db, TEST_USER, 80, today);
    await renderWithApp(<ProfileScreen />, db);

    await fireEvent.press(await screen.findByText('Записать за другой день'));
    expect(screen.getByTestId('weight-day')).toHaveTextContent(/^Вчера/);
    const next = screen.getByRole('button', { name: 'Следующий день' });
    await fireEvent.press(next);
    expect(screen.getByTestId('weight-day')).toHaveTextContent(/^Сегодня/);
    // No weighing in the future.
    expect(screen.getByRole('button', { name: 'Следующий день' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Предыдущий день' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Предыдущий день' }));

    await fireEvent.changeText(screen.getByLabelText('Вес в этот день, кг'), '79,4');
    await fireEvent.press(screen.getByText('Записать'));
    const day = formatDayMonth(addDays(today, -2), today, 'ru');
    expect(
      await screen.findByText(`Вес за ${day} записан. Норма считается по последнему взвешиванию.`),
    ).toBeTruthy();
    expect(await listWeights(db, TEST_USER)).toEqual([
      expect.objectContaining({ localDate: today, weightKg: 80 }),
      expect.objectContaining({ localDate: addDays(today, -2), weightKg: 79.4 }),
    ]);
    expect(await getProfile(db, TEST_USER)).toMatchObject({ targetKcal: base.targetKcal });
  });

  it('recalculates the norm when the earlier day is the latest weighing', async () => {
    await saveProfile(db, base);
    await renderWithApp(<ProfileScreen />, db);

    await fireEvent.press(await screen.findByText('Записать за другой день'));
    await fireEvent.changeText(screen.getByLabelText('Вес в этот день, кг'), '76');
    await fireEvent.press(screen.getByText('Записать'));
    expect(await screen.findByText('Вес записан, норма пересчитана: 2700 ккал.')).toBeTruthy();
    expect(await listWeights(db, TEST_USER)).toEqual([
      expect.objectContaining({ localDate: addDays(today, -1), weightKg: 76 }),
    ]);
  });

  it('shows the BMI of the latest weighing with its WHO class', async () => {
    await saveProfile(db, base);
    await setWeightForDay(db, TEST_USER, 80, today);
    await renderWithApp(<ProfileScreen />, db);
    // 80 / 1.8² = 24.7
    expect(await screen.findByText('ИМТ 24,7: нормальный вес по классификации ВОЗ')).toBeTruthy();
    expect(screen.getByText(/не отличает мышцы от жира/)).toBeTruthy();
  });

  it('shows no BMI under 20, where WHO uses charts by age', async () => {
    await saveProfile(db, { ...base, birthDate: `${Number(y) - 19}-${m}-${d}` });
    await setWeightForDay(db, TEST_USER, 80, today);
    await renderWithApp(<ProfileScreen />, db);
    expect((await screen.findAllByText('80 кг')).length).toBeGreaterThan(0);
    expect(screen.queryByText(/^ИМТ/)).toBeNull();
  });

  it('keeps a hand-set norm when the weight changes', async () => {
    await saveProfile(db, { ...base, targetKcal: 2000, macrosCustom: true });
    await renderWithApp(<ProfileScreen />, db);

    expect(await screen.findByText(/задана вручную/)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Вес сегодня, кг'), '76');
    await fireEvent.press(screen.getByText('Записать'));
    expect(await screen.findByText('Вес записан.')).toBeTruthy();
    expect(await getProfile(db, TEST_USER)).toMatchObject({ targetKcal: 2000 });
  });

  it('rejects an impossible weight', async () => {
    await saveProfile(db, base);
    await renderWithApp(<ProfileScreen />, db);
    await fireEvent.changeText(await screen.findByLabelText('Вес сегодня, кг'), '7,6');
    await fireEvent.press(screen.getByText('Записать'));
    expect(screen.getByText('Укажите вес от 35 до 300 кг.')).toBeTruthy();
    expect(await listWeights(db, TEST_USER)).toEqual([]);
  });

  it('deletes a weighing after confirmation', async () => {
    await saveProfile(db, base);
    await setWeightForDay(db, TEST_USER, 80, today);
    const alert = jest.spyOn(Alert, 'alert');
    await renderWithApp(<ProfileScreen />, db);

    await fireEvent.press(await screen.findByLabelText('Удалить запись веса'));
    alert.mock.calls[0][2]![1].onPress!();
    await waitFor(async () => expect(await listWeights(db, TEST_USER)).toEqual([]));
    expect(await screen.findByText('Вес ещё не записан.')).toBeTruthy();
  });
});
