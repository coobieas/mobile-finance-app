import type { DiaryEntry, Food, FoodPortion } from '@/db/schema';
import {
  EXTRAS,
  forGrams,
  macroMismatch,
  per100Of,
  type Extra,
  type Nutrients,
  type Per100,
} from '@/domain/nutrition';
import { numToInput, parseNumber } from '@/lib/format';
import type { FoodRef } from '@/lib/food-ref';
import { normalizeSearch } from '@/lib/search';
import type { FoodInput, PortionInput } from '@/repositories/foods';
import type { LabelReading } from '@/services/photo/parse';

import { extraToInput, parseExtra } from '@/features/nutrients/format';

/** A food ready to be logged, whatever its source (user food now; built-in base and OFF later). */
export interface FoodDetails {
  ref: FoodRef;
  /** Row id in `foods`, when the food lives there and can be edited. */
  foodId: string | null;
  /** Recipes are edited in the recipe editor, other foods in the food editor. */
  isRecipe: boolean;
  /** Data from Open Food Facts, which must be credited (ODbL) wherever it is shown. */
  fromOff: boolean;
  name: string;
  brand: string | null;
  per100: Per100;
  portions: PortionInput[];
}

export function detailsFromFood(food: Food, portions: FoodPortion[]): FoodDetails {
  return {
    ref: `food:${food.id}`,
    foodId: food.userId ? food.id : null,
    isRecipe: food.source === 'recipe',
    fromOff: food.source === 'off',
    name: food.name,
    brand: food.brand,
    per100: per100Of(food),
    portions: portions.map((p) => ({ label: p.label, grams: p.grams })),
  };
}

/** Grams to suggest first: what the person ate last time, else the first portion, else 100 g. */
export function defaultGrams(details: FoodDetails, lastGrams?: number | null): number {
  if (lastGrams && lastGrams > 0) return lastGrams;
  return details.portions[0]?.grams ?? 100;
}

export function nutritionFor(details: FoodDetails, grams: number): Nutrients {
  return forGrams(details.per100, grams);
}

/** Most portions in one entry; more is surely a typo (the weight limit is 5 kg anyway). */
export const PORTION_COUNT_MAX = 50;

/** Counts of a portion the form steps through: halves below one, then whole numbers. */
const HALF = 0.5;

/**
 * The portion that `grams` is a whole or half number of (2 × "1 шт." for 120 g), so the
 * form can show the count; the first fitting portion wins, null when none fits.
 */
export function portionCountFor(
  grams: number,
  portions: readonly PortionInput[],
): { index: number; count: number } | null {
  if (!(grams > 0)) return null;
  for (const [index, p] of portions.entries()) {
    if (!(p.grams > 0)) continue;
    const halves = (grams / p.grams) * 2;
    const rounded = Math.round(halves);
    if (rounded >= 1 && Math.abs(halves - rounded) < 1e-6 && rounded * HALF <= PORTION_COUNT_MAX) {
      return { index, count: rounded * HALF };
    }
  }
  return null;
}

/** Next count for the − / + buttons: ½ below one, then whole numbers up to the maximum. */
export function stepPortionCount(count: number | null, direction: 1 | -1): number {
  const c = count != null && count > 0 ? count : 1;
  if (direction > 0) return c < 1 ? 1 : Math.min(PORTION_COUNT_MAX, Math.floor(c + 1e-9) + 1);
  return c <= 1 ? HALF : Math.ceil(c - 1e-9) - 1;
}

/** Weight of `count` portions, to a tenth of a gram like the weight field. */
export function gramsForCount(count: number, portionGrams: number): number {
  return Math.round(count * portionGrams * 10) / 10;
}

/** Display name for the diary: "Гречка, Мистраль". */
export function entryName(details: Pick<FoodDetails, 'name' | 'brand'>): string {
  return details.brand ? `${details.name}, ${details.brand}` : details.name;
}

/** The food editor form; numbers are per 100 g and stay strings until saved. */
export interface FoodDraft {
  name: string;
  brand: string;
  kcal: string;
  protein: string;
  fat: string;
  carbs: string;
  /** Optional: empty means not on the label. */
  fiber: string;
  sugar: string;
  salt: string;
  portions: { label: string; grams: string }[];
}

export function emptyFoodDraft(name = ''): FoodDraft {
  return {
    name,
    brand: '',
    kcal: '',
    protein: '',
    fat: '',
    carbs: '',
    fiber: '',
    sugar: '',
    salt: '',
    portions: [],
  };
}

export function draftFromFood(food: Food, portions: FoodPortion[]): FoodDraft {
  return {
    name: food.name,
    brand: food.brand ?? '',
    kcal: numToInput(food.kcal100),
    protein: numToInput(food.protein100),
    fat: numToInput(food.fat100),
    carbs: numToInput(food.carbs100),
    fiber: extraToInput('fiber', food.fiber100),
    sugar: extraToInput('sugar', food.sugar100),
    salt: extraToInput('salt', food.salt100),
    portions: portions.map((p) => ({ label: p.label, grams: numToInput(p.grams) })),
  };
}

type EntrySource = Pick<
  DiaryEntry,
  'name' | 'grams' | 'kcal' | 'protein' | 'fat' | 'carbs' | Extra | 'method'
>;

/**
 * A diary entry typed by hand or estimated from a photo can become one of the person's own
 * foods, so it is found in search next time. Its weight is needed for the values per 100 g;
 * quick calories have none, and an entry of a food that still exists has nothing to add.
 */
export function canSaveAsFood(entry: EntrySource, hasFood: boolean): boolean {
  return !hasFood && entry.method !== 'quick' && entry.grams != null && entry.grams > 0;
}

/**
 * The food editor filled from an entry: its numbers scaled to 100 g (kcal whole, like on
 * labels) and its weight as the one portion, named `portionLabel`. Unknown extras stay empty.
 */
export function foodDraftFromEntry(entry: EntrySource, portionLabel: string): FoodDraft {
  const grams = entry.grams ?? 100;
  const per100 = (n: number) => (n * 100) / grams;
  const extra = (key: Extra) => {
    const value = entry[key];
    return extraToInput(key, value == null ? null : per100(value));
  };
  return {
    name: entry.name,
    brand: '',
    kcal: numToInput(Math.round(per100(entry.kcal))),
    protein: numToInput(per100(entry.protein)),
    fat: numToInput(per100(entry.fat)),
    carbs: numToInput(per100(entry.carbs)),
    fiber: extra('fiber'),
    sugar: extra('sugar'),
    salt: extra('salt'),
    portions: [{ label: portionLabel, grams: numToInput(grams) }],
  };
}

/**
 * The editor filled from a photo of the package label: every number is replaced by the
 * printed one (empty when the label does not give it), while a name or brand the person has
 * already typed is kept.
 */
export function applyLabel(draft: FoodDraft, label: LabelReading): FoodDraft {
  return {
    ...draft,
    name: draft.name.trim() ? draft.name : (label.name ?? ''),
    brand: draft.brand.trim() ? draft.brand : (label.brand ?? ''),
    kcal: numToInput(label.kcal),
    protein: numToInput(label.protein),
    fat: numToInput(label.fat),
    carbs: numToInput(label.carbs),
    fiber: extraToInput('fiber', label.fiber),
    sugar: extraToInput('sugar', label.sugar),
    salt: extraToInput('salt', label.salt),
  };
}

/**
 * Whether a food saved as a new one from the editor would be named like the one it came
 * from: same name and producer, ignoring case, ё and extra spaces.
 */
export function sameFoodName(
  a: Pick<FoodDraft, 'name' | 'brand'>,
  b: Pick<FoodDraft, 'name' | 'brand'>,
) {
  return (
    normalizeSearch(a.name) === normalizeSearch(b.name) &&
    normalizeSearch(a.brand) === normalizeSearch(b.brand)
  );
}

export type FoodErrorCode =
  | 'name_required'
  | 'kcal_out_of_range'
  | 'macro_out_of_range'
  | 'macros_over_100'
  | 'extra_out_of_range'
  | 'portion_invalid';

export type FoodField =
  'name' | 'kcal' | 'protein' | 'fat' | 'carbs' | 'macros' | Extra | 'portions';
export type FoodErrors = Partial<Record<FoodField, FoodErrorCode>>;

/** Pure fat has about 900 kcal per 100 g; a little headroom for rounding on labels. */
const MAX_KCAL_100 = 950;
/** Protein + fat + carbs can't really exceed 100 g per 100 g; labels round, so allow 105. */
const MAX_MACROS_SUM = 105;

export function validateFood(draft: FoodDraft):
  | { value: { food: FoodInput; portions: PortionInput[] }; errors: FoodErrors }
  | {
      value: null;
      errors: FoodErrors;
    } {
  const errors: FoodErrors = {};
  const name = draft.name.trim();
  if (!name) errors.name = 'name_required';

  const kcal = parseNumber(draft.kcal);
  if (kcal == null || kcal > MAX_KCAL_100) errors.kcal = 'kcal_out_of_range';

  const macros = { protein: 0, fat: 0, carbs: 0 };
  for (const key of ['protein', 'fat', 'carbs'] as const) {
    if (draft[key].trim() === '') continue;
    const n = parseNumber(draft[key]);
    if (n == null || n > 100) errors[key] = 'macro_out_of_range';
    else macros[key] = n;
  }
  if (macros.protein + macros.fat + macros.carbs > MAX_MACROS_SUM)
    errors.macros = 'macros_over_100';

  const extras: Record<Extra, number | null> = { fiber: null, sugar: null, salt: null };
  for (const extra of EXTRAS) {
    const parsed = parseExtra(draft[extra], 100);
    if ('error' in parsed) errors[extra] = 'extra_out_of_range';
    else extras[extra] = parsed.value;
  }

  const portions: PortionInput[] = [];
  for (const p of draft.portions) {
    const label = p.label.trim();
    const grams = parseNumber(p.grams);
    if (!label && p.grams.trim() === '') continue; // empty row, ignore
    if (!label || grams == null || grams <= 0 || grams > 5000) {
      errors.portions = 'portion_invalid';
      continue;
    }
    portions.push({ label, grams });
  }

  if (Object.keys(errors).length > 0 || kcal == null) return { value: null, errors };
  return {
    value: {
      food: {
        name,
        brand: draft.brand.trim() || null,
        kcal100: kcal,
        protein100: macros.protein,
        fat100: macros.fat,
        carbs100: macros.carbs,
        fiber100: extras.fiber,
        sugar100: extras.sugar,
        salt100: extras.salt,
      },
      portions,
    },
    errors: {},
  };
}

export function foodMacroMismatch(draft: FoodDraft): number | null {
  const kcal = parseNumber(draft.kcal);
  if (kcal == null) return null;
  return macroMismatch({
    kcal,
    protein: parseNumber(draft.protein) ?? 0,
    fat: parseNumber(draft.fat) ?? 0,
    carbs: parseNumber(draft.carbs) ?? 0,
  });
}
