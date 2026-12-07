import { and, asc, desc, eq, gte, isNull, lte } from 'drizzle-orm';

import { dayNotes, type DayNote } from '@/db/schema';
import { newId, nowIso } from '@/lib/id';
import type { LocalDate } from '@/lib/local-date';
import { normalizeSearch } from '@/lib/search';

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

/** Most notes a diary search shows; a longer list means the query should be narrower. */
export const NOTE_SEARCH_LIMIT = 50;

/**
 * Notes with every word of the query, newest day first. Matched in JS on `normalizeSearch`,
 * since SQLite's LIKE only folds ASCII and notes have no normalized column.
 */
export async function searchNotes(
  db: Db,
  userId: string,
  query: string,
  limit = NOTE_SEARCH_LIMIT,
): Promise<{ notes: DayNote[]; more: boolean }> {
  const words = normalizeSearch(query).split(' ').filter(Boolean);
  if (words.length === 0) return { notes: [], more: false };
  const all = await db
    .select()
    .from(dayNotes)
    .where(and(eq(dayNotes.userId, userId), isNull(dayNotes.deletedAt)))
    .orderBy(desc(dayNotes.localDate))
    .all();
  const found = all.filter((note) => {
    const text = normalizeSearch(note.text);
    return words.every((word) => text.includes(word));
  });
  return { notes: found.slice(0, limit), more: found.length > limit };
}
