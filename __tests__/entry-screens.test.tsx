import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Alert } from 'react-native';

import EditEntryScreen from '@/app/entry/[id]';
import NewEntryScreen from '@/app/entry/new';
import { addEntry, getEntry, listEntriesByDate } from '@/repositories/diary';
import { createFood, deleteFood } from '@/repositories/foods';
import { diaryEntries } from '@/db/schema';
import { eq } from 'drizzle-orm';
import type { Db } from '@/repositories/types';
import { entryTime } from '@/features/entry/model';
import { toLocalDate } from '@/lib/local-date';
import { useSession } from '@/stores/session';

import { renderWithApp, TEST_USER } from '../test-utils/render';
import { resetRouterMock } from '../test-utils/router-mock';
import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));
jest.mock('expo-router', () => require('../test-utils/router-mock').routerMock());

const params = useLocalSearchParams as jest.Mock;
let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  jest.clearAllMocks();
  resetRouterMock();
  useSession.setState({ selectedDate: null, deletedEntry: null });
});

describe('NewEntryScreen', () => {
  it('adds a manual entry to the chosen day and meal', async () => {
    params.mockReturnValue({ meal: 'lunch', date: '2026-11-30' });
    await renderWithApp(<NewEntryScreen />, db);

    await fireEvent.changeText(screen.getByLabelText('Название'), 'Борщ');
    await fireEvent.changeText(screen.getByLabelText('Вес порции, г'), '300');
    await fireEvent.changeText(screen.getByLabelText('Калории, ккал'), '180');
    await fireEvent.changeText(screen.getByLabelText('Белки, г'), '9');
    await fireEvent.press(screen.getByText('Добавить в дневник'));

    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith('/'));
    const [saved] = await listEntriesByDate(db, TEST_USER, '2026-11-30');
    expect(saved).toMatchObject({
      meal: 'lunch',
      name: 'Борщ',
      grams: 300,
      kcal: 180,
      protein: 9,
      method: 'manual',
      eatenAt: new Date(2026, 10, 30, 12).toISOString(),
    });
  });

  it('shows errors instead of saving an incomplete form', async () => {
    params.mockReturnValue({ meal: 'lunch', date: '2026-11-30' });
    await renderWithApp(<NewEntryScreen />, db);

    await fireEvent.press(screen.getByText('Добавить в дневник'));
    expect(screen.getByText('Введите название.')).toBeTruthy();
    expect(screen.getByText('Введите калории.')).toBeTruthy();
    expect(router.dismissTo).not.toHaveBeenCalled();
  });

  it('saves quick calories with only a number', async () => {
    params.mockReturnValue({ meal: 'snack', date: '2026-11-30' });
    await renderWithApp(<NewEntryScreen />, db);

    await fireEvent(screen.getByLabelText('Быстрые калории'), 'valueChange', true);
    expect(screen.queryByLabelText('Белки, г')).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Калории, ккал'), '250');
    await fireEvent.press(screen.getByText('Добавить в дневник'));

    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith('/'));
    const [saved] = await listEntriesByDate(db, TEST_USER, '2026-11-30');
    expect(saved).toMatchObject({ name: 'Быстрые калории', kcal: 250, method: 'quick' });
  });

  it('warns when calories do not match the macros', async () => {
    params.mockReturnValue({});
    await renderWithApp(<NewEntryScreen />, db);

    await fireEvent.changeText(screen.getByLabelText('Калории, ккал'), '100');
    await fireEvent.changeText(screen.getByLabelText('Белки, г'), '10');
    await fireEvent.changeText(screen.getByLabelText('Жиры, г'), '10');
    await fireEvent.changeText(screen.getByLabelText('Углеводы, г'), '10');
    expect(screen.getByText('По БЖУ выходит около 170 ккал. Проверьте числа.')).toBeTruthy();
  });

  it('repeats an earlier entry with its numbers', async () => {
    const earlier = await addEntry(db, {
      userId: TEST_USER,
      localDate: '2026-11-20',
      eatenAt: '2026-11-20T08:00:00.000Z',
      meal: 'breakfast',
      foodRef: null,
      name: 'Каша',
      grams: 250,
      kcal: 300,
      protein: 10,
      fat: 8,
      carbs: 45,
      method: 'manual',
    });
    params.mockReturnValue({ meal: 'dinner', date: '2026-11-30', copy: earlier.id });
    await renderWithApp(<NewEntryScreen />, db);

    expect((await screen.findByLabelText('Название')).props.value).toBe('Каша');
    expect(screen.getByLabelText('Ужин').props.accessibilityState).toMatchObject({ checked: true });
    await fireEvent.press(screen.getByText('Добавить в дневник'));

    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith('/'));
    const [saved] = await listEntriesByDate(db, TEST_USER, '2026-11-30');
    expect(saved).toMatchObject({ name: 'Каша', meal: 'dinner', grams: 250, kcal: 300, carbs: 45 });
  });
});

describe('EditEntryScreen', () => {
  async function seed() {
    return addEntry(db, {
      userId: TEST_USER,
      localDate: '2026-12-01',
      eatenAt: '2026-12-01T09:00:00.000Z',
      meal: 'breakfast',
      foodRef: null,
      name: 'Омлет',
      grams: 150,
      kcal: 230,
      protein: 15,
      fat: 17,
      carbs: 2,
      method: 'manual',
    });
  }

  it('edits an entry', async () => {
    const entry = await seed();
    params.mockReturnValue({ id: entry.id });
    await renderWithApp(<EditEntryScreen />, db);

    const kcal = await screen.findByLabelText('Калории, ккал');
    expect(kcal.props.value).toBe('230');
    await fireEvent.changeText(kcal, '250');
    await fireEvent.press(screen.getByLabelText('Обед'));
    await fireEvent.press(screen.getByText('Сохранить'));

    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(await getEntry(db, entry.id)).toMatchObject({ kcal: 250, meal: 'lunch' });
  });

  it('deletes an entry after confirmation', async () => {
    const entry = await seed();
    params.mockReturnValue({ id: entry.id });
    const alert = jest.spyOn(Alert, 'alert');
    await renderWithApp(<EditEntryScreen />, db);

    await fireEvent.press(await screen.findByText('Удалить'));
    expect(alert).toHaveBeenCalledWith('Удалить запись?', '«Омлет» пропадёт из дневника.', [
      expect.objectContaining({ style: 'cancel' }),
      expect.objectContaining({ style: 'destructive' }),
    ]);
    const buttons = alert.mock.calls[0][2]!;
    buttons[1].onPress!();

    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(await getEntry(db, entry.id)).toBeNull();
    // The diary of that day offers to bring it back.
    expect(useSession.getState().deletedEntry).toEqual({
      id: entry.id,
      name: 'Омлет',
      localDate: '2026-12-01',
    });
  });

  it('adds the entry from another day to today and shows today', async () => {
    const entry = await seed();
    params.mockReturnValue({ id: entry.id });
    useSession.getState().setSelectedDate('2026-12-01');
    await renderWithApp(<EditEntryScreen />, db);

    await fireEvent.press(
      await screen.findByLabelText('Добавить «Омлет» в сегодняшний дневник ещё раз'),
    );
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    const today = await listEntriesByDate(db, TEST_USER, toLocalDate());
    expect(today).toHaveLength(1);
    expect(today[0]).toMatchObject({ name: 'Омлет', kcal: 230, grams: 150, meal: 'breakfast' });
    expect(today[0]?.id).not.toBe(entry.id);
    expect(await getEntry(db, entry.id)).toMatchObject({ localDate: '2026-12-01' });
    expect(useSession.getState().selectedDate).toBeNull();
  });

  it('moves an entry to another day and shows that day', async () => {
    const entry = await seed();
    params.mockReturnValue({ id: entry.id });
    useSession.getState().setSelectedDate('2026-12-01');
    await renderWithApp(<EditEntryScreen />, db);

    expect(await screen.findByTestId('entry-day')).toHaveTextContent(/1 декабря/);
    await fireEvent.press(screen.getByLabelText('Предыдущий день'));
    await fireEvent.press(screen.getByLabelText('Предыдущий день'));
    await fireEvent.press(screen.getByLabelText('Следующий день'));
    expect(screen.getByTestId('entry-day')).toHaveTextContent(/30 ноября/);
    await fireEvent.press(screen.getByText('Сохранить'));

    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(await getEntry(db, entry.id)).toMatchObject({
      localDate: '2026-11-30',
      eatenAt: '2026-11-30T09:00:00.000Z',
      kcal: 230,
    });
    expect(useSession.getState().selectedDate).toBe('2026-11-30');
  });

  it('leaves the day alone when it was not changed', async () => {
    const entry = await seed();
    params.mockReturnValue({ id: entry.id });
    await renderWithApp(<EditEntryScreen />, db);
    await fireEvent.changeText(await screen.findByLabelText('Калории, ккал'), '240');
    await fireEvent.press(screen.getByText('Сохранить'));
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(await getEntry(db, entry.id)).toMatchObject({
      localDate: '2026-12-01',
      eatenAt: '2026-12-01T09:00:00.000Z',
      kcal: 240,
    });
  });

  it('changes the time the entry was eaten', async () => {
    const entry = await seed();
    params.mockReturnValue({ id: entry.id });
    await renderWithApp(<EditEntryScreen />, db);

    const time = await screen.findByLabelText('Время');
    expect(time.props.value).toBe(entryTime(entry.eatenAt));
    await fireEvent.changeText(time, '25');
    await fireEvent.press(screen.getByText('Сохранить'));
    expect(await screen.findByText('Время в виде 8:30 или 19:05.')).toBeTruthy();
    expect(router.back).not.toHaveBeenCalled();

    await fireEvent.changeText(time, '815');
    expect(time.props.value).toBe('8:15');
    await fireEvent.press(screen.getByLabelText('Предыдущий день'));
    await fireEvent.press(screen.getByText('Сохранить'));
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(await getEntry(db, entry.id)).toMatchObject({
      localDate: '2026-11-30',
      eatenAt: new Date(2026, 10, 30, 8, 15).toISOString(),
    });
  });

  it('offers to save a dish typed by hand as an own food', async () => {
    const entry = await seed();
    params.mockReturnValue({ id: entry.id });
    await renderWithApp(<EditEntryScreen />, db);

    await fireEvent.press(
      await screen.findByLabelText(
        'Сохранить «Омлет» как свой продукт, чтобы находить его в поиске',
      ),
    );
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/food/edit',
      params: { fromEntry: entry.id },
    });
  });

  it('does not offer it for quick calories', async () => {
    const entry = await addEntry(db, {
      userId: TEST_USER,
      localDate: '2026-12-01',
      eatenAt: '2026-12-01T09:00:00.000Z',
      meal: 'snack',
      foodRef: null,
      name: 'Быстрые калории',
      grams: null,
      kcal: 200,
      protein: 0,
      fat: 0,
      carbs: 0,
      method: 'quick',
    });
    params.mockReturnValue({ id: entry.id });
    await renderWithApp(<EditEntryScreen />, db);

    expect(await screen.findByLabelText('Калории, ккал')).toBeTruthy();
    expect(screen.queryByText('Сохранить как свой продукт')).toBeNull();
  });

  it('says so when the entry is gone', async () => {
    params.mockReturnValue({ id: 'missing' });
    await renderWithApp(<EditEntryScreen />, db);
    expect(await screen.findByText('Запись не найдена или уже удалена.')).toBeTruthy();
  });
});

describe('EditEntryScreen for an entry made from a food', () => {
  const per100 = { kcal100: 110, protein100: 4.2, fat100: 1.1, carbs100: 21.3 };

  async function seed() {
    const food = await createFood(db, TEST_USER, { name: 'Гречка', brand: null, ...per100 });
    const entry = await addEntry(db, {
      userId: TEST_USER,
      localDate: '2026-12-01',
      eatenAt: '2026-12-01T09:00:00.000Z',
      meal: 'lunch',
      foodRef: `food:${food.id}`,
      name: 'Гречка',
      grams: 150,
      kcal: 165,
      protein: 6.3,
      fat: 1.7,
      carbs: 32,
      method: 'search',
    });
    return { food, entry };
  }

  it('rescales the nutrition when the weight changes', async () => {
    const { entry } = await seed();
    params.mockReturnValue({ id: entry.id });
    await renderWithApp(<EditEntryScreen />, db);

    const grams = await screen.findByLabelText('Вес, г');
    expect(grams.props.value).toBe('150');
    await fireEvent.changeText(grams, '300');
    expect(screen.getByTestId('portion-kcal')).toHaveTextContent('330 ккал');
    await fireEvent.press(screen.getByText('Сохранить'));

    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(await getEntry(db, entry.id)).toMatchObject({
      grams: 300,
      kcal: 330,
      protein: 12.6,
      meal: 'lunch',
      name: 'Гречка',
    });
  });

  it('moves a portion to the next day with the new weight', async () => {
    const { entry } = await seed();
    params.mockReturnValue({ id: entry.id });
    await renderWithApp(<EditEntryScreen />, db);

    await fireEvent.changeText(await screen.findByLabelText('Вес, г'), '200');
    await fireEvent.press(screen.getByLabelText('Следующий день'));
    await fireEvent.press(screen.getByText('Сохранить'));
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(await getEntry(db, entry.id)).toMatchObject({
      localDate: '2026-12-02',
      eatenAt: '2026-12-02T09:00:00.000Z',
      grams: 200,
      kcal: 220,
    });
  });

  it('can switch to typing the numbers by hand', async () => {
    const { entry } = await seed();
    params.mockReturnValue({ id: entry.id });
    await renderWithApp(<EditEntryScreen />, db);

    await fireEvent.press(await screen.findByText('Изменить числа вручную'));
    expect(screen.getByLabelText('Калории, ккал').props.value).toBe('165');
  });

  it('adds a portion eaten today once more', async () => {
    const { entry } = await seed();
    const today = toLocalDate();
    await db.update(diaryEntries).set({ localDate: today }).where(eq(diaryEntries.id, entry.id));
    params.mockReturnValue({ id: entry.id });
    await renderWithApp(<EditEntryScreen />, db);

    await fireEvent.press(await screen.findByText('Добавить ещё раз'));
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    const entries = await listEntriesByDate(db, TEST_USER, today);
    expect(entries.map((e) => [e.name, e.grams, e.foodRef])).toEqual([
      ['Гречка', 150, entry.foodRef],
      ['Гречка', 150, entry.foodRef],
    ]);
  });

  it('falls back to the manual form when the food was deleted', async () => {
    const { food, entry } = await seed();
    await deleteFood(db, food.id);
    params.mockReturnValue({ id: entry.id });
    await renderWithApp(<EditEntryScreen />, db);
    expect((await screen.findByLabelText('Калории, ккал')).props.value).toBe('165');
    // The food is gone, so it can be saved again.
    expect(screen.getByText('Сохранить как свой продукт')).toBeTruthy();
  });

  it('does not offer to save a portion of an existing food as a food', async () => {
    const { entry } = await seed();
    params.mockReturnValue({ id: entry.id });
    await renderWithApp(<EditEntryScreen />, db);
    await fireEvent.press(await screen.findByText('Изменить числа вручную'));
    expect(screen.queryByText('Сохранить как свой продукт')).toBeNull();
  });
});
