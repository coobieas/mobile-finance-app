import { mealValues, type Meal } from '@/db/schema';
import { addDays, toLocalDate, type LocalDate } from '@/lib/local-date';

export interface MealReminder {
  on: boolean;
  /** "HH:MM", local time. */
  time: string;
}

/** Days of the weigh-in reminder: every day or one weekday (JavaScript `getDay`, 0 = Sunday). */
export const weighDayValues = ['daily', '1', '2', '3', '4', '5', '6', '0'] as const;
export type WeighDay = (typeof weighDayValues)[number];

export interface WeighReminder {
  on: boolean;
  /** "HH:MM", local time. */
  time: string;
  day: WeighDay;
}

/** Minutes between water reminders. */
export const waterEveryValues = ['60', '90', '120', '180'] as const;
export type WaterEvery = (typeof waterEveryValues)[number];

export interface WaterReminder {
  on: boolean;
  /** "HH:MM", local time: the first reminder of the day. */
  from: string;
  /** "HH:MM", local time: no reminder after it. */
  to: string;
  every: WaterEvery;
}

export interface ReminderSettings {
  /** Meal reminders; the weigh-in and water reminders have their own switches. */
  enabled: boolean;
  meals: Record<Meal, MealReminder>;
  weigh: WeighReminder;
  water: WaterReminder;
}

export const DEFAULT_REMINDERS: ReminderSettings = {
  enabled: false,
  meals: {
    breakfast: { on: true, time: '09:00' },
    lunch: { on: true, time: '13:30' },
    dinner: { on: true, time: '19:00' },
    snack: { on: false, time: '16:30' },
  },
  weigh: { on: false, time: '08:00', day: '1' },
  water: { on: false, from: '10:00', to: '20:00', every: '120' },
};

/**
 * Where the settings are stored (app_meta). They belong to this phone, like its notifications,
 * so they are not per user and stay out of backups.
 */
export const REMINDERS_META_KEY = 'meal_reminders';

/** Days ahead that are scheduled; opening the app moves the window on. */
export const REMINDER_DAYS = 7;

/**
 * Water reminders are many a day, so only today's and tomorrow's are scheduled, at most
 * WATER_MAX_PER_DAY a day. iOS keeps only the 64 soonest notifications of an app: meals
 * (4 × 7), weigh-ins (7) and the fasting timer (1) take 36, water at most 2 × 12 = 24.
 */
export const WATER_DAYS = 2;
export const WATER_MAX_PER_DAY = 12;

/** "9:05", "09:05" or a bare hour ("9", "19") → hour and minute; null for anything else. */
export function parseTime(text: string): { hour: number; minute: number } | null {
  const m = /^(\d{1,2})(?::(\d{2}))?$/.exec(text.trim());
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = m[2] ? Number(m[2]) : 0;
  return hour <= 23 && minute <= 59 ? { hour, minute } : null;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** A parsed time back as "HH:MM". */
export function formatTime(time: { hour: number; minute: number }): string {
  return `${pad(time.hour)}:${pad(time.minute)}`;
}

/**
 * Digits typed on a number pad (it has no colon) → a time as far as typed: "905" → "9:05",
 * "1930" → "19:30". Three digits that start with a possible hour keep it ("193" → "19:3"),
 * so typing 19:30 or erasing the last digit of "09:00" does not jump to another reading.
 * One or two digits stay as typed and read as a whole hour.
 */
export function maskTimeInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length === 3) {
    return Number(digits.slice(0, 2)) <= 23
      ? `${digits.slice(0, 2)}:${digits[2]}`
      : `${digits[0]}:${digits.slice(1)}`;
  }
  if (digits.length === 4) return `${digits.slice(0, 2)}:${digits.slice(2)}`;
  return digits;
}

/** Stored settings, or the defaults for anything missing or unreadable. */
export function parseReminderSettings(json: string | null): ReminderSettings {
  let raw: unknown = null;
  try {
    raw = json ? JSON.parse(json) : null;
  } catch {
    raw = null;
  }
  const stored = (raw && typeof raw === 'object' ? raw : {}) as Partial<ReminderSettings>;
  const meals = { ...DEFAULT_REMINDERS.meals };
  for (const meal of mealValues) {
    const value = stored.meals?.[meal];
    if (value && typeof value.on === 'boolean' && typeof value.time === 'string') {
      if (parseTime(value.time)) meals[meal] = { on: value.on, time: value.time };
    }
  }
  const w = stored.weigh;
  const weigh =
    w &&
    typeof w.on === 'boolean' &&
    typeof w.time === 'string' &&
    parseTime(w.time) &&
    (weighDayValues as readonly unknown[]).includes(w.day)
      ? { on: w.on, time: w.time, day: w.day }
      : DEFAULT_REMINDERS.weigh;
  const v = stored.water;
  const water =
    v &&
    typeof v.on === 'boolean' &&
    typeof v.from === 'string' &&
    typeof v.to === 'string' &&
    parseTime(v.from) &&
    parseTime(v.to) &&
    (waterEveryValues as readonly unknown[]).includes(v.every)
      ? { on: v.on, from: v.from, to: v.to, every: v.every }
      : DEFAULT_REMINDERS.water;
  return { enabled: stored.enabled === true, meals, weigh, water };
}

/** The settings with every readable time written as "HH:MM", ready to store. */
export function normalizeReminders(settings: ReminderSettings): ReminderSettings {
  const meals = { ...settings.meals };
  for (const meal of mealValues) {
    const time = parseTime(meals[meal].time);
    if (time) meals[meal] = { ...meals[meal], time: formatTime(time) };
  }
  const weighTime = parseTime(settings.weigh.time);
  const weigh = weighTime ? { ...settings.weigh, time: formatTime(weighTime) } : settings.weigh;
  const from = parseTime(settings.water.from);
  const to = parseTime(settings.water.to);
  const water = {
    ...settings.water,
    ...(from ? { from: formatTime(from) } : {}),
    ...(to ? { to: formatTime(to) } : {}),
  };
  return { ...settings, meals, weigh, water };
}

/** Meals whose time does not parse, among those that are switched on. */
export function invalidTimes(meals: Record<Meal, MealReminder>): Meal[] {
  return mealValues.filter((meal) => meals[meal].on && !parseTime(meals[meal].time));
}

/** Whether the weigh-in reminder is on without a time that can be read. */
export function weighTimeInvalid(weigh: WeighReminder): boolean {
  return weigh.on && !parseTime(weigh.time);
}

/** What is wrong with the water reminder's times, if it is on; null when nothing is. */
export function waterTimesProblem(water: WaterReminder): 'from' | 'to' | 'order' | null {
  if (!water.on) return null;
  const from = parseTime(water.from);
  const to = parseTime(water.to);
  if (!from) return 'from';
  if (!to) return 'to';
  return minutesOf(to) > minutesOf(from) ? null : 'order';
}

const minutesOf = (time: { hour: number; minute: number }) => time.hour * 60 + time.minute;
const fromMinutes = (minutes: number) => ({
  hour: Math.floor(minutes / 60),
  minute: minutes % 60,
});

/**
 * Minutes after midnight of a day's water reminders: from `from` every `every` minutes up to
 * `to`, starting no earlier than `notBefore`, at most WATER_MAX_PER_DAY. Empty when the
 * times cannot be read or `to` is not after `from`.
 */
export function waterSlots(water: WaterReminder, notBefore = 0): number[] {
  const from = parseTime(water.from);
  const to = parseTime(water.to);
  if (!from || !to) return [];
  const every = Number(water.every);
  const slots: number[] = [];
  for (
    let minute = Math.max(minutesOf(from), notBefore);
    minute <= minutesOf(to) && slots.length < WATER_MAX_PER_DAY;
    minute += every
  ) {
    slots.push(minute);
  }
  return minutesOf(to) > minutesOf(from) ? slots : [];
}

/**
 * A day's water reminder times as "HH:MM", for showing the plan before saving, and whether
 * WATER_MAX_PER_DAY cut off later ones.
 */
export function waterTimes(water: WaterReminder): { times: string[]; capped: boolean } {
  const slots = waterSlots(water);
  const to = parseTime(water.to);
  const last = slots.at(-1);
  const capped =
    to != null && last != null && slots.length === WATER_MAX_PER_DAY
      ? last + Number(water.every) <= minutesOf(to)
      : false;
  return { times: slots.map((minute) => formatTime(fromMinutes(minute))), capped };
}

/** Today's water so far, as far as reminders care. */
export interface WaterToday {
  /** When the last glass of today was logged; reminders count from it. */
  lastAt: Date | null;
  /** The daily goal is set and reached: no more reminders today. */
  goalReached: boolean;
}

/** Identifiers are stable per meal (or weigh-in, or water time) and day, so rescheduling replaces them. */
export type PlannedReminder =
  | { kind: 'meal'; id: string; meal: Meal; localDate: LocalDate; at: Date }
  | { kind: 'weigh'; id: string; localDate: LocalDate; at: Date }
  | { kind: 'water'; id: string; localDate: LocalDate; at: Date };

/**
 * Reminders from today for REMINDER_DAYS days (water for WATER_DAYS). Today's are left out
 * once their time has passed, or once the meal is in the diary or the weight is logged, so
 * nobody is reminded of what they have already done. Today's water reminders start one
 * interval after the last glass and stop once the water goal is reached.
 */
export function planReminders(
  settings: ReminderSettings,
  now: Date,
  loggedToday: ReadonlySet<Meal>,
  weighedToday = false,
  waterToday: WaterToday = { lastAt: null, goalReached: false },
): PlannedReminder[] {
  const today = toLocalDate(now);
  const planned: PlannedReminder[] = [];
  const weighTime = settings.weigh.on ? parseTime(settings.weigh.time) : null;
  for (let offset = 0; offset < REMINDER_DAYS; offset++) {
    const localDate = addDays(today, offset);
    const [y, m, d] = localDate.split('-').map(Number);
    const at = (time: { hour: number; minute: number }) =>
      new Date(y, m - 1, d, time.hour, time.minute, 0, 0);
    for (const meal of mealValues) {
      const reminder = settings.meals[meal];
      const time = settings.enabled && reminder.on ? parseTime(reminder.time) : null;
      if (!time) continue;
      const when = at(time);
      if (offset === 0 && (when <= now || loggedToday.has(meal))) continue;
      planned.push({ kind: 'meal', id: `meal-${meal}-${localDate}`, meal, localDate, at: when });
    }
    if (weighTime) {
      const when = at(weighTime);
      const weekday = String(when.getDay());
      const weighDay = settings.weigh.day === 'daily' || settings.weigh.day === weekday;
      if (weighDay && !(offset === 0 && (when <= now || weighedToday))) {
        planned.push({ kind: 'weigh', id: `weigh-${localDate}`, localDate, at: when });
      }
    }
    if (settings.water.on && offset < WATER_DAYS && !(offset === 0 && waterToday.goalReached)) {
      const last = offset === 0 ? waterToday.lastAt : null;
      // A glass logged today moves the next reminder to one interval after it.
      const notBefore =
        last && toLocalDate(last) === localDate
          ? last.getHours() * 60 + last.getMinutes() + Number(settings.water.every)
          : 0;
      for (const minute of waterSlots(settings.water, notBefore)) {
        const when = at(fromMinutes(minute));
        if (when <= now) continue;
        const id = `water-${localDate}-${formatTime(fromMinutes(minute)).replace(':', '')}`;
        planned.push({ kind: 'water', id, localDate, at: when });
      }
    }
  }
  return planned;
}
