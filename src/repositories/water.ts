import { and, asc, desc, eq, gte, isNull, lte, sql } from 'drizzle-orm';

import { waterLogs, type WaterLog } from '@/db/schema';
import { newId, nowIso } from '@/lib/id';
import type { LocalDate } from '@/lib/local-date';

import type { Db } from './types';

export async function addWater(
  db: Db,
  userId: string,
  localDate: LocalDate,
  ml: number,
  now: Date = new Date(),
): Promise<WaterLog> {
  const ts = nowIso(now);
  const row = { id: newId(), userId, localDate, ml, createdAt: ts, updatedAt: ts };
  await db.insert(waterLogs).values(row);
  return { ...row, deletedAt: null };
}

/** Takes back the last drink of the day; false when there is none. */
export async function removeLastWater(
  db: Db,
  userId: string,
  localDate: LocalDate,
  now: Date = new Date(),
): Promise<boolean> {
  const last = await db
    .select({ id: waterLogs.id })
    .from(waterLogs)
    .where(
      and(
        eq(waterLogs.userId, userId),
        eq(waterLogs.localDate, localDate),
        isNull(waterLogs.deletedAt),
      ),
    )
    .orderBy(desc(waterLogs.createdAt))
    .get();
  if (!last) return false;
  const ts = nowIso(now);
  await db.update(waterLogs).set({ deletedAt: ts, updatedAt: ts }).where(eq(waterLogs.id, last.id));
  return true;
}

export interface DayWater {
  localDate: LocalDate;
  ml: number;
}

/** Water per day from `from` to `to` inclusive, oldest first; days without water are left out. */
export async function listDailyWater(
  db: Db,
  userId: string,
  from: LocalDate,
  to: LocalDate,
): Promise<DayWater[]> {
  return db
    .select({ localDate: waterLogs.localDate, ml: sql<number>`sum(${waterLogs.ml})` })
    .from(waterLogs)
    .where(
      and(
        eq(waterLogs.userId, userId),
        isNull(waterLogs.deletedAt),
        gte(waterLogs.localDate, from),
        lte(waterLogs.localDate, to),
      ),
    )
    .groupBy(waterLogs.localDate)
    .orderBy(asc(waterLogs.localDate))
    .all();
}

/** Total water of one day, ml. */
export async function waterForDay(db: Db, userId: string, localDate: LocalDate): Promise<number> {
  const [day] = await listDailyWater(db, userId, localDate, localDate);
  return day?.ml ?? 0;
}

/** When the last glass of the day was logged (ISO UTC), or null when there is none. */
export async function lastWaterAt(
  db: Db,
  userId: string,
  localDate: LocalDate,
): Promise<string | null> {
  const last = await db
    .select({ createdAt: waterLogs.createdAt })
    .from(waterLogs)
    .where(
      and(
        eq(waterLogs.userId, userId),
        eq(waterLogs.localDate, localDate),
        isNull(waterLogs.deletedAt),
      ),
    )
    .orderBy(desc(waterLogs.createdAt))
    .get();
  return last?.createdAt ?? null;
}
