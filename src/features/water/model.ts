import { formatNum } from '@/lib/format';

/** What one tap adds: an ordinary glass. */
export const GLASS_ML = 250;

/** "750 мл" below a litre, "1,25 л" from a litre on, as the translation keys and value. */
export function waterAmount(ml: number): { unit: 'ml' | 'l'; value: string } {
  return ml < 1000
    ? { unit: 'ml', value: formatNum(ml) }
    : { unit: 'l', value: formatNum(ml / 1000, 2) };
}
