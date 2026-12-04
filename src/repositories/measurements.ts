import { and, asc, desc, eq, gte, isNull, lte } from 'drizzle-orm';

import { measurements, type Measurement } from '@/db/schema';
import type { MeasureValues } from '@/features/measurements/model';
import { newId, nowIso } from '@/lib/id';
import type { LocalDate } from '@/lib/local-date';

import type { Db } from './types';

/** Records a day's measurements: one row per day, saving again replaces that day's values. */
export async function setMeasurementsForDay(
  db: Db,
  userId: string,
  localDate: LocalDate,
  values: MeasureValues,
  now: Date = new Date(),
): Promise<void> {
  const ts = nowIso(now);
  const existing = await db
    .select({ id: measurements.id })
    .from(measurements)
    .where(
      and(
        eq(measurements.userId, userId),
        eq(measurements.localDate, localDate),
        isNull(measurements.deletedAt),
      ),
    )
    .get();
  if (existing) {
    await db
      .update(measurements)
      .set({ ...values, updatedAt: ts })
      .where(eq(measurements.id, existing.id));
  } else {
    await db
      .insert(measurements)
      .values({ id: newId(), userId, localDate, ...values, createdAt: ts, updatedAt: ts });
  }
}

/** Every day with measurements, newest first. */
export async function listMeasurements(db: Db, userId: string): Promise<Measurement[]> {
  return db
    .select()
    .from(measurements)
    .where(and(eq(measurements.userId, userId), isNull(measurements.deletedAt)))
    .orderBy(desc(measurements.localDate))
    .all();
}

/** Measurements of the days from `from` to `to` inclusive, oldest first. */
export async function listMeasurementsBetween(
  db: Db,
  userId: string,
  from: LocalDate,
  to: LocalDate,
): Promise<Measurement[]> {
  return db
    .select()
    .from(measurements)
    .where(
      and(
        eq(measurements.userId, userId),
        isNull(measurements.deletedAt),
        gte(measurements.localDate, from),
        lte(measurements.localDate, to),
      ),
    )
    .orderBy(asc(measurements.localDate))
    .all();
}

export async function deleteMeasurement(db: Db, id: string, now: Date = new Date()): Promise<void> {
  const ts = nowIso(now);
  await db
    .update(measurements)
    .set({ deletedAt: ts, updatedAt: ts })
    .where(eq(measurements.id, id));
}
