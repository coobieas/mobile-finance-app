import type { ActivityLog } from '@/db/schema';
import { numToInput, parseNumber } from '@/lib/format';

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
