import i18n, { pickLanguage } from '@/i18n';
import { mealValues } from '@/db/schema';

describe('i18n', () => {
  it('falls back to Russian for unsupported device languages', () => {
    expect(pickLanguage(['de', 'fr'])).toBe('ru');
    expect(pickLanguage([null, undefined])).toBe('ru');
    expect(pickLanguage(['en', 'ru'])).toBe('ru');
  });

  it('has a label for every meal', () => {
    for (const meal of mealValues) {
      const label = i18n.t(`today.meals.${meal}`);
      expect(label).not.toBe(`today.meals.${meal}`);
    }
  });
});
