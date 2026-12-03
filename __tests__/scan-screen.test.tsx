import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Linking } from 'react-native';

import BarcodeScanScreen from '@/app/food/scan';
import { createFood, getFood, getUserFoodByBarcode } from '@/repositories/foods';
import type { Db } from '@/repositories/types';
import { OffRequestError, type OffClient } from '@/services/off/client';
import type { OffProduct } from '@/services/off/parse';

import { CAMERA_GRANTED, setCameraPermission } from '../test-utils/camera-mock';
import { renderWithApp, TEST_USER } from '../test-utils/render';
import { resetRouterMock } from '../test-utils/router-mock';
import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));
jest.mock('expo-router', () => require('../test-utils/router-mock').routerMock());
jest.mock('expo-camera', () => require('../test-utils/camera-mock').cameraMock());

const params = useLocalSearchParams as jest.Mock;
const CODE = '4607001771777';
const kefir: OffProduct = {
  barcode: CODE,
  name: 'Кефир 2,5%',
  brand: 'Простоквашино',
  per100: { kcal100: 53, protein100: 2.9, fat100: 2.5, carbs100: 4 },
  isLiquid: true,
  incomplete: false,
  portions: [],
};
let db: Db;

const offWith = (getProduct: OffClient['getProduct']): OffClient => ({
  getProduct: jest.fn(getProduct),
  search: jest.fn(),
});
const scan = (data: string, type = 'ean13') =>
  fireEvent(screen.getByTestId('barcode-camera'), 'barcodeScanned', { type, data });

beforeEach(async () => {
  db = await createTestDb();
  jest.clearAllMocks();
  resetRouterMock();
  setCameraPermission(CAMERA_GRANTED);
  params.mockReturnValue({ meal: 'breakfast', date: '2026-12-03' });
});

describe('BarcodeScanScreen', () => {
  it('opens a food the person already has without asking Open Food Facts', async () => {
    const food = await createFood(db, TEST_USER, {
      ...kefir.per100,
      name: 'Кефир',
      brand: null,
      barcode: CODE,
    });
    const off = offWith(async () => kefir);
    await renderWithApp(<BarcodeScanScreen />, db, off);

    await scan(CODE);
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith({
        pathname: '/food/add',
        params: {
          meal: 'breakfast',
          date: '2026-12-03',
          ref: `food:${food.id}`,
          method: 'barcode',
        },
      }),
    );
    expect(off.getProduct).not.toHaveBeenCalled();
  });

  it('downloads an unknown product once, keeps it, and opens it', async () => {
    const off = offWith(async () => kefir);
    await renderWithApp(<BarcodeScanScreen />, db, off);

    // The camera reports the same code several times before scanning stops.
    await scan(CODE);
    await scan(CODE);
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    expect(off.getProduct).toHaveBeenCalledTimes(1);
    expect(off.getProduct).toHaveBeenCalledWith(CODE);

    const saved = await getUserFoodByBarcode(db, TEST_USER, CODE);
    expect(saved).toMatchObject({ name: 'Кефир 2,5%', source: 'off', kcal100: 53 });
    expect(router.replace).toHaveBeenCalledWith({
      pathname: '/food/add',
      params: {
        meal: 'breakfast',
        date: '2026-12-03',
        ref: `food:${saved!.id}`,
        method: 'barcode',
      },
    });
  });

  it('reads UPC-E codes and ignores misreads', async () => {
    const off = offWith(async () => ({ ...kefir, barcode: '0042100005264' }));
    await renderWithApp(<BarcodeScanScreen />, db, off);

    await scan('4607001771778'); // wrong check digit
    expect(off.getProduct).not.toHaveBeenCalled();

    await scan('04252614', 'upc_e');
    await waitFor(() => expect(off.getProduct).toHaveBeenCalledWith('0042100005264'));
  });

  it('offers to create a food for a code Open Food Facts does not know', async () => {
    const off = offWith(async () => {
      throw new OffRequestError({ kind: 'not_found' });
    });
    await renderWithApp(<BarcodeScanScreen />, db, off);

    await scan(CODE);
    expect(await screen.findByText(new RegExp(`Товара с кодом ${CODE} нет`))).toBeTruthy();
    // Scanning pauses while the message is shown, so the same code is not looked up again.
    expect(screen.getByTestId('barcode-camera').props.onBarcodeScanned).toBeUndefined();

    await fireEvent.press(screen.getByText('Создать продукт'));
    expect(router.replace).toHaveBeenCalledWith({
      pathname: '/food/edit',
      params: { meal: 'breakfast', date: '2026-12-03', barcode: CODE },
    });

    await fireEvent.press(screen.getByText('Сканировать другой'));
    expect(screen.queryByText(/нет в Open Food Facts/)).toBeNull();
    await scan(CODE);
    await waitFor(() => expect(off.getProduct).toHaveBeenCalledTimes(2));
  });

  it('lets the person retry after a network error', async () => {
    const getProduct = jest
      .fn<Promise<OffProduct>, [string]>()
      .mockRejectedValueOnce(new OffRequestError({ kind: 'network' }))
      .mockResolvedValueOnce(kefir);
    await renderWithApp(<BarcodeScanScreen />, db, { getProduct, search: jest.fn() });

    await scan(CODE);
    expect(await screen.findByText(/Нет связи с Open Food Facts/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Повторить'));
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    expect(getProduct).toHaveBeenCalledTimes(2);
  });

  it('finds a food by digits typed by hand and rejects impossible codes', async () => {
    const off = offWith(async () => kefir);
    await renderWithApp(<BarcodeScanScreen />, db, off);

    const input = screen.getByLabelText('Цифры под штрихкодом');
    await fireEvent.changeText(input, '4607001771778');
    await fireEvent.press(screen.getByText('Найти'));
    expect(screen.getByText('Такого штрихкода не бывает. Проверьте цифры.')).toBeTruthy();
    expect(off.getProduct).not.toHaveBeenCalled();

    await fireEvent.changeText(input, '460 7001 771777');
    await fireEvent.press(screen.getByText('Найти'));
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    expect(off.getProduct).toHaveBeenCalledWith(CODE);
  });

  it('looks a typed code up once while the keyboard search key is pressed again', async () => {
    let answer: (product: OffProduct) => void = () => {};
    const off = offWith(() => new Promise((resolve) => (answer = resolve)));
    await renderWithApp(<BarcodeScanScreen />, db, off);

    const input = screen.getByLabelText('Цифры под штрихкодом');
    await fireEvent.changeText(input, CODE);
    await fireEvent(input, 'submitEditing');
    await waitFor(() => expect(off.getProduct).toHaveBeenCalledTimes(1));
    await fireEvent(input, 'submitEditing');
    answer(kefir);

    await waitFor(() => expect(router.replace).toHaveBeenCalledTimes(1));
    expect(off.getProduct).toHaveBeenCalledTimes(1);
    expect(await getUserFoodByBarcode(db, TEST_USER, CODE)).toMatchObject({ source: 'off' });
  });

  it('toggles the torch', async () => {
    await renderWithApp(<BarcodeScanScreen />, db);
    expect(screen.getByTestId('barcode-camera').props.enableTorch).toBe(false);
    await fireEvent.press(screen.getByText('Включить фонарик'));
    expect(screen.getByTestId('barcode-camera').props.enableTorch).toBe(true);
    expect(screen.getByText('Выключить фонарик')).toBeTruthy();
  });

  it('asks for camera access', async () => {
    const request = setCameraPermission({ granted: false, canAskAgain: true });
    await renderWithApp(<BarcodeScanScreen />, db);
    expect(screen.queryByTestId('barcode-camera')).toBeNull();
    await fireEvent.press(screen.getByText('Разрешить доступ к камере'));
    expect(request).toHaveBeenCalled();
  });

  it('points to settings once camera access is refused for good', async () => {
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    setCameraPermission({ granted: false, canAskAgain: false });
    await renderWithApp(<BarcodeScanScreen />, db);
    expect(screen.getByText(/Доступ к камере выключен/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Открыть настройки'));
    expect(openSettings).toHaveBeenCalled();
    // Typing the code still works without the camera.
    expect(screen.getByLabelText('Цифры под штрихкодом')).toBeTruthy();
    openSettings.mockRestore();
  });

  it('keeps a product the person edited when the same code is scanned again', async () => {
    const own = await createFood(db, TEST_USER, {
      ...kefir.per100,
      kcal100: 60,
      name: 'Мой кефир',
      brand: null,
      barcode: CODE,
    });
    await renderWithApp(
      <BarcodeScanScreen />,
      db,
      offWith(async () => kefir),
    );
    await scan(CODE);
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    expect(await getFood(db, own.id)).toMatchObject({ name: 'Мой кефир', kcal100: 60 });
  });
});
