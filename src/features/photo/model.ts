import type { Nutrients } from '@/domain/nutrition';
import { numToInput, parseNumber } from '@/lib/format';
import type { Confidence, PhotoEstimate } from '@/services/photo/parse';

export type NutrientField = keyof Nutrients;
const FIELDS: NutrientField[] = ['kcal', 'protein', 'fat', 'carbs'];

/** One recognised dish as an editable draft; numbers stay strings until saved. */
export interface PhotoItemDraft {
  key: string;
  name: string;
  grams: string;
  kcal: string;
  protein: string;
  fat: string;
  carbs: string;
  confidence: Confidence;
  /** Nutrition per gram, so changing the weight rescales the numbers. */
  perGram: Nutrients;
}

export function draftFromEstimate(estimate: PhotoEstimate): PhotoItemDraft[] {
  return estimate.items.map((item, i) => ({
    key: String(i),
    name: item.name,
    grams: numToInput(item.grams),
    kcal: numToInput(Math.round(item.kcal)),
    protein: numToInput(item.protein),
    fat: numToInput(item.fat),
    carbs: numToInput(item.carbs),
    confidence: item.confidence,
    perGram: {
      kcal: item.kcal / item.grams,
      protein: item.protein / item.grams,
      fat: item.fat / item.grams,
      carbs: item.carbs / item.grams,
    },
  }));
}

/** New weight: calories and macros follow it in proportion. */
export function withGrams(item: PhotoItemDraft, text: string): PhotoItemDraft {
  const grams = parseNumber(text);
  if (grams == null || grams <= 0) return { ...item, grams: text };
  const scaled = Object.fromEntries(
    FIELDS.map((f) => [
      f,
      numToInput(f === 'kcal' ? Math.round(item.perGram[f] * grams) : item.perGram[f] * grams),
    ]),
  ) as Record<NutrientField, string>;
  return { ...item, grams: text, ...scaled };
}

/** A corrected number: it also becomes the base for later weight changes. */
export function withNutrient(
  item: PhotoItemDraft,
  field: NutrientField,
  text: string,
): PhotoItemDraft {
  const value = parseNumber(text);
  const grams = parseNumber(item.grams);
  const perGram =
    value != null && grams != null && grams > 0
      ? { ...item.perGram, [field]: value / grams }
      : item.perGram;
  return { ...item, [field]: text, perGram };
}

export type PhotoItemError = 'name_required' | 'grams_invalid' | 'kcal_invalid' | 'macros_invalid';

export interface PhotoEntry extends Nutrients {
  name: string;
  grams: number;
}

const MAX_GRAMS = 3000;
const MAX_KCAL_100 = 950;

export function validatePhotoItems(items: PhotoItemDraft[]): {
  entries: PhotoEntry[] | null;
  errors: Record<string, PhotoItemError>;
} {
  const errors: Record<string, PhotoItemError> = {};
  const entries: PhotoEntry[] = [];
  for (const item of items) {
    const name = item.name.trim();
    const grams = parseNumber(item.grams);
    const kcal = parseNumber(item.kcal);
    const macros = (['protein', 'fat', 'carbs'] as const).map((f) =>
      item[f].trim() === '' ? 0 : parseNumber(item[f]),
    );
    if (!name) errors[item.key] = 'name_required';
    else if (grams == null || grams <= 0 || grams > MAX_GRAMS) errors[item.key] = 'grams_invalid';
    else if (kcal == null || (kcal / grams) * 100 > MAX_KCAL_100) errors[item.key] = 'kcal_invalid';
    else if (
      macros.some((m) => m == null) ||
      macros.reduce<number>((a, m) => a + (m ?? 0), 0) > grams * 1.05
    )
      errors[item.key] = 'macros_invalid';
    else {
      const [protein, fat, carbs] = macros as number[];
      entries.push({ name, grams, kcal, protein, fat, carbs });
    }
  }
  return Object.keys(errors).length > 0 || entries.length === 0
    ? { entries: null, errors }
    : { entries, errors };
}

/** Sum of what can be read from the drafts, for the running total. */
export function draftTotal(items: PhotoItemDraft[]): Nutrients {
  const total = { kcal: 0, protein: 0, fat: 0, carbs: 0 };
  for (const item of items) {
    for (const f of FIELDS) total[f] += parseNumber(item[f]) ?? 0;
  }
  return total;
}
