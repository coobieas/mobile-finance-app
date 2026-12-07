import { create } from 'zustand';

import { toLocalDate, type LocalDate } from '@/lib/local-date';
import { useToday } from '@/lib/use-today';

interface SessionState {
  /** Local user id; set once at start-up, later replaced by the cloud user id. */
  userId: string | null;
  /** Day shown in the diary; null means "today", so the app follows midnight on its own. */
  selectedDate: LocalDate | null;
  /** The diary entry deleted last, offered for undo on its day until restored or dismissed. */
  deletedEntry: DeletedEntry | null;
  setUserId: (userId: string) => void;
  setSelectedDate: (date: LocalDate) => void;
  setDeletedEntry: (entry: DeletedEntry | null) => void;
}

export interface DeletedEntry {
  id: string;
  name: string;
  localDate: LocalDate;
}

export const useSession = create<SessionState>()((set) => ({
  userId: null,
  selectedDate: null,
  deletedEntry: null,
  setUserId: (userId) => set({ userId }),
  setDeletedEntry: (deletedEntry) => set({ deletedEntry }),
  setSelectedDate: (date) => set({ selectedDate: date === toLocalDate() ? null : date }),
}));

/** The day shown in the diary; follows the calendar when it is "today". */
export function useSelectedDate(): LocalDate {
  const selected = useSession((s) => s.selectedDate);
  const today = useToday();
  return selected ?? today;
}

export function useUserId(): string {
  const userId = useSession((s) => s.userId);
  if (!userId) throw new Error('User id is not ready yet');
  return userId;
}
