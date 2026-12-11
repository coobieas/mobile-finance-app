import { getTableColumns, type Table } from 'drizzle-orm';

import {
  activityLogs,
  dayNotes,
  diaryEntries,
  fasts,
  favorites,
  foodPortions,
  incompleteDays,
  foods,
  mealSetItems,
  mealSets,
  measurements,
  profiles,
  recipeItems,
  waterLogs,
  weightLogs,
  type ActivityLog,
  type DayNote,
  type DiaryEntry,
  type Fast,
  type Favorite,
  type Food,
  type FoodPortion,
  type IncompleteDay,
  type MealSet,
  type MealSetItem,
  type Measurement,
  type Profile,
  type RecipeItem,
  type WaterLog,
  type WeightLog,
} from '@/db/schema';

/** Marks a file as this app's backup, so a random JSON file is not taken for one. */
export const BACKUP_APP = 'calorie-diary';
/**
 * Bump when a change to the file can no longer be read by older app versions. A new table
 * needs no bump: older versions skip tables they do not know.
 */
export const BACKUP_FORMAT = 1;

/** Tables in the order they are restored: foods before the rows that point to them. */
export const BACKUP_TABLES = {
  profiles,
  weightLogs,
  foods,
  foodPortions,
  recipeItems,
  diaryEntries,
  favorites,
  waterLogs,
  activityLogs,
  mealSets,
  mealSetItems,
  measurements,
  fasts,
  dayNotes,
  incompleteDays,
} as const;

export type BackupTable = keyof typeof BACKUP_TABLES;

export interface BackupData {
  profiles: Profile[];
  weightLogs: WeightLog[];
  foods: Food[];
  foodPortions: FoodPortion[];
  recipeItems: RecipeItem[];
  diaryEntries: DiaryEntry[];
  favorites: Favorite[];
  waterLogs: WaterLog[];
  activityLogs: ActivityLog[];
  mealSets: MealSet[];
  mealSetItems: MealSetItem[];
  measurements: Measurement[];
  fasts: Fast[];
  dayNotes: DayNote[];
  incompleteDays: IncompleteDay[];
}

export interface Backup {
  app: typeof BACKUP_APP;
  format: typeof BACKUP_FORMAT;
  exportedAt: string;
  data: BackupData;
}

export type BackupProblem = 'not_backup' | 'newer_format' | 'corrupt';

export type ParsedBackup = { ok: true; backup: Backup } | { ok: false; problem: BackupProblem };

/** File name with the day, so several copies sort and tell apart in Files or Drive. */
export function backupFileName(localDate: string): string {
  return `calorie-diary-${localDate}.json`;
}

/**
 * Reads a backup file's text. Every row is checked against the current schema: required
 * columns present with the right type and allowed values, unknown keys dropped, missing
 * optional columns left to their defaults. One bad row rejects the whole file, so a restore
 * never applies half a backup.
 */
export function parseBackup(text: string): ParsedBackup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, problem: 'not_backup' };
  }
  if (!isRecord(raw) || raw.app !== BACKUP_APP) return { ok: false, problem: 'not_backup' };
  if (typeof raw.format !== 'number' || !Number.isInteger(raw.format) || raw.format < 1) {
    return { ok: false, problem: 'corrupt' };
  }
  if (raw.format > BACKUP_FORMAT) return { ok: false, problem: 'newer_format' };
  if (!isRecord(raw.data) || typeof raw.exportedAt !== 'string') {
    return { ok: false, problem: 'corrupt' };
  }

  const data: Partial<Record<BackupTable, unknown[]>> = {};
  for (const name of Object.keys(BACKUP_TABLES) as BackupTable[]) {
    const rows = raw.data[name] ?? [];
    if (!Array.isArray(rows)) return { ok: false, problem: 'corrupt' };
    const clean: unknown[] = [];
    for (const row of rows) {
      const checked = checkRow(BACKUP_TABLES[name], row);
      if (!checked) return { ok: false, problem: 'corrupt' };
      clean.push(checked);
    }
    data[name] = clean;
  }
  return {
    ok: true,
    backup: {
      app: BACKUP_APP,
      format: BACKUP_FORMAT,
      exportedAt: raw.exportedAt,
      data: data as unknown as BackupData,
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

interface ColumnInfo {
  dataType: string;
  notNull: boolean;
  hasDefault: boolean;
  enumValues?: readonly string[];
}

/** A row with only the table's columns, or null when a value is missing or has a wrong type. */
function checkRow(table: Table, row: unknown): Record<string, unknown> | null {
  if (!isRecord(row)) return null;
  const clean: Record<string, unknown> = {};
  const columns = getTableColumns(table) as unknown as Record<string, ColumnInfo>;
  for (const [key, column] of Object.entries(columns)) {
    const value = row[key];
    if (value === undefined || value === null) {
      if (column.notNull && !column.hasDefault) return null;
      // Leave a missing required value out, so the column default applies on insert.
      if (!column.notNull) clean[key] = null;
      continue;
    }
    if (!valueFits(column, value)) return null;
    clean[key] = value;
  }
  if (typeof clean.id !== 'string' || clean.id.length === 0) return null;
  return clean;
}

function valueFits(column: ColumnInfo, value: unknown): boolean {
  switch (column.dataType) {
    case 'string':
      if (typeof value !== 'string') return false;
      return !column.enumValues?.length || column.enumValues.includes(value);
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'boolean':
      return typeof value === 'boolean';
    default:
      return false;
  }
}

export interface RestoreSummary {
  entries: number;
  foods: number;
  weights: number;
  favorites: number;
  water: number;
  activity: number;
  sets: number;
  measurements: number;
  fasts: number;
  notes: number;
  incompleteDays: number;
  profile: boolean;
}

export const emptySummary = (): RestoreSummary => ({
  entries: 0,
  foods: 0,
  weights: 0,
  favorites: 0,
  water: 0,
  activity: 0,
  sets: 0,
  measurements: 0,
  fasts: 0,
  notes: 0,
  incompleteDays: 0,
  profile: false,
});
