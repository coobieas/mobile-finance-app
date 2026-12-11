import { and, asc, eq, gte, isNull, lte } from 'drizzle-orm';

import { incompleteDays } from '@/db/schema';
import { newId, nowIso } from '@/lib/id';
import type { LocalDate } from '@/lib/local-date';

import type { Db } from './types';

const liveOf = (userId: string) =>
  and(eq(incompleteDays.userId, userId), isNull(incompleteDays.deletedAt));

/** Whether the person marked the day as logged only in part. */
export async function isDayIncomplete(
  db: Db,
  userId: string,
  localDate: LocalDate,
): Promise<boolean> {
  const row = await db
    .select({ id: incompleteDays.id })
    .from(incompleteDays)
    .where(and(liveOf(userId), eq(incompleteDays.localDate, localDate)))
    .get();
  return row != null;
}

/** Marks the day as logged only in part, or takes the mark off. Doing it twice changes nothing. */
export async function setDayIncomplete(
  db: Db,
  userId: string,
  localDate: LocalDate,
  incomplete: boolean,
  now: Date = new Date(),
): Promise<void> {
  const ts = nowIso(now);
  const marked = await db
    .select({ id: incompleteDays.id })
    .from(incompleteDays)
    .where(and(liveOf(userId), eq(incompleteDays.localDate, localDate)))
    .all();
  if (incomplete) {
    if (marked.length === 0) {
      await db
        .insert(incompleteDays)
        .values({ id: newId(), userId, localDate, createdAt: ts, updatedAt: ts });
    }
    return;
  }
  for (const { id } of marked) {
    await db
      .update(incompleteDays)
      .set({ deletedAt: ts, updatedAt: ts })
      .where(eq(incompleteDays.id, id));
  }
}

/** The marked days from `from` to `to` inclusive, oldest first. */
export async function listIncompleteDays(
  db: Db,
  userId: string,
  from: LocalDate,
  to: LocalDate,
): Promise<LocalDate[]> {
  const rows = await db
    .selectDistinct({ localDate: incompleteDays.localDate })
    .from(incompleteDays)
    .where(
      and(liveOf(userId), gte(incompleteDays.localDate, from), lte(incompleteDays.localDate, to)),
    )
    .orderBy(asc(incompleteDays.localDate))
    .all();
  return rows.map((r) => r.localDate);
}
