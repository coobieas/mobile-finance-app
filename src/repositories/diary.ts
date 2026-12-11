import { and, asc, desc, eq, gte, inArray, isNull, lte, ne, sql } from 'drizzle-orm';

import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core';

import { diaryEntries, foods, type DiaryEntry } from '@/db/schema';
import { newId, nowIso } from '@/lib/id';
import { fromLocalDate, toLocalDate, type LocalDate } from '@/lib/local-date';
import { normalizeSearch } from '@/lib/search';

import { listIncompleteDays } from './incomplete-days';
import type { Db } from './types';

type ExtraColumns = 'fiber' | 'sugar' | 'salt';
/** Fiber, sugars and salt may be left out: they are then unknown (null). */
export type NewDiaryEntry = Omit<
  DiaryEntry,
  'id' | 'createdAt' | 'updatedAt' | 'deletedAt' | ExtraColumns
> &
  Partial<Pick<DiaryEntry, ExtraColumns>>;
export type DiaryEntryPatch = Partial<
  Pick<
    DiaryEntry,
    | 'foodRef'
    | 'name'
    | 'grams'
    | 'kcal'
    | 'protein'
    | 'fat'
    | 'carbs'
    | ExtraColumns
    | 'meal'
    | 'method'
    | 'localDate'
    | 'eatenAt'
  >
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

/** Live entries of the days from `from` to `to` inclusive, by day and then as logged. */
export async function listEntriesBetween(
  db: Db,
  userId: string,
  from: LocalDate,
  to: LocalDate,
): Promise<DiaryEntry[]> {
  return db
    .select()
    .from(diaryEntries)
    .where(
      and(
        eq(diaryEntries.userId, userId),
        isNull(diaryEntries.deletedAt),
        gte(diaryEntries.localDate, from),
        lte(diaryEntries.localDate, to),
      ),
    )
    .orderBy(asc(diaryEntries.localDate), asc(diaryEntries.createdAt))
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
  const row: DiaryEntry = {
    ...input,
    fiber: input.fiber ?? null,
    sugar: input.sugar ?? null,
    salt: input.salt ?? null,
    id: newId(),
    createdAt: ts,
    updatedAt: ts,
    deletedAt: null,
  };
  await db.insert(diaryEntries).values(row);
  return row;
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

/** Undoes a soft delete; the newer `updatedAt` makes the entry win over the deleted copy in a merge. */
export async function restoreEntry(db: Db, id: string, now: Date = new Date()): Promise<void> {
  await db
    .update(diaryEntries)
    .set({ deletedAt: null, updatedAt: nowIso(now) })
    .where(eq(diaryEntries.id, id));
}

export interface RecentEntry {
  /** The latest diary entry for this food or name; repeating it copies its numbers. */
  entry: DiaryEntry;
  /** Id of the user food behind it, or null when there is none or it was deleted. */
  foodId: string | null;
}

/**
 * What the person ate recently, one row per food (or per name for manual entries), newest
 * first. Quick calories are left out: they have no name worth repeating.
 */
export async function listRecentEntries(
  db: Db,
  userId: string,
  query = '',
  limit = 30,
): Promise<RecentEntry[]> {
  const rows = await db
    .select({
      entry: diaryEntries,
      last: sql<string>`max(${diaryEntries.eatenAt})`,
      foodId: foods.id,
    })
    .from(diaryEntries)
    .leftJoin(
      foods,
      and(sql`${diaryEntries.foodRef} = 'food:' || ${foods.id}`, isNull(foods.deletedAt)),
    )
    .where(
      and(
        eq(diaryEntries.userId, userId),
        isNull(diaryEntries.deletedAt),
        ne(diaryEntries.method, 'quick'),
      ),
    )
    .groupBy(sql`coalesce(${diaryEntries.foodRef}, ${diaryEntries.name})`)
    .orderBy(sql`max(${diaryEntries.eatenAt}) desc`)
    .limit(200)
    .all();

  // Bare columns next to max() come from the row holding the max (an SQLite rule), so
  // `entry` is the latest one. LOWER() only folds ASCII, so the name filter runs here.
  const words = normalizeSearch(query).split(' ').filter(Boolean);
  const result: RecentEntry[] = [];
  for (const { entry, foodId } of rows) {
    const name = normalizeSearch(entry.name);
    if (words.every((w) => name.includes(w))) result.push({ entry, foodId });
    if (result.length >= limit) break;
  }
  return result;
}

/**
 * Copies entries to another day (and optionally another meal) as new entries with the same
 * numbers. Each copy keeps its time of day, so the copied meal stays in the same order.
 */
export async function copyEntries(
  db: Db,
  entries: DiaryEntry[],
  toDate: LocalDate,
  meal?: DiaryEntry['meal'],
  now: Date = new Date(),
): Promise<DiaryEntry[]> {
  const ts = nowIso(now);
  const rows = entries.map((e) => {
    const days = Math.round(
      (fromLocalDate(toDate).getTime() - fromLocalDate(e.localDate).getTime()) / 86_400_000,
    );
    const eaten = new Date(e.eatenAt);
    eaten.setDate(eaten.getDate() + days);
    return {
      ...e,
      id: newId(),
      localDate: toDate,
      eatenAt: nowIso(eaten),
      meal: meal ?? e.meal,
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
    };
  });
  if (rows.length > 0) await db.insert(diaryEntries).values(rows);
  return rows;
}

/** Totals of one diary day. */
export interface DayTotals {
  localDate: LocalDate;
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  entries: number;
  /**
   * true when the person marked the day as logged only in part; statistics then leave it out
   * of averages. Missing means not marked.
   */
  incomplete?: boolean;
}

/**
 * Per-day totals for the days in [from, to] that have entries, oldest first, with the days the
 * person marked as logged only in part flagged.
 */
export async function listDailyTotals(
  db: Db,
  userId: string,
  from: LocalDate,
  to: LocalDate,
): Promise<DayTotals[]> {
  const total = (column: AnySQLiteColumn) =>
    sql<number>`coalesce(sum(${column}), 0)`.mapWith(Number);
  const rows = await db
    .select({
      localDate: diaryEntries.localDate,
      kcal: total(diaryEntries.kcal),
      protein: total(diaryEntries.protein),
      fat: total(diaryEntries.fat),
      carbs: total(diaryEntries.carbs),
      entries: sql<number>`count(*)`.mapWith(Number),
    })
    .from(diaryEntries)
    .where(
      and(
        eq(diaryEntries.userId, userId),
        isNull(diaryEntries.deletedAt),
        gte(diaryEntries.localDate, from),
        lte(diaryEntries.localDate, to),
      ),
    )
    .groupBy(diaryEntries.localDate)
    .orderBy(asc(diaryEntries.localDate))
    .all();
  const marked = new Set(await listIncompleteDays(db, userId, from, to));
  return rows.map((d) => (marked.has(d.localDate) ? { ...d, incomplete: true } : d));
}

/** At most this many entries come back from a diary search. */
export const DIARY_SEARCH_LIMIT = 100;

/**
 * Live entries whose name has every word of the query, newest day first, at most `limit`,
 * and whether more matched. Matching runs here rather than in SQL, because SQLite's LIKE and
 * LOWER fold only ASCII and diary names are mostly Cyrillic.
 */
export async function searchEntries(
  db: Db,
  userId: string,
  query: string,
  limit = DIARY_SEARCH_LIMIT,
): Promise<{ entries: DiaryEntry[]; more: boolean }> {
  const words = normalizeSearch(query).split(' ').filter(Boolean);
  if (words.length === 0) return { entries: [], more: false };
  const newestFirst = [desc(diaryEntries.localDate), desc(diaryEntries.eatenAt)];
  const names = await db
    .select({ id: diaryEntries.id, name: diaryEntries.name })
    .from(diaryEntries)
    .where(and(eq(diaryEntries.userId, userId), isNull(diaryEntries.deletedAt)))
    .orderBy(...newestFirst)
    .all();
  const ids = names
    .filter((row) => {
      const name = normalizeSearch(row.name);
      return words.every((word) => name.includes(word));
    })
    .map((row) => row.id);
  if (ids.length === 0) return { entries: [], more: false };
  const entries = await db
    .select()
    .from(diaryEntries)
    .where(inArray(diaryEntries.id, ids.slice(0, limit)))
    .orderBy(...newestFirst)
    .all();
  return { entries, more: ids.length > limit };
}

/**
 * When the latest meal from `since` to `until` was logged (ISO UTC), or null. Only entries
 * logged on their own day count: those have the moment they were logged as `eatenAt`, while
 * entries added to another day later get its midday, which is no meal time.
 */
export async function lastMealAt(
  db: Db,
  userId: string,
  since: Date,
  until: Date,
): Promise<string | null> {
  const rows = await db
    .select({
      eatenAt: diaryEntries.eatenAt,
      localDate: diaryEntries.localDate,
      createdAt: diaryEntries.createdAt,
    })
    .from(diaryEntries)
    .where(
      and(
        eq(diaryEntries.userId, userId),
        isNull(diaryEntries.deletedAt),
        gte(diaryEntries.eatenAt, since.toISOString()),
        lte(diaryEntries.eatenAt, until.toISOString()),
      ),
    )
    .orderBy(desc(diaryEntries.eatenAt))
    .all();
  return (
    rows.find((row) => toLocalDate(new Date(row.createdAt)) === row.localDate)?.eatenAt ?? null
  );
}

/** The earliest day with an entry, or null for an empty diary. */
export async function firstEntryDate(db: Db, userId: string): Promise<LocalDate | null> {
  const row = await db
    .select({ localDate: diaryEntries.localDate })
    .from(diaryEntries)
    .where(and(eq(diaryEntries.userId, userId), isNull(diaryEntries.deletedAt)))
    .orderBy(asc(diaryEntries.localDate))
    .limit(1)
    .get();
  return row?.localDate ?? null;
}
