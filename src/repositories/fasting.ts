import { and, desc, eq, isNotNull, isNull } from 'drizzle-orm';

import { fasts, type Fast } from '@/db/schema';
import { newId, nowIso } from '@/lib/id';

import type { Db } from './types';

/** The fast that is going on, or null. */
export async function getActiveFast(db: Db, userId: string): Promise<Fast | null> {
  const row = await db
    .select()
    .from(fasts)
    .where(and(eq(fasts.userId, userId), isNull(fasts.endedAt), isNull(fasts.deletedAt)))
    .orderBy(desc(fasts.startedAt))
    .get();
  return row ?? null;
}

/** Starts a fast; if one is already going on, that one is kept and returned. */
export async function startFast(
  db: Db,
  userId: string,
  startedAt: Date,
  targetHours: number,
  now: Date = new Date(),
): Promise<Fast> {
  const active = await getActiveFast(db, userId);
  if (active) return active;
  const ts = nowIso(now);
  const row: Fast = {
    id: newId(),
    userId,
    startedAt: startedAt.toISOString(),
    endedAt: null,
    targetHours,
    notify: false,
    createdAt: ts,
    updatedAt: ts,
    deletedAt: null,
  };
  await db.insert(fasts).values(row);
  return row;
}

export async function endFast(
  db: Db,
  id: string,
  endedAt: Date,
  now: Date = new Date(),
): Promise<void> {
  await db
    .update(fasts)
    .set({ endedAt: endedAt.toISOString(), notify: false, updatedAt: nowIso(now) })
    .where(eq(fasts.id, id));
}

export async function setFastNotify(
  db: Db,
  id: string,
  notify: boolean,
  now: Date = new Date(),
): Promise<void> {
  await db
    .update(fasts)
    .set({ notify, updatedAt: nowIso(now) })
    .where(eq(fasts.id, id));
}

/** Finished fasts, the latest first. */
export async function listFinishedFasts(db: Db, userId: string, limit = 30): Promise<Fast[]> {
  return db
    .select()
    .from(fasts)
    .where(and(eq(fasts.userId, userId), isNotNull(fasts.endedAt), isNull(fasts.deletedAt)))
    .orderBy(desc(fasts.startedAt))
    .limit(limit)
    .all();
}

export async function deleteFast(db: Db, id: string, now: Date = new Date()): Promise<void> {
  const ts = nowIso(now);
  await db
    .update(fasts)
    .set({ deletedAt: ts, notify: false, updatedAt: ts })
    .where(eq(fasts.id, id));
}
