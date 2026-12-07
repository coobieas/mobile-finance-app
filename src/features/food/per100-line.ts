import type { TFunction } from 'i18next';

import type { Per100 } from '@/domain/nutrition';
import { formatNum } from '@/lib/format';

/** "на 100 г: 110 ккал · Б 4,2 · Ж 1,1 · У 21,3", the second line of a food in a list. */
export function per100Line(t: TFunction, f: Per100): string {
  return t('search.per100', {
    kcal: formatNum(f.kcal100),
    protein: formatNum(f.protein100, 1),
    fat: formatNum(f.fat100, 1),
    carbs: formatNum(f.carbs100, 1),
  });
}
