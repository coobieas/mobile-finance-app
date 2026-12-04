import { normalizeSearch } from '@/lib/search';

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
