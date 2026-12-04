import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { ImageManipulator } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';

import FoodPhotoScreen from '@/app/food/photo';
import { listEntriesByDate } from '@/repositories/diary';
import type { Db } from '@/repositories/types';
import { PhotoRequestError, type PhotoClient } from '@/services/photo/client';
import type { PhotoEstimate } from '@/services/photo/parse';

import { PREPARED, released, setManipulatorResult } from '../test-utils/image-manipulator-mock';
import { renderWithApp, TEST_USER } from '../test-utils/render';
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
const asset = {
  uri: 'file:///plate.heic',
  width: 4032,
  height: 3024,
  mimeType: 'image/heic',
};
const picked = { canceled: false as const, assets: [asset] };
const estimate: PhotoEstimate = {
  items: [
    { name: 'Борщ', grams: 300, kcal: 150, protein: 6, fat: 6, carbs: 18, confidence: 'medium' },
    { name: 'Хлеб', grams: 40, kcal: 100, protein: 3.2, fat: 0.8, carbs: 20, confidence: 'low' },
  ],
};
const photoClient = (impl: PhotoClient['estimate'], demo = false): PhotoClient => ({
  demo,
  available: true,
  estimate: jest.fn(impl),
  readLabel: jest.fn(),
});
let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  jest.clearAllMocks();
  resetRouterMock();
  setManipulatorResult();
  params.mockReturnValue({ meal: 'dinner', date: '2026-12-02' });
  picker.getPendingResultAsync.mockReset().mockResolvedValue(null);
  picker.launchImageLibraryAsync.mockReset().mockResolvedValue(picked);
  picker.launchCameraAsync.mockReset().mockResolvedValue(picked);
  picker.requestCameraPermissionsAsync.mockReset().mockResolvedValue({
    granted: true,
    canAskAgain: true,
    status: 'granted',
    expires: 'never',
  } as never);
});

describe('FoodPhotoScreen', () => {
  it('turns a photo into an editable draft and saves the dishes', async () => {
    const client = photoClient(async () => estimate);
    await renderWithApp(<FoodPhotoScreen />, db, undefined, client);

    await fireEvent.press(screen.getByText('Выбрать из галереи'));
    expect(await screen.findByDisplayValue('Борщ')).toBeTruthy();
    // The photo goes out scaled down and as JPEG, whatever the camera saved.
    expect(ImageManipulator.manipulate).toHaveBeenCalledWith('file:///plate.heic', {
      maxWidth: 1568,
      maxHeight: 1568,
    });
    expect(client.estimate).toHaveBeenCalledWith({
      base64: PREPARED.base64,
      mimeType: 'image/jpeg',
    });
    expect(released).toEqual(['image', 'context']);
    expect(screen.getByLabelText('Снимок еды').props.source).toEqual({ uri: PREPARED.uri });
    expect(screen.getByTestId('photo-total')).toHaveTextContent(
      'Итого: 250 ккал · Б 9 · Ж 7 · У 38',
    );
    expect(screen.queryByText(/Демо-режим/)).toBeNull();

    // Less soup: its numbers follow the weight. The bread goes.
    await fireEvent.changeText(screen.getAllByLabelText('Вес, г')[0], '200');
    expect(screen.getAllByLabelText('Ккал')[0].props.value).toBe('100');
    await fireEvent.press(screen.getAllByLabelText('Убрать блюдо')[1]);
    expect(screen.queryByDisplayValue('Хлеб')).toBeNull();

    await fireEvent.press(screen.getByText('Добавить в дневник'));
    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith('/'));
    const entries = await listEntriesByDate(db, TEST_USER, '2026-12-02');
    expect(entries).toMatchObject([
      {
        name: 'Борщ',
        grams: 200,
        kcal: 100,
        protein: 4,
        meal: 'dinner',
        method: 'photo',
        foodRef: null,
      },
    ]);
  });

  it('asks to fix a dish before saving', async () => {
    await renderWithApp(
      <FoodPhotoScreen />,
      db,
      undefined,
      photoClient(async () => estimate),
    );
    await fireEvent.press(screen.getByText('Выбрать из галереи'));
    await fireEvent.changeText((await screen.findAllByLabelText('Блюдо'))[0], '');
    await fireEvent.press(screen.getByText('Добавить в дневник'));
    expect(screen.getByText('Введите название.')).toBeTruthy();
    expect(await listEntriesByDate(db, TEST_USER, '2026-12-02')).toEqual([]);
  });

  it('takes a photo with the camera once access is given', async () => {
    const client = photoClient(async () => estimate);
    await renderWithApp(<FoodPhotoScreen />, db, undefined, client);
    await fireEvent.press(screen.getByText('Сфотографировать'));
    expect(await screen.findByDisplayValue('Хлеб')).toBeTruthy();
    expect(picker.launchCameraAsync).toHaveBeenCalledWith(
      expect.objectContaining({ mediaTypes: ['images'] }),
    );
  });

  it('explains when camera access is refused', async () => {
    picker.requestCameraPermissionsAsync.mockResolvedValue({
      granted: false,
      canAskAgain: false,
      status: 'denied',
      expires: 'never',
    } as never);
    await renderWithApp(<FoodPhotoScreen />, db);
    await fireEvent.press(screen.getByText('Сфотографировать'));
    expect(await screen.findByText(/Доступ к камере выключен/)).toBeTruthy();
    expect(screen.getByText('Открыть настройки')).toBeTruthy();
    expect(picker.launchCameraAsync).not.toHaveBeenCalled();
  });

  it('says when the photo cannot be read', async () => {
    setManipulatorResult(new Error('decode failed'));
    const client = photoClient(async () => estimate);
    await renderWithApp(<FoodPhotoScreen />, db, undefined, client);
    await fireEvent.press(screen.getByText('Выбрать из галереи'));
    expect(await screen.findByText(/Не удалось прочитать фото/)).toBeTruthy();
    expect(client.estimate).not.toHaveBeenCalled();
    expect(released).toEqual(['image', 'context']);
    expect(screen.getByText('Выбрать из галереи')).toBeEnabled();
  });

  it('says when recognition is not set up', async () => {
    const client = photoClient(async () => {
      throw new PhotoRequestError({ kind: 'not_configured' });
    });
    await renderWithApp(<FoodPhotoScreen />, db, undefined, client);
    await fireEvent.press(screen.getByText('Выбрать из галереи'));
    expect(await screen.findByText(/Распознавание по фото пока не подключено/)).toBeTruthy();
  });

  it('marks the demo stand-in as such', async () => {
    await renderWithApp(
      <FoodPhotoScreen />,
      db,
      undefined,
      photoClient(async () => estimate, true),
    );
    await fireEvent.press(screen.getByText('Выбрать из галереи'));
    expect(await screen.findByText(/Демо-режим/)).toBeTruthy();
  });

  it('picks up a photo taken while Android closed the app', async () => {
    picker.getPendingResultAsync.mockResolvedValue(picked);
    const client = photoClient(async () => estimate);
    await renderWithApp(<FoodPhotoScreen />, db, undefined, client);
    expect(await screen.findByDisplayValue('Борщ')).toBeTruthy();
    expect(client.estimate).toHaveBeenCalledTimes(1);
  });

  it('does nothing when the picker is cancelled', async () => {
    picker.launchImageLibraryAsync.mockResolvedValue({ canceled: true, assets: null });
    const client = photoClient(async () => estimate);
    await renderWithApp(<FoodPhotoScreen />, db, undefined, client);
    await fireEvent.press(screen.getByText('Выбрать из галереи'));
    expect(client.estimate).not.toHaveBeenCalled();
    expect(screen.getByText(/Сфотографируйте тарелку/)).toBeTruthy();
  });
});
