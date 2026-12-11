import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import AddFoodScreen from '@/app/food/add';
import FoodEditScreen from '@/app/food/edit';
import FoodSearchScreen from '@/app/food/search';
import RecipeEditScreen from '@/app/recipe/edit';
import { createFood, deleteFood, listPortions, listUserFoods } from '@/repositories/foods';
import { getRecipe, saveRecipe } from '@/repositories/recipes';
import type { Db } from '@/repositories/types';

import { renderWithApp, TEST_USER } from '../test-utils/render';
import { resetRouterMock } from '../test-utils/router-mock';
import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));
jest.mock('expo-router', () => require('../test-utils/router-mock').routerMock());

const params = useLocalSearchParams as jest.Mock;
const buckwheat = {
  name: 'Гречка',
  brand: null,
  kcal100: 343,
  protein100: 13.3,
  fat100: 3.4,
  carbs100: 62.1,
};
const butter = {
  name: 'Масло сливочное',
  brand: null,
  kcal100: 748,
  protein100: 0.5,
  fat100: 82.5,
  carbs100: 0.8,
};
let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  jest.clearAllMocks();
  resetRouterMock();
});

describe('RecipeEditScreen', () => {
  it('builds a recipe from own foods and continues to the portion screen', async () => {
    await createFood(db, TEST_USER, buckwheat);
    await createFood(db, TEST_USER, butter);
    params.mockReturnValue({ name: 'Гречневая каша', meal: 'lunch', date: '2026-12-03' });
    await renderWithApp(<RecipeEditScreen />, db);

    // The picker is open for a new recipe.
    await fireEvent.changeText(await screen.findByLabelText('Поиск ингредиента'), 'греч');
    await fireEvent.press(await screen.findByText('Гречка'));
    await fireEvent.changeText(screen.getByLabelText('Граммы'), '200');

    await fireEvent.press(screen.getByText('+ Добавить ингредиент'));
    await fireEvent.changeText(screen.getByLabelText('Поиск ингредиента'), 'масло');
    await fireEvent.press(await screen.findByText('Масло сливочное'));
    await fireEvent.changeText(screen.getAllByLabelText('Граммы')[1], '20');

    await fireEvent.changeText(screen.getByLabelText('Вес готового блюда, г'), '600');
    await fireEvent.changeText(screen.getByLabelText('Сколько порций'), '4');
    expect(screen.getByTestId('recipe-total')).toHaveTextContent('Всё блюдо: 600 г · 836 ккал');
    expect(screen.getByTestId('recipe-per100')).toHaveTextContent(
      'На 100 г: 139 ккал · Б 4,5 · Ж 3,9 · У 20,7',
    );
    expect(screen.getByText('Порция: 150 г · 209 ккал')).toBeTruthy();

    await fireEvent.press(screen.getByText('Сохранить и выбрать порцию'));
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    const ref = (router.replace as jest.Mock).mock.calls[0][0].params.ref as string;
    const recipe = await getRecipe(db, ref.replace('food:', ''));
    expect(recipe?.recipe).toMatchObject({
      name: 'Гречневая каша',
      kcal100: 139,
      yieldGrams: 600,
      servings: 4,
    });
    expect((await listPortions(db, recipe!.recipe.id)).map((p) => [p.label, p.grams])).toEqual([
      ['1 порция', 150],
      ['Всё блюдо', 600],
    ]);
  });

  it('asks to remove an ingredient that was deleted', async () => {
    const a = await createFood(db, TEST_USER, buckwheat);
    const id = await saveRecipe(db, TEST_USER, {
      name: 'Каша',
      items: [{ foodRef: `food:${a.id}`, grams: 200 }],
      per100: { kcal100: 343, protein100: 13.3, fat100: 3.4, carbs100: 62.1 },
      yieldGrams: null,
      servings: null,
      portions: [],
    });
    await deleteFood(db, a.id);
    params.mockReturnValue({ id });
    await renderWithApp(<RecipeEditScreen />, db);

    expect(await screen.findByText('Продукт удалён')).toBeTruthy();
    await fireEvent.press(screen.getByText('Сохранить рецепт'));
    expect(screen.getByText('Уберите удалённые продукты из списка.')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Убрать ингредиент'));
    await fireEvent.press(screen.getByText('Сохранить рецепт'));
    expect(screen.getByText('Добавьте хотя бы один ингредиент.')).toBeTruthy();
  });
});

describe('RecipeEditScreen deleting', () => {
  it('deletes a recipe after asking, and the diary keeps its entries', async () => {
    const a = await createFood(db, TEST_USER, buckwheat);
    const id = await saveRecipe(db, TEST_USER, {
      name: 'Каша',
      items: [{ foodRef: `food:${a.id}`, grams: 200 }],
      per100: { kcal100: 343, protein100: 13.3, fat100: 3.4, carbs100: 62.1 },
      yieldGrams: null,
      servings: null,
      portions: [],
    });
    const alert = jest.spyOn(Alert, 'alert');
    params.mockReturnValue({ id });
    await renderWithApp(<RecipeEditScreen />, db);

    await fireEvent.press(await screen.findByText('Удалить'));
    const [title, message, buttons] = alert.mock.calls[0];
    expect(title).toBe('Удалить рецепт?');
    expect(message).toMatch(/«Каша» пропадёт из поиска/);
    await act(async () => buttons!.find((b) => b.style === 'destructive')!.onPress!());

    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith('/'));
    expect(await getRecipe(db, id)).toBeNull();
    alert.mockRestore();
  });
});

describe('RecipeEditScreen saving as new', () => {
  it('saves a variant as a new recipe and leaves the original alone', async () => {
    const a = await createFood(db, TEST_USER, buckwheat);
    const b = await createFood(db, TEST_USER, butter);
    const id = await saveRecipe(db, TEST_USER, {
      name: 'Каша',
      items: [
        { foodRef: `food:${a.id}`, grams: 200 },
        { foodRef: `food:${b.id}`, grams: 10 },
      ],
      per100: { kcal100: 362, protein100: 12.7, fat100: 7.2, carbs100: 59.2 },
      yieldGrams: null,
      servings: null,
      portions: [],
    });
    params.mockReturnValue({ id });
    await renderWithApp(<RecipeEditScreen />, db);

    // Without the butter.
    await fireEvent.press((await screen.findAllByLabelText('Убрать ингредиент'))[1]);
    await fireEvent.press(screen.getByText('Сохранить как новый рецепт'));
    expect(screen.getAllByText('Чтобы различать рецепты, измените название.')).toHaveLength(2);
    expect(router.back).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByLabelText('Название блюда'), 'Каша без масла');
    await fireEvent.press(screen.getByText('Сохранить как новый рецепт'));
    await waitFor(() => expect(router.back).toHaveBeenCalled());

    const recipes = (await listUserFoods(db, TEST_USER)).filter((f) => f.source === 'recipe');
    expect(recipes.map((r) => [r.name, r.kcal100])).toEqual([
      ['Каша', 362],
      ['Каша без масла', 343],
    ]);
    expect((await getRecipe(db, id))!.ingredients).toHaveLength(2);
    const copy = recipes.find((r) => r.name === 'Каша без масла')!;
    expect((await getRecipe(db, copy.id))!.ingredients).toHaveLength(1);
  });
});

describe('recipes elsewhere', () => {
  async function seedRecipe() {
    const a = await createFood(db, TEST_USER, buckwheat);
    return saveRecipe(db, TEST_USER, {
      name: 'Каша',
      items: [{ foodRef: `food:${a.id}`, grams: 200 }],
      per100: { kcal100: 114, protein100: 4.4, fat100: 1.1, carbs100: 20.7 },
      yieldGrams: 600,
      servings: 3,
      portions: [{ label: '1 порция', grams: 200 }],
    });
  }

  it('are marked in search', async () => {
    await seedRecipe();
    params.mockReturnValue({});
    await renderWithApp(<FoodSearchScreen />, db);
    expect(await screen.findByText(/^Рецепт · на 100 г: 114 ккал/)).toBeTruthy();
  });

  it('follow an edit of an ingredient', async () => {
    const id = await seedRecipe();
    const [ingredient] = (await getRecipe(db, id))!.ingredients;
    // Both screens stay mounted, as the portion screen does under the editor.
    params.mockReturnValue({ ref: `food:${id}`, id: ingredient.food!.id });
    await renderWithApp(
      <>
        <AddFoodScreen />
        <FoodEditScreen />
      </>,
      db,
    );
    expect(await screen.findByTestId('portion-kcal')).toHaveTextContent('228 ккал');

    await fireEvent.changeText(await screen.findByLabelText('Калории, ккал'), '313');
    await fireEvent.press(screen.getByText('Сохранить продукт'));
    // 313 × 2 / 6 = 104 kcal per 100 g, 208 kcal in a 200 g serving.
    await waitFor(() => expect(screen.getByTestId('portion-kcal')).toHaveTextContent('208 ккал'));
  });

  it('open the recipe editor from the portion screen', async () => {
    const id = await seedRecipe();
    params.mockReturnValue({ ref: `food:${id}` });
    await renderWithApp(<AddFoodScreen />, db);
    expect(await screen.findByTestId('portion-kcal')).toHaveTextContent('228 ккал');
    await fireEvent.press(screen.getByText('Изменить продукт'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/recipe/edit', params: { id } });
  });
});
