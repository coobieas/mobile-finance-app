/**
 * Fixtures follow the shapes in the Open Food Facts docs: the v3.5+ `nutrition.aggregated_set`
 * structure and the older `nutriments` object with `_100g` keys.
 */
import { parseOffProduct } from '@/services/off/parse';

const aggregated = (per: string, nutrients: Record<string, unknown>) => ({
  nutrition: { aggregated_set: { preparation: 'as_sold', per, nutrients } },
});

describe('parseOffProduct', () => {
  it('reads the v3.5+ nutrition structure', () => {
    const { product } = parseOffProduct({
      code: '4600000000008',
      product_name: 'Kefir',
      product_name_ru: 'Кефир 2,5%',
      brands: 'Простоквашино, Danone',
      serving_size: '250 ml',
      serving_quantity: 250,
      quantity: '930 г',
      product_quantity: '930',
      ...aggregated('100ml', {
        'energy-kcal': { value: 53, unit: 'kcal' },
        proteins: { value: 2.9, unit: 'g' },
        fat: { value: 2.5, unit: 'g' },
        carbohydrates: { value: 4, unit: 'g' },
      }),
    });
    expect(product).toEqual({
      barcode: '4600000000008',
      name: 'Кефир 2,5%',
      brand: 'Простоквашино',
      per100: { kcal100: 53, protein100: 2.9, fat100: 2.5, carbs100: 4 },
      isLiquid: true,
      incomplete: false,
      portions: [
        { label: '250 ml', grams: 250 },
        { label: '930 г', grams: 930 },
      ],
    });
  });

  it('reads the older nutriments object and converts kJ when kcal is missing', () => {
    const { product } = parseOffProduct({
      code: '3017624010701',
      product_name: 'Nutella',
      nutriments: {
        energy_100g: 2255,
        proteins_100g: 6.3,
        fat_100g: 30.9,
        carbohydrates_100g: 57.5,
      },
    });
    expect(product?.per100).toEqual({
      kcal100: 539,
      protein100: 6.3,
      fat100: 30.9,
      carbs100: 57.5,
    });
    expect(product?.name).toBe('Nutella');
    expect(product?.isLiquid).toBe(false);
  });

  it('falls back to nutriments when the new structure has no energy', () => {
    const { product } = parseOffProduct({
      code: '3017624010701',
      ...aggregated('100g', { fat: { value: 1, unit: 'g' } }),
      nutriments: { 'energy-kcal_100g': 100, fat_100g: 1 },
    });
    expect(product?.per100.kcal100).toBe(100);
    expect(product?.incomplete).toBe(true);
  });

  it('scales per-serving values to 100 g', () => {
    const { product } = parseOffProduct({
      code: '3017624010701',
      serving_quantity: '50',
      serving_size: '50 g',
      ...aggregated('serving', {
        'energy-kcal': { value: 200 },
        proteins: { value: 5 },
        fat: { value: 10 },
        carbohydrates: { value: 22 },
      }),
    });
    expect(product?.per100).toEqual({ kcal100: 400, protein100: 10, fat100: 20, carbs100: 44 });
  });

  it('refuses products it cannot use', () => {
    expect(parseOffProduct({ code: 'x', nutriments: {} }).failure).toBe('no_barcode');
    expect(parseOffProduct({ code: '3017624010701' }).failure).toBe('no_nutrition');
    expect(
      parseOffProduct({
        code: '3017624010701',
        ...aggregated('serving', { 'energy-kcal': { value: 90 } }),
      }).failure,
    ).toBe('no_nutrition');
    expect(
      parseOffProduct({ code: '3017624010701', nutriments: { 'energy-kcal_100g': 5390 } }).failure,
    ).toBe('implausible');
  });
});
