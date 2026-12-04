import {
  defaultMealFor,
  formatDay,
  formatNum,
  formatRuDate,
  maskDateInput,
  numToInput,
  parseNumber,
  parseRuDate,
  relativeDay,
} from '@/lib/format';

describe('parseNumber', () => {
  it('accepts dots, commas and spaces', () => {
    expect(parseNumber('72')).toBe(72);
    expect(parseNumber('72,5')).toBe(72.5);
    expect(parseNumber(' 72.5 ')).toBe(72.5);
    expect(parseNumber('1 200')).toBe(1200);
    expect(parseNumber('.5')).toBe(0.5);
    expect(parseNumber('5.')).toBe(5);
  });

  it('rejects empty, negative and garbage input', () => {
    for (const bad of ['', ' ', '-5', 'abc', '1,2,3', '1e3', '٣']) {
      expect(parseNumber(bad)).toBeNull();
    }
  });
});

describe('formatNum and numToInput', () => {
  it('rounds and uses a decimal comma', () => {
    expect(formatNum(2759.6)).toBe('2760');
    expect(formatNum(12.345, 1)).toBe('12,3');
    expect(formatNum(12, 1)).toBe('12');
  });

  it('can leave zero blank for optional fields', () => {
    expect(numToInput(0, true)).toBe('');
    expect(numToInput(0)).toBe('0');
    expect(numToInput(null)).toBe('');
    expect(numToInput(72.5)).toBe('72,5');
  });
});

describe('dates typed as DD.MM.YYYY', () => {
  it('masks digits while typing', () => {
    expect(maskDateInput('1')).toBe('1');
    expect(maskDateInput('150')).toBe('15.0');
    expect(maskDateInput('15041990')).toBe('15.04.1990');
    expect(maskDateInput('15.04.19901')).toBe('15.04.1990');
    expect(maskDateInput('15.')).toBe('15');
  });

  it('parses real days only', () => {
    expect(parseRuDate('15.04.1990')).toBe('1990-04-15');
    expect(parseRuDate('1.4.1990')).toBe('1990-04-01');
    expect(parseRuDate('31.02.1990')).toBeNull();
    expect(parseRuDate('15.04.90')).toBeNull();
    expect(formatRuDate('1990-04-15')).toBe('15.04.1990');
  });
});

describe('day labels', () => {
  it('knows today, yesterday and tomorrow', () => {
    expect(relativeDay('2026-12-03', '2026-12-03')).toBe('today');
    expect(relativeDay('2026-12-02', '2026-12-03')).toBe('yesterday');
    expect(relativeDay('2026-12-04', '2026-12-03')).toBe('tomorrow');
    expect(relativeDay('2026-11-30', '2026-12-03')).toBeNull();
  });

  it('formats other days in Russian, with the year only when it differs', () => {
    expect(formatDay('2026-12-03', '2026-12-03', 'ru')).toBe('3 декабря, чт');
    expect(formatDay('2025-12-31', '2026-01-02', 'ru')).toMatch(/^31 декабря 2025( г\.)?, ср$/);
  });
});

describe('defaultMealFor', () => {
  const at = (h: number) => new Date(2026, 11, 3, h, 30);
  it('picks the meal by time of day', () => {
    expect(defaultMealFor(at(8))).toBe('breakfast');
    expect(defaultMealFor(at(13))).toBe('lunch');
    expect(defaultMealFor(at(16))).toBe('snack');
    expect(defaultMealFor(at(19))).toBe('dinner');
    expect(defaultMealFor(at(23))).toBe('snack');
  });
});
