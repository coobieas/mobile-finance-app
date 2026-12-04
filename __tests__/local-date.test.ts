import {
  addDays,
  ageOn,
  daysBetween,
  fromLocalDate,
  isLocalDate,
  toLocalDate,
} from '@/lib/local-date';

describe('toLocalDate', () => {
  it('uses the local calendar day, not UTC', () => {
    expect(toLocalDate(new Date(2026, 11, 3, 23, 59))).toBe('2026-12-03');
    expect(toLocalDate(new Date(2026, 11, 4, 0, 1))).toBe('2026-12-04');
  });

  it('pads month and day', () => {
    expect(toLocalDate(new Date(2027, 0, 5, 12))).toBe('2027-01-05');
  });
});

describe('isLocalDate', () => {
  it.each(['2026-12-03', '2024-02-29'])('accepts %s', (value) => {
    expect(isLocalDate(value)).toBe(true);
  });

  it.each(['2026-13-01', '2025-02-29', '2026-12-3', '03.12.2026', ''])('rejects %s', (value) => {
    expect(isLocalDate(value)).toBe(false);
  });
});

describe('fromLocalDate', () => {
  it('returns midday of that day', () => {
    const d = fromLocalDate('2026-12-03');
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 11, 3, 12]);
  });

  it('throws on invalid input', () => {
    expect(() => fromLocalDate('2026-02-30')).toThrow('Invalid local date');
  });
});

describe('addDays', () => {
  it('crosses month and year boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2024-03-01', -1)).toBe('2024-02-29');
  });
});

describe('daysBetween', () => {
  it('counts calendar days in either direction, across a DST change', () => {
    expect(daysBetween('2026-12-01', '2026-12-03')).toBe(2);
    expect(daysBetween('2026-12-03', '2026-12-01')).toBe(-2);
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2);
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
  });
});

describe('ageOn', () => {
  it('counts whole years', () => {
    expect(ageOn('1990-06-15', '2026-06-14')).toBe(35);
    expect(ageOn('1990-06-15', '2026-06-15')).toBe(36);
    expect(ageOn('2000-02-29', '2026-02-28')).toBe(25);
  });
});
