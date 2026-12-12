import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import StatsScreen from '@/app/stats';
import { weekStart } from '@/features/stats/model';
import { formatDayMonth, weekdayName } from '@/lib/format';
import { addDays, fromLocalDate, toLocalDate } from '@/lib/local-date';
import { addActivity, deleteActivity } from '@/repositories/activity';
import { addEntry } from '@/repositories/diary';
import { setMeasurementsForDay } from '@/repositories/measurements';
import { saveProfile, setActivityToTarget, setWaterGoal } from '@/repositories/profile';
import type { Db } from '@/repositories/types';
import { addWater } from '@/repositories/water';
import { setWeightForDay } from '@/repositories/weight';
import { useSession } from '@/stores/session';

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
  await saveProfile(db, {
    userId: TEST_USER,
    sex: 'female',
    birthDate: '1990-01-01',
    heightCm: 168,
    activityLevel: 'light',
    goal: 'lose',
    targetKcal: 2000,
    proteinG: 110,
    fatG: 60,
    carbsG: 220,
    macrosCustom: false,
  });
});

function entry(localDate: string, kcal: number) {
  return addEntry(db, {
    userId: TEST_USER,
    localDate,
    eatenAt: new Date().toISOString(),
    meal: 'lunch',
    foodRef: null,
    name: 'Обед',
    grams: null,
    kcal,
    protein: 100,
    fat: 50,
    carbs: 200,
    method: 'manual',
  });
}

describe('StatsScreen', () => {
  it('shows the streak of days with entries and the record', async () => {
    const today = toLocalDate();
    for (const back of [1, 2, 3, 10, 11, 12, 13, 14]) await entry(addDays(today, -back), 1800);
    await renderWithApp(<StatsScreen />, db);

    expect(await screen.findByTestId('streak-current')).toHaveTextContent('3');
    expect(screen.getByTestId('streak-best')).toHaveTextContent('5');
    expect(
      screen.getByLabelText(
        'Записи без пропусков: сейчас 3, рекорд за год 5. ' +
          'Дней подряд, в которые в дневнике есть хотя бы одна запись.',
      ),
    ).toBeTruthy();
    expect(screen.getByText(/Сегодня записей ещё нет/)).toBeTruthy();
  });

  it('leaves the streak out until there is a first entry', async () => {
    await renderWithApp(<StatsScreen />, db);
    expect(await screen.findByText('За этот период в дневнике пока нет записей.')).toBeTruthy();
    expect(screen.queryByText('Записи без пропусков')).toBeNull();
  });

  it('shows the average of finished days against the target, and every day', async () => {
    const today = toLocalDate();
    await entry(addDays(today, -1), 1700);
    await entry(addDays(today, -3), 1900);
    await entry(today, 400); // today is not finished, so it is left out of the average
    await renderWithApp(<StatsScreen />, db);

    expect(await screen.findByTestId('average-kcal')).toHaveTextContent('1800 ккал');
    expect(screen.getByText('Норма 2000 ккал · на 200 ккал меньше нормы')).toBeTruthy();
    expect(screen.getByText('Дней с записями: 3 из 7')).toBeTruthy();
    expect(screen.getByText(/Учтены законченные дни с записями: 2\./)).toBeTruthy();
    expect(screen.getByLabelText('Сегодня: 400 ккал')).toBeTruthy();
    expect(screen.getByLabelText('Вчера: 1700 ккал')).toBeTruthy();
    expect(screen.getAllByLabelText(/: нет записей$/)).toHaveLength(4);
    expect(screen.queryByText(/к норме не прибавляются/)).toBeNull();
  });

  it('shows protein, fat or carbs by day against their targets', async () => {
    const today = toLocalDate();
    await entry(addDays(today, -1), 1700);
    await renderWithApp(<StatsScreen />, db);

    expect(await screen.findByLabelText('Вчера: 1700 ккал')).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: 'Белки по дням' }));
    expect(await screen.findByLabelText('Вчера: 100 г белков')).toBeTruthy();
    expect(screen.getByText('100 г')).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: 'Углеводы по дням' }));
    expect(await screen.findByLabelText('Вчера: 200 г углеводов')).toBeTruthy();
    // The period average above stays in calories.
    expect(screen.getByTestId('average-kcal')).toHaveTextContent('1700 ккал');
  });

  describe('this week', () => {
    beforeEach(() => {
      // Only the clock is fake: Wednesday, 9 December 2026, noon.
      jest.useFakeTimers({
        now: new Date(2026, 11, 9, 12, 0),
        doNotFake: [
          'hrtime',
          'nextTick',
          'performance',
          'queueMicrotask',
          'requestAnimationFrame',
          'cancelAnimationFrame',
          'requestIdleCallback',
          'cancelIdleCallback',
          'setImmediate',
          'clearImmediate',
          'setInterval',
          'clearInterval',
          'setTimeout',
          'clearTimeout',
        ],
      });
    });
    afterEach(() => {
      jest.useRealTimers();
    });

    it('adds up the week from Monday against seven days of the norm', async () => {
      await entry('2026-12-06', 3000); // last Sunday: another week
      await entry('2026-12-07', 2100);
      await entry('2026-12-09', 450);
      await renderWithApp(<StatsScreen />, db);

      expect(
        await screen.findByLabelText(
          'Эта неделя, с 7 декабря по 13 декабря: съедено 2550 из 14000 ккал',
        ),
      ).toBeTruthy();
      expect(
        screen.getByText('До конца недели в пределах нормы осталось 11450 ккал.'),
      ).toBeTruthy();
      expect(screen.getByText(/^Дней без записей на этой неделе: 1\./)).toBeTruthy();
    });

    it('says when the week is over the norm, and is hidden for an empty week', async () => {
      await entry('2026-12-04', 2000);
      const empty = await renderWithApp(<StatsScreen />, db);
      expect(await screen.findByTestId('average-kcal')).toBeTruthy();
      expect(screen.queryByText('Эта неделя')).toBeNull();
      await empty.unmount();

      for (const date of ['2026-12-07', '2026-12-08', '2026-12-09']) await entry(date, 5000);
      await renderWithApp(<StatsScreen />, db);
      expect(await screen.findByText('Недельная норма превышена на 1000 ккал.')).toBeTruthy();
      expect(screen.queryByText(/Дней без записей на этой неделе/)).toBeNull();
    });
  });

  it('shows when eating usually starts and ends', async () => {
    const today = toLocalDate();
    for (const back of [1, 2, 3]) {
      const day = addDays(today, -back);
      for (const hour of [8, 13, 20]) {
        const eaten = fromLocalDate(day);
        eaten.setHours(hour, 0, 0, 0);
        await addEntry(
          db,
          {
            userId: TEST_USER,
            localDate: day,
            eatenAt: eaten.toISOString(),
            meal: 'lunch',
            foodRef: null,
            name: 'Еда',
            grams: null,
            kcal: 500,
            protein: 20,
            fat: 20,
            carbs: 50,
            method: 'manual',
          },
          eaten,
        );
      }
    }
    await renderWithApp(<StatsScreen />, db);

    expect(
      await screen.findByLabelText(
        'Когда вы едите: в среднем первая запись в 08:00, последняя в 20:00. ' +
          'Окно питания 12 ч 0 мин, перерыв на ночь около 12 ч 0 мин.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('08:00 – 20:00')).toBeTruthy();
    expect(screen.getByText(/учтено дней: 3\)/)).toBeTruthy();
  });

  it('shows where the calories come from, against EFSA ranges', async () => {
    const today = toLocalDate();
    await entry(addDays(today, -1), 1650);
    await renderWithApp(<StatsScreen />, db);

    expect(
      await screen.findByLabelText('Откуда калории: белки 24%, жиры 27%, углеводы 49%'),
    ).toBeTruthy();
    expect(screen.getByText('Белки: 24%')).toBeTruthy();
    expect(screen.getByText('Жиры: 27%')).toBeTruthy();
    expect(screen.getByText('Углеводы: 49%')).toBeTruthy();
    expect(screen.getByText('EFSA 20–35%')).toBeTruthy();
    expect(screen.getByText('EFSA 45–60%')).toBeTruthy();
    expect(screen.queryByText(/ориентира/)).toBeNull();
  });

  it('shows protein per kg of the latest weight against the EFSA adult intake', async () => {
    const today = toLocalDate();
    await entry(addDays(today, -1), 1650);
    await setWeightForDay(db, TEST_USER, 90, addDays(today, -20));
    await setWeightForDay(db, TEST_USER, 80, addDays(today, -2));
    const first = await renderWithApp(<StatsScreen />, db);

    expect(await screen.findByText('Белки: 24%, 1,3 г/кг')).toBeTruthy();
    expect(screen.getByText('EFSA 0,83 г/кг')).toBeTruthy();
    expect(screen.queryByText(/ориентира/)).toBeNull();
    await first.unmount();

    await setWeightForDay(db, TEST_USER, 125, today);
    await renderWithApp(<StatsScreen />, db);
    expect(await screen.findByText('Белки: 24%, 0,8 г/кг, ниже ориентира')).toBeTruthy();
  });

  it('leaves protein per kg out for teenagers, whose intakes differ by age', async () => {
    const today = toLocalDate();
    await saveProfile(db, {
      userId: TEST_USER,
      sex: 'male',
      birthDate: addDays(today, -16 * 366),
      heightCm: 170,
      activityLevel: 'light',
      goal: 'maintain',
      targetKcal: 2400,
      proteinG: 90,
      fatG: 80,
      carbsG: 300,
      macrosCustom: false,
    });
    await entry(addDays(today, -1), 1650);
    await setWeightForDay(db, TEST_USER, 60, addDays(today, -2));
    await renderWithApp(<StatsScreen />, db);

    expect(await screen.findByText('Белки: 24%')).toBeTruthy();
    expect(screen.queryByText(/г\/кг/)).toBeNull();
  });

  it('says when a share is outside the EFSA range, and waits for a finished day', async () => {
    const today = toLocalDate();
    await addEntry(db, {
      userId: TEST_USER,
      localDate: today,
      eatenAt: new Date().toISOString(),
      meal: 'lunch',
      foodRef: null,
      name: 'Сегодня',
      grams: null,
      kcal: 500,
      protein: 10,
      fat: 10,
      carbs: 10,
      method: 'manual',
    });
    const first = await renderWithApp(<StatsScreen />, db);
    expect(
      await screen.findByText('Средние появятся, когда закончится первый день с записями.'),
    ).toBeTruthy();
    expect(screen.queryByText('Откуда калории')).toBeNull();
    await first.unmount();

    await addEntry(db, {
      userId: TEST_USER,
      localDate: addDays(today, -1),
      eatenAt: new Date().toISOString(),
      meal: 'dinner',
      foodRef: null,
      name: 'Сыр и орехи',
      grams: null,
      kcal: 1000,
      protein: 40,
      fat: 80,
      carbs: 30,
      method: 'manual',
    });
    await renderWithApp(<StatsScreen />, db);
    // 160 + 720 + 120 = 1000 kcal.
    expect(await screen.findByText('Жиры: 72%, выше ориентира')).toBeTruthy();
    expect(screen.getByText('Углеводы: 12%, ниже ориентира')).toBeTruthy();
  });

  it('lists the foods that gave the most calories in the period', async () => {
    const today = toLocalDate();
    const log = (localDate: string, name: string, kcal: number, foodRef: string | null) =>
      addEntry(db, {
        userId: TEST_USER,
        localDate,
        eatenAt: new Date().toISOString(),
        meal: 'dinner',
        foodRef,
        name,
        grams: 200,
        kcal,
        protein: 10,
        fat: 5,
        carbs: 30,
        method: 'search',
      });
    await log(addDays(today, -2), 'Гречка', 300, 'food:buckwheat');
    await log(today, 'Гречка', 300, 'food:buckwheat');
    await log(today, 'Йогурт', 150, 'food:yogurt');
    await log(addDays(today, -1), 'Пицца', 1000, null);
    await log(addDays(today, -20), 'Торт', 5000, null); // outside the 7 days
    await renderWithApp(<StatsScreen />, db);

    expect(await screen.findByText('Больше всего калорий')).toBeTruthy();
    const rows = screen.getAllByTestId('top-food');
    expect(rows.map((r) => r.props.accessibilityLabel)).toEqual([
      'Пицца: 1000 ккал, 57% калорий за период, записей: 1',
      'Гречка: 600 ккал, 34% калорий за период, записей: 2',
      'Йогурт: 150 ккал, 9% калорий за период, записей: 1',
    ]);
    expect(screen.getByText('600 ккал · 34%')).toBeTruthy();
    expect(screen.getAllByTestId('meal-share').map((r) => r.props.accessibilityLabel)).toEqual([
      'Завтрак: 0 ккал, 0% калорий за период',
      'Обед: 0 ккал, 0% калорий за период',
      'Ужин: 1750 ккал, 100% калорий за период',
      'Перекус: 0 ккал, 0% калорий за период',
    ]);

    await fireEvent.press(screen.getByText('30 дней'));
    await waitFor(() =>
      expect(screen.getAllByTestId('top-food')[0]).toHaveProp(
        'accessibilityLabel',
        'Торт: 5000 ккал, 74% калорий за период, записей: 1',
      ),
    );
  });

  it('lists the foods that gave the most protein when asked', async () => {
    const today = toLocalDate();
    const log = (name: string, kcal: number, protein: number, foodRef: string | null) =>
      addEntry(db, {
        userId: TEST_USER,
        localDate: today,
        eatenAt: new Date().toISOString(),
        meal: 'lunch',
        foodRef,
        name,
        grams: 200,
        kcal,
        protein,
        fat: 5,
        carbs: 30,
        method: 'search',
      });
    await log('Пицца', 1000, 12.5, null);
    await log('Творог 5%', 242, 34, 'food:curd');
    await log('Творог 5%', 121, 17, 'food:curd');
    await renderWithApp(<StatsScreen />, db);

    expect(await screen.findByText('Больше всего калорий')).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: 'Больше всего белка' }));
    expect(screen.getByText('Больше всего белка')).toBeTruthy();
    expect(screen.getAllByTestId('top-food').map((r) => r.props.accessibilityLabel)).toEqual([
      'Творог 5%: 51 г белка, 80% белка за период, записей: 2',
      'Пицца: 12,5 г белка, 20% белка за период, записей: 1',
    ]);
    expect(screen.getByText('51 г · 80%')).toBeTruthy();
  });

  it('says that burned calories are not added here when the diary adds them', async () => {
    await entry(addDays(toLocalDate(), -1), 1700);
    await setActivityToTarget(db, TEST_USER, true);
    await renderWithApp(<StatsScreen />, db);
    expect(
      await screen.findByText('Сожжённые на тренировках калории здесь к норме не прибавляются.'),
    ).toBeTruthy();
  });

  it('shows the average water of finished days and the days that reached the goal', async () => {
    const today = toLocalDate();
    await setWaterGoal(db, TEST_USER, 1600);
    await addWater(db, TEST_USER, addDays(today, -1), 1000);
    await addWater(db, TEST_USER, addDays(today, -1), 750);
    await addWater(db, TEST_USER, addDays(today, -2), 1250);
    await addWater(db, TEST_USER, today, 1600);
    await addWater(db, TEST_USER, addDays(today, -9), 3000); // before the 7 days
    await renderWithApp(<StatsScreen />, db);

    // (1750 + 1250) / 2 finished days; today counts only for the goal.
    expect(await screen.findByLabelText('Вода в среднем за день: 1,5 л')).toBeTruthy();
    expect(screen.getByText('Дней с выполненной целью (1,6 л): 2 из 7')).toBeTruthy();
    expect(screen.getByText(/Учтены полные дни с водой: 2\./)).toBeTruthy();
    expect(screen.getByText('Дней с водой: 3 из 7')).toBeTruthy();
    expect(screen.queryByText('Поставить цель по воде')).toBeNull();

    await fireEvent.press(screen.getByRole('radio', { name: '30 дней' }));
    expect(await screen.findByLabelText('Вода в среднем за день: 2 л')).toBeTruthy();
    expect(screen.getByText('Дней с выполненной целью (1,6 л): 3 из 30')).toBeTruthy();
  });

  it('waits for a finished day before averaging water, and offers a goal', async () => {
    await addWater(db, TEST_USER, toLocalDate(), 500);
    await renderWithApp(<StatsScreen />, db);

    expect(
      await screen.findByText('Среднее появится, когда закончится первый день с водой.'),
    ).toBeTruthy();
    expect(screen.getByText('Дней с водой: 1 из 7')).toBeTruthy();
    await fireEvent.press(screen.getByText('Поставить цель по воде'));
    expect(router.push).toHaveBeenCalledWith('/water-goal');
  });

  it('shows nothing about water to people who do not log it', async () => {
    await entry(addDays(toLocalDate(), -1), 1800);
    await renderWithApp(<StatsScreen />, db);
    expect(await screen.findByTestId('average-kcal')).toBeTruthy();
    expect(screen.queryByTestId('water-stats')).toBeNull();
  });

  it('sums the activity of the period and averages the days with it', async () => {
    const today = toLocalDate();
    await addActivity(db, TEST_USER, today, { name: 'Бег', kcal: 300, minutes: 30 });
    await addActivity(db, TEST_USER, today, { name: 'Йога', kcal: 100, minutes: null });
    await addActivity(db, TEST_USER, addDays(today, -3), { name: 'Бег', kcal: 250, minutes: 25 });
    const gone = await addActivity(db, TEST_USER, addDays(today, -2), {
      name: 'Плавание',
      kcal: 500,
      minutes: 40,
    });
    await deleteActivity(db, gone.id);
    await addActivity(db, TEST_USER, addDays(today, -20), { name: 'Бег', kcal: 350, minutes: 35 });
    await renderWithApp(<StatsScreen />, db);

    expect(await screen.findByLabelText('Активность за период: сожжено 650 ккал')).toBeTruthy();
    expect(screen.getByText('Дней с тренировками: 2 из 7')).toBeTruthy();
    expect(screen.getByText('В среднем за день с тренировкой: 325 ккал')).toBeTruthy();

    await fireEvent.press(screen.getByRole('radio', { name: '30 дней' }));
    expect(await screen.findByLabelText('Активность за период: сожжено 1000 ккал')).toBeTruthy();
    expect(screen.getByText('Дней с тренировками: 3 из 30')).toBeTruthy();
    expect(screen.getByText('В среднем за день с тренировкой: 333 ккал')).toBeTruthy();
  });

  it('names the lightest and heaviest days of the period', async () => {
    const today = toLocalDate();
    await entry(addDays(today, -1), 1700);
    await entry(addDays(today, -2), 2300);
    await entry(addDays(today, -3), 1500);
    await entry(today, 400);
    await renderWithApp(<StatsScreen />, db);
    const day = (n: number) => formatDayMonth(addDays(today, -n), today, 'ru');
    expect(await screen.findByTestId('kcal-range')).toHaveTextContent(
      `Меньше всего: 1500 ккал (${day(3)}), больше всего: 2300 ккал (${day(2)})`,
    );
  });

  it('shows how the measurements changed in the period', async () => {
    const today = toLocalDate();
    const cm = (waistCm: number | null, hipsCm: number | null) => ({
      waistCm,
      hipsCm,
      chestCm: null,
    });
    await setMeasurementsForDay(db, TEST_USER, addDays(today, -40), cm(90, 100));
    await setMeasurementsForDay(db, TEST_USER, addDays(today, -6), cm(86.5, 99));
    await setMeasurementsForDay(db, TEST_USER, addDays(today, -1), cm(85, null));
    await renderWithApp(<StatsScreen />, db);

    expect(await screen.findByText('Талия: −1,5 см')).toBeTruthy();
    // Hips were measured once in these 7 days.
    expect(screen.queryByText(/^Бёдра:/)).toBeNull();
    await fireEvent.press(screen.getByText('Объёмы тела'));
    expect(router.push).toHaveBeenCalledWith('/measurements');

    await fireEvent.press(screen.getByRole('radio', { name: '90 дней' }));
    expect(await screen.findByText('Талия: −5 см')).toBeTruthy();
    expect(screen.getByText('Бёдра: −1 см')).toBeTruthy();
  });

  it('shows no measurements card without two measurements in the period', async () => {
    await entry(addDays(toLocalDate(), -1), 1800);
    await setMeasurementsForDay(db, TEST_USER, addDays(toLocalDate(), -2), {
      waistCm: 80,
      hipsCm: null,
      chestCm: null,
    });
    await renderWithApp(<StatsScreen />, db);
    expect(await screen.findByTestId('average-kcal')).toBeTruthy();
    expect(screen.queryByTestId('measure-stats')).toBeNull();
  });

  it('shows nothing about activity to people who do not log it', async () => {
    await entry(addDays(toLocalDate(), -1), 1800);
    await renderWithApp(<StatsScreen />, db);
    expect(await screen.findByTestId('average-kcal')).toBeTruthy();
    expect(screen.queryByTestId('activity-stats')).toBeNull();
  });

  it('switches to 30 days', async () => {
    await entry(addDays(toLocalDate(), -20), 2300);
    await renderWithApp(<StatsScreen />, db);

    expect(
      await screen.findByText('Средние появятся, когда закончится первый день с записями.'),
    ).toBeTruthy();
    await fireEvent.press(screen.getByText('30 дней'));
    expect(await screen.findByText('Дней с записями: 1 из 30')).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('average-kcal')).toHaveTextContent('2300 ккал'));
    expect(screen.getByText(/на 300 ккал больше нормы/)).toBeTruthy();
  });

  it('covers three months with 90 days, weight included', async () => {
    const today = toLocalDate();
    await entry(addDays(today, -75), 1700);
    await entry(addDays(today, -10), 2100);
    await setWeightForDay(db, TEST_USER, 82, addDays(today, -80));
    await setWeightForDay(db, TEST_USER, 79.5, addDays(today, -3));
    await renderWithApp(<StatsScreen />, db);

    await fireEvent.press(await screen.findByRole('radio', { name: '30 дней' }));
    expect(await screen.findByText('Дней с записями: 1 из 30')).toBeTruthy();
    expect(
      screen.getByText('График появится, когда за период будет хотя бы два взвешивания.'),
    ).toBeTruthy();

    await fireEvent.press(screen.getByRole('radio', { name: '90 дней' }));
    expect(await screen.findByText('Дней с записями: 2 из 90')).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('average-kcal')).toHaveTextContent('1900 ккал'));
    expect(await screen.findByText('За период: −2,5 кг')).toBeTruthy();
    expect(screen.getAllByLabelText(/: нет записей$/)).toHaveLength(88);
  });

  it('compares days of the week for 30 and 90 days', async () => {
    const today = toLocalDate();
    const yesterday = addDays(today, -1);
    const before = addDays(today, -2);
    await entry(yesterday, 1800);
    await entry(before, 2200);
    await entry(addDays(yesterday, -7), 2000);
    await renderWithApp(<StatsScreen />, db);

    expect(await screen.findByTestId('average-kcal')).toBeTruthy();
    expect(screen.queryByText('По дням недели')).toBeNull();

    await fireEvent.press(screen.getByRole('radio', { name: '30 дней' }));
    expect(await screen.findByText('По дням недели')).toBeTruthy();
    expect(screen.getAllByTestId('weekday-average')).toHaveLength(7);
    const name = (date: string) => weekdayName(fromLocalDate(date).getDay(), 'ru', 'long');
    // The 7 days stay on screen until the 30 days load, so wait for the new numbers.
    expect(
      await screen.findByLabelText(`${name(yesterday)}: в среднем 1900 ккал, дней с записями: 2`),
    ).toBeTruthy();
    expect(
      screen.getByLabelText(`${name(before)}: в среднем 2200 ккал, дней с записями: 1`),
    ).toBeTruthy();
    expect(screen.getByLabelText(`${name(today)}: нет законченных дней с записями`)).toBeTruthy();
  });

  it('compares the average with the days before the period', async () => {
    const today = toLocalDate();
    await entry(addDays(today, -1), 1800);
    await entry(addDays(today, -8), 2000);
    await entry(addDays(today, -9), 2000);
    await renderWithApp(<StatsScreen />, db);

    expect(await screen.findByTestId('previous-period')).toHaveTextContent(
      'За предыдущие 7 дней — 2000 ккал в среднем, сейчас на 200 ккал меньше.',
    );

    // For 30 days, all three days are in the period and nothing comes before it.
    await fireEvent.press(screen.getByRole('radio', { name: '30 дней' }));
    await waitFor(() => expect(screen.getByTestId('average-kcal')).toHaveTextContent('1933 ккал'));
    expect(screen.queryByTestId('previous-period')).toBeNull();
  });

  it('shows calories by calendar week for 30 and 90 days', async () => {
    const today = toLocalDate();
    const lastWeek = addDays(weekStart(today), -3); // a Friday of last week
    const twoWeeksAgo = addDays(weekStart(today), -10);
    await entry(lastWeek, 1800);
    await entry(addDays(lastWeek, -1), 2200);
    await entry(twoWeeksAgo, 2500);
    await renderWithApp(<StatsScreen />, db);

    // From Friday on, last week's Friday is out of the 7 days, so the period may be empty.
    await waitFor(() =>
      expect(
        screen.queryByTestId('average-kcal') ??
          screen.queryByText('За этот период в дневнике пока нет записей.'),
      ).toBeTruthy(),
    );
    expect(screen.queryByText('По неделям')).toBeNull();

    await fireEvent.press(screen.getByRole('radio', { name: '30 дней' }));
    expect(await screen.findByText('По неделям')).toBeTruthy();
    const span = (from: string) =>
      `Неделя с ${formatDayMonth(from, today, 'ru')} по ${formatDayMonth(addDays(from, 6), today, 'ru')}`;
    expect(
      await screen.findByLabelText(
        `${span(weekStart(lastWeek))}: в среднем 2000 ккал, дней с записями: 2`,
      ),
    ).toBeTruthy();
    expect(
      screen.getByLabelText(
        `${span(weekStart(twoWeeksAgo))}: в среднем 2500 ккал, дней с записями: 1`,
      ),
    ).toBeTruthy();
    // Newest week first; the 30 days reach into five or six calendar weeks.
    const rows = screen.getAllByTestId('week-average');
    expect(rows.length).toBeGreaterThanOrEqual(5);
    expect(rows[0].props.accessibilityLabel).toMatch(
      new RegExp(`^Неделя с ${formatDayMonth(weekStart(today), today, 'ru')} по `),
    );
  });

  it('says so instead of listing empty days when the period has no entries', async () => {
    await entry(addDays(toLocalDate(), -20), 2300);
    await renderWithApp(<StatsScreen />, db);

    expect(await screen.findByText('За этот период в дневнике пока нет записей.')).toBeTruthy();
    expect(screen.queryAllByLabelText(/: нет записей$/)).toHaveLength(0);
    expect(screen.queryByText('Больше всего калорий')).toBeNull();
    expect(screen.queryByText('По приёмам пищи')).toBeNull();

    await fireEvent.press(screen.getByText('30 дней'));
    expect(await screen.findByText('Дней с записями: 1 из 30')).toBeTruthy();
    expect(screen.queryByText('За этот период в дневнике пока нет записей.')).toBeNull();
    expect(screen.getAllByLabelText(/: нет записей$/)).toHaveLength(29);
  });

  it('opens a day in the diary', async () => {
    const day = addDays(toLocalDate(), -1);
    await entry(day, 1700);
    await renderWithApp(<StatsScreen />, db);

    await fireEvent.press(await screen.findByLabelText('Вчера: 1700 ккал'));
    expect(useSession.getState().selectedDate).toBe(day);
    expect(router.dismissTo).toHaveBeenCalledWith('/');
  });

  it('draws the weight of the period and shows a tapped point', async () => {
    const today = toLocalDate();
    await setWeightForDay(db, TEST_USER, 81.2, addDays(today, -6));
    await setWeightForDay(db, TEST_USER, 80.6, addDays(today, -3));
    await setWeightForDay(db, TEST_USER, 80.1, today);
    await renderWithApp(<StatsScreen />, db);

    expect(await screen.findByLabelText('Вес: 80,1 кг')).toBeTruthy();
    expect(screen.getByText('За период: −1,1 кг')).toBeTruthy();
    const chart = screen.getByTestId('weight-chart');
    expect(chart.props.accessibilityLabel).toMatch(
      /^График веса: 81,2 кг .*80,1 кг .*Наименьший 80,1 кг, наибольший 81,2 кг\.$/,
    );
    // The latest weighing is shown until another point is tapped.
    expect(screen.getByText(/: 80,1 кг$/)).toBeTruthy();

    await fireEvent(chart, 'layout', { nativeEvent: { layout: { width: 300, height: 140 } } });
    await fireEvent.press(chart, { nativeEvent: { locationX: 0 } });
    expect(screen.getByText(/: 81,2 кг$/)).toBeTruthy();

    await fireEvent.press(screen.getByText('Журнал веса'));
    expect(router.push).toHaveBeenCalledWith('/profile');
  });

  it('shows the target weight on the chart and how much is left', async () => {
    const today = toLocalDate();
    await saveProfile(db, {
      userId: TEST_USER,
      sex: 'female',
      birthDate: '1990-01-01',
      heightCm: 168,
      activityLevel: 'light',
      goal: 'lose',
      targetKcal: 2000,
      proteinG: 110,
      fatG: 60,
      carbsG: 220,
      macrosCustom: false,
      targetWeightKg: 78.5,
    });
    await setWeightForDay(db, TEST_USER, 81.2, addDays(today, -6));
    await setWeightForDay(db, TEST_USER, 80.1, today);
    await renderWithApp(<StatsScreen />, db);

    expect(await screen.findByText('Цель: 78,5 кг, осталось 1,6 кг')).toBeTruthy();
    const chart = screen.getByTestId('weight-chart');
    expect(chart.props.accessibilityLabel).toMatch(/ Цель: 78,5 кг\.$/);
    await fireEvent(chart, 'layout', { nativeEvent: { layout: { width: 300, height: 140 } } });
    expect(screen.getByText('цель')).toBeTruthy();
  });

  it('asks for a second weighing before drawing a chart', async () => {
    await setWeightForDay(db, TEST_USER, 80, toLocalDate());
    await renderWithApp(<StatsScreen />, db);
    expect(await screen.findByText(/хотя бы два взвешивания/)).toBeTruthy();
    expect(screen.queryByTestId('weight-chart')).toBeNull();
  });
});
