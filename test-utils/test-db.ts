/// <reference types="node" />
import { drizzle } from 'drizzle-orm/sql-js';
import { migrate } from 'drizzle-orm/sql-js/migrator';
import path from 'node:path';
import initSqlJs from 'sql.js';

import * as schema from '@/db/schema';
import type { Db } from '@/repositories/types';

/** In-memory SQLite with the real migrations applied, for repository tests. */
export async function createTestDb(): Promise<Db> {
  const SQL = await initSqlJs();
  const db = drizzle(new SQL.Database(), { schema });
  migrate(db, { migrationsFolder: path.join(__dirname, '../drizzle') });
  return db;
}
