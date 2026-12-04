import { and, asc, desc, eq, gte, isNull, lte } from 'drizzle-orm';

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

/** Earliest weight by day, then by time of logging: where the person started. */
export async function firstWeight(db: Db, userId: string): Promise<WeightLog | null> {
  const row = await db
    .select()
    .from(weightLogs)
    .where(and(eq(weightLogs.userId, userId), isNull(weightLogs.deletedAt)))
    .orderBy(asc(weightLogs.localDate), asc(weightLogs.createdAt))
    .get();
  return row ?? null;
}

/** Weight log, newest day first. */
export async function listWeights(db: Db, userId: string, limit = 60): Promise<WeightLog[]> {
  return db
    .select()
    .from(weightLogs)
    .where(and(eq(weightLogs.userId, userId), isNull(weightLogs.deletedAt)))
    .orderBy(desc(weightLogs.localDate), desc(weightLogs.createdAt))
    .limit(limit)
    .all();
}

/** Weights of the days from `from` to `to` inclusive, oldest first. */
export async function listWeightsBetween(
  db: Db,
  userId: string,
  from: LocalDate,
  to: LocalDate,
): Promise<WeightLog[]> {
  return db
    .select()
    .from(weightLogs)
    .where(
      and(
        eq(weightLogs.userId, userId),
        isNull(weightLogs.deletedAt),
        gte(weightLogs.localDate, from),
        lte(weightLogs.localDate, to),
      ),
    )
    .orderBy(asc(weightLogs.localDate), asc(weightLogs.createdAt))
    .all();
}

/** Records the weight for a day: one entry per day, a second weighing replaces the first. */
export async function setWeightForDay(
  db: Db,
  userId: string,
  weightKg: number,
  localDate: LocalDate,
  now: Date = new Date(),
): Promise<WeightLog> {
  const existing = await db
    .select()
    .from(weightLogs)
    .where(
      and(
        eq(weightLogs.userId, userId),
        eq(weightLogs.localDate, localDate),
        isNull(weightLogs.deletedAt),
      ),
    )
    .get();
  if (!existing) return addWeight(db, userId, weightKg, localDate, now);
  const updatedAt = nowIso(now);
  await db.update(weightLogs).set({ weightKg, updatedAt }).where(eq(weightLogs.id, existing.id));
  return { ...existing, weightKg, updatedAt };
}

export async function deleteWeight(db: Db, id: string, now: Date = new Date()): Promise<void> {
  const ts = nowIso(now);
  await db.update(weightLogs).set({ deletedAt: ts, updatedAt: ts }).where(eq(weightLogs.id, id));
}
