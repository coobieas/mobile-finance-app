/**
 * Contract with the photo recognition server (the Supabase Edge Function in
 * supabase/functions/estimate-photo, in front of a vision model). The app sends
 *   POST <endpoint>  { "image": { "base64": "...", "mimeType": "image/jpeg" }, "locale": "ru" }
 * and expects
 *   { "items": [{ "name": "Гречка отварная", "grams": 180, "kcal": 198, "protein": 7.6,
 *                 "fat": 2, "carbs": 38, "confidence": "medium" }] }
 * with grams and nutrition for the whole visible portion of each dish. Everything the server
 * returns is checked here, and the person always reviews the result before it is saved.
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
