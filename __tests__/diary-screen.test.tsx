import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Alert } from 'react-native';

import DiaryScreen from '@/app/index';
import type { Meal } from '@/db/schema';
import { addDays, toLocalDate } from '@/lib/local-date';
import * as diaryRepository from '@/repositories/diary';
import { addEntry, deleteEntry, getEntry, listEntriesByDate } from '@/repositories/diary';
import { saveProfile } from '@/repositories/profile';
import type { Db } from '@/repositories/types';
import { useSession } from '@/stores/session';

import { renderWithApp, TEST_USER } from '../test-utils/render';
import { resetRouterMock } from '../test-utils/router-mock';
import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));
jest.mock('expo-router', () => require('../test-utils/router-mock').routerMock());

let db: Db;

async function seedProfile() {
  await saveProfile(db, {
    userId: TEST_USER,
    sex: 'male',
    birthDate: '1990-01-01',
    heightCm: 180,
    activityLevel: 'moderate',
    goal: 'maintain',
    targetKcal: 2000,
    proteinG: 120,
    fatG: 60,
    carbsG: 240,
    macrosCustom: false,
  });
}

function entry(localDate: string, name: string, kcal: number, meal: Meal = 'breakfast') {
  return addEntry(db, {
    userId: TEST_USER,
    localDate,
    eatenAt: new Date().toISOString(),
    meal,
    foodRef: null,
    name,
    grams: 200,
    kcal,
    protein: 10,
    fat: 5,
    carbs: 30,
    method: 'manual',
  });
}

beforeEach(async () => {
  db = await createTestDb();
  jest.clearAllMocks();
  resetRouterMock();
  useSession.setState({ selectedDate: null, deletedEntry: null });
});

describe('DiaryScreen', () => {
  it('sends a new user to onboarding', async () => {
    await renderWithApp(<DiaryScreen />, db);
    expect(await screen.findByText('redirect:/onboarding')).toBeTruthy();
  });

  it('shows the four meals, entries and day totals', async () => {
    await seedProfile();
    const today = toLocalDate();
    await entry(today, 'Овсянка', 350);
    await entry(today, 'Суп', 250, 'lunch');
    await renderWithApp(<DiaryScreen />, db);

    expect(await screen.findByText('Овсянка')).toBeTruthy();
    for (const label of ['Завтрак', 'Обед', 'Ужин', 'Перекус']) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    expect(screen.getByText('Сегодня')).toBeTruthy();
    expect(screen.getByTestId('eaten-kcal')).toHaveTextContent('600');
    expect(screen.getByTestId('left-kcal')).toHaveTextContent('1400');
    expect(screen.getByText('Осталось')).toBeTruthy();
    // Screen readers hear each total as one phrase.
    expect(screen.getByLabelText('Съедено: 600 ккал')).toBeTruthy();
    expect(screen.getByLabelText('Белки: 20 из 120 г')).toBeTruthy();
  });

  it('says "сверх нормы" when the day is over target', async () => {
    await seedProfile();
    await entry(toLocalDate(), 'Торт', 2300);
    await renderWithApp(<DiaryScreen />, db);

    expect(await screen.findByText('Сверх нормы')).toBeTruthy();
    expect(screen.getByTestId('left-kcal')).toHaveTextContent('300');
  });

  it("waits for the day's entries instead of showing an empty day", async () => {
    await seedProfile();
    await entry(toLocalDate(), 'Яблоко', 80, 'snack');
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const load = diaryRepository.listEntriesByDate;
    const slow = jest
      .spyOn(diaryRepository, 'listEntriesByDate')
      .mockImplementation(async (...args) => {
        await gate;
        return load(...args);
      });
    try {
      await renderWithApp(<DiaryScreen />, db);
      expect(await screen.findByLabelText('Предыдущий день')).toBeTruthy();
      expect(screen.queryByTestId('eaten-kcal')).toBeNull();
      expect(screen.queryByLabelText('Добавить: Перекус')).toBeNull();

      release();
      expect(await screen.findByText('Яблоко')).toBeTruthy();
      expect(screen.getByTestId('eaten-kcal')).toHaveTextContent('80');
    } finally {
      slow.mockRestore();
    }
  });

  it('switches to the previous day and back', async () => {
    await seedProfile();
    const today = toLocalDate();
    await entry(addDays(today, -1), 'Вчерашний ужин', 700, 'dinner');
    await entry(today, 'Сегодняшний завтрак', 300);
    await renderWithApp(<DiaryScreen />, db);

    expect(await screen.findByText('Сегодняшний завтрак')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Предыдущий день'));
    expect(await screen.findByText('Вчерашний ужин')).toBeTruthy();
    expect(screen.getByText('Вчера')).toBeTruthy();
    expect(screen.queryByText('Сегодняшний завтрак')).toBeNull();

    await fireEvent.press(screen.getByLabelText(/^Вчера, .*\. Открыть календарь$/));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/calendar',
      params: { date: addDays(today, -1) },
    });
  });

  it('opens search for a meal and the edit screen for an entry', async () => {
    await seedProfile();
    const today = toLocalDate();
    const saved = await entry(today, 'Яблоко', 80, 'snack');
    await renderWithApp(<DiaryScreen />, db);

    await fireEvent.press(await screen.findByLabelText('Добавить: Перекус'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/food/search',
      params: { meal: 'snack', date: today },
    });

    await fireEvent.press(screen.getByText('Яблоко'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/entry/[id]',
      params: { id: saved.id },
    });
  });

  it('offers to repeat a meal from the day before while it is empty', async () => {
    await seedProfile();
    const today = toLocalDate();
    await entry(addDays(today, -1), 'Овсянка', 300);
    await new Promise((r) => setTimeout(r, 5)); // distinct eating times keep a stable order
    await entry(addDays(today, -1), 'Кофе', 40);
    await entry(addDays(today, -1), 'Суп', 250, 'lunch');
    await entry(today, 'Котлета', 400, 'lunch');
    await renderWithApp(<DiaryScreen />, db);

    // Breakfast is empty today: repeat is offered. Lunch already has food: it is not.
    const repeat = await screen.findByLabelText('Повторить завтрак предыдущего дня');
    expect(screen.getByText('Как накануне · 340 ккал')).toBeTruthy();
    expect(screen.queryByLabelText('Повторить обед предыдущего дня')).toBeNull();

    await fireEvent.press(repeat);
    expect(await screen.findByText('Овсянка')).toBeTruthy();
    expect(screen.queryByLabelText('Повторить завтрак предыдущего дня')).toBeNull();
    const copied = await listEntriesByDate(db, TEST_USER, today);
    expect(copied.filter((e) => e.meal === 'breakfast').map((e) => [e.name, e.kcal])).toEqual([
      ['Овсянка', 300],
      ['Кофе', 40],
    ]);
    // The day before is untouched.
    expect(await listEntriesByDate(db, TEST_USER, addDays(today, -1))).toHaveLength(3);
  });

  it('adds one meal of a past day to today and shows today', async () => {
    await seedProfile();
    const today = toLocalDate();
    const before = addDays(today, -3);
    await entry(before, 'Сырники', 380);
    await new Promise((r) => setTimeout(r, 5)); // distinct eating times keep a stable order
    await entry(before, 'Чай', 30);
    await entry(before, 'Суп', 250, 'lunch');
    await entry(today, 'Котлета', 400, 'lunch');
    await renderWithApp(<DiaryScreen />, db);

    // Today's own meals are never offered.
    expect(await screen.findByText('Котлета')).toBeTruthy();
    expect(screen.queryByText(/В сегодня/)).toBeNull();
    for (let i = 0; i < 3; i++) {
      await fireEvent.press(screen.getByRole('button', { name: 'Предыдущий день' }));
    }
    expect(await screen.findByText('Сырники')).toBeTruthy();
    // Dinner of that day is empty: nothing to add.
    expect(screen.getAllByText('В сегодня')).toHaveLength(2);

    await fireEvent.press(
      screen.getByRole('button', { name: 'Добавить завтрак этого дня в сегодня, 410 ккал' }),
    );
    await waitFor(() => expect(useSession.getState().selectedDate).toBeNull());
    const copied = await listEntriesByDate(db, TEST_USER, today);
    expect(copied.map((e) => [e.meal, e.name, e.kcal])).toEqual([
      ['lunch', 'Котлета', 400],
      // Copies get the time of copying, in their old order.
      ['breakfast', 'Сырники', 380],
      ['breakfast', 'Чай', 30],
    ]);
    expect(await listEntriesByDate(db, TEST_USER, before)).toHaveLength(3);
  });
});

describe('undo after deleting an entry', () => {
  async function deleted() {
    await seedProfile();
    const today = toLocalDate();
    const kept = await entry(today, 'Кофе', 50);
    const gone = await entry(today, 'Сырники', 420);
    await deleteEntry(db, gone.id);
    useSession.getState().setDeletedEntry({ id: gone.id, name: 'Сырники', localDate: today });
    return { kept, gone, today };
  }

  it('brings the deleted entry back', async () => {
    const { gone } = await deleted();
    await renderWithApp(<DiaryScreen />, db);

    expect(await screen.findByText('Запись «Сырники» удалена.')).toBeTruthy();
    expect(screen.queryByText('420 ккал')).toBeNull();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Вернуть запись «Сырники» в дневник' }),
    );

    expect(await screen.findByText('Сырники')).toBeTruthy();
    expect(screen.queryByText('Запись «Сырники» удалена.')).toBeNull();
    expect(await getEntry(db, gone.id)).toMatchObject({ deletedAt: null });
    expect(useSession.getState().deletedEntry).toBeNull();
  });

  it('can be hidden, and shows only on the day of the entry', async () => {
    const { gone } = await deleted();
    await renderWithApp(<DiaryScreen />, db);

    await fireEvent.press(await screen.findByRole('button', { name: 'Предыдущий день' }));
    expect(screen.queryByText('Запись «Сырники» удалена.')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Следующий день' }));
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Скрыть сообщение об удалении' }),
    );
    expect(screen.queryByText('Запись «Сырники» удалена.')).toBeNull();
    expect(await getEntry(db, gone.id)).toBeNull();
  });
});

describe('adding a whole past day to today', () => {
  it('copies every entry of the day into the same meals of today after asking', async () => {
    await seedProfile();
    const today = toLocalDate();
    const before = addDays(today, -3);
    await entry(before, 'Овсянка', 300, 'breakfast');
    await entry(before, 'Суп', 250, 'lunch');
    await entry(before, 'Кефир', 120, 'snack');
    const alert = jest.spyOn(Alert, 'alert');
    try {
      await renderWithApp(<DiaryScreen />, db);
      for (let i = 0; i < 3; i++) {
        await fireEvent.press(await screen.findByRole('button', { name: 'Предыдущий день' }));
      }

      await fireEvent.press(
        await screen.findByRole('button', {
          name: 'Добавить все записи этого дня в сегодня, всего 670 ккал',
        }),
      );
      expect(alert).toHaveBeenCalledWith(
        'Добавить весь день в сегодня?',
        'Все записи этого дня, всего 670 ккал, добавятся в сегодняшний дневник в те же приёмы пищи.',
        [
          expect.objectContaining({ style: 'cancel' }),
          expect.objectContaining({ text: 'Добавить' }),
        ],
      );
      const buttons = alert.mock.calls[0]![2]!;
      buttons[1]!.onPress!();

      // null stands for "today", which keeps following the clock.
      await waitFor(() => expect(useSession.getState().selectedDate).toBeNull());
      const copied = await listEntriesByDate(db, TEST_USER, today);
      expect(copied.map((e) => [e.meal, e.name, e.kcal])).toEqual(
        expect.arrayContaining([
          ['breakfast', 'Овсянка', 300],
          ['lunch', 'Суп', 250],
          ['snack', 'Кефир', 120],
        ]),
      );
      expect(copied).toHaveLength(3);
      expect(await listEntriesByDate(db, TEST_USER, before)).toHaveLength(3);
      expect(await screen.findByText('Кефир')).toBeTruthy();
      // Today is open now, and today is never offered for repeating.
      expect(screen.queryByText(/Добавить весь день в сегодня/)).toBeNull();
    } finally {
      alert.mockRestore();
    }
  });

  it('adds nothing when the question is cancelled, and is not offered on an empty day', async () => {
    await seedProfile();
    const today = toLocalDate();
    await entry(addDays(today, -1), 'Творог', 240);
    const alert = jest.spyOn(Alert, 'alert');
    try {
      await renderWithApp(<DiaryScreen />, db);
      await fireEvent.press(await screen.findByRole('button', { name: 'Предыдущий день' }));
      await fireEvent.press(await screen.findByText('Добавить весь день в сегодня · 240 ккал'));
      alert.mock.calls[0]![2]![0]!.onPress?.();
      expect(await listEntriesByDate(db, TEST_USER, today)).toEqual([]);

      await fireEvent.press(screen.getByRole('button', { name: 'Предыдущий день' }));
      expect(await screen.findByText('Завтрак')).toBeTruthy();
      expect(screen.queryByText(/Добавить весь день в сегодня/)).toBeNull();
    } finally {
      alert.mockRestore();
    }
  });
});
