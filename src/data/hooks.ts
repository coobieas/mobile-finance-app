import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { DayNote, DiaryEntry, Fast, Meal, Measurement, WeightLog } from '@/db/schema';
import {
  parseThemePreference,
  THEME_META_KEY,
  type ThemePreference,
} from '@/features/appearance/model';
import { recentActivities, type ActivityValues } from '@/features/activity/model';
import { parseBackup, type BackupProblem } from '@/features/backup/model';
import {
  BACKUP_SAVED_META_KEY,
  BACKUP_SNOOZED_META_KEY,
  savedAtAfterRestore,
  type BackupState,
} from '@/features/backup/reminder';
import {
  parseReminderSettings,
  REMINDERS_META_KEY,
  type ReminderSettings,
} from '@/features/reminders/model';
import {
  addActivity,
  deleteActivity,
  getActivity,
  listActivities,
  listDailyActivity,
  listLatestActivities,
  updateActivity,
  type DayActivity,
} from '@/repositories/activity';
import {
  isDayIncomplete,
  listIncompleteDays,
  setDayIncomplete,
} from '@/repositories/incomplete-days';
import { getNote, listNotesBetween, searchNotes, setNote } from '@/repositories/notes';
import {
  deleteFast,
  endFast,
  getActiveFast,
  listFinishedFasts,
  setFastNotify,
  startFast,
} from '@/repositories/fasting';
import {
  addMealSetToDiary,
  deleteMealSet,
  listMealSets,
  saveMealSet,
  updateMealSet,
  type EditedSetItem,
} from '@/repositories/meal-sets';
import type { MeasureValues } from '@/features/measurements/model';
import {
  deleteMeasurement,
  listMeasurements,
  listMeasurementsBetween,
  setMeasurementsForDay,
} from '@/repositories/measurements';
import { getMeta, setMeta } from '@/repositories/meta';
import {
  addWater,
  lastWaterAt,
  listDailyWater,
  removeLastWater,
  waterForDay,
  type DayWater,
} from '@/repositories/water';
import { eatenAtFor } from '@/features/entry/model';
import { detailsFromFood, type FoodDetails } from '@/features/food/model';
import { parseFoodRef, userFoodRef, type FoodRef } from '@/lib/food-ref';
import type { LocalDate } from '@/lib/local-date';
import { exportBackup, restoreBackup } from '@/repositories/backup';
import {
  addEntry,
  copyEntries,
  deleteEntry,
  firstEntryDate,
  restoreEntry,
  getEntry,
  listDailyTotals,
  listEntriesBetween,
  listEntriesByDate,
  lastMealAt,
  listRecentEntries,
  searchEntries,
  updateEntry,
  type DiaryEntryPatch,
  type NewDiaryEntry,
} from '@/repositories/diary';
import {
  createFood,
  deleteFood,
  getFood,
  getUserFoodByBarcode,
  listPortions,
  listUserFoods,
  saveOffProduct,
  searchUserFoods,
  updateFood,
  type FoodInput,
  type PortionInput,
} from '@/repositories/foods';
import {
  isFavorite,
  listFavoriteFoods,
  setFavorite,
  touchFavorite,
} from '@/repositories/favorites';
import {
  getProfile,
  saveProfile,
  setActivityToTarget,
  setWaterGlass,
  setWaterGoal,
  type ProfileInput,
} from '@/repositories/profile';
import {
  getRecipe,
  refreshRecipesUsing,
  saveRecipe,
  type RecipeInput,
} from '@/repositories/recipes';
import { targetsForWeight } from '@/features/profile/model';
import { isLocalDate, toLocalDate } from '@/lib/local-date';
import {
  deleteWeight,
  firstWeight,
  latestWeight,
  listWeights,
  listWeightsBetween,
  setWeightForDay,
} from '@/repositories/weight';
import type { Db } from '@/repositories/types';
import type { OffProduct } from '@/services/off/parse';
import type { PhotoImage } from '@/services/photo/client';
import { useUserId } from '@/stores/session';

import { useDb } from './db-context';
import { useOffClient } from './off-context';
import { usePhotoClient } from './photo-context';

export const queryKeys = {
  profile: (userId: string) => ['profile', userId] as const,
  weightAll: (userId: string) => ['weight', userId] as const,
  latestWeight: (userId: string) => ['weight', userId, 'latest'] as const,
  weights: (userId: string) => ['weight', userId, 'list'] as const,
  firstWeight: (userId: string) => ['weight', userId, 'first'] as const,
  weightsBetween: (userId: string, from: LocalDate, to: LocalDate) =>
    ['weight', userId, 'between', from, to] as const,
  diaryAll: (userId: string) => ['diary', userId] as const,
  diary: (userId: string, date: LocalDate) => ['diary', userId, date] as const,
  entry: (id: string) => ['entry', id] as const,
  recent: (userId: string, query: string) => ['diary', userId, 'recent', query] as const,
  dailyTotals: (userId: string, from: LocalDate, to: LocalDate) =>
    ['diary', userId, 'totals', from, to] as const,
  entriesBetween: (userId: string, from: LocalDate, to: LocalDate) =>
    ['diary', userId, 'between', from, to] as const,
  /** Under the diary key, so any change to entries refreshes the results. */
  diarySearch: (userId: string, query: string) => ['diary', userId, 'search', query] as const,
  lastMeal: (userId: string) => ['diary', userId, 'last-meal'] as const,
  /** Under the diary key, as day totals carry the mark too. */
  incompleteDay: (userId: string, date: LocalDate) =>
    ['diary', userId, 'incomplete', date] as const,
  /** Under the diary key, as the first entry's day is part of it. */
  backupState: (userId: string) => ['diary', userId, 'backup'] as const,
  foodsAll: (userId: string) => ['foods', userId] as const,
  foodSearch: (userId: string, query: string) => ['foods', userId, 'search', query] as const,
  /** Under the foods key, so saving or deleting a food refreshes the list. */
  userFoods: (userId: string) => ['foods', userId, 'all'] as const,
  foodAll: ['food'] as const,
  food: (ref: string) => ['food', ref] as const,
  offSearch: (query: string) => ['off', 'search', query] as const,
  favorite: (userId: string, ref: string) => ['favorites', userId, ref] as const,
  /** Under the foods key, so editing or deleting a food refreshes the list. */
  favoriteFoods: (userId: string) => ['foods', userId, 'favorites'] as const,
  reminders: ['reminders'] as const,
  theme: ['theme'] as const,
  waterAll: (userId: string) => ['water', userId] as const,
  activityAll: (userId: string) => ['activity', userId] as const,
  mealSets: (userId: string) => ['meal-sets', userId] as const,
  measurements: (userId: string) => ['measurements', userId] as const,
  notes: (userId: string) => ['notes', userId] as const,
  note: (userId: string, date: LocalDate) => ['notes', userId, date] as const,
  /** Under the notes key, so editing a note refreshes the results. */
  noteSearch: (userId: string, query: string) => ['notes', userId, 'search', query] as const,
  notesBetween: (userId: string, from: LocalDate, to: LocalDate) =>
    ['notes', userId, 'between', from, to] as const,
  fasting: (userId: string) => ['fasting', userId] as const,
  activeFast: (userId: string) => ['fasting', userId, 'active'] as const,
  fastHistory: (userId: string) => ['fasting', userId, 'history'] as const,
  activities: (userId: string, date: LocalDate) => ['activity', userId, 'day', date] as const,
  activity: (userId: string, id: string) => ['activity', userId, 'one', id] as const,
  recentActivities: (userId: string) => ['activity', userId, 'recent'] as const,
  water: (userId: string, date: LocalDate) => ['water', userId, date] as const,
};

export function useProfile() {
  const db = useDb();
  const userId = useUserId();
  return useQuery({
    queryKey: queryKeys.profile(userId),
    queryFn: () => getProfile(db, userId),
  });
}

export function useLatestWeight() {
  const db = useDb();
  const userId = useUserId();
  return useQuery({
    queryKey: queryKeys.latestWeight(userId),
    queryFn: () => latestWeight(db, userId),
  });
}

export interface SaveProfileInput {
  profile: Omit<ProfileInput, 'userId'>;
  weightKg: number;
  today: LocalDate;
}

/** Saves the profile and logs the weight when it differs from the latest one. */
export function useSaveProfile() {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ profile, weightKg, today }: SaveProfileInput) => {
      const saved = await saveProfile(db, { ...profile, userId });
      const last = await latestWeight(db, userId);
      if (!last || last.weightKg !== weightKg) {
        await setWeightForDay(db, userId, weightKg, today);
      }
      return saved;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.profile(userId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.weightAll(userId) }),
      ]);
    },
  });
}

export function useDiary(date: LocalDate) {
  const db = useDb();
  const userId = useUserId();
  return useQuery({
    queryKey: queryKeys.diary(userId, date),
    queryFn: () => listEntriesByDate(db, userId, date),
  });
}

/** Entries whose name matches the query, newest first; an empty query searches nothing. */
export function useDiarySearch(query: string) {
  const db = useDb();
  const userId = useUserId();
  return useQuery({
    queryKey: queryKeys.diarySearch(userId, query),
    queryFn: () => searchEntries(db, userId, query),
    enabled: query.trim() !== '',
  });
}

/** Notes of the days from `from` to `to`, oldest first; refreshed when a note changes. */
export function useNotesBetween(from: LocalDate, to: LocalDate) {
  const db = useDb();
  const userId = useUserId();
  return useQuery({
    queryKey: queryKeys.notesBetween(userId, from, to),
    queryFn: () => listNotesBetween(db, userId, from, to),
    placeholderData: keepPreviousData,
  });
}

/** Day notes with every word of the query, newest first; runs only for a non-empty query. */
export function useNoteSearch(query: string) {
  const db = useDb();
  const userId = useUserId();
  return useQuery({
    queryKey: queryKeys.noteSearch(userId, query),
    queryFn: () => searchNotes(db, userId, query),
    enabled: query.trim() !== '',
  });
}

/** One entry; an empty id disables the query (used when there is nothing to load). */
export function useEntry(id: string) {
  const db = useDb();
  return useQuery({
    queryKey: queryKeys.entry(id),
    queryFn: () => getEntry(db, id),
    enabled: id !== '',
  });
}

export function useAddEntry() {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: Omit<NewDiaryEntry, 'userId'>) => {
      const entry = await addEntry(db, { ...input, userId });
      if (input.foodRef) await touchFavorite(db, userId, input.foodRef);
      return entry;
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.diaryAll(userId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.favoriteFoods(userId) }),
      ]),
  });
}

/** Several entries at once, e.g. the dishes recognised on one photo. */
export function useAddEntries() {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (inputs: Omit<NewDiaryEntry, 'userId'>[]) => {
      for (const input of inputs) await addEntry(db, { ...input, userId });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.diaryAll(userId) }),
  });
}

/** Sends a photo for recognition; rejects with PhotoRequestError. */
export function usePhotoEstimate() {
  const client = usePhotoClient();
  return useMutation({ mutationFn: (image: PhotoImage) => client.estimate(image) });
}

/** Sends a photo of a package to copy its nutrition table; rejects with PhotoRequestError. */
export function useReadLabel() {
  const client = usePhotoClient();
  return useMutation({ mutationFn: (image: PhotoImage) => client.readLabel(image) });
}

export function useUpdateEntry() {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: DiaryEntryPatch }) =>
      updateEntry(db, id, patch),
    onSuccess: (_data, { id }) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.diaryAll(userId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.entry(id) }),
      ]),
  });
}

/** The edit screen closes right after deleting, so only the day lists are refreshed. */
export function useDeleteEntry() {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteEntry(db, id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.diaryAll(userId) }),
  });
}

/** Recent diary items, filtered by name. Lives under the diary key, so new entries refresh it. */
/** Brings back a deleted entry (the undo after a delete). */
export function useRestoreEntry() {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => restoreEntry(db, id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.diaryAll(userId) }),
  });
}

export function useRecentEntries(query: string) {
  const db = useDb();
  const userId = useUserId();
  return useQuery({
    queryKey: queryKeys.recent(userId, query),
    queryFn: () => listRecentEntries(db, userId, query),
    placeholderData: keepPreviousData,
  });
}

/** Per-day totals for the statistics screen. Under the diary key, so new entries refresh it. */
export function useDailyTotals(from: LocalDate, to: LocalDate) {
  const db = useDb();
  const userId = useUserId();
  return useQuery({
    queryKey: queryKeys.dailyTotals(userId, from, to),
    queryFn: () => listDailyTotals(db, userId, from, to),
    placeholderData: keepPreviousData,
  });
}

/** Every entry of the days from `from` to `to`, for the statistics; refreshed with the diary. */
export function useEntriesBetween(from: LocalDate, to: LocalDate) {
  const db = useDb();
  const userId = useUserId();
  return useQuery({
    queryKey: queryKeys.entriesBetween(userId, from, to),
    queryFn: () => listEntriesBetween(db, userId, from, to),
    placeholderData: keepPreviousData,
  });
}

/** All the person's foods by name, for the "Мои продукты" screen. */
export function useUserFoods() {
  const db = useDb();
  const userId = useUserId();
  return useQuery({
    queryKey: queryKeys.userFoods(userId),
    queryFn: () => listUserFoods(db, userId),
  });
}

export function useFoodSearch(query: string) {
  const db = useDb();
  const userId = useUserId();
  return useQuery({
    queryKey: queryKeys.foodSearch(userId, query),
    queryFn: () => searchUserFoods(db, userId, query),
    placeholderData: keepPreviousData,
  });
}

async function loadFoodDetails(db: ReturnType<typeof useDb>, ref: string) {
  const parsed = parseFoodRef(ref);
  if (parsed?.kind !== 'food') return null; // the built-in base arrives in a later step
  const food = await getFood(db, parsed.id);
  if (!food) return null;
  return detailsFromFood(food, await listPortions(db, food.id));
}

export function useFoodDetails(ref: string) {
  const db = useDb();
  return useQuery<FoodDetails | null>({
    queryKey: queryKeys.food(ref),
    queryFn: () => loadFoodDetails(db, ref),
  });
}

/** Raw food row and portions, for the editor. */
export function useEditableFood(id: string | undefined) {
  const db = useDb();
  return useQuery({
    queryKey: ['food-edit', id ?? 'new'],
    queryFn: async () => {
      if (!id) return null;
      const food = await getFood(db, id);
      return food ? { food, portions: await listPortions(db, id) } : null;
    },
    gcTime: 0,
  });
}

export function useSaveFood() {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      food,
      portions,
      fromEntryId,
    }: {
      id?: string;
      food: FoodInput;
      portions: PortionInput[];
      /** A new food made from this diary entry, which then refers to it. */
      fromEntryId?: string;
    }) => {
      if (id) {
        await updateFood(db, id, food, portions);
        await refreshRecipesUsing(db, id);
        return id;
      }
      const created = await createFood(db, userId, food, portions);
      if (fromEntryId) await updateEntry(db, fromEntryId, { foodRef: userFoodRef(created.id) });
      return created.id;
    },
    // Every food's details: recipes made with this food were recounted too.
    onSuccess: (_id, { fromEntryId }) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.foodsAll(userId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.foodAll }),
        ...(fromEntryId
          ? [
              queryClient.invalidateQueries({ queryKey: queryKeys.diaryAll(userId) }),
              queryClient.invalidateQueries({ queryKey: queryKeys.entry(fromEntryId) }),
            ]
          : []),
      ]),
  });
}

export function useDeleteFood() {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteFood(db, id),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.foodsAll(userId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.diaryAll(userId) }),
      ]),
  });
}

/**
 * Open Food Facts search for a submitted query (empty = idle). Results stay cached for the
 * session, so repeating a query does not spend one of the 10 searches a minute.
 */
export function useOffSearch(query: string) {
  const client = useOffClient();
  return useQuery({
    queryKey: queryKeys.offSearch(query),
    queryFn: () => client.search(query),
    enabled: query !== '',
    staleTime: Infinity,
    retry: false,
  });
}

/** Stores a product from Open Food Facts in the user's foods and returns the saved row. */
export function useSaveOffProduct() {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      product,
      fallbackName,
    }: {
      product: OffProduct;
      fallbackName: string;
    }) => {
      const food = await saveOffProduct(db, userId, product, fallbackName);
      // A product opened again brings fresh values; recipes made with it follow.
      await refreshRecipesUsing(db, food.id);
      return food;
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.foodsAll(userId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.foodAll }),
      ]),
  });
}

/**
 * Finds the food for a scanned barcode: the person's own foods first (works offline and
 * spends no Open Food Facts requests), then Open Food Facts, caching what it returns.
 * Resolves to the food id; Open Food Facts failures reject with OffRequestError.
 */
export function useBarcodeLookup() {
  const db = useDb();
  const userId = useUserId();
  const client = useOffClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ barcode, fallbackName }: { barcode: string; fallbackName: string }) => {
      const own = await getUserFoodByBarcode(db, userId, barcode);
      if (own) return own.id;
      const product = await client.getProduct(barcode);
      return (await saveOffProduct(db, userId, product, fallbackName)).id;
    },
    onSuccess: (id) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.foodsAll(userId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.food(`food:${id}`) }),
      ]),
  });
}

export function useIsFavorite(ref: string) {
  const db = useDb();
  const userId = useUserId();
  return useQuery({
    queryKey: queryKeys.favorite(userId, ref),
    queryFn: () => isFavorite(db, userId, ref),
  });
}

export function useSetFavorite() {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ ref, on }: { ref: FoodRef; on: boolean }) => setFavorite(db, userId, ref, on),
    onSuccess: (_data, { ref }) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.favorite(userId, ref) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.favoriteFoods(userId) }),
      ]),
  });
}

/** Starred foods for the search screen. */
export function useFavoriteFoods() {
  const db = useDb();
  const userId = useUserId();
  return useQuery({
    queryKey: queryKeys.favoriteFoods(userId),
    queryFn: () => listFavoriteFoods(db, userId),
  });
}

export function useWeights() {
  const db = useDb();
  const userId = useUserId();
  return useQuery({ queryKey: queryKeys.weights(userId), queryFn: () => listWeights(db, userId) });
}

/** The first weighing ever: the log above shows only the latest ones. */
export function useFirstWeight() {
  const db = useDb();
  const userId = useUserId();
  return useQuery({
    queryKey: queryKeys.firstWeight(userId),
    queryFn: () => firstWeight(db, userId),
  });
}

/** Weighings of the days from `from` to `to`, oldest first. */
export function useWeightsBetween(from: LocalDate, to: LocalDate) {
  const db = useDb();
  const userId = useUserId();
  return useQuery({
    queryKey: queryKeys.weightsBetween(userId, from, to),
    queryFn: () => listWeightsBetween(db, userId, from, to),
  });
}

/**
 * Logs today's weight. When the norm is calculated (not set by hand) and the new weight is
 * the latest one, the norm is recalculated; the new kcal target is returned in that case.
 */
export function useLogWeight() {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      weightKg,
      date,
    }: {
      weightKg: number;
      /** The day of the weighing; today unless the person logs a forgotten one. */
      date?: LocalDate;
    }): Promise<{ newKcal: number | null }> => {
      const today = toLocalDate();
      await setWeightForDay(db, userId, weightKg, date ?? today);
      // The norm follows the latest weighing only: an older day filled in later leaves it.
      const latest = await latestWeight(db, userId);
      if (latest && latest.localDate !== (date ?? today)) return { newKcal: null };
      const profile = await getProfile(db, userId);
      const targets = profile ? targetsForWeight(profile, weightKg, today) : null;
      if (!profile || !targets) return { newKcal: null };
      const { id: _id, createdAt: _c, updatedAt: _u, deletedAt: _d, ...rest } = profile;
      await saveProfile(db, {
        ...rest,
        targetKcal: targets.kcal,
        proteinG: targets.proteinG,
        fatG: targets.fatG,
        carbsG: targets.carbsG,
      });
      return { newKcal: targets.kcal };
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.weightAll(userId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.profile(userId) }),
      ]),
  });
}

export function useDeleteWeight() {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteWeight(db, id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.weightAll(userId) }),
  });
}

export function useRecipe(id: string | undefined) {
  const db = useDb();
  return useQuery({
    queryKey: ['recipe-edit', id ?? 'new'],
    queryFn: () => (id ? getRecipe(db, id) : null),
    gcTime: 0,
  });
}

export function useSaveRecipe() {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, recipe }: { id?: string; recipe: RecipeInput }) =>
      saveRecipe(db, userId, recipe, id),
    onSuccess: (id) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.foodsAll(userId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.food(`food:${id}`) }),
      ]),
  });
}

/** Repeats entries (e.g. yesterday's breakfast) on the given day. */
export function useCopyEntries() {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ entries, toDate }: { entries: DiaryEntry[]; toDate: LocalDate }) =>
      copyEntries(db, entries, toDate),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.diaryAll(userId) }),
  });
}

/**
 * One more of a recent entry in the given meal and day, with the same numbers, straight from
 * food search. Added to today it takes the current time, as it is being eaten now; another
 * day keeps the entry's time of day.
 */
export function useQuickAdd() {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ entry, meal, date }: { entry: DiaryEntry; meal: Meal; date: LocalDate }) => {
      const now = new Date();
      const source =
        date === toLocalDate(now)
          ? { ...entry, localDate: date, eatenAt: now.toISOString() }
          : entry;
      return copyEntries(db, [source], date, meal, now);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.diaryAll(userId) }),
  });
}

/** The person's data as the text of a backup file. */
export function useExportBackup() {
  const db = useDb();
  const userId = useUserId();
  return useMutation({
    mutationFn: async () => JSON.stringify(await exportBackup(db, userId)),
  });
}

/** When a backup was last made and whether the diary is old enough to ask for one. */
export function useBackupState() {
  const db = useDb();
  const userId = useUserId();
  return useQuery({
    queryKey: queryKeys.backupState(userId),
    queryFn: async (): Promise<BackupState> => {
      const snoozed = await getMeta(db, BACKUP_SNOOZED_META_KEY);
      return {
        savedAt: await getMeta(db, BACKUP_SAVED_META_KEY),
        snoozedOn: snoozed && isLocalDate(snoozed) ? snoozed : null,
        firstEntryDate: await firstEntryDate(db, userId),
      };
    },
  });
}

/** Remembers on this device that a backup file was just made. */
export function useMarkBackupSaved() {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => setMeta(db, BACKUP_SAVED_META_KEY, new Date().toISOString()),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.backupState(userId) }),
  });
}

/** "Позже" on the backup reminder: hides it for a while. */
export function useSnoozeBackupReminder() {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => setMeta(db, BACKUP_SNOOZED_META_KEY, toLocalDate()),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.backupState(userId) }),
  });
}

/** Every stored day sorts after it, so it stands for "from the first day". */
const FIRST_DAY: LocalDate = '0000-01-01';

/** Entries, weights and water for a table export; `from: null` means everything ever logged. */
export function useDiaryExport() {
  const db = useDb();
  const userId = useUserId();
  return useMutation({
    mutationFn: async ({
      from,
      to,
    }: {
      from: LocalDate | null;
      to: LocalDate;
    }): Promise<{
      entries: DiaryEntry[];
      weights: WeightLog[];
      water: DayWater[];
      activity: DayActivity[];
      measurements: Measurement[];
      notes: DayNote[];
      incomplete: LocalDate[];
    }> => ({
      entries: await listEntriesBetween(db, userId, from ?? FIRST_DAY, to),
      weights: await listWeightsBetween(db, userId, from ?? FIRST_DAY, to),
      water: await listDailyWater(db, userId, from ?? FIRST_DAY, to),
      activity: await listDailyActivity(db, userId, from ?? FIRST_DAY, to),
      measurements: await listMeasurementsBetween(db, userId, from ?? FIRST_DAY, to),
      notes: await listNotesBetween(db, userId, from ?? FIRST_DAY, to),
      incomplete: await listIncompleteDays(db, userId, from ?? FIRST_DAY, to),
    }),
  });
}

export class BackupFileError extends Error {
  constructor(readonly problem: BackupProblem) {
    super(`Backup file: ${problem}`);
  }
}

/** Merges a backup file's text into the data; throws BackupFileError for a bad file. */
export function useRestoreBackup() {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (text: string) => {
      const parsed = parseBackup(text);
      if (!parsed.ok) throw new BackupFileError(parsed.problem);
      const summary = await restoreBackup(db, userId, parsed.backup);
      // The data now matches the file, so the reminder counts from the file's date.
      const savedAt = savedAtAfterRestore(
        await getMeta(db, BACKUP_SAVED_META_KEY),
        parsed.backup.exportedAt,
      );
      if (savedAt) await setMeta(db, BACKUP_SAVED_META_KEY, savedAt);
      return summary;
    },
    // Any screen may show restored data.
    onSuccess: () => queryClient.invalidateQueries(),
  });
}

/** The app's look chosen on this device; 'auto' follows the phone. */
export function useThemePreference() {
  const db = useDb();
  return useQuery({
    queryKey: queryKeys.theme,
    queryFn: async () => parseThemePreference(await getMeta(db, THEME_META_KEY)),
  });
}

export function useSetThemePreference() {
  const db = useDb();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (preference: ThemePreference) => setMeta(db, THEME_META_KEY, preference),
    // Switch at once; a failed save puts the stored choice back.
    onMutate: (preference) => queryClient.setQueryData(queryKeys.theme, preference),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.theme }),
  });
}

export function useReminderSettings() {
  const db = useDb();
  return useQuery({
    queryKey: queryKeys.reminders,
    queryFn: async () => parseReminderSettings(await getMeta(db, REMINDERS_META_KEY)),
  });
}

export function useSaveReminderSettings() {
  const db = useDb();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (settings: ReminderSettings) =>
      setMeta(db, REMINDERS_META_KEY, JSON.stringify(settings)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.reminders }),
  });
}

/** Water per day from `from` to `to`, days without water left out. */
export function useWaterBetween(from: LocalDate, to: LocalDate) {
  const db = useDb();
  const userId = useUserId();
  return useQuery({
    queryKey: [...queryKeys.waterAll(userId), 'between', from, to],
    queryFn: () => listDailyWater(db, userId, from, to),
  });
}

/** Water of the day, ml. */
export function useWater(date: LocalDate) {
  const db = useDb();
  const userId = useUserId();
  return useQuery({
    queryKey: queryKeys.water(userId, date),
    queryFn: () => waterForDay(db, userId, date),
  });
}

/** When the day's last glass was logged (ISO UTC), or null. */
export function useLastWater(date: LocalDate) {
  const db = useDb();
  const userId = useUserId();
  return useQuery({
    queryKey: [...queryKeys.water(userId, date), 'last'],
    queryFn: () => lastWaterAt(db, userId, date),
  });
}

export function useAddWater() {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ date, ml }: { date: LocalDate; ml: number }) => addWater(db, userId, date, ml),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.waterAll(userId) }),
  });
}

export function useRemoveLastWater() {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (date: LocalDate) => removeLastWater(db, userId, date),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.waterAll(userId) }),
  });
}

/** Activities of the day, in the order they were added. */
export function useActivities(date: LocalDate) {
  const db = useDb();
  const userId = useUserId();
  return useQuery({
    queryKey: queryKeys.activities(userId, date),
    queryFn: () => listActivities(db, userId, date),
  });
}

/** Burned kcal per day from `from` to `to`, oldest first; days without activity left out. */
export function useActivityBetween(from: LocalDate, to: LocalDate) {
  const db = useDb();
  const userId = useUserId();
  return useQuery({
    queryKey: [...queryKeys.activityAll(userId), 'between', from, to],
    queryFn: () => listDailyActivity(db, userId, from, to),
  });
}

/** One activity for the editor; null when it was deleted. */
export function useActivity(id: string) {
  const db = useDb();
  const userId = useUserId();
  return useQuery({
    queryKey: queryKeys.activity(userId, id),
    queryFn: () => getActivity(db, id),
    enabled: id !== '',
  });
}

/** Distinct recent workouts, newest first, to fill the new-activity form with one tap. */
export function useRecentActivities() {
  const db = useDb();
  const userId = useUserId();
  return useQuery({
    queryKey: queryKeys.recentActivities(userId),
    queryFn: async () => recentActivities(await listLatestActivities(db, userId)),
  });
}

/** Adds an activity (`id` empty) or saves changes to one. */
export function useSaveActivity() {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      date,
      values,
    }: {
      id?: string;
      date: LocalDate;
      values: ActivityValues;
    }) => {
      if (id) await updateActivity(db, id, values);
      else await addActivity(db, userId, date, values);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.activityAll(userId) }),
  });
}

export function useDeleteActivity() {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteActivity(db, id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.activityAll(userId) }),
  });
}

export function useSetActivityToTarget() {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (on: boolean) => setActivityToTarget(db, userId, on),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.profile(userId) }),
  });
}

/** Sets or removes (null) the daily water goal, in ml. */
export function useSetWaterGoal() {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ml: number | null) => setWaterGoal(db, userId, ml),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.profile(userId) }),
  });
}

/** Sets how much one tap on the water card adds, in ml. */
export function useSetWaterGlass() {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ml: number) => setWaterGlass(db, userId, ml),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.profile(userId) }),
  });
}

/** Saved sets of foods, the most recently used first. */
export function useMealSets() {
  const db = useDb();
  const userId = useUserId();
  return useQuery({
    queryKey: queryKeys.mealSets(userId),
    queryFn: () => listMealSets(db, userId),
  });
}

/** Saves the entries of a meal as a set under a name. */
export function useSaveMealSet() {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ name, entries }: { name: string; entries: DiaryEntry[] }) =>
      saveMealSet(db, userId, name, entries),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.mealSets(userId) }),
  });
}

/** Saves a set's new name and the foods left in it, with their weights. */
export function useUpdateMealSet() {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name, items }: { id: string; name: string; items: EditedSetItem[] }) =>
      updateMealSet(db, id, name, items),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.mealSets(userId) }),
  });
}

export function useDeleteMealSet() {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteMealSet(db, id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.mealSets(userId) }),
  });
}

/** Adds a set's foods to a meal of a day. */
export function useAddMealSet() {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ setId, meal, date }: { setId: string; meal: Meal; date: LocalDate }) =>
      addMealSetToDiary(db, userId, setId, meal, date, eatenAtFor(date, toLocalDate())),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.diaryAll(userId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.mealSets(userId) }),
      ]),
  });
}

/** Days with body measurements, newest first. */
export function useMeasurements() {
  const db = useDb();
  const userId = useUserId();
  return useQuery({
    queryKey: queryKeys.measurements(userId),
    queryFn: () => listMeasurements(db, userId),
  });
}

/** Measurements of the days from `from` to `to`, oldest first. */
export function useMeasurementsBetween(from: LocalDate, to: LocalDate) {
  const db = useDb();
  const userId = useUserId();
  return useQuery({
    queryKey: [...queryKeys.measurements(userId), 'between', from, to],
    queryFn: () => listMeasurementsBetween(db, userId, from, to),
  });
}

/** Saves today's measurements, replacing any taken earlier today. */
export function useSaveMeasurements() {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: MeasureValues) => setMeasurementsForDay(db, userId, toLocalDate(), values),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.measurements(userId) }),
  });
}

export function useDeleteMeasurement() {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteMeasurement(db, id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.measurements(userId) }),
  });
}

/**
 * When the latest meal of the last day was logged, to start a fast from it; under the diary
 * key, so logging or deleting an entry refreshes it.
 */
export function useLastMealAt() {
  const db = useDb();
  const userId = useUserId();
  return useQuery({
    queryKey: queryKeys.lastMeal(userId),
    queryFn: () => {
      const now = new Date();
      return lastMealAt(db, userId, new Date(now.getTime() - 24 * 3_600_000), now);
    },
  });
}

/** The fast going on now, or null. */
export function useActiveFast() {
  const db = useDb();
  const userId = useUserId();
  return useQuery({
    queryKey: queryKeys.activeFast(userId),
    queryFn: () => getActiveFast(db, userId),
  });
}

/** Finished fasts, the latest first. */
export function useFastHistory() {
  const db = useDb();
  const userId = useUserId();
  return useQuery({
    queryKey: queryKeys.fastHistory(userId),
    queryFn: () => listFinishedFasts(db, userId),
  });
}

function useFastingMutation<T, R>(run: (db: Db, userId: string, input: T) => Promise<R>) {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: T) => run(db, userId, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.fasting(userId) }),
  });
}

export const useStartFast = () =>
  useFastingMutation((db, userId, input: { startedAt: Date; targetHours: number }) =>
    startFast(db, userId, input.startedAt, input.targetHours),
  );

export const useEndFast = () =>
  useFastingMutation((db, _userId, id: string) => endFast(db, id, new Date()));

export const useDeleteFast = () =>
  useFastingMutation((db, _userId, fast: Fast) => deleteFast(db, fast.id));

export const useSetFastNotify = () =>
  useFastingMutation((db, _userId, input: { id: string; notify: boolean }) =>
    setFastNotify(db, input.id, input.notify),
  );

/** The note to a diary day, or null. */
export function useDayNote(date: LocalDate) {
  const db = useDb();
  const userId = useUserId();
  return useQuery({
    queryKey: queryKeys.note(userId, date),
    queryFn: () => getNote(db, userId, date),
  });
}

/** Writes a day's note; null text removes it. */
/** Whether the day is marked as logged only in part. */
export function useDayIncomplete(date: LocalDate) {
  const db = useDb();
  const userId = useUserId();
  return useQuery({
    queryKey: queryKeys.incompleteDay(userId, date),
    queryFn: () => isDayIncomplete(db, userId, date),
  });
}

/** Marks a day as logged only in part, or takes the mark off; statistics follow at once. */
export function useSetDayIncomplete() {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ date, incomplete }: { date: LocalDate; incomplete: boolean }) =>
      setDayIncomplete(db, userId, date, incomplete),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.diaryAll(userId) }),
  });
}

export function useSaveNote() {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ date, text }: { date: LocalDate; text: string | null }) =>
      setNote(db, userId, date, text),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.notes(userId) }),
  });
}
