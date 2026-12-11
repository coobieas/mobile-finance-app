import {
  DEFAULT_REMINDERS,
  formatTime,
  invalidTimes,
  maskTimeInput,
  normalizeReminders,
  parseReminderSettings,
  parseTime,
  planReminders,
  planSummaries,
  REMINDER_DAYS,
  SUMMARY_DAYS,
  summaryTimeInvalid,
  WATER_DAYS,
  WATER_MAX_PER_DAY,
  waterTimes,
  waterTimesProblem,
  weighTimeInvalid,
  type ReminderSettings,
  type WaterReminder,
  type WeighReminder,
} from '@/features/reminders/model';

const on: ReminderSettings = { ...DEFAULT_REMINDERS, enabled: true };
/** 3 December 2026, 10:00 on the phone's clock. */
const morning = new Date(2026, 11, 3, 10, 0);

describe('times', () => {
  it('reads hours and minutes, with or without a leading zero', () => {
    expect(parseTime('09:05')).toEqual({ hour: 9, minute: 5 });
    expect(parseTime('9:05')).toEqual({ hour: 9, minute: 5 });
    expect(parseTime(' 23:59 ')).toEqual({ hour: 23, minute: 59 });
  });

  it('reads a bare hour as the whole hour', () => {
    expect(parseTime('7')).toEqual({ hour: 7, minute: 0 });
    expect(parseTime('19')).toEqual({ hour: 19, minute: 0 });
  });

  it('rejects impossible or unfinished times', () => {
    for (const text of ['', '24:00', '12:60', '1:5', '12:', '123', 'abc', '-1:00']) {
      expect(parseTime(text)).toBeNull();
    }
  });

  it('writes times as HH:MM', () => {
    expect(formatTime({ hour: 9, minute: 5 })).toBe('09:05');
    expect(formatTime({ hour: 19, minute: 30 })).toBe('19:30');
  });

  it('puts the colon into digits typed on a number pad', () => {
    expect(maskTimeInput('9')).toBe('9');
    expect(maskTimeInput('19')).toBe('19');
    expect(maskTimeInput('905')).toBe('9:05');
    expect(maskTimeInput('730')).toBe('7:30');
    expect(maskTimeInput('193')).toBe('19:3');
    // Erasing the last digit of 09:00 keeps the hour where it was.
    expect(maskTimeInput('09:0')).toBe('09:0');
    expect(maskTimeInput('1930')).toBe('19:30');
    expect(maskTimeInput('19:305')).toBe('19:30');
    expect(maskTimeInput('9:')).toBe('9');
  });

  it('finds meals that are on and have no valid time', () => {
    const meals = {
      ...DEFAULT_REMINDERS.meals,
      lunch: { on: true, time: '25:00' },
      snack: { on: false, time: '' },
    };
    expect(invalidTimes(meals)).toEqual(['lunch']);
  });

  it('normalizes readable times before saving', () => {
    const settings = normalizeReminders({
      ...DEFAULT_REMINDERS,
      enabled: true,
      meals: { ...DEFAULT_REMINDERS.meals, breakfast: { on: true, time: '8' } },
    });
    expect(settings.meals.breakfast.time).toBe('08:00');
    expect(settings.meals.lunch.time).toBe('13:30');
  });
});

describe('parseReminderSettings', () => {
  it('starts switched off with the usual meal times', () => {
    expect(parseReminderSettings(null)).toEqual(DEFAULT_REMINDERS);
    expect(DEFAULT_REMINDERS.enabled).toBe(false);
  });

  it('reads what was saved', () => {
    const saved = normalizeReminders({
      ...DEFAULT_REMINDERS,
      enabled: true,
      meals: { ...DEFAULT_REMINDERS.meals, snack: { on: true, time: '17:00' } },
    });
    expect(parseReminderSettings(JSON.stringify(saved))).toEqual(saved);
  });

  it('falls back to the defaults for anything unreadable', () => {
    expect(parseReminderSettings('not json')).toEqual(DEFAULT_REMINDERS);
    const partly = parseReminderSettings(
      JSON.stringify({ enabled: 'yes', meals: { lunch: { on: false, time: '99:00' } } }),
    );
    expect(partly).toEqual(DEFAULT_REMINDERS);
  });
});

describe('planReminders', () => {
  it('plans nothing while reminders are off', () => {
    expect(planReminders(DEFAULT_REMINDERS, morning, new Set())).toEqual([]);
  });

  it('plans each switched-on meal for a week from today, in local time', () => {
    const planned = planReminders(on, morning, new Set());
    // Today's breakfast at 09:00 has passed; snack is off by default.
    const today = planned.filter((r) => r.localDate === '2026-12-03');
    expect(today.map((r) => r.kind === 'meal' && r.meal)).toEqual(['lunch', 'dinner']);
    expect(planned).toHaveLength(2 + 3 * (REMINDER_DAYS - 1));
    expect(planned.at(-1)).toMatchObject({ localDate: '2026-12-09', meal: 'dinner' });

    const lunch = planned[0];
    expect(lunch.id).toBe('meal-lunch-2026-12-03');
    expect(lunch.at).toEqual(new Date(2026, 11, 3, 13, 30));
    expect(planned.find((r) => r.id === 'meal-breakfast-2026-12-04')?.at).toEqual(
      new Date(2026, 11, 4, 9, 0),
    );
  });

  it('skips a meal already logged today, but not on later days', () => {
    const planned = planReminders(on, morning, new Set(['lunch']));
    expect(planned.map((r) => r.id)).not.toContain('meal-lunch-2026-12-03');
    expect(planned.map((r) => r.id)).toContain('meal-lunch-2026-12-04');
  });

  it('crosses month ends and leaves out meals that are off or have no valid time', () => {
    const settings: ReminderSettings = {
      ...DEFAULT_REMINDERS,
      enabled: true,
      meals: {
        breakfast: { on: false, time: '08:00' },
        lunch: { on: true, time: 'soon' },
        dinner: { on: true, time: '20:00' },
        snack: { on: true, time: '16:00' },
      },
    };
    const planned = planReminders(settings, new Date(2026, 11, 29, 18, 0), new Set());
    expect(planned.map((r) => r.id)).toEqual([
      'meal-dinner-2026-12-29',
      'meal-dinner-2026-12-30',
      'meal-snack-2026-12-30',
      'meal-dinner-2026-12-31',
      'meal-snack-2026-12-31',
      'meal-dinner-2027-01-01',
      'meal-snack-2027-01-01',
      'meal-dinner-2027-01-02',
      'meal-snack-2027-01-02',
      'meal-dinner-2027-01-03',
      'meal-snack-2027-01-03',
      'meal-dinner-2027-01-04',
      'meal-snack-2027-01-04',
    ]);
  });
});

describe('weigh-in reminder', () => {
  const weighOn = (change: Partial<WeighReminder>): ReminderSettings => ({
    ...DEFAULT_REMINDERS,
    weigh: { ...DEFAULT_REMINDERS.weigh, on: true, ...change },
  });

  it('is off at first, and its switch is apart from the meal reminders', () => {
    expect(DEFAULT_REMINDERS.weigh).toEqual({ on: false, time: '08:00', day: '1' });
    // 3 December 2026 is a Thursday, so the next Monday is the 7th.
    expect(planReminders(weighOn({ time: '7:30' }), morning, new Set())).toEqual([
      {
        kind: 'weigh',
        id: 'weigh-2026-12-07',
        localDate: '2026-12-07',
        at: new Date(2026, 11, 7, 7, 30),
      },
    ]);
    const thursday = (time: string) =>
      planReminders({ ...weighOn({ day: '4', time }), enabled: true }, morning, new Set());
    const both = thursday('20:00');
    expect(both.filter((r) => r.kind === 'weigh').map((r) => r.id)).toEqual(['weigh-2026-12-03']);
    // Today's time has passed and next Thursday is past the week ahead: opening the app on
    // any day until then schedules it.
    expect(thursday('08:00').filter((r) => r.kind === 'weigh')).toEqual([]);
    expect(both.filter((r) => r.kind === 'meal')).toHaveLength(2 + 3 * (REMINDER_DAYS - 1));
  });

  it('can remind every day, and skips today once weighed or past the time', () => {
    const evening = weighOn({ day: 'daily', time: '20:00' });
    const ids = (weighed: boolean, settings = evening) =>
      planReminders(settings, morning, new Set(), weighed).map((r) => r.id);
    expect(ids(false)).toHaveLength(REMINDER_DAYS);
    expect(ids(false)[0]).toBe('weigh-2026-12-03');
    expect(ids(true)[0]).toBe('weigh-2026-12-04');
    expect(ids(false, weighOn({ day: 'daily', time: '08:00' }))[0]).toBe('weigh-2026-12-04');
    expect(ids(false, weighOn({ day: 'daily', time: 'утром' }))).toEqual([]);
  });

  it('is read, written as HH:MM and checked like the meal times', () => {
    const saved = { ...DEFAULT_REMINDERS, weigh: { on: true, time: '7:05', day: '0' } };
    expect(parseReminderSettings(JSON.stringify(saved)).weigh).toEqual(saved.weigh);
    expect(normalizeReminders(saved as ReminderSettings).weigh.time).toBe('07:05');
    // Settings saved before the weigh-in reminder existed, or with a day it does not know.
    expect(parseReminderSettings(JSON.stringify({ enabled: true })).weigh).toEqual(
      DEFAULT_REMINDERS.weigh,
    );
    expect(
      parseReminderSettings(JSON.stringify({ weigh: { ...saved.weigh, day: 'sunday' } })).weigh,
    ).toEqual(DEFAULT_REMINDERS.weigh);
    expect(weighTimeInvalid({ on: true, time: '25:00', day: '1' })).toBe(true);
    expect(weighTimeInvalid({ on: false, time: '25:00', day: '1' })).toBe(false);
  });
});

describe('water reminders', () => {
  const waterOn = (change: Partial<WaterReminder> = {}): ReminderSettings => ({
    ...DEFAULT_REMINDERS,
    water: { ...DEFAULT_REMINDERS.water, on: true, ...change },
  });
  const ids = (
    settings: ReminderSettings,
    now = morning,
    water?: Parameters<typeof planReminders>[4],
  ) => planReminders(settings, now, new Set(), false, water).map((r) => r.id);

  it('is off at first, every 2 hours from 10:00 to 20:00 when turned on', () => {
    expect(DEFAULT_REMINDERS.water).toEqual({
      on: false,
      from: '10:00',
      to: '20:00',
      every: '120',
    });
    expect(waterTimes(waterOn().water)).toEqual({
      times: ['10:00', '12:00', '14:00', '16:00', '18:00', '20:00'],
      capped: false,
    });
  });

  it('plans today after now and tomorrow in full, and no further', () => {
    const planned = planReminders(waterOn(), morning, new Set());
    // 10:00 today is now, so it is left out.
    expect(planned.map((r) => r.id)).toEqual([
      'water-2026-12-03-1200',
      'water-2026-12-03-1400',
      'water-2026-12-03-1600',
      'water-2026-12-03-1800',
      'water-2026-12-03-2000',
      'water-2026-12-04-1000',
      'water-2026-12-04-1200',
      'water-2026-12-04-1400',
      'water-2026-12-04-1600',
      'water-2026-12-04-1800',
      'water-2026-12-04-2000',
    ]);
    expect(planned[0]).toEqual({
      kind: 'water',
      id: 'water-2026-12-03-1200',
      localDate: '2026-12-03',
      at: new Date(2026, 11, 3, 12, 0),
    });
    expect(WATER_DAYS).toBe(2);
  });

  it('counts today from the last glass', () => {
    const lastAt = new Date(2026, 11, 3, 9, 40);
    expect(ids(waterOn(), morning, { lastAt, goalReached: false }).slice(0, 3)).toEqual([
      'water-2026-12-03-1140',
      'water-2026-12-03-1340',
      'water-2026-12-03-1540',
    ]);
    // A glass logged before the first time does not move it earlier.
    const early = { lastAt: new Date(2026, 11, 3, 6, 0), goalReached: false };
    expect(ids(waterOn(), new Date(2026, 11, 3, 7, 0), early)[0]).toBe('water-2026-12-03-1000');
    // Tomorrow keeps its usual times.
    expect(ids(waterOn(), morning, { lastAt, goalReached: false })).toContain(
      'water-2026-12-04-1000',
    );
  });

  it('stops for today once the goal is reached', () => {
    const planned = ids(waterOn(), morning, { lastAt: null, goalReached: true });
    expect(planned.every((id) => id.startsWith('water-2026-12-04'))).toBe(true);
    expect(planned).toHaveLength(6);
  });

  it('keeps to the daily limit, so all reminders fit into what iOS keeps', () => {
    const often = waterOn({ from: '06:00', to: '23:00', every: '60' });
    expect(waterTimes(often.water).times).toHaveLength(WATER_MAX_PER_DAY);
    expect(waterTimes(often.water).capped).toBe(true);
    const all: ReminderSettings = {
      ...often,
      enabled: true,
      meals: Object.fromEntries(
        Object.entries(DEFAULT_REMINDERS.meals).map(([meal, r]) => [meal, { ...r, on: true }]),
      ) as ReminderSettings['meals'],
      weigh: { on: true, time: '07:00', day: 'daily' },
    };
    // One minute after midnight nothing of today has passed yet; plus the fasting timer.
    const planned = planReminders(all, new Date(2026, 11, 3, 0, 1), new Set());
    expect(planned.length + 1).toBeLessThanOrEqual(64);
    // Exactly 12 a day is not cut.
    expect(waterTimes({ ...often.water, from: '08:00', to: '19:00' }).capped).toBe(false);
  });

  it('checks the times and their order', () => {
    expect(waterTimesProblem(waterOn().water)).toBeNull();
    expect(waterTimesProblem(waterOn({ from: '25' }).water)).toBe('from');
    expect(waterTimesProblem(waterOn({ to: '' }).water)).toBe('to');
    expect(waterTimesProblem(waterOn({ from: '20:00', to: '10:00' }).water)).toBe('order');
    expect(waterTimesProblem({ ...DEFAULT_REMINDERS.water, from: 'x' })).toBeNull();
    expect(ids(waterOn({ from: '20:00', to: '10:00' }))).toEqual([]);
  });

  it('is read, written as HH:MM, and falls back to the defaults', () => {
    const saved = waterOn({ from: '9', to: '21:30', every: '90' });
    expect(normalizeReminders(saved).water).toEqual({
      on: true,
      from: '09:00',
      to: '21:30',
      every: '90',
    });
    expect(parseReminderSettings(JSON.stringify(saved)).water).toEqual(saved.water);
    // Settings saved before water reminders existed, or with an interval it does not know.
    expect(parseReminderSettings(JSON.stringify({ enabled: true })).water).toEqual(
      DEFAULT_REMINDERS.water,
    );
    expect(
      parseReminderSettings(JSON.stringify({ water: { ...saved.water, every: '45' } })).water,
    ).toEqual(DEFAULT_REMINDERS.water);
  });
});

describe('day summary', () => {
  const summaryOn = (time = '21:00') => ({ on: true, time });

  it('is off at first, and its switch is apart from the other reminders', () => {
    expect(DEFAULT_REMINDERS.summary).toEqual({ on: false, time: '21:00' });
    expect(planSummaries(DEFAULT_REMINDERS.summary, morning)).toEqual([]);
    expect(planReminders({ ...on, summary: summaryOn() }, morning, new Set())).not.toContainEqual(
      expect.objectContaining({ id: expect.stringMatching(/^summary-/) }),
    );
  });

  it('plans today and tomorrow, and leaves out today once its time has passed', () => {
    expect(planSummaries(summaryOn(), morning)).toEqual([
      {
        id: 'summary-2026-12-03',
        localDate: '2026-12-03',
        at: new Date(2026, 11, 3, 21, 0),
        today: true,
      },
      {
        id: 'summary-2026-12-04',
        localDate: '2026-12-04',
        at: new Date(2026, 11, 4, 21, 0),
        today: false,
      },
    ]);
    expect(SUMMARY_DAYS).toBe(2);
    const late = new Date(2026, 11, 31, 22, 0);
    expect(planSummaries(summaryOn(), late).map((s) => [s.id, s.today])).toEqual([
      ['summary-2027-01-01', false],
    ]);
  });

  it('is read, written as HH:MM and checked like the other times', () => {
    expect(summaryTimeInvalid(summaryOn('25:00'))).toBe(true);
    expect(summaryTimeInvalid({ on: false, time: '25:00' })).toBe(false);
    expect(planSummaries(summaryOn('25:00'), morning)).toEqual([]);
    const saved = { ...DEFAULT_REMINDERS, summary: summaryOn('7') };
    expect(normalizeReminders(saved).summary).toEqual({ on: true, time: '07:00' });
    expect(parseReminderSettings(JSON.stringify({ summary: summaryOn('20:15') })).summary).toEqual(
      summaryOn('20:15'),
    );
    // Settings saved before the summary existed, or with a broken time.
    expect(parseReminderSettings(JSON.stringify({ enabled: true })).summary).toEqual(
      DEFAULT_REMINDERS.summary,
    );
    expect(
      parseReminderSettings(JSON.stringify({ summary: { on: true, time: 'вечер' } })).summary,
    ).toEqual(DEFAULT_REMINDERS.summary);
  });
});
