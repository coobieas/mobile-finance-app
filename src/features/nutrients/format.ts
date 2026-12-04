import type { Extra } from '@/domain/nutrition';
import { formatNum, numToInput, parseNumber } from '@/lib/format';

/** Salt is printed to hundredths of a gram (0,35 г), fiber and sugars to tenths. */
const digitsOf = (extra: Extra) => (extra === 'salt' ? 2 : 1);

/** An extra (fiber, sugars, salt) for display: "0,35". */
export const formatExtra = (extra: Extra, n: number) => formatNum(n, digitsOf(extra));

/** An extra in an editable field; empty when unknown. */
export const extraToInput = (extra: Extra, n: number | null | undefined) =>
  numToInput(n, false, digitsOf(extra));

export type ExtraParse = { value: number | null } | { error: true };

/** An optional extra from a field: empty is unknown, otherwise a number up to `max`. */
export function parseExtra(text: string, max: number): ExtraParse {
  if (text.trim() === '') return { value: null };
  const n = parseNumber(text);
  return n == null || n > max ? { error: true } : { value: n };
}
