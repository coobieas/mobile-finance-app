import { and, desc, eq, inArray, isNull, ne } from 'drizzle-orm';
import type { SQLiteUpdateSetSource } from 'drizzle-orm/sqlite-core';

import {
  activityLogs,
  dayNotes,
  diaryEntries,
  fasts,
  favorites,
  foodPortions,
  foods,
  incompleteDays,
  mealSetItems,
  mealSets,
  measurements,
  profiles,
  recipeItems,
  waterLogs,
  weightLogs,
} from '@/db/schema';
import {
  BACKUP_APP,
  BACKUP_FORMAT,
  emptySummary,
  type Backup,
  type BackupData,
  type RestoreSummary,
} from '@/features/backup/model';
import { nowIso } from '@/lib/id';

import type { Db } from './types';

/** Everything the person entered or saved, deleted rows included, so deletions carry over. */
export async function exportBackup(
  db: Db,
  userId: string,
  now: Date = new Date(),
): Promise<Backup> {
  const ownFoods = db.select({ id: foods.id }).from(foods).where(eq(foods.userId, userId));
  const ownSets = db.select({ id: mealSets.id }).from(mealSets).where(eq(mealSets.userId, userId));
  const data: BackupData = {
    profiles: await db.select().from(profiles).where(eq(profiles.userId, userId)).all(),
    weightLogs: await db.select().from(weightLogs).where(eq(weightLogs.userId, userId)).all(),
    foods: await db.select().from(foods).where(eq(foods.userId, userId)).all(),
    foodPortions: await db
      .select()
      .from(foodPortions)
      .where(inArray(foodPortions.foodId, ownFoods))
      .all(),
    recipeItems: await db
      .select()
      .from(recipeItems)
      .where(inArray(recipeItems.recipeId, ownFoods))
      .all(),
    diaryEntries: await db.select().from(diaryEntries).where(eq(diaryEntries.userId, userId)).all(),
    favorites: await db.select().from(favorites).where(eq(favorites.userId, userId)).all(),
    waterLogs: await db.select().from(waterLogs).where(eq(waterLogs.userId, userId)).all(),
    activityLogs: await db.select().from(activityLogs).where(eq(activityLogs.userId, userId)).all(),
    mealSets: await db.select().from(mealSets).where(eq(mealSets.userId, userId)).all(),
    mealSetItems: await db
      .select()
      .from(mealSetItems)
      .where(inArray(mealSetItems.setId, ownSets))
      .all(),
    measurements: await db.select().from(measurements).where(eq(measurements.userId, userId)).all(),
    fasts: await db.select().from(fasts).where(eq(fasts.userId, userId)).all(),
    dayNotes: await db.select().from(dayNotes).where(eq(dayNotes.userId, userId)).all(),
    incompleteDays: await db
      .select()
      .from(incompleteDays)
      .where(eq(incompleteDays.userId, userId))
      .all(),
  };
  return { app: BACKUP_APP, format: BACKUP_FORMAT, exportedAt: nowIso(now), data };
}

const newer = (a: { updatedAt: string }, b: { updatedAt: string }) => a.updatedAt > b.updatedAt;

/**
 * Merges a backup into this device's data, in one transaction. Rows are matched by id and the
 * more recently updated version wins, the rule a cloud sync will use too. Rows that are unique
 * per person in practice are matched by meaning instead: the profile, one weight per day, one
 * favorite per food, and Open Food Facts products by barcode (the device's copy is kept and
 * the backup's references are pointed at it). Backup rows take this device's user id.
 */
export function restoreBackup(db: Db, userId: string, backup: Backup): RestoreSummary {
  const summary = emptySummary();
  const data = backup.data;

  db.transaction((tx) => {
    // Products: Open Food Facts copies of a product this device already has are not
    // duplicated; references to them move to the device's copy.
    const foodIdMap = new Map<string, string>();
    for (const row of data.foods) {
      const food = { ...row, userId };
      const local = tx.select().from(foods).where(eq(foods.id, food.id)).get();
      if (!local && food.source === 'off' && food.barcode && !food.deletedAt) {
        const twin = tx
          .select({ id: foods.id })
          .from(foods)
          .where(
            and(
              eq(foods.userId, userId),
              eq(foods.barcode, food.barcode),
              isNull(foods.deletedAt),
              ne(foods.id, food.id),
            ),
          )
          .get();
        if (twin) {
          foodIdMap.set(food.id, twin.id);
          continue;
        }
      }
      if (!local) {
        tx.insert(foods).values(food).run();
        summary.foods++;
      } else if (newer(food, local)) {
        tx.update(foods).set(food).where(eq(foods.id, food.id)).run();
        summary.foods++;
      }
    }
    const mapRef = (ref: string | null) => {
      if (!ref?.startsWith('food:')) return ref;
      const target = foodIdMap.get(ref.slice('food:'.length));
      return target ? `food:${target}` : ref;
    };

    for (const portion of data.foodPortions) {
      if (foodIdMap.has(portion.foodId)) continue; // the device's copy keeps its own portions
      upsertById(tx, foodPortions, portion);
    }
    for (const item of data.recipeItems) {
      upsertById(tx, recipeItems, { ...item, foodRef: mapRef(item.foodRef) ?? item.foodRef });
    }

    for (const row of data.diaryEntries) {
      if (upsertById(tx, diaryEntries, { ...row, userId, foodRef: mapRef(row.foodRef) })) {
        summary.entries++;
      }
    }

    // One profile per person: the newer one wins, under this device's row id.
    const profile = [...data.profiles].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    if (profile) {
      const local = tx.select().from(profiles).where(eq(profiles.userId, userId)).get();
      if (!local) {
        tx.insert(profiles)
          .values({ ...profile, userId })
          .run();
        summary.profile = true;
      } else if (newer(profile, local)) {
        const { id: _id, createdAt: _created, ...fields } = profile;
        tx.update(profiles)
          .set({ ...fields, userId })
          .where(eq(profiles.id, local.id))
          .run();
        summary.profile = true;
      }
    }

    // One weight per day.
    for (const row of data.weightLogs) {
      const weight = { ...row, userId };
      const sameDay = weight.deletedAt
        ? undefined
        : tx
            .select()
            .from(weightLogs)
            .where(
              and(
                eq(weightLogs.userId, userId),
                eq(weightLogs.localDate, weight.localDate),
                isNull(weightLogs.deletedAt),
                ne(weightLogs.id, weight.id),
              ),
            )
            .get();
      if (sameDay) {
        if (newer(weight, sameDay)) {
          tx.update(weightLogs)
            .set({ weightKg: weight.weightKg, updatedAt: weight.updatedAt })
            .where(eq(weightLogs.id, sameDay.id))
            .run();
          summary.weights++;
        }
      } else if (upsertById(tx, weightLogs, weight)) {
        summary.weights++;
      }
    }

    // One favorite per food.
    for (const row of data.favorites) {
      const favorite = { ...row, userId, foodRef: mapRef(row.foodRef) ?? row.foodRef };
      const same = tx
        .select()
        .from(favorites)
        .where(
          and(
            eq(favorites.userId, userId),
            eq(favorites.foodRef, favorite.foodRef),
            ne(favorites.id, favorite.id),
          ),
        )
        .get();
      if (same) {
        if (newer(favorite, same)) {
          const { id: _id, createdAt: _created, ...fields } = favorite;
          tx.update(favorites).set(fields).where(eq(favorites.id, same.id)).run();
          summary.favorites++;
        }
      } else if (upsertById(tx, favorites, favorite)) {
        summary.favorites++;
      }
    }

    // Each glass is its own row, so water simply merges by id.
    for (const row of data.waterLogs) {
      if (upsertById(tx, waterLogs, { ...row, userId })) summary.water++;
    }

    // Activities are separate rows too, edited as a whole: the newer copy wins.
    for (const row of data.activityLogs) {
      if (upsertById(tx, activityLogs, { ...row, userId })) summary.activity++;
    }

    // Sets merge by id like recipes; their foods point to foods matched above.
    for (const row of data.mealSets) {
      if (upsertById(tx, mealSets, { ...row, userId })) summary.sets++;
    }
    for (const item of data.mealSetItems) {
      upsertById(tx, mealSetItems, { ...item, foodRef: mapRef(item.foodRef) });
    }

    // One set of measurements per day, like weights.
    for (const row of data.measurements) {
      const measurement = { ...row, userId };
      const sameDay = measurement.deletedAt
        ? undefined
        : tx
            .select()
            .from(measurements)
            .where(
              and(
                eq(measurements.userId, userId),
                eq(measurements.localDate, measurement.localDate),
                isNull(measurements.deletedAt),
                ne(measurements.id, measurement.id),
              ),
            )
            .get();
      if (sameDay) {
        if (newer(measurement, sameDay)) {
          const { waistCm, hipsCm, chestCm, updatedAt } = measurement;
          tx.update(measurements)
            .set({ waistCm, hipsCm, chestCm, updatedAt })
            .where(eq(measurements.id, sameDay.id))
            .run();
          summary.measurements++;
        }
      } else if (upsertById(tx, measurements, measurement)) {
        summary.measurements++;
      }
    }

    // Fasts merge by id. Their notification was scheduled on the other phone only.
    for (const row of data.fasts) {
      if (upsertById(tx, fasts, { ...row, userId, notify: false })) summary.fasts++;
    }
    // Only one fast goes on at a time. One left open on each phone ended when the later one
    // began, since the person ate in between.
    const open = tx
      .select()
      .from(fasts)
      .where(and(eq(fasts.userId, userId), isNull(fasts.endedAt), isNull(fasts.deletedAt)))
      .orderBy(desc(fasts.startedAt))
      .all();
    for (let i = 1; i < open.length; i++) {
      tx.update(fasts)
        .set({ endedAt: open[i - 1].startedAt, notify: false, updatedAt: nowIso() })
        .where(eq(fasts.id, open[i].id))
        .run();
    }

    // One note per day: the newer text wins.
    for (const row of data.dayNotes) {
      const note = { ...row, userId };
      const sameDay = note.deletedAt
        ? undefined
        : tx
            .select()
            .from(dayNotes)
            .where(
              and(
                eq(dayNotes.userId, userId),
                eq(dayNotes.localDate, note.localDate),
                isNull(dayNotes.deletedAt),
                ne(dayNotes.id, note.id),
              ),
            )
            .get();
      if (sameDay) {
        if (newer(note, sameDay)) {
          tx.update(dayNotes)
            .set({ text: note.text, updatedAt: note.updatedAt })
            .where(eq(dayNotes.id, sameDay.id))
            .run();
          summary.notes++;
        }
      } else if (upsertById(tx, dayNotes, note)) {
        summary.notes++;
      }
    }

    // A day is marked once: a mark this device already has for the day stays as it is.
    for (const row of data.incompleteDays) {
      const mark = { ...row, userId };
      const sameDay = mark.deletedAt
        ? undefined
        : tx
            .select({ id: incompleteDays.id })
            .from(incompleteDays)
            .where(
              and(
                eq(incompleteDays.userId, userId),
                eq(incompleteDays.localDate, mark.localDate),
                isNull(incompleteDays.deletedAt),
                ne(incompleteDays.id, mark.id),
              ),
            )
            .get();
      if (!sameDay && upsertById(tx, incompleteDays, mark)) summary.incompleteDays++;
    }
  });
  return summary;
}

type IdTable =
  | typeof foodPortions
  | typeof recipeItems
  | typeof diaryEntries
  | typeof weightLogs
  | typeof favorites
  | typeof waterLogs
  | typeof activityLogs
  | typeof mealSets
  | typeof mealSetItems
  | typeof measurements
  | typeof fasts
  | typeof dayNotes
  | typeof incompleteDays;

/** Inserts the row, or replaces the stored one if the backup's is newer; true if it changed. */
function upsertById<T extends IdTable>(db: Db, table: T, row: T['$inferInsert']): boolean {
  const insert = row as T['$inferInsert'] & { id: string; updatedAt: string };
  const local = db
    .select({ updatedAt: table.updatedAt })
    .from(table)
    .where(eq(table.id, insert.id))
    .get();
  if (!local) {
    db.insert(table).values(insert).run();
    return true;
  }
  if (!newer(insert, local)) return false;
  db.update(table)
    .set(insert as SQLiteUpdateSetSource<T>)
    .where(eq(table.id, insert.id))
    .run();
  return true;
}
