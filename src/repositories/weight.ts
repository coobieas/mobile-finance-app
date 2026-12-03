import { and, desc, eq, isNull } from 'drizzle-orm';

import { weightLogs, type WeightLog } from '@/db/schema';
import { newId, nowIso } from '@/lib/id';
import type { LocalDate } from '@/lib/local-date';

import type { Db } from './types';

export async function addWeight(
  db: Db,
  userId: string,
  weightKg: number,
  localDate: LocalDate,
  now: Date = new Date(),
): Promise<WeightLog> {
  const ts = nowIso(now);
  const row = { id: newId(), userId, weightKg, localDate, createdAt: ts, updatedAt: ts };
  await db.insert(weightLogs).values(row);
  return { ...row, deletedAt: null };
}

/** Most recent weight by day, then by time of logging. */
export async function latestWeight(db: Db, userId: string): Promise<WeightLog | null> {
  const row = await db
    .select()
    .from(weightLogs)
    .where(and(eq(weightLogs.userId, userId), isNull(weightLogs.deletedAt)))
    .orderBy(desc(weightLogs.localDate), desc(weightLogs.createdAt))
    .get();
  return row ?? null;
}
