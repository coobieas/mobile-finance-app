/**
 * Reference to a food that may live in the read-only built-in base
 * (`builtin:<id>`) or in the user's `foods` table (`food:<uuid>`).
 */
export type FoodRef = `builtin:${string}` | `food:${string}`;

export function builtinRef(id: string | number): FoodRef {
  return `builtin:${id}`;
}

export function userFoodRef(id: string): FoodRef {
  return `food:${id}`;
}

export function parseFoodRef(ref: string): { kind: 'builtin' | 'food'; id: string } | null {
  const sep = ref.indexOf(':');
  if (sep <= 0) return null;
  const kind = ref.slice(0, sep);
  const id = ref.slice(sep + 1);
  if (!id || (kind !== 'builtin' && kind !== 'food')) return null;
  return { kind, id };
}
