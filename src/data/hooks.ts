import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { LocalDate } from '@/lib/local-date';
import {
  addEntry,
  deleteEntry,
  getEntry,
  listEntriesByDate,
  updateEntry,
  type DiaryEntryPatch,
  type NewDiaryEntry,
} from '@/repositories/diary';
import { getProfile, saveProfile, type ProfileInput } from '@/repositories/profile';
import { addWeight, latestWeight } from '@/repositories/weight';
import { useUserId } from '@/stores/session';

import { useDb } from './db-context';

export const queryKeys = {
  profile: (userId: string) => ['profile', userId] as const,
  latestWeight: (userId: string) => ['weight', userId, 'latest'] as const,
  diaryAll: (userId: string) => ['diary', userId] as const,
  diary: (userId: string, date: LocalDate) => ['diary', userId, date] as const,
  entry: (id: string) => ['entry', id] as const,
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
        await addWeight(db, userId, weightKg, today);
      }
      return saved;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.profile(userId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.latestWeight(userId) }),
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

export function useEntry(id: string) {
  const db = useDb();
  return useQuery({ queryKey: queryKeys.entry(id), queryFn: () => getEntry(db, id) });
}

export function useAddEntry() {
  const db = useDb();
  const userId = useUserId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Omit<NewDiaryEntry, 'userId'>) => addEntry(db, { ...input, userId }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.diaryAll(userId) }),
  });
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
