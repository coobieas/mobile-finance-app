import { createContext, useContext, type ReactNode } from 'react';

import type { Db } from '@/repositories/types';

const DbContext = createContext<Db | null>(null);

/** Provides the database to data hooks; tests pass an in-memory database here. */
export function DbProvider({ db, children }: { db: Db; children: ReactNode }) {
  return <DbContext.Provider value={db}>{children}</DbContext.Provider>;
}

export function useDb(): Db {
  const db = useContext(DbContext);
  if (!db) throw new Error('useDb must be used inside DbProvider');
  return db;
}
