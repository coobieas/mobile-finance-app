import { and, asc, desc, eq, gte, isNull, lte, sql } from 'drizzle-orm';

import { activityLogs, type ActivityLog } from '@/db/schema';
import type { ActivityValues } from '@/features/activity/model';
import { newId, nowIso } from '@/lib/id';
import type { LocalDate } from '@/lib/local-date';

import type { Db } from './types';

export async function addActivity(
  db: Db,
  userId: string,
  localDate: LocalDate,
  values: ActivityValues,
  now: Date = new Date(),
): Promise<ActivityLog> {
  const ts = nowIso(now);
  const row = { id: newId(), userId, localDate, ...values, createdAt: ts, updatedAt: ts };
  await db.insert(activityLogs).values(row);
  return { ...row, deletedAt: null };
}

export async function updateActivity(
  db: Db,
  id: string,
  values: ActivityValues,
  now: Date = new Date(),
): Promise<void> {
  await db
    .update(activityLogs)
    .set({ ...values, updatedAt: nowIso(now) })
    .where(eq(activityLogs.id, id));
}

export async function deleteActivity(db: Db, id: string, now: Date = new Date()): Promise<void> {
  const ts = nowIso(now);
  await db
    .update(activityLogs)
    .set({ deletedAt: ts, updatedAt: ts })
    .where(eq(activityLogs.id, id));
}

export async function getActivity(db: Db, id: string): Promise<ActivityLog | null> {
  const row = await db
    .select()
    .from(activityLogs)
    .where(and(eq(activityLogs.id, id), isNull(activityLogs.deletedAt)))
    .get();
  return row ?? null;
}

/** Activities of one day in the order they were added. */
export async function listActivities(
  db: Db,
  userId: string,
  localDate: LocalDate,
): Promise<ActivityLog[]> {
  return db
    .select()
    .from(activityLogs)
    .where(
      and(
        eq(activityLogs.userId, userId),
        eq(activityLogs.localDate, localDate),
        isNull(activityLogs.deletedAt),
      ),
    )
    .orderBy(asc(activityLogs.createdAt))
    .all();
}

export interface DayActivity {
  localDate: LocalDate;
  kcal: number;
}

/** Burned calories per day from `from` to `to` inclusive, oldest first; empty days left out. */
export async function listDailyActivity(
  db: Db,
  userId: string,
  from: LocalDate,
  to: LocalDate,
): Promise<DayActivity[]> {
  return db
    .select({ localDate: activityLogs.localDate, kcal: sql<number>`sum(${activityLogs.kcal})` })
    .from(activityLogs)
    .where(
      and(
        eq(activityLogs.userId, userId),
        isNull(activityLogs.deletedAt),
        gte(activityLogs.localDate, from),
        lte(activityLogs.localDate, to),
      ),
    )
    .groupBy(activityLogs.localDate)
    .orderBy(asc(activityLogs.localDate))
    .all();
}

/** How many latest activities are read to find the recent distinct workouts. */
export const LATEST_ACTIVITIES_READ = 50;

/** The latest live activities, newest day first and, within a day, the last added first. */
export async function listLatestActivities(
  db: Db,
  userId: string,
  limit: number = LATEST_ACTIVITIES_READ,
): Promise<ActivityLog[]> {
  return db
    .select()
    .from(activityLogs)
    .where(and(eq(activityLogs.userId, userId), isNull(activityLogs.deletedAt)))
    .orderBy(desc(activityLogs.localDate), desc(activityLogs.createdAt))
    .limit(limit)
    .all();
}
