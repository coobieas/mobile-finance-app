import type { ActivityLog } from '@/db/schema';
import { numToInput, parseNumber } from '@/lib/format';
import { normalizeSearch } from '@/lib/search';

export interface ActivityDraft {
  name: string;
  kcal: string;
  minutes: string;
}

export const emptyActivityDraft = (): ActivityDraft => ({ name: '', kcal: '', minutes: '' });

export function draftFromActivity(a: ActivityLog): ActivityDraft {
  return { name: a.name, kcal: numToInput(a.kcal), minutes: numToInput(a.minutes) };
}

export interface ActivityValues {
  name: string;
  kcal: number;
  minutes: number | null;
}

export type ActivityField = 'kcal' | 'minutes';
export type ActivityErrorCode = 'kcal_required' | 'kcal_out_of_range' | 'minutes_out_of_range';
export type ActivityErrors = Partial<Record<ActivityField, ActivityErrorCode>>;

/** A marathon burns about 3000 kcal; anything far above that in one go is a typo. */
export const MAX_ACTIVITY_KCAL = 5000;
const MAX_MINUTES = 24 * 60;

/**
 * Turns the form into an activity. The calories are required (from a watch, a tracker or a
 * machine); the time is optional, and an empty name becomes `defaultName`.
 */
export function validateActivity(
  draft: ActivityDraft,
  defaultName: string,
): { value: ActivityValues | null; errors: ActivityErrors } {
  const errors: ActivityErrors = {};
  const kcalText = draft.kcal.trim();
  const kcal = parseNumber(kcalText);
  if (kcalText === '') errors.kcal = 'kcal_required';
  else if (kcal == null || Math.round(kcal) < 1 || kcal > MAX_ACTIVITY_KCAL) {
    errors.kcal = 'kcal_out_of_range';
  }

  const minutesText = draft.minutes.trim();
  const minutes = minutesText === '' ? null : parseNumber(minutesText);
  if (minutesText !== '' && (minutes == null || Math.round(minutes) < 1 || minutes > MAX_MINUTES)) {
    errors.minutes = 'minutes_out_of_range';
  }

  if (Object.keys(errors).length > 0 || kcal == null) return { value: null, errors };
  return {
    value: {
      name: draft.name.trim() || defaultName,
      kcal: Math.round(kcal),
      minutes: minutes == null ? null : Math.round(minutes),
    },
    errors,
  };
}

/** Calories burned in a day's activities. */
export const burnedKcal = (activities: Pick<ActivityLog, 'kcal'>[]): number =>
  activities.reduce((sum, a) => sum + a.kcal, 0);

/** The day's norm: the profile's, plus the burned calories when the person chose so. */
export function dayTarget(
  profile: { targetKcal: number; activityToTarget: boolean },
  burned: number,
): number {
  return profile.activityToTarget ? profile.targetKcal + burned : profile.targetKcal;
}

/** How many recent workouts the new-activity form offers. */
export const RECENT_ACTIVITY_LIMIT = 5;

export type RecentActivity = Pick<ActivityLog, 'name' | 'kcal' | 'minutes'>;

/**
 * Distinct workouts from `rows` (newest first), for filling the form with one tap: the same
 * name (case and ё ignored), kcal and time count once, at its latest spelling.
 */
export function recentActivities(
  rows: readonly RecentActivity[],
  limit: number = RECENT_ACTIVITY_LIMIT,
): RecentActivity[] {
  const seen = new Set<string>();
  const result: RecentActivity[] = [];
  for (const row of rows) {
    const key = `${normalizeSearch(row.name.trim())}|${row.kcal}|${row.minutes ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ name: row.name, kcal: row.kcal, minutes: row.minutes });
    if (result.length >= limit) break;
  }
  return result;
}

/** The form filled from a recent workout. */
export const draftFromRecent = (a: RecentActivity): ActivityDraft => ({
  name: a.name,
  kcal: numToInput(a.kcal),
  minutes: numToInput(a.minutes),
});

export interface ActivitySummary {
  /** Days of the period with at least one activity. */
  activeDays: number;
  /** Burned kcal in the whole period. */
  totalKcal: number;
  /** Burned kcal on an average day with activity, rounded; null without such days. */
  averageKcal: number | null;
}

/** The period's activity from its per-day burned kcal (days without activity left out). */
export function activitySummary(days: readonly { kcal: number }[]): ActivitySummary {
  const active = days.filter((d) => d.kcal > 0);
  const totalKcal = active.reduce((sum, d) => sum + d.kcal, 0);
  return {
    activeDays: active.length,
    totalKcal,
    averageKcal: active.length > 0 ? Math.round(totalKcal / active.length) : null,
  };
}
