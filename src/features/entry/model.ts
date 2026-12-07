import type { DiaryEntry, EntryMethod, Meal } from '@/db/schema';
import {
  allExtras,
  EXTRAS,
  forGrams,
  macroMismatch as mismatch,
  roundExtra,
  type Extra,
  type Nutrients,
} from '@/domain/nutrition';
import { extraToInput, parseExtra } from '@/features/nutrients/format';
import { numToInput, parseNumber } from '@/lib/format';
import { nowIso } from '@/lib/id';
import { daysBetween, fromLocalDate, type LocalDate } from '@/lib/local-date';
import { formatTime, type TimeOfDay } from '@/lib/time';

/** Numbers can be typed per portion or per 100 g (as printed on most labels). */
export type Basis = 'portion' | 'per100';

export interface EntryDraft {
  meal: Meal;
  /** "Quick calories": only a number of kcal, no product or macros. */
  quick: boolean;
  basis: Basis;
  name: string;
  grams: string;
  kcal: string;
  protein: string;
  fat: string;
  carbs: string;
  /** Optional, like on the food editor: empty means unknown. */
  fiber: string;
  sugar: string;
  salt: string;
}

export function emptyEntryDraft(meal: Meal): EntryDraft {
  return {
    meal,
    quick: false,
    basis: 'portion',
    name: '',
    grams: '',
    kcal: '',
    protein: '',
    fat: '',
    carbs: '',
    fiber: '',
    sugar: '',
    salt: '',
  };
}

export function draftFromEntry(e: DiaryEntry): EntryDraft {
  return {
    meal: e.meal,
    quick: e.method === 'quick',
    basis: 'portion',
    name: e.name,
    grams: numToInput(e.grams),
    kcal: numToInput(e.kcal),
    protein: numToInput(e.protein, true),
    fat: numToInput(e.fat, true),
    carbs: numToInput(e.carbs, true),
    fiber: extraToInput('fiber', e.fiber),
    sugar: extraToInput('sugar', e.sugar),
    salt: extraToInput('salt', e.salt),
  };
}

export type EntryErrorCode =
  | 'name_required'
  | 'kcal_required'
  | 'kcal_out_of_range'
  | 'grams_required'
  | 'grams_out_of_range'
  | 'macro_out_of_range';

export type EntryField = 'name' | 'grams' | 'kcal' | 'protein' | 'fat' | 'carbs' | Extra;
export type EntryErrors = Partial<Record<EntryField, EntryErrorCode>>;

export interface EntryValues extends Omit<Nutrients, Extra>, Record<Extra, number | null> {
  meal: Meal;
  name: string;
  grams: number | null;
  method: Extract<EntryMethod, 'manual' | 'quick'>;
}

const MAX_GRAMS = 5000;
const MAX_KCAL = { portion: 10000, per100: 950 } as const;
const MAX_MACRO = { portion: 1000, per100: 100 } as const;

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Turns the form into values for the diary. In per-100 g mode the weight is required and
 * nutrition is scaled to the portion. Empty macro fields count as zero.
 */
export function validateEntry(
  draft: EntryDraft,
  quickName: string,
): { values: EntryValues; errors: EntryErrors } | { values: null; errors: EntryErrors } {
  const errors: EntryErrors = {};
  const basis: Basis = draft.quick ? 'portion' : draft.basis;
  const name = draft.name.trim();
  if (!draft.quick && !name) errors.name = 'name_required';

  const kcal = parseNumber(draft.kcal);
  if (draft.kcal.trim() === '') errors.kcal = 'kcal_required';
  else if (kcal == null || kcal > MAX_KCAL[basis]) errors.kcal = 'kcal_out_of_range';

  let grams: number | null = null;
  if (!draft.quick) {
    if (draft.grams.trim() === '') {
      if (basis === 'per100') errors.grams = 'grams_required';
    } else {
      grams = parseNumber(draft.grams);
      if (grams == null || grams <= 0 || grams > MAX_GRAMS) errors.grams = 'grams_out_of_range';
    }
  }

  const macros = { protein: 0, fat: 0, carbs: 0 };
  if (!draft.quick) {
    for (const key of ['protein', 'fat', 'carbs'] as const) {
      if (draft[key].trim() === '') continue;
      const n = parseNumber(draft[key]);
      if (n == null || n > MAX_MACRO[basis]) errors[key] = 'macro_out_of_range';
      else macros[key] = n;
    }
  }

  const extras: Record<Extra, number | null> = { fiber: null, sugar: null, salt: null };
  if (!draft.quick) {
    for (const extra of EXTRAS) {
      const parsed = parseExtra(draft[extra], MAX_MACRO[basis]);
      if ('error' in parsed) errors[extra] = 'macro_out_of_range';
      else extras[extra] = parsed.value;
    }
  }

  if (Object.keys(errors).length > 0 || kcal == null) return { values: null, errors };

  const typed = { kcal, ...macros };
  const nutrients: Nutrients =
    basis === 'per100' && grams != null
      ? forGrams(
          {
            kcal100: typed.kcal,
            protein100: typed.protein,
            fat100: typed.fat,
            carbs100: typed.carbs,
            fiber100: extras.fiber,
            sugar100: extras.sugar,
            salt100: extras.salt,
          },
          grams,
        )
      : {
          kcal: Math.round(typed.kcal),
          protein: round1(typed.protein),
          fat: round1(typed.fat),
          carbs: round1(typed.carbs),
          fiber: extras.fiber == null ? null : roundExtra('fiber', extras.fiber),
          sugar: extras.sugar == null ? null : roundExtra('sugar', extras.sugar),
          salt: extras.salt == null ? null : roundExtra('salt', extras.salt),
        };

  return {
    values: {
      meal: draft.meal,
      name: draft.quick ? name || quickName : name,
      grams: draft.quick ? null : grams,
      ...nutrients,
      ...allExtras(nutrients),
      method: draft.quick ? 'quick' : 'manual',
    },
    errors: {},
  };
}

/** Calories implied by the typed macros when they disagree with the typed calories, else null. */
export function macroMismatch(draft: EntryDraft): number | null {
  if (draft.quick) return null;
  const kcal = parseNumber(draft.kcal);
  if (kcal == null) return null;
  return mismatch({
    kcal,
    protein: parseNumber(draft.protein) ?? 0,
    fat: parseNumber(draft.fat) ?? 0,
    carbs: parseNumber(draft.carbs) ?? 0,
  });
}

/** Entries for today get the current time; entries for another day get its midday. */
export function eatenAtFor(date: LocalDate, today: LocalDate, now: Date = new Date()): string {
  return nowIso(date === today ? now : fromLocalDate(date));
}

/**
 * Day and moment of an entry moved to another day. The moment moves by whole days, so the
 * entry keeps its time of day and its place among the meals of the new day.
 */
export function movedToDay(
  entry: { localDate: LocalDate; eatenAt: string },
  toDate: LocalDate,
): { localDate: LocalDate; eatenAt: string } {
  const eaten = new Date(entry.eatenAt);
  eaten.setDate(eaten.getDate() + daysBetween(entry.localDate, toDate));
  return { localDate: toDate, eatenAt: nowIso(eaten) };
}

/** "08:05": the local time of day of an entry's moment. */
export function entryTime(eatenAt: string): string {
  const d = new Date(eatenAt);
  return formatTime({ hour: d.getHours(), minute: d.getMinutes() });
}

/**
 * Day and moment of an entry saved at `time` on `date`, local time. With the time as it was,
 * a move to another day keeps the exact moment's time of day (`movedToDay`); nothing changes
 * when neither the day nor the time did.
 */
export function entryWhen(
  entry: { localDate: LocalDate; eatenAt: string },
  date: LocalDate,
  time: TimeOfDay,
): { localDate: LocalDate; eatenAt: string } | Record<string, never> {
  if (formatTime(time) === entryTime(entry.eatenAt)) {
    return date === entry.localDate ? {} : movedToDay(entry, date);
  }
  const eaten = fromLocalDate(date);
  eaten.setHours(time.hour, time.minute, 0, 0);
  return { localDate: date, eatenAt: nowIso(eaten) };
}
