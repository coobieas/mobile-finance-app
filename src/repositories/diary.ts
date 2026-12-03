import { and, asc, eq, isNull } from 'drizzle-orm';

import { diaryEntries, type DiaryEntry } from '@/db/schema';
import { newId, nowIso } from '@/lib/id';
import type { LocalDate } from '@/lib/local-date';

import type { Db } from './types';

export type NewDiaryEntry = Omit<DiaryEntry, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>;
export type DiaryEntryPatch = Partial<
  Pick<DiaryEntry, 'name' | 'grams' | 'kcal' | 'protein' | 'fat' | 'carbs' | 'meal' | 'method'>
>;

export async function listEntriesByDate(
  db: Db,
  userId: string,
  localDate: LocalDate,
): Promise<DiaryEntry[]> {
  return db
    .select()
    .from(diaryEntries)
    .where(
      and(
        eq(diaryEntries.userId, userId),
        eq(diaryEntries.localDate, localDate),
        isNull(diaryEntries.deletedAt),
      ),
    )
    .orderBy(asc(diaryEntries.eatenAt))
    .all();
}

export async function getEntry(db: Db, id: string): Promise<DiaryEntry | null> {
  const row = await db
    .select()
    .from(diaryEntries)
    .where(and(eq(diaryEntries.id, id), isNull(diaryEntries.deletedAt)))
    .get();
  return row ?? null;
}

export async function addEntry(
  db: Db,
  input: NewDiaryEntry,
  now: Date = new Date(),
): Promise<DiaryEntry> {
  const ts = nowIso(now);
  const row = { ...input, id: newId(), createdAt: ts, updatedAt: ts };
  await db.insert(diaryEntries).values(row);
  return { ...row, deletedAt: null };
}

export async function updateEntry(
  db: Db,
  id: string,
  patch: DiaryEntryPatch,
  now: Date = new Date(),
): Promise<void> {
  await db
    .update(diaryEntries)
    .set({ ...patch, updatedAt: nowIso(now) })
    .where(eq(diaryEntries.id, id));
}

/** Soft delete: the row stays for sync, but disappears from every query. */
export async function deleteEntry(db: Db, id: string, now: Date = new Date()): Promise<void> {
  const ts = nowIso(now);
  await db
    .update(diaryEntries)
    .set({ deletedAt: ts, updatedAt: ts })
    .where(eq(diaryEntries.id, id));
}
