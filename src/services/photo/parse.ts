/**
 * Contract with the photo recognition server (the Supabase Edge Function in
 * supabase/functions/estimate-photo, in front of a vision model). For a meal the app sends
 *   POST <endpoint>  { "image": { "base64": "...", "mimeType": "image/jpeg" }, "locale": "ru" }
 * and expects
 *   { "items": [{ "name": "Гречка отварная", "grams": 180, "kcal": 198, "protein": 7.6,
 *                 "fat": 2, "carbs": 38, "confidence": "medium" }] }
 * with grams and nutrition for the whole visible portion of each dish.
 *
 * For a package label it adds "task": "label" and expects the printed nutrition table,
 * scaled to 100 g (or 100 ml) by the server, or null when no table could be read:
 *   { "label": { "name": "Хлебцы гречневые", "brand": null, "per": "100g",
 *                "servingGrams": null, "kcal": 312, "protein": 12.6, "fat": 3.3,
 *                "carbs": 57.1, "fiber": 9.4, "sugar": 1.2, "salt": 0.03 } }
 * where any value but kcal may be null (not printed), and "servingGrams" is set when the
 * label only had per-serving values.
 *
 * Everything the server returns is checked here, and the person always reviews the result
 * before it is saved.
 */

export type Confidence = 'low' | 'medium' | 'high';

export interface PhotoItem {
  name: string;
  grams: number;
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  confidence: Confidence;
}

export interface PhotoEstimate {
  items: PhotoItem[];
}

const MAX_ITEMS = 10;
const MAX_NAME = 80;
const MAX_GRAMS = 3000;
/** Pure fat is about 900 kcal per 100 g; a little headroom for rounding. */
const MAX_KCAL_100 = 950;

const num = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
const round1 = (n: number) => Math.round(n * 10) / 10;

function parseItem(raw: unknown): PhotoItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const name = typeof r.name === 'string' ? r.name.trim().slice(0, MAX_NAME) : '';
  const grams = num(r.grams);
  const kcal = num(r.kcal);
  const protein = num(r.protein) ?? 0;
  const fat = num(r.fat) ?? 0;
  const carbs = num(r.carbs) ?? 0;
  if (!name || grams == null || grams <= 0 || grams > MAX_GRAMS || kcal == null) return null;
  // Reject numbers no real food has: too dense in calories, or more macros than weight.
  if ((kcal / grams) * 100 > MAX_KCAL_100) return null;
  if (protein + fat + carbs > grams * 1.05) return null;
  const confidence: Confidence =
    r.confidence === 'low' || r.confidence === 'high' ? r.confidence : 'medium';
  return {
    name,
    grams: Math.round(grams),
    kcal: Math.round(kcal),
    protein: round1(protein),
    fat: round1(fat),
    carbs: round1(carbs),
    confidence,
  };
}

/** Valid dishes from the server's answer; implausible or malformed ones are dropped. */
export function parsePhotoEstimate(raw: unknown): PhotoEstimate {
  const list =
    raw && typeof raw === 'object' && Array.isArray((raw as { items?: unknown }).items)
      ? (raw as { items: unknown[] }).items
      : [];
  return {
    items: list
      .map(parseItem)
      .filter((i): i is PhotoItem => i !== null)
      .slice(0, MAX_ITEMS),
  };
}

/** A nutrition table copied from a package, per 100 g (or 100 ml); null values were not printed. */
export interface LabelReading {
  name: string | null;
  brand: string | null;
  per: '100g' | '100ml';
  servingGrams: number | null;
  kcal: number;
  protein: number | null;
  fat: number | null;
  carbs: number | null;
  fiber: number | null;
  sugar: number | null;
  salt: number | null;
}

const text = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, MAX_NAME) : null;
const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * The label from the server's answer, or null when there is none or its numbers are not
 * possible per 100 g (then it was misread, and filling the form with it would not help).
 */
export function parseLabelReading(raw: unknown): LabelReading | null {
  if (!raw || typeof raw !== 'object') return null;
  const label = (raw as { label?: unknown }).label;
  if (!label || typeof label !== 'object') return null;
  const r = label as Record<string, unknown>;
  const kcal = num(r.kcal);
  if (kcal == null || kcal > MAX_KCAL_100) return null;
  const macro = (key: string) => {
    const n = num(r[key]);
    return n == null ? null : round1(n);
  };
  const protein = macro('protein');
  const fat = macro('fat');
  const carbs = macro('carbs');
  if ([protein, fat, carbs].some((n) => n != null && n > 100)) return null;
  if ((protein ?? 0) + (fat ?? 0) + (carbs ?? 0) > 105) return null;
  // Fiber, sugars and salt are secondary: an impossible one is dropped, not the label.
  const extra = (key: string, round: (n: number) => number) => {
    const n = num(r[key]);
    return n == null || n > 100 ? null : round(n);
  };
  const serving = num(r.servingGrams);
  return {
    name: text(r.name),
    brand: text(r.brand),
    per: r.per === '100ml' ? '100ml' : '100g',
    servingGrams: serving && serving > 0 ? Math.round(serving) : null,
    kcal: Math.round(kcal),
    protein,
    fat,
    carbs,
    fiber: extra('fiber', round1),
    sugar: extra('sugar', round1),
    salt: extra('salt', round2),
  };
}
