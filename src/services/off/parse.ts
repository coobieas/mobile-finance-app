/**
 * Turns an Open Food Facts product into what the app needs. Handles both nutrition shapes:
 * the structure introduced in API v3.5 (`nutrition.aggregated_set`) and the older
 * `nutriments` object with `_100g` keys, still returned by the legacy search.
 */
import { EXTRAS, roundExtra, type Extra, type Per100 } from '@/domain/nutrition';
import { normalizeBarcode } from '@/lib/barcode';

export interface OffPortion {
  label: string;
  grams: number;
}

export interface OffProduct {
  barcode: string;
  name: string | null;
  brand: string | null;
  per100: Per100;
  /** Values are per 100 ml rather than per 100 g. */
  isLiquid: boolean;
  /** Some macros were missing on the label and are counted as 0. */
  incomplete: boolean;
  portions: OffPortion[];
}

export type OffParseFailure = 'no_barcode' | 'no_nutrition' | 'implausible';

type Json = Record<string, unknown>;

const KJ_PER_KCAL = 4.184;

const isObject = (v: unknown): v is Json =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function num(v: unknown): number | null {
  const n = typeof v === 'string' ? Number(v.replace(',', '.')) : v;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null;
}

function text(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

interface RawNutrition extends Record<Extra, number | null> {
  kcal: number | null;
  protein: number | null;
  fat: number | null;
  carbs: number | null;
  per: '100g' | '100ml' | 'serving';
}

/** Salt is sodium × 2.5 (EU Regulation 1169/2011, Annex I); used when only sodium is given. */
const SALT_PER_SODIUM = 2.5;

const saltOr = (salt: number | null, sodium: number | null) =>
  salt ?? (sodium == null ? null : sodium * SALT_PER_SODIUM);

/** Grams from a value in g, mg or µg. */
function toGrams(value: number | null, unit: string | undefined): number | null {
  if (value == null) return null;
  if (unit === 'mg') return value / 1000;
  if (unit === 'µg' || unit === 'μg' || unit === 'mcg') return value / 1_000_000;
  return value;
}

/** v3.5+: nutrition.aggregated_set = { per, nutrients: { "energy-kcal": { value, unit } } }. */
function fromAggregatedSet(product: Json): RawNutrition | null {
  const set = isObject(product.nutrition) ? product.nutrition.aggregated_set : undefined;
  if (!isObject(set) || !isObject(set.nutrients)) return null;
  const per = set.per === '100ml' || set.per === 'serving' ? set.per : '100g';
  const n = set.nutrients;
  const value = (key: string) => (isObject(n[key]) ? num(n[key].value) : null);
  const unit = (key: string) => (isObject(n[key]) ? text(n[key].unit)?.toLowerCase() : undefined);
  let kcal = value('energy-kcal');
  if (kcal == null && value('energy-kj') != null) kcal = value('energy-kj')! / KJ_PER_KCAL;
  if (kcal == null && value('energy') != null) {
    kcal = unit('energy') === 'kcal' ? value('energy') : value('energy')! / KJ_PER_KCAL;
  }
  const grams = (key: string) => toGrams(value(key), unit(key));
  return {
    kcal,
    protein: value('proteins'),
    fat: value('fat'),
    carbs: value('carbohydrates'),
    fiber: grams('fiber'),
    sugar: grams('sugars'),
    salt: saltOr(grams('salt'), grams('sodium')),
    per,
  };
}

/** Before v3.5: nutriments = { "energy-kcal_100g": 539, proteins_100g: 6.3, ... }. */
function fromNutriments(product: Json): RawNutrition | null {
  const n = product.nutriments;
  if (!isObject(n)) return null;
  const get = (key: string) => num(n[`${key}_100g`]);
  let kcal = get('energy-kcal');
  if (kcal == null && get('energy-kj') != null) kcal = get('energy-kj')! / KJ_PER_KCAL;
  if (kcal == null && get('energy') != null) kcal = get('energy')! / KJ_PER_KCAL; // energy_100g is kJ
  const per = product.nutrition_data_per === '100ml' ? '100ml' : '100g';
  return {
    kcal,
    protein: get('proteins'),
    fat: get('fat'),
    carbs: get('carbohydrates'),
    // The _100g values are in grams.
    fiber: get('fiber'),
    sugar: get('sugars'),
    salt: saltOr(get('salt'), get('sodium')),
    per,
  };
}

function portions(product: Json): OffPortion[] {
  const result: OffPortion[] = [];
  const serving = num(product.serving_quantity);
  const servingLabel = text(product.serving_size);
  if (serving && serving > 0 && serving <= 5000 && servingLabel) {
    result.push({ label: servingLabel, grams: serving });
  }
  const pack = num(product.product_quantity);
  const packLabel = text(product.quantity);
  if (pack && pack > 0 && pack <= 5000 && packLabel && pack !== serving) {
    result.push({ label: packLabel, grams: pack });
  }
  return result;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function parseOffProduct(
  product: unknown,
): { product: OffProduct; failure: null } | { product: null; failure: OffParseFailure } {
  if (!isObject(product)) return { product: null, failure: 'no_nutrition' };
  const barcode = normalizeBarcode(String(product.code ?? ''));
  if (!barcode) return { product: null, failure: 'no_barcode' };

  let raw = fromAggregatedSet(product) ?? fromNutriments(product);
  if (raw?.kcal == null) raw = fromNutriments(product) ?? raw;
  if (!raw || raw.kcal == null) return { product: null, failure: 'no_nutrition' };

  // Per-serving data only: scale to 100 g when the serving weight is known.
  let factor = 1;
  if (raw.per === 'serving') {
    const serving = num(product.serving_quantity);
    if (!serving) return { product: null, failure: 'no_nutrition' };
    factor = 100 / serving;
  }
  const per100: Per100 = {
    kcal100: Math.round(raw.kcal * factor),
    protein100: round1((raw.protein ?? 0) * factor),
    fat100: round1((raw.fat ?? 0) * factor),
    carbs100: round1((raw.carbs ?? 0) * factor),
  };
  const macroSum = per100.protein100 + per100.fat100 + per100.carbs100;
  if (
    per100.kcal100 > 950 ||
    per100.protein100 > 100 ||
    per100.fat100 > 100 ||
    per100.carbs100 > 100 ||
    macroSum > 105
  ) {
    return { product: null, failure: 'implausible' };
  }
  // Fiber, sugars and salt are secondary: an impossible one is dropped, not the product.
  for (const extra of EXTRAS) {
    const value = raw[extra];
    if (value == null) continue;
    const scaled = roundExtra(extra, value * factor);
    if (scaled <= 100) per100[`${extra}100`] = scaled;
  }

  const brands = text(product.brands);
  return {
    product: {
      barcode,
      name:
        text(product.product_name_ru) ??
        text(product.product_name) ??
        text(product.generic_name_ru) ??
        text(product.generic_name),
      brand: brands ? brands.split(',')[0].trim() : null,
      per100,
      isLiquid: raw.per === '100ml',
      incomplete: raw.protein == null || raw.fat == null || raw.carbs == null,
      portions: portions(product),
    },
    failure: null,
  };
}
