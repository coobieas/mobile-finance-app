import type { Fast } from '@/db/schema';

/** Common schemes, named by the hours without food: 16 is "16:8". */
export const FAST_PLANS = [12, 14, 16, 18, 20] as const;
export type FastPlan = (typeof FAST_PLANS)[number];
export const DEFAULT_PLAN: FastPlan = 16;

const HOUR = 3_600_000;
const MINUTE = 60_000;

/** The plan of the last fast, so a person who always does 18 hours does not pick it each time. */
export function lastPlan(history: Pick<Fast, 'targetHours'>[]): FastPlan {
  const last = history[0]?.targetHours;
  return (FAST_PLANS as readonly number[]).includes(last ?? -1) ? (last as FastPlan) : DEFAULT_PLAN;
}

export interface FastState {
  elapsedMs: number;
  /** 0 once the target is reached. */
  remainingMs: number;
  /** Elapsed share of the target, from 0 to 1. */
  progress: number;
  reached: boolean;
  /** When the target is (or was) reached. */
  targetAt: Date;
}

/** Where a fast stands at `now`; a finished fast is measured to its end. */
export function fastState(
  fast: Pick<Fast, 'startedAt' | 'endedAt' | 'targetHours'>,
  now: Date,
): FastState {
  const start = new Date(fast.startedAt).getTime();
  const end = fast.endedAt ? new Date(fast.endedAt).getTime() : now.getTime();
  const elapsedMs = Math.max(0, end - start);
  const targetMs = fast.targetHours * HOUR;
  return {
    elapsedMs,
    remainingMs: Math.max(0, targetMs - elapsedMs),
    progress: Math.min(1, elapsedMs / targetMs),
    reached: elapsedMs >= targetMs,
    targetAt: new Date(start + targetMs),
  };
}

/** Whole hours and minutes, rounded down: a timer never shows more than has passed. */
export function splitDuration(ms: number): { hours: number; minutes: number } {
  const total = Math.floor(Math.max(0, ms) / MINUTE);
  return { hours: Math.floor(total / 60), minutes: total % 60 };
}

/** Rounded up instead, for the time that is left: "1 minute left" until it is really over. */
export function splitRemaining(ms: number): { hours: number; minutes: number } {
  const total = Math.ceil(Math.max(0, ms) / MINUTE);
  return { hours: Math.floor(total / 60), minutes: total % 60 };
}

/** "07:05" in the phone's time zone. */
export function formatClock(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export type StartTimeResult = { at: Date } | { error: 'invalid' };

/**
 * When the fast started, from a typed "ЧЧ:ММ" (or "Ч.ММ"). Empty means now. A time later
 * than now is yesterday's, since a person sets the start only after the last meal.
 */
export function parseStartTime(text: string, now: Date): StartTimeResult {
  const t = text.trim();
  if (t === '') return { at: now };
  const match = /^(\d{1,2})[:.](\d{2})$/.exec(t);
  if (!match) return { error: 'invalid' };
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return { error: 'invalid' };
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hours, minutes);
  if (at.getTime() > now.getTime()) at.setDate(at.getDate() - 1);
  return { at };
}

/** The journal summary appears from this many finished fasts: one fast needs no average. */
export const FAST_SUMMARY_MIN = 2;

export interface FastSummary {
  count: number;
  /** Fasts that lasted to their target. */
  reached: number;
  averageMs: number;
  longestMs: number;
}

/** Totals of finished fasts for the journal; null below `FAST_SUMMARY_MIN`. */
export function fastSummary(
  fasts: readonly Pick<Fast, 'startedAt' | 'endedAt' | 'targetHours'>[],
): FastSummary | null {
  const done = fasts.filter((f) => f.endedAt != null);
  if (done.length < FAST_SUMMARY_MIN) return null;
  let reached = 0;
  let total = 0;
  let longestMs = 0;
  for (const f of done) {
    const state = fastState(f, new Date(f.endedAt!));
    if (state.reached) reached += 1;
    total += state.elapsedMs;
    longestMs = Math.max(longestMs, state.elapsedMs);
  }
  return { count: done.length, reached, averageMs: total / done.length, longestMs };
}
