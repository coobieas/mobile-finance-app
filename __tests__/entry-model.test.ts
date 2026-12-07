import type { DiaryEntry } from '@/db/schema';
import {
  draftFromEntry,
  eatenAtFor,
  emptyEntryDraft,
  macroMismatch,
  entryTime,
  entryWhen,
  movedToDay,
  validateEntry,
  type EntryDraft,
} from '@/features/entry/model';

const QUICK = 'Быстрые калории';
const draft = (patch: Partial<EntryDraft>): EntryDraft => ({
  ...emptyEntryDraft('lunch'),
  ...patch,
});

describe('validateEntry', () => {
  it('saves a portion as typed, with empty macros as zero', () => {
    const r = validateEntry(
      draft({ name: ' Борщ ', grams: '300', kcal: '180', protein: '9' }),
      QUICK,
    );
    expect(r.errors).toEqual({});
    expect(r.values).toEqual({
      meal: 'lunch',
      name: 'Борщ',
      grams: 300,
      kcal: 180,
      protein: 9,
      fat: 0,
      carbs: 0,
      fiber: null,
      sugar: null,
      salt: null,
      method: 'manual',
    });
  });

  it('scales per-100 g values to the portion', () => {
    const r = validateEntry(
      draft({
        basis: 'per100',
        name: 'Гречка',
        grams: '150',
        kcal: '110',
        protein: '4,2',
        fat: '1,1',
        carbs: '21,3',
      }),
      QUICK,
    );
    expect(r.values).toMatchObject({ grams: 150, kcal: 165, protein: 6.3, fat: 1.7, carbs: 32 });
  });

  it('needs the weight in per-100 g mode', () => {
    const r = validateEntry(draft({ basis: 'per100', name: 'Гречка', kcal: '110' }), QUICK);
    expect(r.values).toBeNull();
    expect(r.errors).toEqual({ grams: 'grams_required' });
  });

  it('reports missing and impossible values', () => {
    expect(validateEntry(draft({}), QUICK).errors).toEqual({
      name: 'name_required',
      kcal: 'kcal_required',
    });
    expect(
      validateEntry(
        draft({ basis: 'per100', name: 'x', grams: '0', kcal: '1200', fat: '150' }),
        QUICK,
      ).errors,
    ).toEqual({
      grams: 'grams_out_of_range',
      kcal: 'kcal_out_of_range',
      fat: 'macro_out_of_range',
    });
  });

  it('saves quick calories with a default name and no macros or weight', () => {
    const r = validateEntry(
      draft({ quick: true, kcal: '250', grams: '100', protein: '30' }),
      QUICK,
    );
    expect(r.values).toEqual({
      meal: 'lunch',
      name: QUICK,
      grams: null,
      kcal: 250,
      protein: 0,
      fat: 0,
      carbs: 0,
      fiber: null,
      sugar: null,
      salt: null,
      method: 'quick',
    });
  });
});

describe('macroMismatch', () => {
  it('warns when macros imply very different calories', () => {
    expect(macroMismatch(draft({ kcal: '100', protein: '10', fat: '10', carbs: '10' }))).toBe(170);
  });

  it('stays quiet when numbers roughly agree or macros are empty', () => {
    expect(macroMismatch(draft({ kcal: '160', protein: '10', fat: '10', carbs: '10' }))).toBeNull();
    expect(macroMismatch(draft({ kcal: '160' }))).toBeNull();
    expect(macroMismatch(draft({ quick: true, kcal: '1', protein: '50' }))).toBeNull();
  });
});

describe('draftFromEntry', () => {
  it('turns a saved entry back into form fields', () => {
    const entry = {
      meal: 'dinner',
      method: 'quick',
      name: 'Перекус в кафе',
      grams: null,
      kcal: 420,
      protein: 0,
      fat: 0,
      carbs: 0,
      fiber: null,
      sugar: 2,
      salt: 0.35,
    } as DiaryEntry;
    expect(draftFromEntry(entry)).toEqual({
      meal: 'dinner',
      quick: true,
      basis: 'portion',
      name: 'Перекус в кафе',
      grams: '',
      kcal: '420',
      protein: '',
      fat: '',
      carbs: '',
      fiber: '',
      sugar: '2',
      salt: '0,35',
    });
  });
});

describe('eatenAtFor', () => {
  it('uses now for today and midday for other days', () => {
    const now = new Date(2026, 11, 3, 8, 15);
    expect(eatenAtFor('2026-12-03', '2026-12-03', now)).toBe(now.toISOString());
    expect(eatenAtFor('2026-12-01', '2026-12-03', now)).toBe(
      new Date(2026, 11, 1, 12, 0).toISOString(),
    );
  });
});

describe('movedToDay', () => {
  it('moves the moment by whole days, so the time of day stays', () => {
    const entry = { localDate: '2026-12-01', eatenAt: '2026-12-01T09:15:00.000Z' };
    expect(movedToDay(entry, '2026-11-29')).toEqual({
      localDate: '2026-11-29',
      eatenAt: '2026-11-29T09:15:00.000Z',
    });
    expect(movedToDay(entry, '2027-01-02')).toEqual({
      localDate: '2027-01-02',
      eatenAt: '2027-01-02T09:15:00.000Z',
    });
  });
});

describe('entryWhen', () => {
  const entry = {
    localDate: '2026-12-01',
    eatenAt: new Date(2026, 11, 1, 9, 15, 42).toISOString(),
  };

  it('reads the local time of day', () => {
    expect(entryTime(entry.eatenAt)).toBe('09:15');
  });

  it('changes nothing when neither the day nor the time changed', () => {
    expect(entryWhen(entry, '2026-12-01', { hour: 9, minute: 15 })).toEqual({});
  });

  it('keeps the exact moment when only the day changed', () => {
    expect(entryWhen(entry, '2026-12-03', { hour: 9, minute: 15 })).toEqual(
      movedToDay(entry, '2026-12-03'),
    );
  });

  it('sets the new local time on the chosen day', () => {
    expect(entryWhen(entry, '2026-12-01', { hour: 20, minute: 5 })).toEqual({
      localDate: '2026-12-01',
      eatenAt: new Date(2026, 11, 1, 20, 5).toISOString(),
    });
    expect(entryWhen(entry, '2026-11-30', { hour: 7, minute: 0 })).toEqual({
      localDate: '2026-11-30',
      eatenAt: new Date(2026, 10, 30, 7, 0).toISOString(),
    });
  });
});
