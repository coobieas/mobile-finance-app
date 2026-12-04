import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';

import FoodEditScreen from '@/app/food/edit';
import { foods } from '@/db/schema';
import { applyLabel, emptyFoodDraft } from '@/features/food/model';
import type { Db } from '@/repositories/types';
import {
  createDemoPhotoClient,
  createPhotoClient,
  PhotoRequestError,
  type PhotoClient,
} from '@/services/photo/client';
import { parseLabelReading, type LabelReading } from '@/services/photo/parse';

import { PREPARED, setManipulatorResult } from '../test-utils/image-manipulator-mock';
import { renderWithApp } from '../test-utils/render';
import { resetRouterMock } from '../test-utils/router-mock';
import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));
jest.mock('expo-router', () => require('../test-utils/router-mock').routerMock());
jest.mock('expo-image-manipulator', () =>
  require('../test-utils/image-manipulator-mock').imageManipulatorMock(),
);
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
  getPendingResultAsync: jest.fn(),
}));

const picker = ImagePicker as jest.Mocked<typeof ImagePicker>;
const params = useLocalSearchParams as jest.Mock;
const picked = {
  canceled: false as const,
  assets: [{ uri: 'file:///label.heic', width: 3024, height: 4032 }],
};
const IMAGE = { base64: 'aGVsbG8=', mimeType: 'image/jpeg' };
const crispbread: LabelReading = {
  name: 'Хлебцы гречневые',
  brand: 'Хлебцы-Молодцы',
  per: '100g',
  servingGrams: null,
  kcal: 312,
  protein: 12.6,
  fat: 3.3,
  carbs: 57.1,
  fiber: 9.4,
  sugar: null,
  salt: 0.03,
};
const labelClient = (
  readLabel: PhotoClient['readLabel'],
  extra: Partial<PhotoClient> = {},
): PhotoClient => ({
  demo: false,
  available: true,
  estimate: jest.fn(),
  readLabel: jest.fn(readLabel),
  ...extra,
});
let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  jest.clearAllMocks();
  resetRouterMock();
  setManipulatorResult();
  params.mockReturnValue({});
  picker.launchImageLibraryAsync.mockReset().mockResolvedValue(picked);
  picker.launchCameraAsync.mockReset().mockResolvedValue(picked);
  picker.requestCameraPermissionsAsync.mockReset().mockResolvedValue({
    granted: true,
    canAskAgain: true,
    status: 'granted',
    expires: 'never',
  } as never);
});

describe('parseLabelReading', () => {
  it('takes a plausible label and leaves unprinted values unknown', () => {
    expect(
      parseLabelReading({
        label: { ...crispbread, name: '  Хлебцы гречневые ', protein: 12.64, salt: 0.034 },
      }),
    ).toEqual({ ...crispbread, protein: 12.6, salt: 0.03 });
    expect(parseLabelReading({ label: { kcal: 53, per: '100ml' } })).toEqual({
      name: null,
      brand: null,
      per: '100ml',
      servingGrams: null,
      kcal: 53,
      protein: null,
      fat: null,
      carbs: null,
      fiber: null,
      sugar: null,
      salt: null,
    });
  });

  it('turns down numbers no food has, but only drops an impossible extra', () => {
    expect(parseLabelReading({ label: { ...crispbread, kcal: 3120 } })).toBeNull();
    expect(parseLabelReading({ label: { ...crispbread, carbs: 571 } })).toBeNull();
    expect(parseLabelReading({ label: { ...crispbread, fat: 40, carbs: 70 } })).toBeNull();
    expect(parseLabelReading({ label: { ...crispbread, fiber: 940 } })).toMatchObject({
      kcal: 312,
      fiber: null,
    });
    expect(parseLabelReading({ label: null })).toBeNull();
    expect(parseLabelReading('garbage')).toBeNull();
  });
});

describe('reading a label through the client', () => {
  const respond = (body: unknown) =>
    jest.fn(async () => new Response(JSON.stringify(body), { status: 200 }));

  it('asks the server for the label task', async () => {
    const fetch = respond({ label: crispbread });
    const client = createPhotoClient({ endpoint: 'https://example.test/estimate', fetch });
    expect(await client.readLabel(IMAGE)).toEqual(crispbread);
    const init = (fetch.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(JSON.parse(String(init.body))).toEqual({ image: IMAGE, locale: 'ru', task: 'label' });
  });

  it('reports a label nobody could read as nothing found', async () => {
    const client = createPhotoClient({
      endpoint: 'https://example.test/estimate',
      fetch: respond({ label: null }),
    });
    await expect(client.readLabel(IMAGE)).rejects.toEqual(
      new PhotoRequestError({ kind: 'nothing_found' }),
    );
  });

  it('has a demo label that says it is an example', async () => {
    const label = await createDemoPhotoClient({ delayMs: 0 }).readLabel(IMAGE);
    expect(label.name).toMatch(/^Пример/);
  });
});

describe('applyLabel', () => {
  it('replaces the numbers but keeps a name the person typed', () => {
    const draft = { ...emptyFoodDraft('Хлебцы'), kcal: '300', sugar: '2' };
    expect(applyLabel(draft, crispbread)).toMatchObject({
      name: 'Хлебцы',
      brand: 'Хлебцы-Молодцы',
      kcal: '312',
      protein: '12,6',
      fat: '3,3',
      carbs: '57,1',
      fiber: '9,4',
      sugar: '', // not on this label
      salt: '0,03',
    });
  });
});

describe('food editor with a label photo', () => {
  it('fills the form from the label and saves what the person checked', async () => {
    const client = labelClient(async () => crispbread);
    await renderWithApp(<FoodEditScreen />, db, undefined, client);

    await fireEvent.press(await screen.findByText('Из галереи'));
    await waitFor(() => expect(screen.getByLabelText('Калории, ккал').props.value).toBe('312'));
    expect(client.readLabel).toHaveBeenCalledWith({
      base64: PREPARED.base64,
      mimeType: 'image/jpeg',
    });
    expect(screen.getByLabelText('Название').props.value).toBe('Хлебцы гречневые');
    expect(screen.getByLabelText('Клетчатка, г').props.value).toBe('9,4');
    expect(screen.getByTestId('label-note')).toHaveTextContent(
      'Числа взяты с фото этикетки. Сверьте их с упаковкой перед сохранением.',
    );

    await fireEvent.changeText(screen.getByLabelText('Сахар, г'), '1,1');
    await fireEvent.press(screen.getByText('Сохранить продукт'));
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    const [saved] = await db.select().from(foods).all();
    expect(saved).toMatchObject({
      name: 'Хлебцы гречневые',
      brand: 'Хлебцы-Молодцы',
      kcal100: 312,
      fiber100: 9.4,
      sugar100: 1.1,
      salt100: 0.03,
    });
  });

  it('says when the label was per serving or per 100 ml, and in the demo', async () => {
    const client = labelClient(async () => ({ ...crispbread, per: '100ml', servingGrams: 30 }), {
      demo: true,
    });
    await renderWithApp(<FoodEditScreen />, db, undefined, client);

    await fireEvent.press(await screen.findByText('Снять этикетку'));
    expect(await screen.findByTestId('label-note')).toHaveTextContent(
      'Демо-режим: сервер распознавания не подключён, числа ниже только пример. ' +
        'Числа взяты с фото этикетки. Сверьте их с упаковкой перед сохранением. ' +
        'На этикетке значения на 100 мл. ' +
        'На этикетке были значения на порцию 30 г, они пересчитаны на 100 г.',
    );
  });

  it('explains what went wrong and leaves the form as it was', async () => {
    const client = labelClient(async () => {
      throw new PhotoRequestError({ kind: 'nothing_found' });
    });
    await renderWithApp(<FoodEditScreen />, db, undefined, client);
    await fireEvent.changeText(await screen.findByLabelText('Калории, ккал'), '250');

    await fireEvent.press(screen.getByText('Из галереи'));
    expect(await screen.findByText(/Не удалось прочитать таблицу пищевой ценности/)).toBeTruthy();
    expect(screen.getByLabelText('Калории, ккал').props.value).toBe('250');
    expect(screen.queryByTestId('label-note')).toBeNull();

    picker.requestCameraPermissionsAsync.mockResolvedValue({
      granted: false,
      canAskAgain: false,
      status: 'denied',
      expires: 'never',
    } as never);
    await fireEvent.press(screen.getByText('Снять этикетку'));
    expect(await screen.findByText(/Доступ к камере выключен/)).toBeTruthy();
    expect(screen.getByText('Открыть настройки')).toBeTruthy();
    expect(picker.launchCameraAsync).not.toHaveBeenCalled();
  });

  it('is hidden when there is no recognition server', async () => {
    await renderWithApp(<FoodEditScreen />, db, undefined, createPhotoClient({ endpoint: '' }));
    expect(await screen.findByLabelText('Название')).toBeTruthy();
    expect(screen.queryByText('Заполнить по фото этикетки')).toBeNull();
  });
});
