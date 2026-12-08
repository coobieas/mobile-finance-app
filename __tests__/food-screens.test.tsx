import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Alert } from 'react-native';

import AddFoodScreen from '@/app/food/add';
import FoodEditScreen from '@/app/food/edit';
import FoodSearchScreen from '@/app/food/search';
import { toLocalDate } from '@/lib/local-date';
import { isFavorite, listFavoriteFoods, setFavorite } from '@/repositories/favorites';
import { addEntry, listEntriesByDate } from '@/repositories/diary';
import {
  createFood,
  getFood,
  getUserFoodByBarcode,
  listPortions,
  saveOffProduct,
  searchUserFoods,
} from '@/repositories/foods';
import type { Db } from '@/repositories/types';
import { OffRequestError, type OffClient } from '@/services/off/client';
import { createPhotoClient } from '@/services/photo/client';
import type { OffProduct } from '@/services/off/parse';

import { renderWithApp, TEST_USER } from '../test-utils/render';
import { resetRouterMock } from '../test-utils/router-mock';
import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));
jest.mock('expo-router', () => require('../test-utils/router-mock').routerMock());

const params = useLocalSearchParams as jest.Mock;
const buckwheat = {
  name: 'Гречка',
  brand: null,
  kcal100: 110,
  protein100: 4.2,
  fat100: 1.1,
  carbs100: 21.3,
};
let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  jest.clearAllMocks();
  resetRouterMock();
});

describe('FoodSearchScreen', () => {
  it('explains what will appear when there is nothing yet', async () => {
    params.mockReturnValue({ meal: 'lunch', date: '2026-12-03' });
    await renderWithApp(<FoodSearchScreen />, db);
    expect(await screen.findByText(/Здесь появятся продукты/)).toBeTruthy();
  });

  it('opens the photo screen, or leaves it out when no recognition server is set up', async () => {
    params.mockReturnValue({ meal: 'lunch', date: '2026-12-03' });
    const { unmount } = await renderWithApp(<FoodSearchScreen />, db);
    await fireEvent.press(await screen.findByText('Фото еды'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/food/photo',
      params: { meal: 'lunch', date: '2026-12-03' },
    });
    await unmount();

    const offline = createPhotoClient({ endpoint: '' });
    await renderWithApp(<FoodSearchScreen />, db, undefined, offline);
    expect(await screen.findByText('Ввести вручную')).toBeTruthy();
    expect(screen.queryByText('Фото еды')).toBeNull();
  });

  it('lists recent items and own foods, and filters them by the query', async () => {
    const food = await createFood(db, TEST_USER, buckwheat);
    await createFood(db, TEST_USER, { ...buckwheat, name: 'Рис' });
    await addEntry(db, {
      userId: TEST_USER,
      localDate: '2026-12-02',
      eatenAt: '2026-12-02T08:00:00.000Z',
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
    params.mockReturnValue({ meal: 'lunch', date: '2026-12-03' });
    await renderWithApp(<FoodSearchScreen />, db);

    expect(await screen.findByText('Омлет')).toBeTruthy();
    expect(screen.getByText('150 г · 230 ккал')).toBeTruthy();
    expect(screen.getByText('Гречка')).toBeTruthy();
    expect(screen.getByText('Рис')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Поиск продуктов'), 'греч');
    // Recents and foods are separate queries; wait until both show the filtered result.
    await waitFor(() => {
      expect(screen.queryByText('Рис')).toBeNull();
      expect(screen.queryByText('Омлет')).toBeNull();
    });

    await fireEvent.press(screen.getByText('Гречка'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/food/add',
      params: { meal: 'lunch', date: '2026-12-03', ref: `food:${food.id}` },
    });
  });

  it('adds a recent item at once with the "+" and stays for more', async () => {
    await addEntry(db, {
      userId: TEST_USER,
      localDate: '2026-12-02',
      eatenAt: '2026-12-02T08:00:00.000Z',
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
    params.mockReturnValue({ meal: 'lunch', date: '2026-12-03' });
    await renderWithApp(<FoodSearchScreen />, db);

    await fireEvent.press(await screen.findByLabelText('Сразу добавить в обед: Омлет'));
    expect(
      await screen.findByText(
        'Добавлено в обед: Омлет. Можно добавить ещё или вернуться в дневник.',
      ),
    ).toBeTruthy();
    expect(screen.getByLabelText('Добавлено: Омлет')).toBeDisabled();
    expect(router.push).not.toHaveBeenCalled();
    expect(router.dismissTo).not.toHaveBeenCalled();
    // Another day keeps the entry's time of day.
    expect(await listEntriesByDate(db, TEST_USER, '2026-12-03')).toMatchObject([
      { meal: 'lunch', name: 'Омлет', grams: 150, kcal: 230, eatenAt: '2026-12-03T08:00:00.000Z' },
    ]);
  });

  it('gives a recent item added to today the current time', async () => {
    const today = toLocalDate();
    await addEntry(db, {
      userId: TEST_USER,
      localDate: '2026-12-02',
      eatenAt: '2026-12-02T08:00:00.000Z',
      meal: 'breakfast',
      foodRef: null,
      name: 'Кефир',
      grams: 200,
      kcal: 100,
      protein: 6,
      fat: 5,
      carbs: 8,
      method: 'manual',
    });
    params.mockReturnValue({ meal: 'snack', date: today });
    await renderWithApp(<FoodSearchScreen />, db);

    const before = Date.now();
    await fireEvent.press(await screen.findByLabelText('Сразу добавить в перекус: Кефир'));
    await waitFor(async () =>
      expect(await listEntriesByDate(db, TEST_USER, today)).toHaveLength(1),
    );
    const [copy] = await listEntriesByDate(db, TEST_USER, today);
    expect(copy).toMatchObject({ meal: 'snack', name: 'Кефир', kcal: 100 });
    expect(Date.parse(copy!.eatenAt)).toBeGreaterThanOrEqual(before - 1000);
  });

  it('repeats a manual recent entry through the manual form', async () => {
    const entry = await addEntry(db, {
      userId: TEST_USER,
      localDate: '2026-12-02',
      eatenAt: '2026-12-02T08:00:00.000Z',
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
    params.mockReturnValue({ meal: 'lunch', date: '2026-12-03' });
    await renderWithApp(<FoodSearchScreen />, db);

    await fireEvent.press(await screen.findByText('Омлет'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/entry/new',
      params: { meal: 'lunch', date: '2026-12-03', copy: entry.id },
    });
  });

  it('puts starred foods first until the person types', async () => {
    const rice = await createFood(db, TEST_USER, { ...buckwheat, name: 'Рис' });
    await createFood(db, TEST_USER, buckwheat);
    await setFavorite(db, TEST_USER, `food:${rice.id}`, true);
    params.mockReturnValue({ meal: 'lunch', date: '2026-12-03' });
    await renderWithApp(<FoodSearchScreen />, db);

    expect(await screen.findByText('Избранное')).toBeTruthy();
    // Shown once, under the favorites, not again under own foods.
    expect(screen.getAllByText('Рис')).toHaveLength(1);
    expect(screen.getByText('Гречка')).toBeTruthy();
    await fireEvent.press(screen.getByText('Рис'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/food/add',
      params: { meal: 'lunch', date: '2026-12-03', ref: `food:${rice.id}` },
    });

    await fireEvent.changeText(screen.getByLabelText('Поиск продуктов'), 'ри');
    await waitFor(() => expect(screen.queryByText('Избранное')).toBeNull());
    expect(screen.getAllByText('Рис')).toHaveLength(1);
  });

  it('opens the barcode scanner for the same meal', async () => {
    params.mockReturnValue({ meal: 'dinner', date: '2026-12-03' });
    await renderWithApp(<FoodSearchScreen />, db);
    await fireEvent.press(screen.getByText('Сканировать штрихкод'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/food/scan',
      params: { meal: 'dinner', date: '2026-12-03' },
    });
  });

  it('offers to create a food named after the query when nothing is found', async () => {
    params.mockReturnValue({ meal: 'lunch', date: '2026-12-03' });
    await renderWithApp(<FoodSearchScreen />, db);

    await fireEvent.changeText(screen.getByLabelText('Поиск продуктов'), 'Сырники');
    expect(await screen.findByText(/Ничего не нашли/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Новый продукт'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/food/edit',
      params: { meal: 'lunch', date: '2026-12-03', name: 'Сырники' },
    });
  });
});

describe('FoodSearchScreen with Open Food Facts', () => {
  const nutella: OffProduct = {
    barcode: '3017624010701',
    name: 'Nutella',
    brand: 'Ferrero',
    per100: { kcal100: 539, protein100: 6.3, fat100: 30.9, carbs100: 57.5 },
    isLiquid: false,
    incomplete: false,
    portions: [{ label: '15 g', grams: 15 }],
  };
  const client = (search: OffClient['search']): OffClient => ({
    getProduct: jest.fn(),
    search: jest.fn(search),
  });

  it('searches only on request, then saves the chosen product and opens it', async () => {
    const off = client(async () => [nutella]);
    params.mockReturnValue({ meal: 'snack', date: '2026-12-03' });
    await renderWithApp(<FoodSearchScreen />, db, off);

    await fireEvent.changeText(screen.getByLabelText('Поиск продуктов'), 'нутелла');
    expect(await screen.findByText(/Ничего не нашли/)).toBeTruthy();
    expect(off.search).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByText('Найти «нутелла» в Open Food Facts'));
    expect(await screen.findByText('Nutella, Ferrero')).toBeTruthy();
    expect(off.search).toHaveBeenCalledWith('нутелла');
    expect(screen.getByText(/лицензия ODbL/)).toBeTruthy();

    await fireEvent.press(screen.getByText('Nutella, Ferrero'));
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    const [saved] = await searchUserFoods(db, TEST_USER, 'nutella');
    expect(saved).toMatchObject({ source: 'off', barcode: '3017624010701' });
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/food/add',
      params: { meal: 'snack', date: '2026-12-03', ref: `food:${saved.id}` },
    });
  });

  it('explains failures in plain words', async () => {
    const off = client(async () => {
      throw new OffRequestError({ kind: 'rate_limited', retryInMs: 30_000 });
    });
    params.mockReturnValue({});
    await renderWithApp(<FoodSearchScreen />, db, off);

    await fireEvent.changeText(screen.getByLabelText('Поиск продуктов'), 'сыр');
    await fireEvent(screen.getByLabelText('Поиск продуктов'), 'submitEditing');
    expect(await screen.findByText(/Попробуйте через минуту/)).toBeTruthy();
  });

  it('says when Open Food Facts has nothing', async () => {
    params.mockReturnValue({});
    await renderWithApp(
      <FoodSearchScreen />,
      db,
      client(async () => []),
    );
    await fireEvent.changeText(screen.getByLabelText('Поиск продуктов'), 'ыыы');
    await fireEvent.press(screen.getByText('Найти «ыыы» в Open Food Facts'));
    expect(await screen.findByText('В Open Food Facts ничего не нашлось.')).toBeTruthy();
  });
});

describe('AddFoodScreen', () => {
  it('scales nutrition to the chosen portion and logs it', async () => {
    const food = await createFood(db, TEST_USER, buckwheat, [{ label: '1 порция', grams: 150 }]);
    params.mockReturnValue({ ref: `food:${food.id}`, meal: 'lunch', date: '2026-12-01' });
    await renderWithApp(<AddFoodScreen />, db);

    // The first portion is suggested: 150 g → 165 kcal.
    expect(await screen.findByTestId('portion-kcal')).toHaveTextContent('165 ккал');
    expect(screen.queryByText(/лицензия ODbL/)).toBeNull(); // own food, nothing to credit
    await fireEvent.press(screen.getByText('100 г'));
    expect(screen.getByTestId('portion-kcal')).toHaveTextContent('110 ккал');
    await fireEvent.changeText(screen.getByLabelText('Вес, г'), '200');
    expect(screen.getByTestId('portion-kcal')).toHaveTextContent('220 ккал');

    await fireEvent.press(screen.getByText('Добавить в дневник'));
    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith('/'));
    const [saved] = await listEntriesByDate(db, TEST_USER, '2026-12-01');
    expect(saved).toMatchObject({
      foodRef: `food:${food.id}`,
      name: 'Гречка',
      grams: 200,
      kcal: 220,
      protein: 8.4,
      method: 'search',
      meal: 'lunch',
    });
  });

  it('counts portions with the buttons and keeps the weight in step', async () => {
    const food = await createFood(db, TEST_USER, buckwheat, [{ label: '1 шт.', grams: 60 }]);
    params.mockReturnValue({ ref: `food:${food.id}`, meal: 'breakfast', date: '2026-12-01' });
    await renderWithApp(<AddFoodScreen />, db);

    const count = await screen.findByLabelText('Количество порций «1 шт.»');
    expect(count.props.value).toBe('1');
    await fireEvent.press(screen.getByLabelText('Увеличить количество порций'));
    await fireEvent.press(screen.getByLabelText('Увеличить количество порций'));
    expect(screen.getByLabelText('Количество порций «1 шт.»').props.value).toBe('3');
    expect(screen.getByLabelText('Вес, г').props.value).toBe('180');
    expect(screen.getByTestId('portion-kcal')).toHaveTextContent('198 ккал');

    await fireEvent.changeText(screen.getByLabelText('Количество порций «1 шт.»'), '0,5');
    expect(screen.getByLabelText('Вес, г').props.value).toBe('30');
    await fireEvent.changeText(screen.getByLabelText('Вес, г'), '150');
    expect(screen.getByLabelText('Количество порций «1 шт.»').props.value).toBe('2,5');

    await fireEvent.changeText(screen.getByLabelText('Количество порций «1 шт.»'), '0');
    expect(screen.getByText('Введите число больше нуля и не больше 50.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Добавить в дневник' })).toBeDisabled();
    await fireEvent.press(screen.getByLabelText('Уменьшить количество порций'));
    expect(screen.getByLabelText('Количество порций «1 шт.»').props.value).toBe('0,5');

    // Grams by hand: the count goes away with the portion.
    await fireEvent.press(screen.getByText('100 г'));
    expect(screen.queryByLabelText('Количество порций «1 шт.»')).toBeNull();
    await fireEvent.press(screen.getByText('1 шт. · 60 г'));
    await fireEvent.press(screen.getByLabelText('Увеличить количество порций'));
    await fireEvent.press(screen.getByText('Добавить в дневник'));
    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith('/'));
    const [saved] = await listEntriesByDate(db, TEST_USER, '2026-12-01');
    expect(saved).toMatchObject({ grams: 120, kcal: 132 });
  });

  it('shows how many portions the weight from last time was', async () => {
    const food = await createFood(db, TEST_USER, buckwheat, [{ label: '1 шт.', grams: 60 }]);
    params.mockReturnValue({ ref: `food:${food.id}`, meal: 'lunch', grams: '240' });
    await renderWithApp(<AddFoodScreen />, db);
    expect((await screen.findByLabelText('Количество порций «1 шт.»')).props.value).toBe('4');
  });

  it('starts from the weight eaten last time', async () => {
    const food = await createFood(db, TEST_USER, buckwheat, [{ label: '1 порция', grams: 150 }]);
    params.mockReturnValue({ ref: `food:${food.id}`, meal: 'lunch', grams: '250' });
    await renderWithApp(<AddFoodScreen />, db);
    expect((await screen.findByLabelText('Вес, г')).props.value).toBe('250');
  });

  it('logs a scanned product as a barcode entry and credits Open Food Facts', async () => {
    const food = await saveOffProduct(
      db,
      TEST_USER,
      {
        barcode: '3017624010701',
        name: 'Nutella',
        brand: 'Ferrero',
        per100: { kcal100: 539, protein100: 6.3, fat100: 30.9, carbs100: 57.5 },
        isLiquid: false,
        incomplete: false,
        portions: [],
      },
      'Товар',
    );
    params.mockReturnValue({ ref: `food:${food.id}`, meal: 'snack', method: 'barcode' });
    await renderWithApp(<AddFoodScreen />, db);

    expect(await screen.findByText(/лицензия ODbL/)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Вес, г'), '20');
    await fireEvent.press(screen.getByText('Добавить в дневник'));
    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith('/'));
    const [saved] = await listEntriesByDate(db, TEST_USER, toLocalDate());
    expect(saved).toMatchObject({ name: 'Nutella, Ferrero', grams: 20, method: 'barcode' });
  });

  it('stars a food', async () => {
    const food = await createFood(db, TEST_USER, buckwheat);
    params.mockReturnValue({ ref: `food:${food.id}`, meal: 'lunch' });
    await renderWithApp(<AddFoodScreen />, db);

    await fireEvent.press(await screen.findByText('☆ Добавить в избранное'));
    expect(await screen.findByText('★ Убрать из избранного')).toBeTruthy();
    expect(await isFavorite(db, TEST_USER, `food:${food.id}`)).toBe(true);
  });

  it('moves a starred food to the top of the favorites when it is logged', async () => {
    const kefir = await createFood(db, TEST_USER, { ...buckwheat, name: 'Кефир' });
    const food = await createFood(db, TEST_USER, buckwheat);
    await setFavorite(db, TEST_USER, `food:${kefir.id}`, true, new Date(Date.UTC(2026, 0, 2)));
    await setFavorite(db, TEST_USER, `food:${food.id}`, true, new Date(Date.UTC(2026, 0, 3)));
    params.mockReturnValue({ ref: `food:${kefir.id}`, meal: 'lunch' });
    await renderWithApp(<AddFoodScreen />, db);

    await fireEvent.press(await screen.findByText('Добавить в дневник'));
    await waitFor(() => expect(router.dismissTo).toHaveBeenCalled());
    expect((await listFavoriteFoods(db, TEST_USER)).map((f) => f.name)).toEqual([
      'Кефир',
      'Гречка',
    ]);
  });

  it('unstars a food', async () => {
    const food = await createFood(db, TEST_USER, buckwheat);
    await setFavorite(db, TEST_USER, `food:${food.id}`, true);
    params.mockReturnValue({ ref: `food:${food.id}` });
    await renderWithApp(<AddFoodScreen />, db);

    await fireEvent.press(await screen.findByText('★ Убрать из избранного'));
    expect(await screen.findByText('☆ Добавить в избранное')).toBeTruthy();
    expect(await isFavorite(db, TEST_USER, `food:${food.id}`)).toBe(false);
  });

  it('says so when the food is gone', async () => {
    params.mockReturnValue({ ref: 'food:missing' });
    await renderWithApp(<AddFoodScreen />, db);
    expect(await screen.findByText('Продукт не найден или удалён.')).toBeTruthy();
  });
});

describe('FoodEditScreen', () => {
  it('creates a food from search and continues to the portion screen', async () => {
    params.mockReturnValue({ name: 'Сырники', meal: 'breakfast', date: '2026-12-03' });
    await renderWithApp(<FoodEditScreen />, db);

    expect((await screen.findByLabelText('Название')).props.value).toBe('Сырники');
    await fireEvent.changeText(screen.getByLabelText('Калории, ккал'), '220');
    await fireEvent.changeText(screen.getByLabelText('Белки, г'), '15');
    await fireEvent.changeText(screen.getByLabelText('Жиры, г'), '10');
    await fireEvent.changeText(screen.getByLabelText('Углеводы, г'), '18');
    await fireEvent.press(screen.getByText('+ Добавить порцию'));
    await fireEvent.changeText(screen.getByLabelText('Название порции'), '1 шт.');
    await fireEvent.changeText(screen.getByLabelText('Граммы'), '60');
    await fireEvent.press(screen.getByText('Сохранить и выбрать порцию'));

    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    const [food] = await searchUserFoods(db, TEST_USER, 'сырники');
    expect(food).toMatchObject({ kcal100: 220, protein100: 15, fat100: 10, carbs100: 18 });
    expect(await listPortions(db, food.id)).toMatchObject([{ label: '1 шт.', grams: 60 }]);
    expect(router.replace).toHaveBeenCalledWith({
      pathname: '/food/add',
      params: { ref: `food:${food.id}`, meal: 'breakfast', date: '2026-12-03' },
    });
  });

  it('keeps the barcode of a scanned product nobody knew', async () => {
    params.mockReturnValue({ barcode: '4607001771777', meal: 'snack', date: '2026-12-03' });
    await renderWithApp(<FoodEditScreen />, db);

    expect(await screen.findByText('Штрихкод: 4607001771777')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Название'), 'Сырок');
    await fireEvent.changeText(screen.getByLabelText('Калории, ккал'), '407');
    await fireEvent.press(screen.getByText('Сохранить и выбрать порцию'));

    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    const food = await getUserFoodByBarcode(db, TEST_USER, '4607001771777');
    expect(food).toMatchObject({ name: 'Сырок', source: 'user' });
    expect(router.replace).toHaveBeenCalledWith({
      pathname: '/food/add',
      params: { ref: `food:${food!.id}`, meal: 'snack', date: '2026-12-03', method: 'barcode' },
    });
  });

  it('makes a food from a diary entry and links the entry to it', async () => {
    const entry = await addEntry(db, {
      userId: TEST_USER,
      localDate: '2026-12-03',
      eatenAt: '2026-12-03T12:00:00.000Z',
      meal: 'lunch',
      foodRef: null,
      name: 'Плов домашний',
      grams: 350,
      kcal: 455,
      protein: 14,
      fat: 15.8,
      carbs: 63,
      method: 'photo',
    });
    params.mockReturnValue({ fromEntry: entry.id });
    await renderWithApp(<FoodEditScreen />, db);

    expect((await screen.findByLabelText('Название')).props.value).toBe('Плов домашний');
    expect(screen.getByLabelText('Калории, ккал').props.value).toBe('130');
    expect(screen.getByLabelText('Жиры, г').props.value).toBe('4,5');
    expect(screen.getByLabelText('Название порции').props.value).toBe('Порция');
    expect(screen.getByLabelText('Граммы').props.value).toBe('350');
    expect(screen.getByTestId('entry-basis-note')).toHaveTextContent(
      'Числа пересчитаны на 100 г из записи в дневнике: 350 г — 455 ккал. Проверьте их перед сохранением.',
    );
    await fireEvent.press(screen.getByText('Сохранить продукт'));

    await waitFor(() => expect(router.back).toHaveBeenCalled());
    const [food] = await searchUserFoods(db, TEST_USER, 'плов');
    expect(food).toMatchObject({ name: 'Плов домашний', kcal100: 130, source: 'user' });
    expect(await listPortions(db, food.id)).toMatchObject([{ label: 'Порция', grams: 350 }]);
    const [saved] = await listEntriesByDate(db, TEST_USER, '2026-12-03');
    // The entry keeps its numbers and now belongs to the food.
    expect(saved).toMatchObject({ foodRef: `food:${food.id}`, kcal: 455, grams: 350 });
  });

  it('says so when the entry to make a food from is gone', async () => {
    params.mockReturnValue({ fromEntry: 'missing' });
    await renderWithApp(<FoodEditScreen />, db);
    expect(await screen.findByText('Запись не найдена или уже удалена.')).toBeTruthy();
  });

  it('rejects impossible numbers', async () => {
    params.mockReturnValue({});
    await renderWithApp(<FoodEditScreen />, db);

    await fireEvent.changeText(await screen.findByLabelText('Название'), 'Ошибка');
    await fireEvent.changeText(screen.getByLabelText('Калории, ккал'), '400');
    await fireEvent.changeText(screen.getByLabelText('Белки, г'), '60');
    await fireEvent.changeText(screen.getByLabelText('Углеводы, г'), '60');
    await fireEvent.press(screen.getByText('Сохранить продукт'));

    expect(screen.getByText(/вместе не могут быть больше 100 г/)).toBeTruthy();
    expect(await searchUserFoods(db, TEST_USER, '')).toEqual([]);
  });

  it('edits and deletes an existing food', async () => {
    const food = await createFood(db, TEST_USER, buckwheat);
    params.mockReturnValue({ id: food.id });
    const alert = jest.spyOn(Alert, 'alert');
    await renderWithApp(<FoodEditScreen />, db);

    const kcal = await screen.findByLabelText('Калории, ккал');
    expect(kcal.props.value).toBe('110');
    await fireEvent.changeText(kcal, '105');
    await fireEvent.press(screen.getByText('Сохранить продукт'));
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(await getFood(db, food.id)).toMatchObject({ kcal100: 105 });

    await fireEvent.press(screen.getByText('Удалить'));
    alert.mock.calls[0][2]![1].onPress!();
    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith('/'));
    expect(await getFood(db, food.id)).toBeNull();
  });

  it('saves a variant of a food as a new one and leaves the original alone', async () => {
    const food = await createFood(db, TEST_USER, { ...buckwheat, name: 'Йогурт 1,5%' }, [
      { label: 'Стакан', grams: 250 },
    ]);
    params.mockReturnValue({ id: food.id });
    await renderWithApp(<FoodEditScreen />, db);

    await fireEvent.changeText(await screen.findByLabelText('Калории, ккал'), '75');
    // Same name: asks for another one instead of making a twin.
    await fireEvent.press(screen.getByText('Сохранить как новый продукт'));
    expect(
      screen.getAllByText('Чтобы различать продукты, измените название или производителя.'),
    ).toHaveLength(2);
    expect(router.back).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByLabelText('Название'), 'Йогурт 2,5%');
    expect(screen.queryByText(/Чтобы различать продукты/)).toBeNull();
    await fireEvent.press(screen.getByText('Сохранить как новый продукт'));
    await waitFor(() => expect(router.back).toHaveBeenCalled());

    const found = await searchUserFoods(db, TEST_USER, 'йогурт');
    expect(found.map((f) => [f.name, f.kcal100])).toEqual(
      expect.arrayContaining([
        ['Йогурт 1,5%', 110],
        ['Йогурт 2,5%', 75],
      ]),
    );
    const copy = found.find((f) => f.name === 'Йогурт 2,5%')!;
    expect(copy.id).not.toBe(food.id);
    expect(await listPortions(db, copy.id)).toMatchObject([{ label: 'Стакан', grams: 250 }]);
  });

  it('offers no "save as new" while creating a food', async () => {
    params.mockReturnValue({});
    await renderWithApp(<FoodEditScreen />, db);
    expect(await screen.findByLabelText('Название')).toBeTruthy();
    expect(screen.queryByText('Сохранить как новый продукт')).toBeNull();
  });
});
