import { EXTRAS, roundExtra, type Extras } from '@/domain/nutrition';
import { parseNumber } from '@/lib/format';
import { normalizeSearch } from '@/lib/search';

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Longest name that still fits a search row. */
export const MAX_SET_NAME = 60;

export type SetNameError = 'name_required' | 'name_too_long';

/** The trimmed name of a new set, or why it cannot be saved. */
export function validateSetName(name: string): { value: string } | { error: SetNameError } {
  const value = name.trim();
  if (value === '') return { error: 'name_required' };
  if (value.length > MAX_SET_NAME) return { error: 'name_too_long' };
  return { value };
}

/**
 * What a set holds, for its row: the food names in order and the calories. Listing the
 * names avoids "3 продукта" style counts that need Russian plural forms.
 */
export function setSummary(items: { name: string; kcal: number }[]): {
  names: string;
  kcal: number;
} {
  return {
    names: items.map((i) => i.name).join(', '),
    kcal: items.reduce((sum, i) => sum + i.kcal, 0),
  };
}

/** Whether a set's name matches what is typed in search (case and ё/е ignored). */
export function setMatches(name: string, query: string): boolean {
  const q = normalizeSearch(query.trim());
  return q === '' || normalizeSearch(name).includes(q);
}

/** Most grams one food of a set may have, as for a diary entry. */
export const SET_ITEM_MAX_GRAMS = 5000;

type SetItemNumbers = {
  grams: number | null;
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
} & Extras;

/**
 * A set's food at another weight: its saved numbers in proportion, rounded like a diary entry.
 * Unknown fiber, sugars or salt stay unknown. A food without a weight (quick calories) cannot
 * be weighed again and comes back as it is.
 */
export function scaleSetItem<T extends SetItemNumbers>(item: T, grams: number): T {
  if (item.grams == null || item.grams <= 0 || grams === item.grams) return item;
  const k = grams / item.grams;
  const scaled = {
    ...item,
    grams,
    kcal: Math.round(item.kcal * k),
    protein: round1(item.protein * k),
    fat: round1(item.fat * k),
    carbs: round1(item.carbs * k),
  };
  for (const extra of EXTRAS) {
    const value = item[extra];
    scaled[extra] = value == null ? null : roundExtra(extra, value * k);
  }
  return scaled;
}

export interface SetEditErrors {
  name?: SetNameError;
  /** Every food was taken out; a set needs at least one, or it should be deleted. */
  items?: 'items_required';
  /** Ids of the foods whose weight is not a number from 1 to SET_ITEM_MAX_GRAMS. */
  grams: string[];
}

/**
 * Checks an edited set: the name, the foods left in it and their typed weights (keyed by item
 * id; foods without a weight have none). Gives the name and the foods with their new numbers,
 * in the set's order, or the errors.
 */
export function validateSetEdit<T extends SetItemNumbers & { id: string }>(
  name: string,
  items: T[],
  grams: Record<string, string>,
): { value: { name: string; items: T[] } } | { errors: SetEditErrors } {
  const errors: SetEditErrors = { grams: [] };
  const checked = validateSetName(name);
  if ('error' in checked) errors.name = checked.error;
  if (items.length === 0) errors.items = 'items_required';
  const result: T[] = [];
  for (const item of items) {
    if (item.grams == null) {
      result.push(item);
      continue;
    }
    const typed = parseNumber(grams[item.id] ?? '');
    if (typed == null || typed < 1 || typed > SET_ITEM_MAX_GRAMS) {
      errors.grams.push(item.id);
      continue;
    }
    result.push(scaleSetItem(item, typed));
  }
  if ('error' in checked || errors.items || errors.grams.length > 0) return { errors };
  return { value: { name: checked.value, items: result } };
}
