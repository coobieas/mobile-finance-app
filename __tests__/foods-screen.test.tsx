import { fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import FoodsScreen from '@/app/foods';
import { createFood, deleteFood, listUserFoods, saveOffProduct } from '@/repositories/foods';
import { saveRecipe } from '@/repositories/recipes';
import type { Db } from '@/repositories/types';
import { matchesWords } from '@/lib/search';

import { renderWithApp, TEST_USER } from '../test-utils/render';
import { resetRouterMock } from '../test-utils/router-mock';
import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));
jest.mock('expo-router', () => require('../test-utils/router-mock').routerMock());

const per100 = { kcal100: 110, protein100: 4.2, fat100: 1.1, carbs100: 21.3 };
let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  jest.clearAllMocks();
  resetRouterMock();
});

async function seed() {
  const yogurt = await createFood(db, TEST_USER, {
    name: 'Йогурт',
    brand: 'Простоквашино',
    ...per100,
  });
  const eggs = await createFood(db, TEST_USER, { name: 'Яйцо куриное', brand: null, ...per100 });
  const buckwheat = await createFood(db, TEST_USER, { name: 'Гречка', brand: null, ...per100 });
  const salad = await saveRecipe(db, TEST_USER, {
    name: 'Салат свёкольный',
    items: [{ foodRef: `food:${eggs.id}`, grams: 100 }],
    per100,
    yieldGrams: null,
    servings: null,
    portions: [],
  });
  const nutella = await saveOffProduct(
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
  return { yogurt, eggs, buckwheat, salad, nutella };
}

describe('listUserFoods', () => {
  it('lists the live foods of the person by name, Latin before Cyrillic', async () => {
    const { buckwheat } = await seed();
    await createFood(db, 'someone-else', { name: 'Чужой продукт', brand: null, ...per100 });
    const removed = await createFood(db, TEST_USER, { name: 'Удалённый', brand: null, ...per100 });
    await deleteFood(db, removed.id);
    await deleteFood(db, buckwheat.id);

    const names = (await listUserFoods(db, TEST_USER)).map((f) => f.name);
    expect(names).toEqual(['Nutella', 'Йогурт', 'Салат свёкольный', 'Яйцо куриное']);
  });
});

describe('matchesWords', () => {
  it('needs every word, ignoring case and ё', () => {
    expect(matchesWords('Салат свёкольный', 'СВЕК сал')).toBe(true);
    expect(matchesWords('Салат свёкольный', 'салат морковный')).toBe(false);
    expect(matchesWords('Гречка', '  ')).toBe(true);
  });
});

describe('FoodsScreen', () => {
  it('lists every food with its kind and values, and the OFF attribution', async () => {
    await seed();
    await renderWithApp(<FoodsScreen />, db);

    expect(await screen.findByTestId('foods-count')).toHaveTextContent('Всего: 5');
    expect(screen.getByText('Йогурт, Простоквашино')).toBeTruthy();
    expect(screen.getByText('Nutella, Ferrero')).toBeTruthy();
    expect(
      screen.getByText('Open Food Facts · на 100 г: 539 ккал · Б 6,3 · Ж 30,9 · У 57,5'),
    ).toBeTruthy();
    expect(screen.getByText('Рецепт · на 100 г: 110 ккал · Б 4,2 · Ж 1,1 · У 21,3')).toBeTruthy();
    expect(screen.getByText('Данные о товарах: Open Food Facts, лицензия ODbL.')).toBeTruthy();
  });

  it('filters the list as the person types', async () => {
    await seed();
    await renderWithApp(<FoodsScreen />, db);

    await fireEvent.changeText(await screen.findByLabelText('Найти в списке'), 'свек');
    expect(screen.getByTestId('foods-count')).toHaveTextContent('Найдено: 1 из 5');
    expect(screen.getByText('Салат свёкольный')).toBeTruthy();
    expect(screen.queryByText('Гречка')).toBeNull();
    // No Open Food Facts product is listed now, so no attribution either.
    expect(screen.queryByText(/лицензия ODbL/)).toBeNull();

    await fireEvent.changeText(screen.getByLabelText('Найти в списке'), 'простоквашино');
    expect(screen.getByText('Йогурт, Простоквашино')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Найти в списке'), 'шоколад');
    expect(screen.getByText('В списке такого нет.')).toBeTruthy();
  });

  it('opens a food in the food editor and a recipe in the recipe editor', async () => {
    const { buckwheat, salad } = await seed();
    await renderWithApp(<FoodsScreen />, db);

    await fireEvent.press(await screen.findByText('Гречка'));
    expect(router.push).toHaveBeenLastCalledWith({
      pathname: '/food/edit',
      params: { id: buckwheat.id },
    });
    await fireEvent.press(screen.getByText('Салат свёкольный'));
    expect(router.push).toHaveBeenLastCalledWith({
      pathname: '/recipe/edit',
      params: { id: salad },
    });
  });

  it('explains how to add foods when there are none', async () => {
    await renderWithApp(<FoodsScreen />, db);

    expect(await screen.findByText(/Своих продуктов пока нет/)).toBeTruthy();
    expect(screen.queryByLabelText('Найти в списке')).toBeNull();
    await fireEvent.press(screen.getByText('Новый продукт'));
    expect(router.push).toHaveBeenLastCalledWith('/food/edit');
    await fireEvent.press(screen.getByText('Новый рецепт'));
    expect(router.push).toHaveBeenLastCalledWith('/recipe/edit');
  });
});
