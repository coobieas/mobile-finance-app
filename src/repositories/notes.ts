import { and, asc, eq, gte, isNull, lte } from 'drizzle-orm';

import { dayNotes, type DayNote } from '@/db/schema';
import { newId, nowIso } from '@/lib/id';
import type { LocalDate } from '@/lib/local-date';

import type { Db } from './types';

const ofDay = (userId: string, localDate: LocalDate) =>
  and(eq(dayNotes.userId, userId), eq(dayNotes.localDate, localDate), isNull(dayNotes.deletedAt));

export async function getNote(
  db: Db,
  userId: string,
  localDate: LocalDate,
): Promise<DayNote | null> {
  return (await db.select().from(dayNotes).where(ofDay(userId, localDate)).get()) ?? null;
}

/** Writes the day's note, replacing an earlier one; null text removes it. */
export async function setNote(
  db: Db,
  userId: string,
  localDate: LocalDate,
  text: string | null,
  now: Date = new Date(),
): Promise<void> {
  const ts = nowIso(now);
  const existing = await getNote(db, userId, localDate);
  if (text == null) {
    if (existing) {
      await db
        .update(dayNotes)
        .set({ deletedAt: ts, updatedAt: ts })
        .where(eq(dayNotes.id, existing.id));
    }
    return;
  }
  if (existing) {
    await db.update(dayNotes).set({ text, updatedAt: ts }).where(eq(dayNotes.id, existing.id));
  } else {
    await db
      .insert(dayNotes)
      .values({ id: newId(), userId, localDate, text, createdAt: ts, updatedAt: ts });
  }
}

/** Notes of the days from `from` to `to` inclusive, oldest first. */
export async function listNotesBetween(
  db: Db,
  userId: string,
  from: LocalDate,
  to: LocalDate,
): Promise<DayNote[]> {
  return db
    .select()
    .from(dayNotes)
    .where(
      and(
        eq(dayNotes.userId, userId),
        isNull(dayNotes.deletedAt),
        gte(dayNotes.localDate, from),
        lte(dayNotes.localDate, to),
      ),
    )
    .orderBy(asc(dayNotes.localDate))
    .all();
}
